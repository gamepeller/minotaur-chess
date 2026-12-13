// SPDX-License-Identifier: MIT
// Platform-neutral UCI-over-WASI preview-1 host runtime.
// Protocol & reference design adapted from ratchet-chess/uci-over-wasi
// (Copyright (c) 2026 the uci-over-wasi contributors, MIT License).

export type WasiUciProfile = 'polls' | 'deaf';

export type WasiUciFeature = 'threads' | 'relaxed-simd' | 'exception-handling';

export interface WasiUciDeclaration {
  profile: WasiUciProfile;
  requires: WasiUciFeature[];
}

export interface WasiSharedMemorySpec {
  initial: number;
  maximum: number;
}

export interface WasiThreadsRuntime {
  memory: WebAssembly.Memory;
  spawn: (arg: number) => number;
}

export interface WasiInput {
  available(): number;
  closed(): boolean;
  wait(ms: number): void;
  read(out: Uint8Array, at: number, max: number): number;
}

export type WasiWriteCallback = (fd: number, bytes: Uint8Array) => void;

const KNOWN_FEATURES: readonly WasiUciFeature[] = ['threads', 'relaxed-simd', 'exception-handling'];
const DECLARATION_SECTION = 'uci_over_wasi';
const WASM_HEADER = [0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00];
const MEMORY_MODULE = 'env';
const MEMORY_NAME = 'memory';

// Minimal valid WebAssembly probes for feature detection via WebAssembly.validate().
const PROBE_RELAXED_SIMD = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15,
  65, 2, 253, 15, 253, 128, 2, 11,
]);
const PROBE_EH_LEGACY = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 8, 1, 6, 0, 6, 64, 25, 11, 11,
]);
const PROBE_EH_EXNREF = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0, 10, 8, 1, 6, 0, 31, 64, 0, 11, 11,
]);

// Bounded `go` keywords that terminate a search without requiring `stop`.
const BOUNDED_GO_TOKENS = ['wtime', 'btime', 'movetime', 'depth', 'nodes', 'mate', 'perft'];

export const DEAF_UCI_REFUSAL = 'needs an engine that reads its input during a search';

const RING_WRITTEN = 0;
const RING_READ = 1;
const RING_CLOSED = 2;
const RING_SIGNAL = 3;
const RING_HEADER_BYTES = 16;
const RING_DATA_BYTES = 65_536;

const ESUCCESS = 0;
const EBADF = 8;
const EINVAL = 28;
const ENOSYS = 52;
const ESPIPE = 70;
const CHARACTER_DEVICE = 2;
const PREVIEW1_MODULE = 'wasi_snapshot_preview1';
const EVENT_CLOCK = 0;
const EVENT_FD_READ = 1;
const HANGUP = 1;
const JSPI_TURN_MS = 5;

export const NO_SPAWN = (_arg: number): number => -6;

export class WasiExit extends Error {
  readonly code: number;

  constructor(code: number) {
    super(`WASI proc_exit(${code})`);
    this.name = 'WasiExit';
    this.code = code;
  }
}

function readLebU32(wasm: Uint8Array, offset: number, limit = wasm.length): [number, number] {
  let value = 0;
  let at = offset;
  for (let shift = 0; shift <= 56; shift += 7) {
    if (at >= limit) {
      throw new Error('Unexpected end of WebAssembly module');
    }
    const b = wasm[at++]!;
    value += (b & 0x7f) * 2 ** shift;
    if (b < 0x80) {
      return [value, at];
    }
  }
  throw new Error('Invalid LEB128 encoding in WebAssembly module');
}

function* iterateWasmSections(
  wasm: Uint8Array,
): Generator<{ id: number; body: number; end: number }> {
  if (wasm.length < WASM_HEADER.length || WASM_HEADER.some((b, i) => wasm[i] !== b)) {
    throw new Error('Not a valid WebAssembly module');
  }
  for (let at = WASM_HEADER.length; at < wasm.length; ) {
    const id = wasm[at]!;
    const [size, body] = readLebU32(wasm, at + 1);
    const end = body + size;
    if (end > wasm.length) {
      throw new Error('Truncated section in WebAssembly module');
    }
    yield { id, body, end };
    at = end;
  }
}

