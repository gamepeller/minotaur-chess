/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_TELEMETRY_WASM_URL?: string;
  readonly VITE_UCI_ENGINE_JS_URL?: string;
  readonly VITE_UCI_ENGINE_WASM_URL?: string;
  readonly VITE_UCI_SEARCH_DEPTH?: string;
  readonly VITE_MAIA_MODEL_URL?: string;
  readonly VITE_ONNX_WASM_BASE_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
