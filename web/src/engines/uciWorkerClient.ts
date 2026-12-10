// BOUNDARY: Thin generic UCI Web Worker transport (do not add C2/C3 domain logic or engine-specific hacks here).
// If deep-engine features or backend integration are needed, file an issue in issues/ instead.
import { fetchCachedText } from './assetCache';
import type {
  WasiExecutionMode,
  WasiWorkerErrorMessage,
  WasiWorkerInitMessage,
  WasiWorkerLoadedMessage,
} from './uciWasiWorker';

export type UciScoreBound = 'lowerbound' | 'upperbound';

export interface UciSearchInfo {
  depth?: number;
  seldepth?: number;
  multipv?: number;
  scoreCp?: number;
  scoreMate?: number;
  bound?: UciScoreBound;
  wdl?: [number, number, number];
  nodes?: number;
  nps?: number;
  pv: string[];
  raw: string;
}

export interface UciSearchOptions {
  depth?: number;
  movetimeMs?: number;
  multiPv?: number;
  /** Optional ordered UCI move list played from the provided root FEN (preserves repetition history). */
  moves?: string[];
  /** Send `ucinewgame` before searching to clear transposition table & search heuristics (default: true). */
  clearHash?: boolean;
  searchMoves?: string[];
  timeoutMs?: number;
  onInfo?: (info: UciSearchInfo) => void;
}

export interface UciSearchResult {
  bestMove: string | null;
  ponder: string | null;
  lines: UciSearchInfo[];
  aborted?: boolean;
}

export interface UciWorkerLike {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  onerror?: ((event: ErrorEvent) => void) | null;
  postMessage: (message: unknown) => void;
  terminate: () => void;
}

export interface UciWorkerClientOptions {
  /** Optional classic JS worker factory for testing or custom transports. */
  workerFactory?: (url: string) => UciWorkerLike;
  /** Optional standalone UCI-over-WASI worker factory for testing or custom transports. */
  wasiWorkerFactory?: () => UciWorkerLike;
  /** Max time to wait for an in-flight search's `bestmove` after sending `stop` (default: 5000ms). */
  stopDrainTimeoutMs?: number;
}

export function isStandaloneWasiUciUrl(url: string): boolean {
  const clean = url.trim().split(/[?#]/, 1)[0] ?? '';
  return /\.wasm$/i.test(clean);
}

export function resolveAbsoluteAssetUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (typeof globalThis.location === 'undefined') return trimmed;
  try {
    return new URL(trimmed, globalThis.location.href).href;
  } catch {
    return trimmed;
  }
}

function isWasiLoadedMessage(data: unknown): data is WasiWorkerLoadedMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    '__minotaurWasiLoaded' in data &&
    (data as Record<string, unknown>).__minotaurWasiLoaded === true
  );
}

function isWasiErrorMessage(data: unknown): data is WasiWorkerErrorMessage {
  return (
    typeof data === 'object' &&
    data !== null &&
    '__minotaurWasiError' in data &&
    (data as Record<string, unknown>).__minotaurWasiError === true &&
    typeof (data as Record<string, unknown>).error === 'string'
  );
}

export function inferCompanionWasmUrl(jsUrl: string, explicitWasmUrl?: string): string {
  if (explicitWasmUrl && explicitWasmUrl.trim().length > 0) {
    return explicitWasmUrl.trim();
  }
  const clean = jsUrl.trim();
  if (/\.m?js(\?.*)?$/i.test(clean)) {
    return clean.replace(/\.m?js(\?.*)?$/i, '.wasm$1');
  }
  return '';
}

export function buildCrossOriginUciWorkerBootstrap(
  jsUrl: string,
  scriptSource: string,
  explicitWasmUrl?: string,
): string {
  const baseDir = jsUrl.slice(0, jsUrl.lastIndexOf('/') + 1);
  const wasmUrl = inferCompanionWasmUrl(jsUrl, explicitWasmUrl);
  const preamble = [
    `var __minotaurBaseDir = ${JSON.stringify(baseDir)};`,
    `var __minotaurWasmUrl = ${JSON.stringify(wasmUrl)};`,
    'self.Module = Object.assign({}, self.Module || {}, {',
    '  locateFile: function (path) {',
    '    if (typeof path !== "string") return path;',
    '    if (path.endsWith(".wasm") && __minotaurWasmUrl) return __minotaurWasmUrl;',
    '    if (/^https?:\\/\\//i.test(path)) return path;',
    '    return __minotaurBaseDir + path.replace(/^\\.?\\//, "");',
    '  }',
    '});',
  ].join('\n');
  return `${preamble}\n${scriptSource}`;
}