/**
 * Reads the optional `uci_over_wasi` custom section (`profile=...`, `requires=...`).
 * Defaults to `{ profile: 'polls', requires: [] }` when absent.
 */
export function parseUciWasiDeclaration(wasm: Uint8Array): WasiUciDeclaration {
  const declaration: WasiUciDeclaration = { profile: 'polls', requires: [] };
  const decoder = new TextDecoder();
  for (const { id, body, end } of iterateWasmSections(wasm)) {
    if (id !== 0) continue;
    const [nameLen, nameStart] = readLebU32(wasm, body, end);
    if (nameStart + nameLen > end) {
      throw new Error('Truncated custom section in WebAssembly module');
    }
    if (decoder.decode(wasm.subarray(nameStart, nameStart + nameLen)) !== DECLARATION_SECTION) {
      continue;
    }
    const payload = decoder.decode(wasm.subarray(nameStart + nameLen, end));
    for (const rawLine of payload.split('\n')) {
      const eq = rawLine.indexOf('=');
      if (eq < 0) continue;
      const key = rawLine.slice(0, eq).trim();
      const value = rawLine.slice(eq + 1).trim();
      if (key === 'profile') {
        if (value !== 'polls' && value !== 'deaf') {
          throw new Error(`Unsupported uci_over_wasi profile: ${value}`);
        }
        declaration.profile = value;
      } else if (key === 'requires') {
        for (const token of value.split(/\s+/).filter(Boolean)) {
          if (!KNOWN_FEATURES.includes(token as WasiUciFeature)) {
            throw new Error(`Unsupported uci_over_wasi feature: ${token}`);
          }
          const feature = token as WasiUciFeature;
          if (!declaration.requires.includes(feature)) {
            declaration.requires.push(feature);
          }
        }
      }
    }
  }
  return declaration;
}

/** Returns a human-readable refusal reason if this runtime lacks a required feature. */
export function checkUciWasiRefusal(
  declaration: WasiUciDeclaration,
  canSpawn: boolean,
): string | undefined {
  for (const feature of declaration.requires) {
    if (feature === 'threads') {
      if (!canSpawn) {
        return 'Module requires WASI threads (needs cross-origin isolation COOP/COEP)';
      }
    } else if (feature === 'relaxed-simd') {
      if (!WebAssembly.validate(PROBE_RELAXED_SIMD)) {
        return 'Module requires WebAssembly relaxed-simd, which this runtime does not support';
      }
    } else if (feature === 'exception-handling') {
      if (!WebAssembly.validate(PROBE_EH_LEGACY) && !WebAssembly.validate(PROBE_EH_EXNREF)) {
        return 'Module requires WebAssembly exception-handling, which this runtime does not support';
      }
    }
  }
  return undefined;
}

/**
 * Reads shared memory import limits (`env.memory`) from a wasi-threads module,
 * or returns undefined for standard single-memory WASI modules.
 */
