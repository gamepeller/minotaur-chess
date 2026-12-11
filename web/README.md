# Minotaur Web (`web/` · `minotaur-web`)

Standalone, 100% browser-first chess analysis and perceptual HUD workbench composing `@minotaur-chess/telemetry`, `@minotaur-chess/ariadne`, and `@minotaur-chess/hud` with in-browser Web Worker UCI engines and `onnxruntime-web` (`Maia-2`) inference — zero backend server required.

---

## Running Locally

From the repository root:

```sh
# Ensure minotaur_telemetry.wasm is compiled into web/public/wasm/
just build-wasm

# Start Vite dev server with live HMR across web/, hud/, ariadne/, and telemetry/ts/
just dev         # http://localhost:5173

# Build production bundle into web/dist/ and preview locally
just build-all
just preview     # http://localhost:4173
```

---

## Structure

- **`web/src/minotaur/`:** Minotaur→HUD translation adapter (`hudAdapter.ts`), Ariadne-backed inspector (`MinotaurInspectorPanel.tsx`), and curated test positions (`presetPositions.ts`) — maps canonical `w`/`b` `@minotaur-chess/telemetry` + `@minotaur-chess/ariadne` outputs and `boardOrientation` into pure data-model-agnostic `@minotaur-chess/hud` props.
- **`web/src/game/`:** Browser workbench views (`GameView.tsx`), transactional `chess.js` game state (`gamePositionState.ts`), FEN/EPD sanitization (`fenUtils.ts`), viewport sizing (`boardLayout.ts`), random position client (`randomFenClient.ts`), and Maia/UCI sidebar panels (`MaiaMovesPanel.tsx`, `UciEngineNotice.tsx`).
- **`web/src/engines/`:** Browser WASM/ONNX runtime & worker adapters (`telemetryRuntime.ts`, `uciWorkerClient.ts`, `uciWasiHost.ts`, `maiaWorkerClient.ts`, `maiaCodec.ts`, `engineTypes.ts`, `engineConfig.ts`, `useEngineRuntime.ts`).
- **`web/src/app/`:** Application shell and engine configuration drawer.

---

## Browser Engines Configuration

`web/src/engines/` runs all inference locally in the browser (using Cache Storage for downloaded weights/WASM and single-threaded workers requiring no `SharedArrayBuffer` / COOP-COEP headers):

- **1-Ply Telemetry (`minotaur_telemetry.wasm`):** Served directly from `public/wasm/minotaur_telemetry.wasm` (0 ms hover/drag HUD).
- **UCI Engine (`uciWorkerClient.ts`) & `Maia-2` (`maiaWorkerClient.ts`):** Runtime-configurable via the in-app **Engines** drawer (persisted in `localStorage` under `minotaur:engine-config:v1`) or build-time `VITE_*` environment variables:
  - `VITE_TELEMETRY_WASM_URL`
  - `VITE_UCI_ENGINE_JS_URL` / `VITE_UCI_ENGINE_WASM_URL` / `VITE_UCI_SEARCH_DEPTH` (default `18`, clamped `8..24`)
  - `VITE_MAIA_MODEL_URL` / `VITE_ONNX_WASM_BASE_URL`
- **Defaults & Overrides:** `Maia-2` (`renatospc/maia2-rapid` MIT ONNX on Hugging Face) is pre-configured as the default model URL (loaded on demand when requested); Phase 1.4 adds a permissive MIT single-threaded UCI WASM engine default (**Arasan** target) across both `minotaur-web` and the sandbox mirror, while keeping all custom UCI/Maia URLs runtime-configurable.

---

## Sandbox Export

`web/` + vendored `packages/{telemetry,ariadne,hud}/src/` + compiled `minotaur_telemetry.wasm` + `contracts/` + `docs/` can be exported as a flat standalone npm/Vite project (for Google AI Studio or browser sandboxes):

```sh
just test-sandbox
```

---

## Upcoming Workbench Milestones

See [docs/roadmap.md](../docs/roadmap.md) for active Phase 1–2 work: breaking up the monolithic `GameView.tsx` into a composable panel shell, adding PGN/move-tree navigation & Ply-Scrubbing X-Ray, live play vs. Maia-2/UCI with optional clock, HUD Layer Studio, and Phase 2 Ariadne PV-Sweep + 1-click LLM fact report export.
