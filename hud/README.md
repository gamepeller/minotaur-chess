# Minotaur HUD (`hud/` · `@minotaur-chess/hud`)

**100% data-model-agnostic** React 19 chessboard, SVG overlay, SDF shader, and generic HUD widget library — usable with any chess engine or analysis schema.

`@minotaur-chess/hud` has **zero imports** (not even `import type`) from `@minotaur-chess/telemetry`, `@minotaur-chess/ariadne`, `chess.js`, `web/`, or `onnxruntime-web` (enforced by `hud/src/hudIsolation.test.ts`; see [ADR-0003](../docs/adr/0003-agnostic-hud-and-ariadne-aggregation.md)). Its sole runtime dependency is `react-chessboard`. Consuming apps like `web/` translate their chess domain outputs into `@minotaur-chess/hud`'s declarative visual props.

---

## Current Modules

- **Board, Geometry & Shaders:**
  - `ChessBoardView` — Ref-stabilized wrapper around `react-chessboard` v5 (MIT) with sibling SVG overlay (`HudOverlay`) and per-square underlay/overlay slots.
  - `HudOverlay` — Board-wide SVG arrows & solid/dashed lines (`HudOverlayLine[]`).
  - `squareGeometry` — Algebraic ↔ visual grid coordinates, orientation-aware outer-perimeter multi-square island edge/concave masks (`computeIslandGeometry`), and SVG perimeter path generation (`buildIslandPerimeterPath`).
  - `sdfWash` — Two-channel 64-square Signed-Distance-Field texture shader (`computeSdfWashRgba`, `buildSdfWashDataUrl`) over generic `SdfFieldSample[]` with configurable RGB palettes and channel filtering.
  - `SquareVisualLayer` — Declarative `SquareUnderlay` (SDF wash slice, multi-square islands, soft inner glow, flat tints, 4-way `RadialRoundedRingMarks`, stackable `outlines[]`, hover frame) and `SquareOverlay` (`badges[]` with `SquareIconGlyph`, bottom segmented pip meter, center indicator dot, bottom pill).
  - `squareHoverTracker` — Reconciles square hover enter/leave transitions reliably across drags.
- **Generic Widgets & Utilities:**
  - `EvalBar` + `evalMath` — Unified vertical evaluation bar supporting interactive unloaded/error CTA state, loading pulse, logistic White-relative fill, projected move preview marker line, centered delta badge, and opposite-end tag.
  - `HudChrome` — Reusable `HudToggleChip`, `HudKeySwatch`, and keyboard-accessible `HudKeyRow` legend primitives.
  - `BoardColorPicker` + `boardColors` — Curated board palettes, HSV color picker, contrast math, and `localStorage` persistence.

---

## Phase 1.1+ Composition Direction

Now that Phase 1.0 extracted all chess semantics into `@minotaur-chess/ariadne` and all Minotaur-specific wiring into `web/src/minotaur/`, **Phase 1.1+** builds generic composition primitives inside `hud/` (see [docs/roadmap.md](../docs/roadmap.md)):

- Declarative, self-registering board layer primitives and conflict-free interaction hooks (hover, drag, click-to-move, promotion picker, hold-to-peek hotkeys, ply-scrubbing)
- Permissive piece SVG sets (**Chessnut** Apache-2.0, **Fantasy / Spatial** MIT)
- Generic macro bars, pawn-skeleton dimming, ghost-piece overlays, endgame boxes, and pure-prop chart primitives (ready for Phase 2 Ariadne PV-Sweep series).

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