export function parseSharedMemorySpec(wasm: Uint8Array): WasiSharedMemorySpec | undefined {
  const decoder = new TextDecoder();
  for (const { id, body, end } of iterateWasmSections(wasm)) {
    if (id !== 2) continue;
    let [count, p] = readLebU32(wasm, body, end);
    const readByte = () => {
      if (p >= end) throw new Error('Truncated import section in WebAssembly module');
      return wasm[p++]!;
    };
    const skipValType = () => {
      const t = readByte();
      if (t === 0x63 || t === 0x64) {
        [, p] = readLebU32(wasm, p, end);
      }
    };
    for (; count > 0; count -= 1) {
      const [mLen, mStart] = readLebU32(wasm, p, end);
      if (mStart + mLen > end) throw new Error('Truncated import section in WebAssembly module');
      const [nLen, nStart] = readLebU32(wasm, mStart + mLen, end);
      if (nStart + nLen > end) throw new Error('Truncated import section in WebAssembly module');
      const mod = decoder.decode(wasm.subarray(mStart, mStart + mLen));
      const name = decoder.decode(wasm.subarray(nStart, nStart + nLen));
      p = nStart + nLen;
      const kind = readByte();
      if (kind === 0) {
        [, p] = readLebU32(wasm, p, end);
      } else if (kind === 1 || kind === 2) {
        if (kind === 1) skipValType();
        const flags = readByte();
        let initial: number;
        let maximum: number | undefined;
        [initial, p] = readLebU32(wasm, p, end);
        if (flags & 1) {
          [maximum, p] = readLebU32(wasm, p, end);
        }
        if (kind === 2) {
          if (
            mod !== MEMORY_MODULE ||
            name !== MEMORY_NAME ||
            !(flags & 2) ||
            maximum === undefined
          ) {
            throw new Error(
              `Unsupported imported memory ${mod}.${name}; only shared ${MEMORY_MODULE}.${MEMORY_NAME} with maximum is supported`,
            );
          }
          return { initial, maximum };
        }
      } else if (kind === 3) {
        skipValType();
        readByte();
      } else if (kind === 4) {
        readByte();
        [, p] = readLebU32(wasm, p, end);
      } else {
        throw new Error(`Unknown WebAssembly import kind: ${kind}`);
      }
    }
    return undefined;
  }
  return undefined;
}

export function createUnthreadedRuntime(
  spec: WasiSharedMemorySpec | undefined,
): WasiThreadsRuntime | undefined {
  if (!spec) return undefined;
  return {
    memory: new WebAssembly.Memory({
      initial: spec.initial,
      maximum: spec.maximum,
      shared: true,
    }),
    spawn: NO_SPAWN,
  };
}

export function isUnboundedGoWords(words: string[]): boolean {
  return (
    words.includes('infinite') ||
    words.includes('ponder') ||
    !BOUNDED_GO_TOKENS.some((token) => words.includes(token))
  );
}

/**
 * Filters UCI commands that a deaf or non-interruptible engine cannot act upon.
 * Returns `null` when the line should be forwarded to the module.
 */
export function filterUnheardUciLine(line: string, why: string): string[] | null {
  const words = line.trim().split(/\s+/);
  if (words[0] === 'stop' || words[0] === 'ponderhit') return [];
  if (words[0] === 'go' && isUnboundedGoWords(words)) {
    const label = words.includes('ponder')
      ? 'go ponder'
      : words.includes('infinite')
        ? 'go infinite'
        : 'an unbounded go';
    return [`info string error: ${label} ${why}`, 'bestmove 0000'];
  }
  return null;
}

/** Fixed in-memory stdin buffer that signals EOF immediately after its bytes are read. */
export class ScriptInput implements WasiInput {
  private readonly bytes: Uint8Array;
  private at = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
  }

  available(): number {
    return this.bytes.length - this.at;
  }

  closed(): boolean {
    return true;
  }

  wait(_ms: number): void {}

  read(out: Uint8Array, at: number, max: number): number {
    const n = Math.min(max, this.available());
    out.set(this.bytes.subarray(this.at, this.at + n), at);
    this.at += n;
    return n;
  }
}

/** Single-thread async stdin queue driven by the Worker event loop (JSPI mode). */
export class QueueInput implements WasiInput {
  private chunks: Uint8Array[] = [];
  private size = 0;
  private ended = false;
  private waiters: Array<() => void> = [];

  push(bytes: Uint8Array): void {
    this.chunks.push(bytes);
    this.size += bytes.length;
    for (const wake of this.waiters.splice(0)) wake();
  }

  close(): void {
    this.ended = true;
    for (const wake of this.waiters.splice(0)) wake();
  }

  available(): number {
    return this.size;
  }

