# Minotaur HUD (`hud/` · `@minotaur-chess/hud`)

**Zero-semantic, 0-runtime-dependency** React 19 chess renderer, fixed-function Two-Stage Chess Shader Pipeline, and peripheral UI primitive library — usable with any chess engine or analysis schema.

`@minotaur-chess/hud` has **0 runtime dependencies** (`react` and `react-dom` peerDependencies only; `react-chessboard` was retired in [ADR-0005](../docs/adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)). It has **zero imports** (not even `import type`) from `@minotaur-chess/telemetry`, `@minotaur-chess/ariadne`, `web/`, `onnxruntime-web`, or `react-chessboard`, and **zero chess evaluation/scoring semantics** — enforced recursively across all subdirectories by `hud/src/hudIsolation.test.ts` ([ADR-0003](../docs/adr/0003-agnostic-hud-and-ariadne-aggregation.md), [ADR-0005](../docs/adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)). Consuming apps like `web/` bind their chess domain outputs into `@minotaur-chess/hud`'s generic buffers, Pipeline IR, and widget props.

---

## Modules

### Native Board & Permissive Piece Sets (`hud/src/board/`)
- **`ChessBoardStage.tsx`:** Native Pointer-Event 8×8 chessboard (`setPointerCapture`, `O(1)` hit-test, 144 Hz drag, click-to-move, live-preview right-click square highlights and arrows, chorded right-click drag cancel, double-`rAF` FLIP move animations, and native `Z3_PIECE` piece mods & ghost rendering).
- **`fenPlacement.ts` & `boardGeometry.ts`:** Resilient ~15-line FEN field-0 parser (renders partial/kingless probe boards cleanly) and `a1..h8` ↔ `(file, rank)` / orientation / hit-test math.
- **`boardColors.ts`:** Curated board palettes (`Classic Wood`, `Slate`, `Walnut`, `Emerald`, `Midnight`), contrast math, and parameterized `localStorage` persistence (`storageKey` defaults to `'hud:board-colors:v1'`).
- **`pieceSets/` (`index.tsx`, `chessnut.ts`, `spatial.ts`):** Built-in extensible piece-set registry with two verified permissive SVG sets:
  - **Chessnut** (`LexLuengas/chessnut-pieces`, Copyright 2015 Alexis Luengas, **Apache License 2.0**)
  - **Spatial** (`maurimo/chess-art` `spatial/`, Copyright Maurizio Monge, **MIT License**)

### Two-Stage Fixed-Function Chess Shader Pipeline (`hud/src/pipeline/`)
- **`ir.ts` & `builder.ts`:** Serializable JSON Pipeline IR (`Uniforms`, `CellBuffers`, `EdgeBuffers`, `EntityBuffers`, `GridExpr`, `LiftOp`, `SubpixelExpr`, `MaterialSpec`, `PassSpec`, `TechniqueSpec`) + 1:1 Fluent TS Shader Builder.
- **`stencils.ts`, `fieldOps.ts`, `fieldLifts.ts`:** Built-in `Mask64` geometry stencils (`LIGHT_SQUARES`, `DARK_SQUARES`, `CENTER_4`, `EXTENDED_CENTER`, `BOARD_RIM`, etc.), pure `Float32Array` 8×8/`N×N` ALU + morphological ops, and spatial lifts (`diffuse` isotropic/ortho/diag, exact `O(W·H)` 2-pass Felzenszwalb-Huttenlocher `edt`/`sdf`, `nearest`, `isoContour`).
- **`rasterBackend.ts`:** Pluggable `FieldRasterBackend` seam (+ optional `time` uniform) with zero-dep `CpuCanvasRasterBackend` default (zero-GC scratch pools, W3C `multiply`/`screen` partial-alpha compositing, O(1) cached composite identity on hover; ready for an optional MIT PixiJS v8 WebGL/WebGPU backend).
- **`passRunner.ts` & `compositor.ts`:** Frequency-partitioned pass caching (`position` / `hover` / `drag` / `time`) and Per-Pass Final Compositor resolving stacked rasters (`Z0_FIELD`), ortho/diag regions & SVG `<pattern>` hatches (`Z1_REGION`), auto-nested square frames (`Z2_FLOOR`), merged piece mods/ghosts (`Z3_PIECE`), 7-anchor token slots (`Z4_TOKEN`), and unified-halo vectors with automatic symmetric opposing arcs for parallel edges (`Z5_VECTOR`).
- **`renderers/`:** `FieldCanvasLayer`, `RegionSvgLayer`, `FloorSvgLayer`, `TokenOverlayLayer`, and `VectorSvgLayer`.
- **`styles/hudAnimations.css`:** GPU-composited SVG/CSS attention keyframes (`pulse`, `marching-ants`, `fade-in`) gated by `reducedMotion`.

### Plain Zero-Semantic Peripheral Primitives (`hud/src/widgets/`)
- **`AxisTrack`:** Generic 1D `[0..1]` track supporting stacked colored/hatched `spans[]`, `ticks[]`, `callouts[]`, vertical/horizontal orientation, `reverse`, and hover callbacks.
- **`PipTrack`:** Generic segmented pip counter.
- **`MiniGrid`:** Generic `R×C` interactive cell grid.
- **`HudChip` & `LegendRow`:** Generic pill/toggle chips and keyboard-accessible legend rows.
- **`PassSwatch`:** Executes any Pipeline `PassSpec` live against a synthetic 2×2 probe board.
- **`PiecePicker`:** Generic piece chooser popover (e.g., pawn promotion).
- **`BoardColorPicker`:** Curated palette selector + HSV color picker (`BoardColorPickerPanel`, `BoardSwatchIcon`).

---

## Styling & Consumption Notes

- **Tailwind CSS v4:** Consuming apps using Tailwind v4 scan `@minotaur-chess/hud` source classes via `@source "../../hud/src";` (see [web/src/index.css](../web/src/index.css)).
- **Animation Keyframes:** Import `@minotaur-chess/hud/styles/hudAnimations.css` in your app entrypoint to enable pipeline attention animations (`reducedMotion`-aware).

---

## Development

```sh
pnpm --filter @minotaur-chess/hud typecheck
pnpm --filter @minotaur-chess/hud test
pnpm --filter @minotaur-chess/hud build
```