export function buildPositionCommand(fen: string, moves?: string[]): string {
  const cleanFen = fen.trim();
  const cleanMoves = (moves ?? []).map((m) => m.trim()).filter(Boolean);
  if (cleanMoves.length > 0) {
    return `position fen ${cleanFen} moves ${cleanMoves.join(' ')}`;
  }
  return `position fen ${cleanFen}`;
}

export function parseUciInfoLine(line: string): UciSearchInfo | null {
  const trimmed = line.trim();
  if (!trimmed.startsWith('info ')) return null;

  const tokens = trimmed.split(/\s+/);
  const info: UciSearchInfo = { pv: [], raw: trimmed };

  for (let i = 1; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === 'depth' && i + 1 < tokens.length) {
      info.depth = Number.parseInt(tokens[++i], 10);
    } else if (token === 'seldepth' && i + 1 < tokens.length) {
      info.seldepth = Number.parseInt(tokens[++i], 10);
    } else if (token === 'multipv' && i + 1 < tokens.length) {
      info.multipv = Number.parseInt(tokens[++i], 10);
    } else if (token === 'nodes' && i + 1 < tokens.length) {
      info.nodes = Number.parseInt(tokens[++i], 10);
    } else if (token === 'nps' && i + 1 < tokens.length) {
      info.nps = Number.parseInt(tokens[++i], 10);
    } else if (token === 'score' && i + 2 < tokens.length) {
      const kind = tokens[++i];
      const val = Number.parseInt(tokens[++i], 10);
      if (kind === 'cp' && !Number.isNaN(val)) {
        info.scoreCp = val;
      } else if (kind === 'mate' && !Number.isNaN(val)) {
        info.scoreMate = val;
      }
      const next = tokens[i + 1];
      if (next === 'lowerbound' || next === 'upperbound') {
        info.bound = next;
        i += 1;
      }
    } else if (token === 'lowerbound' || token === 'upperbound') {
      info.bound = token;
    } else if (token === 'wdl' && i + 3 < tokens.length) {
      const w = Number.parseInt(tokens[++i], 10);
      const d = Number.parseInt(tokens[++i], 10);
      const l = Number.parseInt(tokens[++i], 10);
      if (!Number.isNaN(w) && !Number.isNaN(d) && !Number.isNaN(l)) {
        info.wdl = [w, d, l];
      }
    } else if (token === 'pv') {
      info.pv = tokens.slice(i + 1);
      break;
    }
  }

  return info;
}

function isSameOriginUrl(url: string): boolean {
  if (typeof globalThis.location === 'undefined') return false;
  try {
    return new URL(url, globalThis.location.href).origin === globalThis.location.origin;
  } catch {
    return false;
  }
}

/**
 * Generic, engine-agnostic single-threaded UCI Web Worker client.
 * Serializes all search transitions (draining any active `bestmove` after `stop`
 * before issuing `ucinewgame` / `setoption` / `isready` / `position` / `go`)
 * so stale `info`, `readyok`, or `bestmove` lines can never leak across positions.
 */
export class UciWorkerClient {
  private worker: UciWorkerLike | null = null;
  private blobUrl: string | null = null;
  private listeners = new Set<(line: string) => void>();
  private engineName: string | null = null;
  private wasiExecutionMode: WasiExecutionMode | null = null;
  private advertisedOptions = new Set<string>();
  private ready = false;
  private searchSeq = 0;
  private cancelActiveSearch: (() => void) | null = null;
  private workerSearching = false;
  private stopSentForCurrentSearch = false;
  private bestmoveDrainResolvers: Array<() => void> = [];
  private pendingWaitCancelers = new Set<(reason?: Error) => void>();
  private lastMultiPv: number | null = null;
  private opChain: Promise<void> = Promise.resolve();
  private readonly workerFactory: (url: string) => UciWorkerLike;
  private readonly wasiWorkerFactory: () => UciWorkerLike;
  private readonly stopDrainTimeoutMs: number;

  constructor(options: UciWorkerClientOptions = {}) {
    this.workerFactory = options.workerFactory ?? ((url) => new Worker(url));
    this.wasiWorkerFactory =
      options.wasiWorkerFactory ??
      (() => new Worker(new URL('./uciWasiWorker.ts', import.meta.url), { type: 'module' }));
    this.stopDrainTimeoutMs = options.stopDrainTimeoutMs ?? 5_000;
  }

  get name(): string | null {
    return this.engineName;
  }