  closed(): boolean {
    return this.ended;
  }

  wait(_ms: number): void {}

  read(out: Uint8Array, at: number, max: number): number {
    let n = 0;
    while (n < max && this.chunks.length > 0) {
      const head = this.chunks[0]!;
      const take = Math.min(max - n, head.length);
      out.set(head.subarray(0, take), at + n);
      n += take;
      if (take === head.length) {
        this.chunks.shift();
      } else {
        this.chunks[0] = head.subarray(take);
      }
    }
    this.size -= n;
    return n;
  }

  arrival(): Promise<void> {
    return this.waitFor(Infinity);
  }

  waitFor(ms: number): Promise<void> {
    if (this.size > 0 || this.ended) return Promise.resolve();
    return new Promise<void>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const done = () => {
        if (timer !== undefined) clearTimeout(timer);
        const idx = this.waiters.indexOf(done);
        if (idx >= 0) this.waiters.splice(idx, 1);
        resolve();
      };
      this.waiters.push(done);
      if (ms !== Infinity) {
        timer = setTimeout(done, ms);
      }
    });
  }
}

/** Single-producer, single-consumer byte ring backed by SharedArrayBuffer (COOP/COEP mode). */
export class RingInput implements WasiInput {
  readonly buffer: SharedArrayBuffer;
  private readonly head: Int32Array;
  private readonly data: Uint8Array;

  constructor(buffer?: SharedArrayBuffer) {
    this.buffer = buffer ?? new SharedArrayBuffer(RING_HEADER_BYTES + RING_DATA_BYTES);
    this.head = new Int32Array(this.buffer, 0, 4);
    this.data = new Uint8Array(this.buffer, RING_HEADER_BYTES, RING_DATA_BYTES);
  }

  push(bytes: Uint8Array): void {
    const w = Atomics.load(this.head, RING_WRITTEN);
    const used = (w - Atomics.load(this.head, RING_READ)) | 0;
    if (used + bytes.length > RING_DATA_BYTES) {
      throw new Error('WASI UCI input ring buffer overflow');
    }
    for (let i = 0; i < bytes.length; i += 1) {
      this.data[(w + i) & (RING_DATA_BYTES - 1)] = bytes[i]!;
    }
    Atomics.store(this.head, RING_WRITTEN, (w + bytes.length) | 0);
    Atomics.add(this.head, RING_SIGNAL, 1);
    Atomics.notify(this.head, RING_SIGNAL);
  }

  close(): void {
    Atomics.store(this.head, RING_CLOSED, 1);
    Atomics.add(this.head, RING_SIGNAL, 1);
    Atomics.notify(this.head, RING_SIGNAL);
  }

  available(): number {
    return (Atomics.load(this.head, RING_WRITTEN) - Atomics.load(this.head, RING_READ)) | 0;
  }

  closed(): boolean {
    return Atomics.load(this.head, RING_CLOSED) !== 0;
  }

  wait(ms: number): void {
    const seq = Atomics.load(this.head, RING_SIGNAL);
    if (this.available() > 0 || this.closed()) return;
    Atomics.wait(this.head, RING_SIGNAL, seq, ms);
  }

  read(out: Uint8Array, at: number, max: number): number {
    const r = Atomics.load(this.head, RING_READ);
    const n = Math.min(max, this.available());
    for (let i = 0; i < n; i += 1) {
      out[at + i] = this.data[(r + i) & (RING_DATA_BYTES - 1)]!;
    }
    Atomics.store(this.head, RING_READ, (r + n) | 0);
    return n;
  }
}

interface JspiApi {
  Suspending?: new (fn: (...args: number[]) => number | Promise<number>) => WebAssembly.ImportValue;
  promising?: (fn: unknown) => (...args: unknown[]) => Promise<unknown>;
}

function getJspiApi(): JspiApi {
  return WebAssembly as unknown as JspiApi;
}

