import {
  isMovePreview,
  isPositionTelemetry,
  loadTelemetryWasm,
  type MovePreview,
  type PositionTelemetry,
  TELEMETRY_FLAGS_DEFAULT,
  type TelemetryWasmInstance,
} from '@minotaur-chess/telemetry';
import { getEngineConfig } from './engineConfig';

let cachedBrowserWasm: Promise<TelemetryWasmInstance | null> | null = null;
let cachedWasmUrl: string | null = null;

export function resetTelemetryWasmCache(): void {
  cachedBrowserWasm = null;
  cachedWasmUrl = null;
}

async function getBrowserWasm(wasmUrl: string): Promise<TelemetryWasmInstance | null> {
  if (cachedBrowserWasm && cachedWasmUrl === wasmUrl) {
    return cachedBrowserWasm;
  }
  cachedWasmUrl = wasmUrl;
  const promise = loadTelemetryWasm(wasmUrl).catch((err) => {
    console.error('[telemetryRuntime] Failed to load telemetry WASM:', err);
    if (cachedBrowserWasm === promise) {
      cachedBrowserWasm = null;
      cachedWasmUrl = null;
    }
    return null;
  });
  cachedBrowserWasm = promise;
  return promise;
}

/**
 * Runs 0 ms in-browser WASM telemetry directly from the configured WASM URL
 * (defaulting to `${BASE_URL}wasm/minotaur_telemetry.wasm`).
 */
export async function analyzeFen(
  fen: string,
  flags: number = TELEMETRY_FLAGS_DEFAULT,
): Promise<PositionTelemetry | null> {
  const config = getEngineConfig();
  const wasm = await getBrowserWasm(config.telemetryWasmUrl);
  if (!wasm) return null;
  const result = wasm.analyzeRaw(fen, flags);
  return isPositionTelemetry(result) ? result : null;
}

/**
 * Runs 0 ms in-browser WASM move preview diff for hover/drag feedback.
 */
export async function previewMove(fen: string, uci: string): Promise<MovePreview | null> {
  const config = getEngineConfig();
  const wasm = await getBrowserWasm(config.telemetryWasmUrl);
  if (!wasm) return null;
  const result = wasm.previewMoveRaw(fen, uci);
  return isMovePreview(result) ? result : null;
}
