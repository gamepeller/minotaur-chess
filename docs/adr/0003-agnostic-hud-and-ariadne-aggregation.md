# ADR-0003: Data-Model-Agnostic `@minotaur-chess/hud` & Composable `@minotaur-chess/ariadne` Aggregation

- **Status:** Accepted
- **Date:** 2026-12-11
- **Scope:** `ariadne/`, `hud/`, `web/`, and cross-tool data flow (`telemetry/ → ariadne/ → web/ → hud/`)
- **Supersedes:** The `hud/` type-coupling and UI-bucketing ownership clauses in [ADR-0001](0001-minotaur-architecture-and-provenance.md) (`D1`, `D3`, `D4.2`)

---

## 1. Context

In the initial baseline ([ADR-0001](0001-minotaur-architecture-and-provenance.md)), `@minotaur-chess/hud` directly imported `@minotaur-chess/telemetry` types and `chess.js`, embedding:
- All semantic aggregation (39-term label/bucket maps, ad hoc synthetic `+30/+35/+20` centipawn badge blending, tactical note synthesis, combat tallies, square outpost/hole rules, king-danger zone activation, and passed-pawn runways),
- Minotaur-specific visual mapping (`hudViewModel.ts`, `TelemetryInspectorPanel.tsx`, `OnePlyEvalBar.tsx`, `controlSdfWash.ts`, `SquareHudLayer.tsx`), and
- App-specific game/engine modules (`engineTypes.ts`, `fenUtils.ts`, `gamePositionState.ts`, `boardLayout.ts`, `MaiaMovesPanel.tsx`, `UciEngineNotice`) — creating an inverted dependency where `web/src/engines/` imported its own engine types from `@minotaur-chess/hud`.

This blurred three distinct concerns: **chess semantic synthesis**, **app-specific visual mapping**, and **reusable chessboard UI & shader primitives**.

---

## 2. Decisions

### D1 — Linear Four-Layer Data Flow (`telemetry/ → ariadne/ → web/ → hud/`)
- **`telemetry/`** emits raw, searchless 0/1-ply facts (`PositionTelemetry`, `MovePreview`) in canonical `w`/`b` POV.
- **`ariadne/`** consumes `PositionTelemetry` JSON (plus optional external engine PVs/deep evals from `web/` or any headless JS/Python caller) and emits orientation-agnostic, UI-free chess semantics in canonical `w`/`b` POV.
- **`web/`** composes `telemetry/`, `ariadne/`, and browser UCI/Maia engines, owns the Minotaur→HUD translation adapter (`web/src/minotaur/`), and passes orientation-aware declarative visual props into `@minotaur-chess/hud`.
- **`hud/`** is a **100% data-model-agnostic** React chessboard, SVG overlay, SDF shader, and widget primitive library usable by any chess engine or data schema.

### D2 — Composable `ChessFact` Architecture in `@minotaur-chess/ariadne`
- Normalize every single-position signal into one uniform, orientation-agnostic `ChessFact` stream indexed by a flat 55-entry `FACT_CATALOG` (39 pure Arasan HCE terms verified 1:1 against `telemetry/contracts/terms.json`, 3 eval rollups `material_balance`/`king_danger`/`tactical_see_balance`, and 13 non-eval 1-ply tactical/king/terrain facts).
- Keep real engine centipawns (`cp`) strictly separate from SEE magnitudes (`seeCp`) and lossless eval accounting (`inEval`) — retiring synthetic blended weights (`+30/+35/+20`) and hardcoded 4-bucket UI groupings (`padlocks`/`swords`/`shields`/`wash`).
- Provide composable extractors (`extractAtomicFacts`, `extractRollupFacts`, `extractFacts`), pre-indexing (`indexFacts`), four lossless projections (`projectByDomain`, `projectByHorizon`, `projectByRole`, `computeFactSalience` / `projectBySalience`), and canonical `w`/`b` spatial helpers (`getSquareCombatTally`, `getPassedPawnRunways`, `getActiveKingDangerZones`).
- Retain `import type` only from `@minotaur-chess/telemetry` with zero runtime dependency on WASM, React, or DOM.

### D3 — Strictly Data-Model-Agnostic `@minotaur-chess/hud`
- Remove `@minotaur-chess/telemetry` (from `peerDependencies`, `peerDependenciesMeta`, `devDependencies`) and `chess.js` (from `dependencies`) from `hud/package.json`, leaving `react-chessboard` as `@minotaur-chess/hud`'s sole runtime dependency.
- Generalize board and shader modules to take declarative visual parameters only:
  - `squareGeometry.ts` (grid coordinates, island edge/concave masks, SVG perimeter paths)
  - `sdfWash.ts` (two-channel 64-square SDF texture shader over generic `SdfFieldSample[]` with configurable palettes)
  - `SquareVisualLayer.tsx` (`SquareUnderlay` & `SquareOverlay` taking declarative islands, glows, tints, radial marks, stackable outlines, corner badges, pip meters, dots, and pills)
  - Unified `EvalBar.tsx` + `evalMath.ts` (handling both classic and comparison/preview evaluation bars with zero UCI or telemetry knowledge)
  - `HudChrome.tsx` (`HudToggleChip`, `HudKeySwatch`, `HudKeyRow`), `ChessBoardView.tsx`, `HudOverlay.tsx`, `BoardColorPicker.tsx`, `boardColors.ts`, `squareHoverTracker.ts`.
- Enforce zero references to `@minotaur-chess/telemetry`, `@minotaur-chess/ariadne`, `chess.js`, or `onnxruntime-web` across all of `hud/src/` and `hud/package.json` via `hud/src/hudIsolation.test.ts` (runs in both monorepo and sandbox CI).

### D4 — Minotaur Adapter & Game/Engine Ownership in `web/`
- Relocate `engineTypes.ts` (with UCI score normalization), `fenUtils.ts`, `gamePositionState.ts`, `boardLayout.ts`, `MaiaMovesPanel.tsx`, and `UciEngineNotice.tsx` (plus their unit tests) into `web/src/engines/` and `web/src/game/`.
- House the Minotaur→HUD translation adapter (`hudAdapter.ts`), Ariadne-backed inspector (`MinotaurInspectorPanel.tsx`), and preset positions (`presetPositions.ts`) under `web/src/minotaur/`.

---

## 3. Consequences

- `@minotaur-chess/hud` can be adopted independently by any chess application regardless of its analysis schema or backend.
- `@minotaur-chess/ariadne` provides a single, lossless, UI-free semantic foundation for both `minotaur-web` (Phase 1.1 UI composition overhaul) and headless multi-ply PV-Sweep / motif / LLM report synthesis (Phase 2).
- `web/` cleanly resolves all `w`/`b` → `friendly`/`enemy` orientation mapping and visual channel assignments in one place (`web/src/minotaur/`).