/** True when the runtime supports WebAssembly JavaScript Promise Integration (JSPI). */
export function canSuspendWasi(): boolean {
  const jspi = getJspiApi();
  return typeof jspi.Suspending === 'function' && typeof jspi.promising === 'function';
}

export function createWasiLineWriter(
  onStdoutLine: (line: string) => void,
  onStderr?: (chunk: string) => void,
  dropUntilUciOk = false,
): WasiWriteCallback {
  const outDecoder = new TextDecoder();
  const errDecoder = new TextDecoder();
  let partial = '';
  let dropping = dropUntilUciOk;

  return (fd, chunk) => {
    if (fd === 2) {
      onStderr?.(errDecoder.decode(chunk, { stream: true }));
      return;
    }
    partial += outDecoder.decode(chunk, { stream: true });
    for (let nl = partial.indexOf('\n'); nl >= 0; nl = partial.indexOf('\n')) {
      const line = partial.slice(0, nl).replace(/\r$/, '');
      partial = partial.slice(nl + 1);
      if (!dropping) {
        onStdoutLine(line);
      } else if (line.trim() === 'uciok') {
        dropping = false;
      }
    }
  };
}

export function createWasiImports(
  input: WasiInput,
  args: string[],
  write: WasiWriteCallback,
  suspendQueue?: QueueInput,
  originMs?: number,
) {
  let memory: WebAssembly.Memory | undefined;
  let view = new DataView(new ArrayBuffer(0));
  let bytes = new Uint8Array(0);

  const syncMemory = () => {
    if (view.buffer !== memory!.buffer) {
      view = new DataView(memory!.buffer);
      bytes = new Uint8Array(memory!.buffer);
    }
  };

  const encoder = new TextEncoder();
  const encodedArgs = args.map((arg) => encoder.encode(`${arg}\0`));

  const setU64 = (at: number, value: number) => {
    view.setUint32(at, value % 0x100000000, true);
    view.setUint32(at + 4, Math.floor(value / 0x100000000), true);
  };
  const getU64 = (at: number) =>
    view.getUint32(at, true) + view.getUint32(at + 4, true) * 0x100000000;

  const t0 = originMs ?? performance.timeOrigin + performance.now();

  interface PollRequest {
    readSub: number;
    clockSub: number;
    timeoutMs: number;
  }

  const readSubscriptions = (subs: number, count: number): PollRequest | undefined => {
    if (count === 0) return undefined;
    syncMemory();
    const asked: PollRequest = { readSub: -1, clockSub: -1, timeoutMs: Infinity };
    for (let i = 0; i < count; i += 1) {
      const s = subs + 48 * i;
      const tag = view.getUint8(s + 8);
      if (tag === EVENT_FD_READ && view.getUint32(s + 16, true) === 0) {
        asked.readSub = i;
      } else if (tag === EVENT_CLOCK) {
        const flags = view.getUint16(s + 40, true);
        if ((flags & ~1) !== 0) return undefined;
        let ms: number;
        if (flags & 1) {
          const clockId = view.getUint32(s + 16, true);
          if (clockId > 3) return undefined;
          const nowNs =
            clockId === 0
              ? BigInt(Date.now()) * 1_000_000n
              : BigInt(
                  Math.round(Math.max(0, performance.timeOrigin + performance.now() - t0) * 1e6),
                );
          const targetNs = view.getBigUint64(s + 24, true);
          ms = targetNs > nowNs ? Number(targetNs - nowNs) / 1e6 : 0;
        } else {
          ms = getU64(s + 24) / 1e6;
        }
        if (ms < asked.timeoutMs) {
          asked.timeoutMs = ms;
          asked.clockSub = i;
        }
      } else {
        return undefined;
      }
    }
    return asked;
  };

  let sleepCell: Int32Array | undefined;
  const blockingSleep = (ms: number) => {
    if (!sleepCell && typeof SharedArrayBuffer !== 'undefined') {
      sleepCell = new Int32Array(new SharedArrayBuffer(4));
    }
    if (sleepCell) {
      Atomics.wait(sleepCell, 0, 0, ms);
    }
  };

  const isStdinReady = (asked: PollRequest) =>
    asked.readSub >= 0 && (input.available() > 0 || input.closed());

  const writePollEvent = (
    asked: PollRequest,
    subs: number,
    events: number,
    nevents: number,
  ): number => {
    syncMemory();
    const hit = isStdinReady(asked) ? asked.readSub : asked.clockSub;
    if (hit < 0) {
      view.setUint32(nevents, 0, true);
      return ESUCCESS;
    }
    bytes.fill(0, events, events + 32);
    const sub = subs + 48 * hit;
    view.setUint32(events, view.getUint32(sub, true), true);
    view.setUint32(events + 4, view.getUint32(sub + 4, true), true);
    view.setUint8(events + 10, hit === asked.readSub ? EVENT_FD_READ : EVENT_CLOCK);
    if (hit === asked.readSub) {
      setU64(events + 16, input.available());
      view.setUint16(events + 24, input.closed() ? HANGUP : 0, true);
    }
    view.setUint32(nevents, 1, true);
    return ESUCCESS;
  };

  const coreCalls: Record<string, WebAssembly.ImportValue> = {
    args_sizes_get(argc: number, size: number): number {
      syncMemory();
      view.setUint32(argc, encodedArgs.length, true);
      view.setUint32(
        size,
        encodedArgs.reduce((sum, item) => sum + item.length, 0),
        true,
      );
      return ESUCCESS;
    },
    args_get(argv: number, buf: number): number {
      syncMemory();
      let at = buf;
      encodedArgs.forEach((arg, index) => {
        view.setUint32(argv + 4 * index, at, true);
        bytes.set(arg, at);
        at += arg.length;
      });
      return ESUCCESS;
    },
    clock_time_get(id: number, _precision: bigint, out: number): number {
      syncMemory();
      if (id === 0) {
        view.setBigUint64(out, BigInt(Date.now()) * 1_000_000n, true);
        return ESUCCESS;
      }
      const ms = Math.max(0, performance.timeOrigin + performance.now() - t0);
      setU64(out, Math.round(ms * 1e6));
      return ESUCCESS;
    },
    fd_read(fd: number, iovs: number, iovsLen: number, nread: number): number {
      if (fd !== 0) return EBADF;
      while (input.available() === 0 && !input.closed()) {
        input.wait(Infinity);
      }
      syncMemory();
      let total = 0;
      for (let i = 0; i < iovsLen; i += 1) {
        const ptr = view.getUint32(iovs + 8 * i, true);
        const len = view.getUint32(iovs + 8 * i + 4, true);
        const got = input.read(bytes, ptr, len);
        total += got;
        if (got < len) break;
      }
      view.setUint32(nread, total, true);
      return ESUCCESS;
    },
    fd_write(fd: number, iovs: number, iovsLen: number, nwritten: number): number {
      if (fd !== 1 && fd !== 2) return EBADF;
      syncMemory();
      let total = 0;
      for (let i = 0; i < iovsLen; i += 1) {
        const ptr = view.getUint32(iovs + 8 * i, true);
        const len = view.getUint32(iovs + 8 * i + 4, true);
        write(fd, bytes.slice(ptr, ptr + len));
        total += len;
      }
      view.setUint32(nwritten, total, true);
      return ESUCCESS;
    },
    poll_oneoff(subs: number, events: number, count: number, nevents: number): number {
      const asked = readSubscriptions(subs, count);
      if (!asked) return EINVAL;
      if (!isStdinReady(asked) && asked.timeoutMs > 0) {
        const deadline = performance.now() + asked.timeoutMs;
        for (
          let left = asked.timeoutMs;
          !isStdinReady(asked) && left > 0;
          left = deadline - performance.now()
        ) {
          if (asked.readSub >= 0) input.wait(left);
          else blockingSleep(left);
        }
      }
      return writePollEvent(asked, subs, events, nevents);
    },
    proc_exit(code: number): never {
      throw new WasiExit(code);
    },
  };

  let closeSuspend: (() => void) | undefined;

  const buildSuspendingCalls = (queue: QueueInput): Record<string, WebAssembly.ImportValue> => {
    const jspi = getJspiApi();
    const Suspending = jspi.Suspending!;
    const setImmediateFn = (globalThis as unknown as { setImmediate?: (cb: () => void) => unknown })
      .setImmediate;

    let yieldTurn: () => Promise<void>;
    if (typeof setImmediateFn === 'function') {
      yieldTurn = () => new Promise<void>((resolve) => setImmediateFn(resolve));
    } else {
      const channel = new MessageChannel();
      let resume: (() => void) | undefined;
      channel.port1.onmessage = () => {
        const r = resume;
        resume = undefined;
        r?.();
      };
      closeSuspend = () => {
        channel.port1.onmessage = null;
        channel.port1.close();
        channel.port2.close();
      };
      yieldTurn = () =>
        new Promise<void>((resolve) => {
          resume = resolve;
          channel.port2.postMessage(0);
        });
    }

    let lastTurn = performance.now();
    const syncRead = coreCalls.fd_read as (
      fd: number,
      iovs: number,
      iovsLen: number,
      nread: number,
    ) => number;

    return {
      fd_read: new Suspending(async (fd: number, iovs: number, iovsLen: number, nread: number) => {
        if (fd === 0) {
          while (queue.available() === 0 && !queue.closed()) {
            await queue.arrival();
          }
          lastTurn = performance.now();
        }
        return syncRead(fd, iovs, iovsLen, nread);
      }),
      poll_oneoff: new Suspending(
        async (subs: number, events: number, count: number, nevents: number) => {
          const asked = readSubscriptions(subs, count);
          if (!asked) return EINVAL;
          if (!isStdinReady(asked)) {
            if (asked.timeoutMs === 0) {
              if (performance.now() - lastTurn >= JSPI_TURN_MS) {
                await yieldTurn();
                lastTurn = performance.now();
              }
            } else if (asked.timeoutMs < 1) {
              for (const end = performance.now() + asked.timeoutMs; performance.now() < end; );
            } else if (asked.readSub >= 0) {
              await queue.waitFor(asked.timeoutMs);
              lastTurn = performance.now();
            } else {
              await new Promise<void>((resolve) => setTimeout(resolve, asked.timeoutMs));
              lastTurn = performance.now();
            }
          }
          return writePollEvent(asked, subs, events, nevents);
        },
      ),
    };
  };

  let rngSeed = 0x9e3779b9;
  const floorStubs: Record<string, WebAssembly.ImportValue> = {
    fd_fdstat_get(fd: number, out: number): number {
      if (fd < 0 || fd > 2) return EBADF;
      syncMemory();
      bytes.fill(0, out, out + 8);
      bytes[out] = CHARACTER_DEVICE;
      bytes.fill(0xff, out + 8, out + 24);
      return ESUCCESS;
    },
    fd_prestat_get: () => EBADF,
    fd_seek: () => ESPIPE,
    environ_sizes_get(count: number, size: number): number {
      syncMemory();
      view.setUint32(count, 0, true);
      view.setUint32(size, 0, true);
      return ESUCCESS;
    },
    environ_get: () => ESUCCESS,
    sched_yield: () => ESUCCESS,
    random_get(buf: number, len: number): number {
      syncMemory();
      for (let i = 0; i < len; i += 1) {
        rngSeed ^= rngSeed << 13;
        rngSeed ^= rngSeed >>> 17;
        rngSeed ^= rngSeed << 5;
        bytes[buf + i] = rngSeed;
      }
      return ESUCCESS;
    },
  };

  return {
    importsFor(module: WebAssembly.Module, threads?: WasiThreadsRuntime): WebAssembly.Imports {
      const preview1: Record<string, WebAssembly.ImportValue> = {};
      const suspendingCalls = suspendQueue ? buildSuspendingCalls(suspendQueue) : {};
      const result: WebAssembly.Imports = { [PREVIEW1_MODULE]: preview1 };

      for (const imp of WebAssembly.Module.imports(module)) {
        if (
          imp.kind === 'memory' &&
          imp.module === MEMORY_MODULE &&
          imp.name === MEMORY_NAME &&
          threads
        ) {
          result.env = { memory: threads.memory };
        } else if (imp.module === 'wasi' && imp.name === 'thread-spawn' && threads) {
          result.wasi = { 'thread-spawn': threads.spawn };
        } else if (imp.module !== PREVIEW1_MODULE) {
          throw new Error(
            `Module imports unsupported ${imp.module}.${imp.name}; UCI-over-WASI expects ${PREVIEW1_MODULE}`,
          );
        } else {
          preview1[imp.name] =
            suspendingCalls[imp.name] ??
            coreCalls[imp.name] ??
            floorStubs[imp.name] ??
            (() => ENOSYS);
        }
      }
      return result;
    },
    setMemory(mem: WebAssembly.Memory) {
      memory = mem;
    },
    close() {
      closeSuspend?.();
      closeSuspend = undefined;
    },
  };
}

