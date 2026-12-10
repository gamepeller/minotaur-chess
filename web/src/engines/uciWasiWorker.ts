// SPDX-License-Identifier: MIT
// Dedicated browser Web Worker hosting standalone UCI-over-WASI `.wasm` chess engines.
// Automatically selects the best non-blocking delivery mode supported by the page:
//   1. SharedArrayBuffer + nested engine worker (when crossOriginIsolated / COOP+COEP)
//   2. WebAssembly JSPI suspending single-worker mode (modern Chrome/Edge/Firefox, no COOP/COEP)
//   3. Degraded replay fallback (for browsers lacking both SharedArrayBuffer and JSPI)
import { fetchCachedArrayBuffer } from './assetCache';
import {
  canSuspendWasi,
  checkUciWasiRefusal,
  createUnthreadedRuntime,
  createWasiLineWriter,
  DEAF_UCI_REFUSAL,
  filterUnheardUciLine,
  nextWasiThreadId,
  NO_SPAWN,
  parseSharedMemorySpec,
  parseUciWasiDeclaration,
  QueueInput,
  RingInput,
  runWasiModule,
  runWasiSuspending,
  runWasiThread,
  ScriptInput,
  type WasiSharedMemorySpec,
  type WasiUciProfile,
} from './uciWasiHost';

export type WasiExecutionMode = 'sab' | 'jspi' | 'degraded';

export interface WasiWorkerInitMessage {
  __minotaurWasiInit: true;
  wasmUrl: string;
}

export interface WasiWorkerLoadedMessage {
  __minotaurWasiLoaded: true;
  mode: WasiExecutionMode;
  byteLength: number;
}

export interface WasiWorkerErrorMessage {
  __minotaurWasiError: true;
  error: string;
}

const ENGINE_THREAD_NAME = 'minotaur-wasi-engine';
const SPAWNED_THREAD_NAME = 'minotaur-wasi-thread';

interface NestedStartPayload {
  module: WebAssembly.Module;
  memory?: WebAssembly.Memory;
  ring: SharedArrayBuffer;
  args: string[];
  ids: SharedArrayBuffer;
  originMs: number;
  tid?: number;
  arg?: number;
}

type NestedNote = string | { spawn: number; arg: number } | { exit: number } | { done: true };

interface WorkerScopeLike {
  name: string;
  location: Location;
  crossOriginIsolated: boolean;
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage(message: unknown): void;
  close(): void;
}

const scope = globalThis as unknown as WorkerScopeLike;

function isInitMessage(data: unknown): data is WasiWorkerInitMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    '__minotaurWasiInit' in data &&
    (data as Record<string, unknown>).__minotaurWasiInit === true &&
    typeof (data as Record<string, unknown>).wasmUrl === 'string'
  );
}

function extractModuleName(wasmUrl: string): string {
  try {
    const parsed = new URL(wasmUrl);
    const segment = parsed.pathname.slice(parsed.pathname.lastIndexOf('/') + 1);
    return segment || 'engine.wasm';
  } catch {
    return 'engine.wasm';
  }
}

