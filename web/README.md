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

- **`web/src/workspace/`:** 2-layer Sovereign Board, high-density `flexlayout-react` shell, and per-host Overlay Widget docking system (`WorkbenchShell.tsx`, `SovereignBoardLayer.tsx`, `TopDockRail.tsx`, `OverlayWidgetSystem.tsx`, `overlayWidgets.ts`, `panelRegistry.ts`, `layoutModel.ts`, `flexlayoutTheme.css`, `WorkspaceActionsContext.tsx`).
- **`web/src/state/`:** Selector-based `zustand` workbench store (`workbenchStore.ts`, `WorkbenchStoreProvider.tsx`) decoupling panels from prop-drilling and isolating 60fps board hover updates.
- **`web/src/panels/` & `web/src/widgets/`:** 13 granular, pinnable dockable panels (`PositionSummary`, multi-instance sticky/pinnable `SquareReceipt`, `MovePreview`, `LiveContext`, `HudControls`, standalone `VisualKey`, `BoardMirror`, `UciEval`, `OnePlyEval`, `Position`, `UciEngine`, `Maia`, `EngineSettings`) plus 4 Overlay Widgets (`board-controls`, `board-stage-tools`, `hud-quick`, `engine-status`) that dock on the Top Rail, inside & on top of any panel or board viewport edge, or free-float.
- **`web/src/minotaur/`:** Declarative Board-Layer Registry (`layerRegistry.ts`), pure-TS Interaction FSM (`interactionFsm.ts`), Ariadne→HUD adapter (`hudAdapter.ts`), and curated test positions (`presetPositions.ts`).
- **`web/src/game/`:** Transactional `chess.js` game state (`gamePositionState.ts`), FEN/EPD sanitization (`fenUtils.ts`), Maia auto-reply helpers (`boardLayout.ts`), random position client (`randomFenClient.ts`), and Maia/UCI subviews (`MaiaMovesPanel.tsx`, `UciEngineNotice.tsx`).
- **`web/src/engines/`:** Root-mounted headless runtime controllers (`EngineControllers.tsx`, `useEngineRuntime.ts`) and browser WASM/ONNX worker adapters (`telemetryRuntime.ts`, `uciWorkerClient.ts`, `uciWasiHost.ts`, `maiaWorkerClient.ts`, `maiaCodec.ts`, `engineTypes.ts`, `engineConfig.ts`).
- **`web/src/app/`:** Minimal application entrypoint composing `EngineRuntimeProvider` above `WorkbenchShell`.

---

## Browser Engines Configuration

`web/src/engines/` runs all inference locally in the browser (using Cache Storage for downloaded weights/WASM and single-threaded workers requiring no `SharedArrayBuffer` / COOP-COEP headers):

- **1-Ply Telemetry (`minotaur_telemetry.wasm`):** Served directly from `public/wasm/minotaur_telemetry.wasm` (0 ms hover/drag HUD).
- **UCI Engine (`uciWorkerClient.ts`) & `Maia-2` (`maiaWorkerClient.ts`):** Runtime-configurable via the in-app **Engines** drawer (persisted in `localStorage` under `minotaur:engine-config:v1`) or build-time `VITE_*` environment variables:
  - `VITE_TELEMETRY_WASM_URL`
  - `VITE_UCI_ENGINE_JS_URL` / `VITE_UCI_ENGINE_WASM_URL` / `VITE_UCI_SEARCH_DEPTH` (default `18`, clamped `8..24`)
  - `VITE_MAIA_MODEL_URL` / `VITE_ONNX_WASM_BASE_URL`
- **Defaults & Overrides:** MIT `Caissa 2.0` (`caissa-2.0.wasm` via our MIT UCI-over-WASI adapter) and MIT `Maia-2` (`renatospc/maia2-rapid` ONNX) are pre-configured as on-demand development defaults (with pinned revisions, browser SHA-256 verification, and an automated `Arasan v26+` WASI pipeline tracked in [docs/backlog.md](../docs/backlog.md)), while keeping all custom UCI/Maia URLs runtime-configurable.

---

## Sandbox Export

`web/` + vendored `packages/{telemetry,ariadne,hud}/src/` + compiled `minotaur_telemetry.wasm` + `contracts/` + `docs/` can be exported as a flat standalone npm/Vite project (for Google AI Studio or browser sandboxes):

```sh
just test-sandbox
```

---

## Upcoming Workbench Milestones

See [docs/roadmap.md](../docs/roadmap.md) and [ADR-0004](../docs/adr/0004-sovereign-board-flexlayout-workbench.md) for active Phase 1.2–2 work: permissive piece sets, click-to-move + promotion picker, hold-to-peek hotkeys, PGN/move-tree navigation & Ply-Scrubbing X-Ray, live play vs. Maia-2/UCI with optional clock, and Phase 2 Ariadne PV-Sweep + 1-click LLM fact report export.