function instantiateWasi(
  module: WebAssembly.Module,
  wasi: ReturnType<typeof createWasiImports>,
  threads?: WasiThreadsRuntime,
): WebAssembly.Instance {
  const instance = new WebAssembly.Instance(module, wasi.importsFor(module, threads));
  wasi.setMemory(threads?.memory ?? (instance.exports.memory as WebAssembly.Memory));
  return instance;
}

function unwrapExitCode(err: unknown): number {
  if (err instanceof WasiExit) return err.code;
  throw err;
}

export function runWasiModule(
  module: WebAssembly.Module,
  input: WasiInput,
  args: string[],
  write: WasiWriteCallback,
  threads?: WasiThreadsRuntime,
  originMs?: number,
): number {
  const wasi = createWasiImports(input, args, write, undefined, originMs);
  const instance = instantiateWasi(module, wasi, threads);
  try {
    (instance.exports._start as () => void)();
    return 0;
  } catch (err) {
    return unwrapExitCode(err);
  } finally {
    wasi.close();
  }
}

export function runWasiThread(
  module: WebAssembly.Module,
  input: WasiInput,
  args: string[],
  write: WasiWriteCallback,
  threads: WasiThreadsRuntime,
  originMs: number,
  thread?: { tid: number; arg: number },
): number | undefined {
  const wasi = createWasiImports(input, args, write, undefined, originMs);
  const instance = instantiateWasi(module, wasi, threads);
  try {
    if (!thread) {
      (instance.exports._start as () => void)();
      return 0;
    }
    (instance.exports.wasi_thread_start as (tid: number, arg: number) => void)(
      thread.tid,
      thread.arg,
    );
    return undefined;
  } catch (err) {
    return unwrapExitCode(err);
  } finally {
    wasi.close();
  }
}

export function nextWasiThreadId(ids: Int32Array): number {
  const tid = Atomics.add(ids, 0, 1) + 1;
  return tid < 1 << 29 ? tid : 0;
}

export async function runWasiSuspending(
  module: WebAssembly.Module,
  input: QueueInput,
  args: string[],
  write: WasiWriteCallback,
  threads?: WasiThreadsRuntime,
): Promise<number> {
  const jspi = getJspiApi();
  if (typeof jspi.promising !== 'function') {
    throw new Error('WebAssembly JSPI (WebAssembly.promising) is unavailable in this runtime');
  }
  const wasi = createWasiImports(input, args, write, input);
  const instance = instantiateWasi(module, wasi, threads);
  try {
    await jspi.promising(instance.exports._start)();
    return 0;
  } catch (err) {
    return unwrapExitCode(err);
  } finally {
    wasi.close();
  }
}
