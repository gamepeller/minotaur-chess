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

- **`web/src/hud-engine/`:** Sole Minotaur→HUD semantic-to-visual binder ([ADR-0005](../docs/adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)): canonical Ariadne buffer binder (`ariadneToBuffers.ts`, ~30 typed channels), **21** Fluent TS shader techniques across 6 groups (`techniques/{territory,tactics,structure,colorComplex,endgame,dynamic}.ts`), **8** presets (`presets.ts`), Hold-to-Peek stack (`peekHotkeys.ts`: `Tab/C/P/L/E`), `boardModel.ts`, `spotlightMasks.ts`, `theme.ts`, and `evalAdapters.ts` (UCI + 1-Ply + Drag Preview + Phase 2 PV-Sweep hook → `<AxisTrack>`).
- **`web/src/workspace/`:** 2-layer 4-rail Sovereign Board (`top` Macro RTS, `left`/`right` `evalBarMode: 'disagreement' | 'split' | 'both'`, optional `bottom` Color Complex strip), high-density `flexlayout-react` shell, and per-host Overlay Widget docking system (`WorkbenchShell.tsx`, `SovereignBoardLayer.tsx`, `TopDockRail.tsx`, `OverlayWidgetSystem.tsx`, `overlayWidgets.ts`, `panelRegistry.ts`, `layoutModel.ts`, `flexlayoutTheme.css`, `WorkspaceActionsContext.tsx`).
- **`web/src/state/`:** 5-slice FEN-gated `zustand` workbench store (`workbenchStore.ts`, `WorkbenchStoreProvider.tsx`, `slices/{gameSlice,analysisSlice,hudSlice,workspaceSlice,engineSlice}.ts`) isolating 144 Hz board hover updates from unrelated panels.
- **`web/src/panels/`, `web/src/widgets/` & `web/src/components/`:** **12** granular dockable FlexLayout panels (`PositionSummary`, multi-instance sticky/pinnable `SquareReceipt`, `MovePreview`, `LiveContext`, `ColorComplex`, **Shader Lab** [`HudControls`], standalone `<PassSwatch>`-backed `VisualKey`, `BoardMirror`, `Position`, `UciEngine`, `Maia`, `EngineSettings`), **9** Overlay Widgets (`board-controls`, `board-stage-tools`, `hud-quick` with 1-click Active Recall, `engine-status`, `macro-rts`, `color-complex`, `eval-disagreement`, `eval-uci`, `eval-1ply`), and chess eval bar / board surface components (`EvalBar.tsx`, `MinotaurBoardSurface.tsx`, `WorkbenchPrimitives.tsx`).
- **`web/src/minotaur/`:** Pure-TS Interaction FSM (`interactionFsm.ts`) and CC0 Lichess-backed preset positions (`presetPositions.ts`, 1:1 synced with `telemetry/fixtures/lichess_corpus.json`).
- **`web/src/game/`:** Transactional `chess.js` game state (`gamePositionState.ts`), FEN/EPD sanitization & candidate UCI helpers (`fenUtils.ts`), Maia auto-reply helpers (`boardLayout.ts`), random position client (`randomFenClient.ts`), and Maia/UCI subviews (`MaiaMovesPanel.tsx`, `UciEngineNotice.tsx`).
- **`web/src/engines/`:** Root-mounted headless runtime controllers (`EngineControllers.tsx`, `useEngineRuntime.ts`), chess eval math (`evalMath.ts`), and browser WASM/ONNX worker adapters (`telemetryRuntime.ts`, `uciWorkerClient.ts`, `uciWasiHost.ts`, `maiaWorkerClient.ts`, `maiaCodec.ts`, `engineTypes.ts`, `engineConfig.ts`).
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

See [docs/roadmap.md](../docs/roadmap.md), [ADR-0004](../docs/adr/0004-sovereign-board-flexlayout-workbench.md), and [ADR-0005](../docs/adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md) for active Phase 1.4–2 work: live Chromium HUD visual calibration & ergonomics pass, wiring all `v0.4.0` telemetry terms & 70 Ariadne facts into inspector panel readouts, PGN/move-tree navigation & Ply-Scrubbing X-Ray, live play vs. Maia-2/UCI with optional clock, and Phase 2 Ariadne PV-Sweep (including color-coded compensation slices inside the Disagreement Eval Bar) + 1-click LLM fact report export.