function formatError(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function fetchAndCompileWasi(
  wasmUrl: string,
  canSpawn: boolean,
): Promise<{
  module: WebAssembly.Module;
  moduleName: string;
  byteLength: number;
  profile: WasiUciProfile;
  sharedMemorySpec: WasiSharedMemorySpec | undefined;
}> {
  const buffer = await fetchCachedArrayBuffer(wasmUrl);
  const bytes = new Uint8Array(buffer);
  const moduleName = extractModuleName(wasmUrl);

  const declaration = parseUciWasiDeclaration(bytes);
  const refusal = checkUciWasiRefusal(declaration, canSpawn);
  if (refusal) {
    throw new Error(`${moduleName}: ${refusal}`);
  }
  if (!WebAssembly.validate(bytes)) {
    throw new Error(`${moduleName} is not a valid WebAssembly module for this browser`);
  }

  const sharedMemorySpec = parseSharedMemorySpec(bytes);
  const module = await WebAssembly.compile(bytes);
  return {
    module,
    moduleName,
    byteLength: bytes.byteLength,
    profile: declaration.profile,
    sharedMemorySpec,
  };
}

function createLineFeeder(
  pushBytes: (bytes: Uint8Array) => void,
  onQuit?: () => void,
): {
  enqueue: (line: string) => void;
  activate: (profile: WasiUciProfile) => void;
} {
  const encoder = new TextEncoder();
  let early: string[] | undefined = [];
  let deaf = false;

  const forward = (line: string) => {
    const filtered = deaf ? filterUnheardUciLine(line, DEAF_UCI_REFUSAL) : null;
    if (filtered !== null) {
      for (const reply of filtered) scope.postMessage(reply);
      return;
    }
    pushBytes(encoder.encode(`${line}\n`));
    if (line.trim() === 'quit') {
      onQuit?.();
    }
  };

  return {
    enqueue(line: string) {
      if (early) early.push(line);
      else forward(line);
    },
    activate(profile: WasiUciProfile) {
      deaf = profile === 'deaf';
      const queued = early ?? [];
      early = undefined;
      for (const line of queued) forward(line);
    },
  };
}

function runNestedThreadWorker(): void {
  scope.onmessage = (event: MessageEvent<unknown>) => {
    const payload = event.data as NestedStartPayload;
    const notify = (note: NestedNote) => scope.postMessage(note);
    const writer = createWasiLineWriter(
      (line) => notify(line),
      (errText) => console.error('[minotaur-wasi]', errText),
    );
    let exitCode: number | undefined = 1;
    try {
      if (!payload.memory) {
        exitCode = runWasiModule(
          payload.module,
          new RingInput(payload.ring),
          payload.args,
          writer,
          undefined,
          payload.originMs,
        );
      } else {
        const ids = new Int32Array(payload.ids);
        const spawn = (arg: number): number => {
          const tid = nextWasiThreadId(ids);
          if (!tid) return NO_SPAWN(arg);
          notify({ spawn: tid, arg });
          return tid;
        };
        const thread =
          payload.tid === undefined ? undefined : { tid: payload.tid, arg: payload.arg! };
        exitCode = runWasiThread(
          payload.module,
          new RingInput(payload.ring),
          payload.args,
          writer,
          { memory: payload.memory, spawn },
          payload.originMs,
          thread,
        );
      }
    } catch (err) {
      notify(`info string error: ${formatError(err)}`);
    }

    if (exitCode !== undefined) {
      notify({ exit: exitCode });
    } else {
      notify({ done: true });
      scope.close();
    }
  };
}

async function startSabMode(wasmUrl: string, pendingLines: string[]): Promise<void> {
  const ring = new RingInput();
  const workers = new Set<Worker>();
  let ended = false;

  const shutdown = () => {
    if (ended) return;
    ended = true;
    ring.close();
    for (const w of workers) w.terminate();
    workers.clear();
    scope.close();
  };

  const feeder = createLineFeeder(
    (bytes) => ring.push(bytes),
    () => ring.close(),
  );
  for (const line of pendingLines) feeder.enqueue(line);
  scope.onmessage = (event: MessageEvent<unknown>) => {
    if (typeof event.data === 'string') {
      feeder.enqueue(event.data);
    }
  };

  const { module, moduleName, byteLength, profile, sharedMemorySpec } = await fetchAndCompileWasi(
    wasmUrl,
    true,
  );
  const memory = sharedMemorySpec
    ? new WebAssembly.Memory({
        initial: sharedMemorySpec.initial,
        maximum: sharedMemorySpec.maximum,
        shared: true,
      })
    : undefined;

  const basePayload: NestedStartPayload = {
    module,
    memory,
    ring: ring.buffer,
    args: [moduleName],
    ids: new SharedArrayBuffer(4),
    originMs: performance.timeOrigin + performance.now(),
  };

  const workerScriptUrl = scope.location.href;
  const spawnNested = (name: string, payload: NestedStartPayload) => {
    const nested = new Worker(workerScriptUrl, { type: 'module', name });
    workers.add(nested);
    nested.onmessage = (event: MessageEvent<NestedNote>) => {
      const note = event.data;
      if (typeof note === 'string') {
        scope.postMessage(note);
      } else if ('done' in note) {
        workers.delete(nested);
      } else if ('exit' in note) {
        shutdown();
      } else {
        spawnNested(SPAWNED_THREAD_NAME, { ...basePayload, tid: note.spawn, arg: note.arg });
      }
    };
    nested.onerror = (err) => {
      scope.postMessage(`info string error: ${err.message}`);
      shutdown();
    };
    nested.postMessage(payload);
  };

  feeder.activate(profile);
  spawnNested(ENGINE_THREAD_NAME, basePayload);
  scope.postMessage({
    __minotaurWasiLoaded: true,
    mode: 'sab',
    byteLength,
  } satisfies WasiWorkerLoadedMessage);
}

async function startJspiMode(wasmUrl: string, pendingLines: string[]): Promise<void> {
  const queue = new QueueInput();
  const feeder = createLineFeeder(
    (bytes) => queue.push(bytes),
    () => queue.close(),
  );
  for (const line of pendingLines) feeder.enqueue(line);
  scope.onmessage = (event: MessageEvent<unknown>) => {
    if (typeof event.data === 'string') {
      feeder.enqueue(event.data);
    }
  };

  const { module, moduleName, byteLength, profile, sharedMemorySpec } = await fetchAndCompileWasi(
    wasmUrl,
    false,
  );
  const threads = createUnthreadedRuntime(sharedMemorySpec);
  const writer = createWasiLineWriter(
    (line) => scope.postMessage(line),
    (errText) => console.error('[minotaur-wasi]', errText),
  );

  feeder.activate(profile);
  scope.postMessage({
    __minotaurWasiLoaded: true,
    mode: 'jspi',
    byteLength,
  } satisfies WasiWorkerLoadedMessage);

  void runWasiSuspending(module, queue, [moduleName], writer, threads)
    .catch((err) => {
      const message = formatError(err);
      scope.postMessage({
        __minotaurWasiError: true,
        error: message,
      } satisfies WasiWorkerErrorMessage);
      scope.postMessage(`info string error: ${message}`);
    })
    .finally(() => {
      scope.close();
    });
}

async function startDegradedMode(wasmUrl: string, pendingLines: string[]): Promise<void> {
  const encoder = new TextEncoder();
  const options: string[] = [];
  let positionLine = '';
  let compiledModule: WebAssembly.Module | undefined;
  let compiledName = 'engine.wasm';
  let compiledMemSpec: WasiSharedMemorySpec | undefined;
  const queued = [...pendingLines];

  const runOneShot = (command: string) => {
    const isInitialUci = command.trim() === 'uci';
    const script =
      [...(isInitialUci ? [] : ['uci', ...options, positionLine]), command]
        .filter((line) => line !== '')
        .join('\n') + '\n';
    try {
      const writer = createWasiLineWriter(
        (line) => scope.postMessage(line),
        (errText) => console.error('[minotaur-wasi]', errText),
        !isInitialUci,
      );
      runWasiModule(
        compiledModule!,
        new ScriptInput(encoder.encode(script)),
        [compiledName],
        writer,
        createUnthreadedRuntime(compiledMemSpec),
      );
    } catch (err) {
      scope.postMessage(`info string error: ${formatError(err)}`);
    }
  };

  const handleLine = (line: string) => {
    const words = line.trim().split(/\s+/);
    const cmd = words[0] ?? '';
    if (cmd === 'isready') {
      scope.postMessage('readyok');
    } else if (cmd === 'setoption' || cmd === 'debug') {
      options.push(line);
    } else if (cmd === 'position') {
      positionLine = line;
    } else if (cmd === 'ucinewgame' || cmd === '') {
      return;
    } else if (cmd === 'quit') {
      scope.close();
    } else {
      const filtered = filterUnheardUciLine(
        line,
        'requires cross-origin isolation (COOP/COEP) or browser WebAssembly JSPI',
      );
      if (filtered !== null) {
        for (const reply of filtered) scope.postMessage(reply);
      } else {
        runOneShot(line);
      }
    }
  };

  scope.onmessage = (event: MessageEvent<unknown>) => {
    if (typeof event.data !== 'string') return;
    if (compiledModule) handleLine(event.data);
    else queued.push(event.data);
  };

  const { module, moduleName, byteLength, sharedMemorySpec } = await fetchAndCompileWasi(
    wasmUrl,
    false,
  );
  compiledModule = module;
  compiledName = moduleName;
  compiledMemSpec = sharedMemorySpec;

  scope.postMessage({
    __minotaurWasiLoaded: true,
    mode: 'degraded',
    byteLength,
  } satisfies WasiWorkerLoadedMessage);

  for (const line of queued.splice(0)) {
    handleLine(line);
  }
}

if (scope.name === ENGINE_THREAD_NAME || scope.name === SPAWNED_THREAD_NAME) {
  runNestedThreadWorker();
} else {
  const preInitLines: string[] = [];
  let initialized = false;

  scope.onmessage = (event: MessageEvent<unknown>) => {
    if (!initialized && isInitMessage(event.data)) {
      initialized = true;
      const { wasmUrl } = event.data;
      const runner = scope.crossOriginIsolated
        ? startSabMode
        : canSuspendWasi()
          ? startJspiMode
          : startDegradedMode;
      void runner(wasmUrl, preInitLines).catch((err) => {
        scope.postMessage({
          __minotaurWasiError: true,
          error: formatError(err),
        } satisfies WasiWorkerErrorMessage);
        scope.close();
      });
      return;
    }
    if (typeof event.data === 'string') {
      preInitLines.push(event.data);
    }
  };
}