  get wasiMode(): WasiExecutionMode | null {
    return this.wasiExecutionMode;
  }

  get isReady(): boolean {
    return this.ready;
  }

  async init(jsOrWasmUrl: string, explicitWasmUrl?: string, timeoutMs = 20_000): Promise<string> {
    this.dispose();
    const trimmedPrimary = jsOrWasmUrl.trim();
    const trimmedExplicitWasm = explicitWasmUrl?.trim() ?? '';

    const standaloneWasmUrl = isStandaloneWasiUciUrl(trimmedPrimary)
      ? trimmedPrimary
      : !trimmedPrimary && isStandaloneWasiUciUrl(trimmedExplicitWasm)
        ? trimmedExplicitWasm
        : '';

    let worker: UciWorkerLike;
    if (standaloneWasmUrl) {
      worker = this.wasiWorkerFactory();
      this.worker = worker;
      const resolvedWasmUrl = resolveAbsoluteAssetUrl(standaloneWasmUrl);
      const loadTimeoutMs = Math.max(timeoutMs, 180_000);
      const loaded = await this.waitForWasiWorkerLoad(worker, resolvedWasmUrl, loadTimeoutMs);
      this.wasiExecutionMode = loaded.mode;
    } else {
      if (!trimmedPrimary) {
        throw new Error('UCI engine URL is empty');
      }

      const wasmUrl = inferCompanionWasmUrl(trimmedPrimary, explicitWasmUrl);
      let workerUrl: string;
      if (isSameOriginUrl(trimmedPrimary) || !/^https?:\/\//i.test(trimmedPrimary)) {
        workerUrl = wasmUrl ? `${trimmedPrimary}#${encodeURIComponent(wasmUrl)}` : trimmedPrimary;
      } else {
        const scriptSource = await fetchCachedText(trimmedPrimary);
        const bootstrap = buildCrossOriginUciWorkerBootstrap(
          trimmedPrimary,
          scriptSource,
          explicitWasmUrl,
        );
        const blob = new Blob([bootstrap], { type: 'application/javascript' });
        this.blobUrl = URL.createObjectURL(blob);
        workerUrl = wasmUrl ? `${this.blobUrl}#${encodeURIComponent(wasmUrl)}` : this.blobUrl;
      }

      worker = this.workerFactory(workerUrl);
      this.worker = worker;
    }

    worker.onerror = (event: ErrorEvent) => {
      const err = new Error(event.message || 'UCI worker encountered a runtime error');
      for (const cancelWait of [...this.pendingWaitCancelers]) {
        cancelWait(err);
      }
    };

    worker.onmessage = (event: MessageEvent<unknown>) => {
      if (isWasiErrorMessage(event.data)) {
        const err = new Error(event.data.error);
        for (const cancelWait of [...this.pendingWaitCancelers]) {
          cancelWait(err);
        }
        return;
      }
      if (isWasiLoadedMessage(event.data)) {
        return;
      }
      if (typeof event.data !== 'string') {
        if (event.data == null || typeof event.data === 'object') return;
      }
      const text = typeof event.data === 'string' ? event.data : String(event.data);
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.startsWith('id name ')) {
          this.engineName = line.slice('id name '.length).trim();
        } else if (line.startsWith('option name ')) {
          const match = /^option name (.+?)\s+type\s+/i.exec(line);
          if (match?.[1]) {
            this.advertisedOptions.add(match[1].trim().toLowerCase());
          }
        }
        const isBestmove = line.startsWith('bestmove ');
        if (isBestmove) {
          this.workerSearching = false;
          this.stopSentForCurrentSearch = false;
        }
        // Snapshot listeners so mutations during delivery stay safe.
        for (const listener of [...this.listeners]) {
          listener(line);
        }
        if (isBestmove) {
          this.flushBestmoveDrainResolvers();
        }
      }
    };

    await this.waitForLine('uci', (line) => line === 'uciok', timeoutMs);
    await this.waitForLine('isready', (line) => line === 'readyok', timeoutMs);
    this.ready = true;
    return this.engineName ?? 'UCI Engine';
  }

  send(command: string): void {
    if (!this.worker) {
      throw new Error('UCI worker is not initialized');
    }
    this.worker.postMessage(command);
  }

  stop(): void {
    this.searchSeq += 1;
    this.abortActiveSearchCaller();
    this.requestWorkerStop();
  }

  async analyzeFen(fen: string, options: UciSearchOptions = {}): Promise<UciSearchResult> {
    if (!this.worker || !this.ready) {
      throw new Error('UCI worker is not initialized');
    }

    // Supersede any in-flight search immediately: silence its caller callback and
    // request the worker to stop (once), then serialize handoff on opChain.
    const mySeq = ++this.searchSeq;
    this.abortActiveSearchCaller();
    this.requestWorkerStop();

    const timeoutMs = options.timeoutMs ?? 20_000;
    const multiPv = options.multiPv ?? 1;
    const clearHash = options.clearHash ?? true;

    let searchPromise: Promise<UciSearchResult> | null = null;

    const handoff = this.opChain.then(async () => {
      // Wait for any previous search's `bestmove` to drain before mutating engine state.
      await this.drainWorkerSearch();

      if (mySeq !== this.searchSeq || !this.worker || !this.ready) {
        return;
      }

      if (clearHash) {
        this.send('ucinewgame');
      }
      const supportsMultiPv =
        this.advertisedOptions.size === 0 || this.advertisedOptions.has('multipv');
      if (supportsMultiPv && this.lastMultiPv !== multiPv) {
        this.send(`setoption name MultiPV value ${multiPv}`);
        this.lastMultiPv = multiPv;
      }

      await this.waitForLine('isready', (line) => line === 'readyok', timeoutMs);

      if (mySeq !== this.searchSeq || !this.worker || !this.ready) {
        return;
      }

      const goParts = ['go'];
      if (options.depth !== undefined) {
        goParts.push('depth', String(options.depth));
      } else if (options.movetimeMs !== undefined) {
        goParts.push('movetime', String(options.movetimeMs));
      } else {
        goParts.push('depth', '14');
      }
      if (options.searchMoves && options.searchMoves.length > 0) {
        goParts.push('searchmoves', ...options.searchMoves);
      }

      const positionCommand = buildPositionCommand(fen, options.moves);
      const goCommand = goParts.join(' ');
      const latestByPv = new Map<number, UciSearchInfo>();

      searchPromise = new Promise<UciSearchResult>((resolve, reject) => {
        let settled = false;
        const cleanup = () => {
          clearTimeout(timer);
          this.listeners.delete(onLine);
          if (this.cancelActiveSearch === abort) {
            this.cancelActiveSearch = null;
          }
        };

        const abort = () => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve({ bestMove: null, ponder: null, lines: [], aborted: true });
        };

        const timer = setTimeout(() => {
          if (settled) return;
          settled = true;
          cleanup();
          // Always stop the worker on timeout so no orphan search leaks into the next move.
          this.requestWorkerStop();
          reject(new Error(`UCI command timed out after ${timeoutMs}ms: ${goCommand}`));
        }, timeoutMs);

        const onLine = (line: string) => {
          if (settled || mySeq !== this.searchSeq) return;
          if (line.startsWith('info ')) {
            const parsed = parseUciInfoLine(line);
            if (
              parsed &&
              !parsed.bound &&
              (parsed.scoreCp !== undefined || parsed.scoreMate !== undefined)
            ) {
              if (parsed.pv.length > 0) {
                latestByPv.set(parsed.multipv ?? 1, parsed);
              }
              if ((parsed.multipv ?? 1) === 1) {
                options.onInfo?.(parsed);
              }
            }
          }
          if (line.startsWith('bestmove ')) {
            settled = true;
            cleanup();
            const parts = line.split(/\s+/);
            const bestMove = parts[1] && parts[1] !== '(none)' ? parts[1] : null;
            const ponderIdx = parts.indexOf('ponder');
            const ponder = ponderIdx !== -1 && parts[ponderIdx + 1] ? parts[ponderIdx + 1] : null;
            const lines = [...latestByPv.entries()]
              .sort(([a], [b]) => a - b)
              .map(([, info]) => info);
            resolve({ bestMove, ponder, lines, aborted: false });
          }
        };

        this.cancelActiveSearch = abort;
        this.listeners.add(onLine);
        this.workerSearching = true;
        this.stopSentForCurrentSearch = false;

        try {
          this.send(positionCommand);
          this.send(goCommand);
        } catch (err) {
          this.workerSearching = false;
          this.stopSentForCurrentSearch = false;
          if (!settled) {
            settled = true;
            cleanup();
            reject(err);
          }
        }
      });
    });

    // Keep opChain healthy even if a single handoff rejects.
    this.opChain = handoff.then(
      () => undefined,
      () => undefined,
    );

    await handoff;

    if (!searchPromise || mySeq !== this.searchSeq) {
      return { bestMove: null, ponder: null, lines: [], aborted: true };
    }

    return searchPromise;
  }

  dispose(): void {
    this.searchSeq += 1;
    this.abortActiveSearchCaller();
    for (const cancelWait of [...this.pendingWaitCancelers]) {
      cancelWait();
    }
    this.pendingWaitCancelers.clear();
    this.workerSearching = false;
    this.stopSentForCurrentSearch = false;
    this.flushBestmoveDrainResolvers();

    if (this.worker) {
      try {
        this.worker.postMessage('quit');
      } catch {
        // Ignore shutdown errors.
      }
      this.worker.terminate();
      this.worker = null;
    }
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl);
      this.blobUrl = null;
    }
    this.listeners.clear();
    this.advertisedOptions.clear();
    this.engineName = null;
    this.wasiExecutionMode = null;
    this.ready = false;
    this.lastMultiPv = null;
    this.opChain = Promise.resolve();
  }

  private abortActiveSearchCaller(): void {
    if (this.cancelActiveSearch) {
      const cancel = this.cancelActiveSearch;
      this.cancelActiveSearch = null;
      cancel();
    }
  }

  private requestWorkerStop(): void {
    if (this.worker && this.ready && this.workerSearching && !this.stopSentForCurrentSearch) {
      this.stopSentForCurrentSearch = true;
      try {
        this.worker.postMessage('stop');
      } catch {
        // Ignore stop errors if worker is shutting down.
      }
    }
  }

  private drainWorkerSearch(): Promise<void> {
    if (!this.workerSearching || !this.worker) {
      return Promise.resolve();
    }
    this.requestWorkerStop();
    return new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        const idx = this.bestmoveDrainResolvers.indexOf(finish);
        if (idx !== -1) this.bestmoveDrainResolvers.splice(idx, 1);
        resolve();
      };
      const timer = setTimeout(() => {
        // Guard against a hung engine never emitting `bestmove`.
        this.workerSearching = false;
        this.stopSentForCurrentSearch = false;
        finish();
      }, this.stopDrainTimeoutMs);
      this.bestmoveDrainResolvers.push(finish);
    });
  }

  private flushBestmoveDrainResolvers(): void {
    if (this.bestmoveDrainResolvers.length === 0) return;
    const resolvers = this.bestmoveDrainResolvers.splice(0, this.bestmoveDrainResolvers.length);
    for (const resolve of resolvers) {
      resolve();
    }
  }

  private waitForWasiWorkerLoad(
    worker: UciWorkerLike,
    wasmUrl: string,
    timeoutMs: number,
  ): Promise<WasiWorkerLoadedMessage> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        this.pendingWaitCancelers.delete(onCancel);
      };

      const onCancel = (reason?: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(reason ?? new Error('UCI WASI worker disposed while loading WASM module'));
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(`Timed out after ${timeoutMs}ms loading WASI UCI engine: ${wasmUrl}`));
      }, timeoutMs);

      worker.onerror = (event: ErrorEvent) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(event.message || 'UCI WASI worker failed to initialize'));
      };

      worker.onmessage = (event: MessageEvent<unknown>) => {
        if (settled) return;
        if (isWasiLoadedMessage(event.data)) {
          settled = true;
          cleanup();
          resolve(event.data);
        } else if (isWasiErrorMessage(event.data)) {
          settled = true;
          cleanup();
          reject(new Error(event.data.error));
        }
      };

      this.pendingWaitCancelers.add(onCancel);
      try {
        worker.postMessage({
          __minotaurWasiInit: true,
          wasmUrl,
        } satisfies WasiWorkerInitMessage);
      } catch (err) {
        if (!settled) {
          settled = true;
          cleanup();
          reject(err);
        }
      }
    });
  }

  private waitForLine(
    command: string,
    predicate: (line: string) => boolean,
    timeoutMs: number,
  ): Promise<string> {
    return new Promise((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        this.listeners.delete(onLine);
        this.pendingWaitCancelers.delete(onDispose);
      };

      const onDispose = (reason?: Error) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(reason ?? new Error(`UCI worker disposed while waiting for: ${command}`));
      };

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(`UCI command timed out after ${timeoutMs}ms: ${command}`));
      }, timeoutMs);

      const onLine = (line: string) => {
        if (settled) return;
        if (predicate(line)) {
          settled = true;
          cleanup();
          resolve(line);
        }
      };

      this.pendingWaitCancelers.add(onDispose);
      this.listeners.add(onLine);
      try {
        this.send(command);
      } catch (err) {
        if (!settled) {
          settled = true;
          cleanup();
          reject(err);
        }
      }
    });
  }
}
