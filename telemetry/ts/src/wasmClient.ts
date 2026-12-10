// Headless WASM loader for standalone minotaur_telemetry.wasm (v0.3.0).
// Works identically in browsers, Web Workers, and Node.js with zero DOM or framework dependencies.
import {
  isMovePreview,
  isPositionTelemetry,
  isTelemetryError,
  TELEMETRY_FLAGS_DEFAULT,
  type MovePreview,
  type MovePreviewResult,
  type PositionTelemetry,
  type TelemetryError,
  type TelemetryResult,
  type TelemetryTermDescriptor,
} from './types.js';

interface TelemetryWasmExports {
  memory: WebAssembly.Memory;
  _initialize?: () => void;
  telemetry_version: () => number;
  telemetry_term_ids: () => number;
  telemetry_alloc: (size: number) => number;
  telemetry_analyze: (fenPtr: number, flags: number) => number;
  telemetry_analyze_fen: (fenPtr: number) => number;
  telemetry_preview_move: (fenPtr: number, uciPtr: number) => number;
  telemetry_free: (ptr: number) => void;
}

export interface TelemetryWasmInstance {
  version(): string;
  termIds(): TelemetryTermDescriptor[];
  analyzeRaw(fen: string, flags?: number): TelemetryResult;
  analyzeFen(fen: string, flags?: number): PositionTelemetry;
  previewMoveRaw(fen: string, uci: string): MovePreviewResult;
  previewMove(fen: string, uci: string): MovePreview;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function readCString(memory: WebAssembly.Memory, ptr: number): string {
  if (ptr <= 0) return '';
  const bytes = new Uint8Array(memory.buffer);
  let end = ptr;
  while (end < bytes.length && bytes[end] !== 0) {
    end += 1;
  }
  return decoder.decode(bytes.subarray(ptr, end));
}

function writeCString(exports: TelemetryWasmExports, value: string): number {
  const encoded = encoder.encode(`${value}\0`);
  const ptr = exports.telemetry_alloc(encoded.length);
  if (!ptr) {
    throw new Error('telemetry_alloc returned NULL');
  }
  new Uint8Array(exports.memory.buffer, ptr, encoded.length).set(encoded);
  return ptr;
}

function createMinimalWasiImports(getMemory: () => WebAssembly.Memory): WebAssembly.Imports {
  const writeU32 = (ptr: number, value: number) => {
    new DataView(getMemory().buffer).setUint32(ptr, value, true);
  };
  return {
    env: {
      emscripten_notify_memory_growth: () => {
        // Memory buffer is always accessed freshly via exports.memory.buffer.
      },
    },
    wasi_snapshot_preview1: {
      proc_exit: (code: number) => {
        throw new Error(`WASM proc_exit(${code})`);
      },
      fd_write: (_fd: number, _iovs: number, _iovsLen: number, nwrittenPtr: number) => {
        writeU32(nwrittenPtr, 0);
        return 0;
      },
      fd_close: () => 0,
      fd_seek: () => 0,
      environ_sizes_get: (countPtr: number, bufSizePtr: number) => {
        writeU32(countPtr, 0);
        writeU32(bufSizePtr, 0);
        return 0;
      },
      environ_get: () => 0,
      clock_time_get: (_id: number, _precision: bigint, timePtr: number) => {
        new DataView(getMemory().buffer).setBigUint64(timePtr, 0n, true);
        return 0;
      },
    },
  };
}

export async function instantiateTelemetryWasm(
  bytes: BufferSource,
): Promise<TelemetryWasmInstance> {
  let memoryRef: WebAssembly.Memory | null = null;
  const imports = createMinimalWasiImports(() => {
    if (!memoryRef) throw new Error('WASM memory not initialized');
    return memoryRef;
  });

  const { instance } = await WebAssembly.instantiate(bytes, imports);
  const exports = instance.exports as unknown as TelemetryWasmExports;
  memoryRef = exports.memory;
  exports._initialize?.();

  const analyzeRaw = (fen: string, flags: number = TELEMETRY_FLAGS_DEFAULT): TelemetryResult => {
    const inPtr = writeCString(exports, fen);
    let outPtr = 0;
    try {
      outPtr = exports.telemetry_analyze(inPtr, flags >>> 0);
    } finally {
      exports.telemetry_free(inPtr);
    }
    if (!outPtr) {
      throw new Error('telemetry_analyze returned NULL (OOM)');
    }
    try {
      const json = readCString(exports.memory, outPtr);
      const parsed: unknown = JSON.parse(json);
      if (isPositionTelemetry(parsed) || isTelemetryError(parsed)) {
        return parsed;
      }
      throw new Error('WASM telemetry output failed PositionTelemetry contract validation');
    } finally {
      exports.telemetry_free(outPtr);
    }
  };

  const previewMoveRaw = (fen: string, uci: string): MovePreviewResult => {
    const fenPtr = writeCString(exports, fen);
    let uciPtr = 0;
    let outPtr = 0;
    try {
      uciPtr = writeCString(exports, uci);
      outPtr = exports.telemetry_preview_move(fenPtr, uciPtr);
    } finally {
      if (uciPtr) exports.telemetry_free(uciPtr);
      exports.telemetry_free(fenPtr);
    }
    if (!outPtr) {
      throw new Error('telemetry_preview_move returned NULL (OOM)');
    }
    try {
      const json = readCString(exports.memory, outPtr);
      const parsed: unknown = JSON.parse(json);
      if (isMovePreview(parsed) || isTelemetryError(parsed)) {
        return parsed;
      }
      throw new Error('WASM preview output failed MovePreview contract validation');
    } finally {
      exports.telemetry_free(outPtr);
    }
  };

  return {
    version(): string {
      const ptr = exports.telemetry_version();
      return readCString(exports.memory, ptr);
    },
    termIds(): TelemetryTermDescriptor[] {
      const ptr = exports.telemetry_term_ids();
      return JSON.parse(readCString(exports.memory, ptr)) as TelemetryTermDescriptor[];
    },
    analyzeRaw,
    analyzeFen(fen: string, flags: number = TELEMETRY_FLAGS_DEFAULT): PositionTelemetry {
      const result = analyzeRaw(fen, flags);
      if (isTelemetryError(result)) {
        const err: TelemetryError = result;
        throw new Error(`Telemetry error (${err.error.code}): ${err.error.message}`);
      }
      return result;
    },
    previewMoveRaw,
    previewMove(fen: string, uci: string): MovePreview {
      const result = previewMoveRaw(fen, uci);
      if (isTelemetryError(result)) {
        const err: TelemetryError = result;
        throw new Error(`Telemetry preview error (${err.error.code}): ${err.error.message}`);
      }
      return result;
    },
  };
}

/**
 * Loads and instantiates minotaur_telemetry.wasm from raw bytes or a fetchable URL.
 */
export async function loadTelemetryWasm(
  source: string | URL | BufferSource,
): Promise<TelemetryWasmInstance> {
  if (typeof source === 'string' || source instanceof URL) {
    const response = await fetch(source);
    if (!response.ok) {
      throw new Error(
        `Failed to fetch telemetry WASM from ${String(source)} (HTTP ${response.status})`,
      );
    }
    const bytes = await response.arrayBuffer();
    return instantiateTelemetryWasm(bytes);
  }
  return instantiateTelemetryWasm(source);
}
