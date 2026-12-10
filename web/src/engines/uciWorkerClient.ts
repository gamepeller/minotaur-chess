// BOUNDARY: Thin generic UCI Web Worker transport (do not add C2/C3 domain logic or engine-specific hacks here).
// If deep-engine features or backend integration are needed, file an issue in issues/ instead.
import { fetchCachedText } from './assetCache';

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
  postMessage: (message: unknown) => void;
  terminate: () => void;
}

export interface UciWorkerClientOptions {
  /** Optional worker factory for testing or custom transports. */
  workerFactory?: (url: string) => UciWorkerLike;
  /** Max time to wait for an in-flight search's `bestmove` after sending `stop` (default: 5000ms). */
  stopDrainTimeoutMs?: number;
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
  private ready = false;
  private searchSeq = 0;
  private cancelActiveSearch: (() => void) | null = null;
  private workerSearching = false;
  private stopSentForCurrentSearch = false;
  private bestmoveDrainResolvers: Array<() => void> = [];
  private pendingWaitCancelers = new Set<() => void>();
  private lastMultiPv: number | null = null;
  private opChain: Promise<void> = Promise.resolve();
  private readonly workerFactory: (url: string) => UciWorkerLike;
  private readonly stopDrainTimeoutMs: number;

  constructor(options: UciWorkerClientOptions = {}) {
    this.workerFactory = options.workerFactory ?? ((url) => new Worker(url));
    this.stopDrainTimeoutMs = options.stopDrainTimeoutMs ?? 5_000;
  }

  get name(): string | null {
    return this.engineName;
  }

  get isReady(): boolean {
    return this.ready;
  }

  async init(jsUrl: string, explicitWasmUrl?: string, timeoutMs = 20_000): Promise<string> {
    this.dispose();
    const trimmedJsUrl = jsUrl.trim();
    if (!trimmedJsUrl) {
      throw new Error('UCI engine JS URL is empty');
    }

    const wasmUrl = inferCompanionWasmUrl(trimmedJsUrl, explicitWasmUrl);
    let workerUrl: string;
    if (isSameOriginUrl(trimmedJsUrl) || !/^https?:\/\//i.test(trimmedJsUrl)) {
      workerUrl = wasmUrl ? `${trimmedJsUrl}#${encodeURIComponent(wasmUrl)}` : trimmedJsUrl;
    } else {
      const scriptSource = await fetchCachedText(trimmedJsUrl);
      const bootstrap = buildCrossOriginUciWorkerBootstrap(
        trimmedJsUrl,
        scriptSource,
        explicitWasmUrl,
      );
      const blob = new Blob([bootstrap], { type: 'application/javascript' });
      this.blobUrl = URL.createObjectURL(blob);
      workerUrl = wasmUrl ? `${this.blobUrl}#${encodeURIComponent(wasmUrl)}` : this.blobUrl;
    }

    const worker = this.workerFactory(workerUrl);
    this.worker = worker;
    worker.onmessage = (event: MessageEvent<unknown>) => {
      const text = typeof event.data === 'string' ? event.data : String(event.data ?? '');
      for (const rawLine of text.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        if (line.startsWith('id name ')) {
          this.engineName = line.slice('id name '.length).trim();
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
      if (this.lastMultiPv !== multiPv) {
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
    this.engineName = null;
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

      const onDispose = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(new Error(`UCI worker disposed while waiting for: ${command}`));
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
