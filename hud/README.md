# Minotaur HUD (`hud/` · `@minotaur-chess/hud`)

Modular React 19 UI library for perceptual chess boards, lossless telemetry inspection, and analysis widgets — consuming plain JSON props with zero hard runtime dependency on `telemetry/`, `ariadne/`, `web/`, or `onnxruntime-web`.

`@minotaur-chess/hud` owns all visual buckets (`padlocks`, `swords`, `shields`, `wash`), centipawn quantization, labels, tactical badge synthesis, board layers, and composable presets so UI experiments never require recompiling `minotaur_telemetry.wasm`.

---

## Current Modules

- **Board & Overlays:**
  - `ChessBoardView` — Ref-stabilized wrapper around `react-chessboard` v5 (MIT) with sibling SVG overlay (`HudOverlay`) and per-square underlay/overlay slots.
  - `SquareHudLayer` (`SquareUnderlay`, `SquareOverlay`) + `controlSdfWash` — Outline-free SDF net-control territory wash, multi-square island perimeters (threatened king zones, passed-pawn runways), inner glows, radial marks, composable outlines, corner badges, king 3-pip armor bar, and live drag SEE indicators.
  - `squareHoverTracker` — Reconciles square hover enter/leave transitions reliably across drags.
- **Inspector, Bars & Panels:**
  - `TelemetryInspectorPanel` — Layer toggles, hover-to-solo visual key, resting position summary, lossless hovered square/piece centipawn receipt, Combat Tally, and drag-preview diff breakdown.
  - `OnePlyEvalBar`, `EvalBar` (+ `UciEngineNotice`), `MaiaMovesPanel`, `BoardColorPicker`.
- **Pure View-Models & Helpers:**
  - `hudViewModel` (39 term labels, default bucket map, ambient map, hover/drag sightlines, solo filters), `evalMath`, `gamePositionState`, `fenUtils`, `boardLayout`, `boardColors`, `engineTypes`.

---

## Phase 1 Priority: UI Composition Overhaul

As documented in [docs/roadmap.md](../docs/roadmap.md#phase-1--frontend-composition-modularity--workbench-power-hud--web), the top priority for `hud/` is refactoring the initial prototype (`hudViewModel.ts`, `TelemetryInspectorPanel.tsx`, `SquareHudLayer.tsx`) into clean, extensible abstractions before expanding features:

- Declarative, self-registering board layers (rendering, toggles, solo-preview, hotkeys, and visual legend derived from one source)
- Unified conflict-free interaction handling (hover, drag, click-to-move, promotion picker, solo-preview, hold-to-peek hotkeys, ply-scrubbing)
- First-class composable presets (`"1-Ply Facts"`, `"Tactics"`, `"Positional"`, `"Full Workbench"`, custom profiles)
- Permissive piece SVG sets (**Chessnut** Apache-2.0, **Fantasy / Spatial** MIT), Macro RTS Top-Bar, Pawn Skeleton isolation, Ghost Plans, and Phase 2 PV-Sweep charts (via pure prop interfaces).

---

## Styling & `react-chessboard` Caveats

- **Tailwind CSS v4:** Consuming apps using Tailwind v4 scan `@minotaur-chess/hud` source classes via `@source "../../hud/src";` (see [web/src/index.css](../web/src/index.css)).
- **`react-chessboard` v5:** Always keep `react-chessboard` wrapped behind `ChessBoardView.tsx`, keep drag callbacks behind refs, preserve `reconcileSquareHover`, and reserve built-in `options.arrows` exclusively for player right-click arrows.

---

## Development

```sh
pnpm --filter @minotaur-chess/hud typecheck
pnpm --filter @minotaur-chess/hud test
pnpm --filter @minotaur-chess/hud build
```
