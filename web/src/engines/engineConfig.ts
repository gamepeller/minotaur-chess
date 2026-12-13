import sandboxDefaults from './sandboxDefaults.json';

export const DEFAULT_UCI_ENGINE_URL =
  'https://huggingface.co/sac-winged-bat/caissa-wasi-adapted/resolve/main/caissa-2.0.wasm';

export const DEFAULT_MAIA_MODEL_URL =
  'https://huggingface.co/renatospc/maia2-rapid/resolve/main/maia2-rapid.onnx';

export const DEFAULT_UCI_SEARCH_DEPTH = 18;
export const MIN_UCI_SEARCH_DEPTH = 8;
export const MAX_UCI_SEARCH_DEPTH = 24;

export function clampUciSearchDepth(value: unknown, fallback = DEFAULT_UCI_SEARCH_DEPTH): number {
  const num =
    typeof value === 'number'
      ? value
      : typeof value === 'string' && value.trim() !== ''
        ? Number.parseInt(value.trim(), 10)
        : Number.NaN;
  if (!Number.isFinite(num)) return fallback;
  return Math.min(MAX_UCI_SEARCH_DEPTH, Math.max(MIN_UCI_SEARCH_DEPTH, Math.round(num)));
}

export interface EngineRuntimeConfig {
  /** URL for the compiled 1-ply telemetry WASM module. */
  telemetryWasmUrl: string;
  /** URL for a standalone UCI-over-WASI `.wasm` engine or single-threaded `.js` UCI worker. */
  uciEngineJsUrl: string;
  /** Optional explicit companion `.wasm` URL (used only for `.js` UCI workers). */
  uciEngineWasmUrl: string;
  /** Target search depth for the browser UCI engine (clamped to 8..24, default 18). */
  uciSearchDepth: number;
  /** Optional URL for a Maia-2 ONNX model (.onnx) loaded via onnxruntime-web. */
  maiaModelUrl: string;
  /** Optional base URL for onnxruntime-web WASM assets (empty = default). */
  onnxWasmBaseUrl: string;
}

export type EngineConfigOverrides = Partial<EngineRuntimeConfig>;

const STORAGE_KEY = 'minotaur:engine-config:v1';

function readEnv(key: string): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
  return (env?.[key] ?? '').trim();
}

export function resolveDefaultTelemetryWasmUrl(): string {
  const explicit = readEnv('VITE_TELEMETRY_WASM_URL') || sandboxDefaults.telemetryWasmUrl.trim();
  if (explicit) return explicit;
  const base = readEnv('BASE_URL') || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}wasm/minotaur_telemetry.wasm`;
}

export function getDefaultEngineConfig(): EngineRuntimeConfig {
  return {
    telemetryWasmUrl: resolveDefaultTelemetryWasmUrl(),
    uciEngineJsUrl:
      (readEnv('VITE_UCI_ENGINE_JS_URL') || sandboxDefaults.uciEngineJsUrl).trim() ||
      DEFAULT_UCI_ENGINE_URL,
    uciEngineWasmUrl: (
      readEnv('VITE_UCI_ENGINE_WASM_URL') || sandboxDefaults.uciEngineWasmUrl
    ).trim(),
    uciSearchDepth: clampUciSearchDepth(readEnv('VITE_UCI_SEARCH_DEPTH'), DEFAULT_UCI_SEARCH_DEPTH),
    maiaModelUrl:
      (readEnv('VITE_MAIA_MODEL_URL') || sandboxDefaults.maiaModelUrl).trim() ||
      DEFAULT_MAIA_MODEL_URL,
    onnxWasmBaseUrl: (readEnv('VITE_ONNX_WASM_BASE_URL') || sandboxDefaults.onnxWasmBaseUrl).trim(),
  };
}

function getBrowserStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readEngineConfigOverrides(): EngineConfigOverrides {
  const storage = getBrowserStorage();
  if (!storage) return {};
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return {};
    const obj = parsed as Record<string, unknown>;
    const overrides: EngineConfigOverrides = {};
    const stringKeys: Exclude<keyof EngineConfigOverrides, 'uciSearchDepth'>[] = [
      'telemetryWasmUrl',
      'uciEngineJsUrl',
      'uciEngineWasmUrl',
      'maiaModelUrl',
      'onnxWasmBaseUrl',
    ];
    for (const key of stringKeys) {
      if (typeof obj[key] === 'string') {
        overrides[key] = obj[key].trim();
      }
    }
    if (obj.uciSearchDepth !== undefined) {
      overrides.uciSearchDepth = clampUciSearchDepth(obj.uciSearchDepth);
    }
    return overrides;
  } catch {
    return {};
  }
}

export function getEngineConfig(): EngineRuntimeConfig {
  const defaults = getDefaultEngineConfig();
  const overrides = readEngineConfigOverrides();
  return {
    ...defaults,
    ...overrides,
    telemetryWasmUrl: overrides.telemetryWasmUrl || defaults.telemetryWasmUrl,
    uciEngineJsUrl: overrides.uciEngineJsUrl || defaults.uciEngineJsUrl,
    maiaModelUrl: overrides.maiaModelUrl || defaults.maiaModelUrl,
    uciSearchDepth: clampUciSearchDepth(overrides.uciSearchDepth, defaults.uciSearchDepth),
  };
}

export function saveEngineConfigOverrides(overrides: EngineConfigOverrides): EngineRuntimeConfig {
  const storage = getBrowserStorage();
  if (storage) {
    try {
      const merged = { ...readEngineConfigOverrides(), ...overrides };
      storage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage quota / sandbox restriction errors.
    }
  }
  return getEngineConfig();
}

export function resetEngineConfigOverrides(): EngineRuntimeConfig {
  const storage = getBrowserStorage();
  if (storage) {
    try {
      storage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore sandbox restriction errors.
    }
  }
  return getEngineConfig();
}
