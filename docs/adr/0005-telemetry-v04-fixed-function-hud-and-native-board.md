# ADR-0005: `telemetry/` `v0.4.0` Geometry Elevation, Zero-Dep Native Board & Fixed-Function Chess Shader Pipeline

- **Status:** Accepted
- **Date:** 2026-12-14
- **Scope:** `telemetry/` (`v0.4.0`), `ariadne/`, `hud/`, `web/`
- **Supersedes:**
  - The `react-chessboard` runtime dependency, `EvalBar`/`evalMath` package ownership, and strict no-`chess.js`-in-`hud` clauses in [ADR-0003](0003-agnostic-hud-and-ariadne-aggregation.md) (`D3`)
  - The legacy `layerRegistry.ts`, `hudAdapter.ts`, and `eval-uci`/`eval-1ply` FlexLayout panel clauses in [ADR-0004](0004-sovereign-board-flexlayout-workbench.md) (`D1`–`D3`)

---

## 1. Context

After [ADR-0003](0003-agnostic-hud-and-ariadne-aggregation.md) and [ADR-0004](0004-sovereign-board-flexlayout-workbench.md), the four packages were mechanically decoupled, yet three structural flaws remained:

1. **Ad hoc visual coupling inside `hud/` and `web/`:** `SquareVisualLayer`, `sdfWash`, and `HudOverlay` mirrored specific ad hoc Minotaur visual cues (and leaked chess scoring math via `EvalBar`/`evalMath` in `hud/`), while `sdfWash` produced smoothed square blobby halos with a neutral moat rather than a true continuous bipolar field. Adding new overlays (color-complex diagonal washes, good/bad bishops, masked batteries, skewers, Rule of the Square, Knight-hop BFS) meant growing bespoke React switches rather than composing primitives.
2. **External board wrapper friction:** Wrapping `react-chessboard` v5 forced ref stabilization, hover-tracker reconciliation, and awkward `squareRenderer` layering while still preventing native piece-level transforms (`Z3_PIECE` dimming, tinting, ghost pieces) and crisp live drag/right-click interaction.
3. **Misplaced 0/1-ply geometry and semantics:** Objective 0/1-ply chess facts (fixed/candidate pawns, connected rooks, raw color-complex & bishop-pawn alignment, masked batteries, skewers, passed-pawn promotion clocks, Rule of the Square, king opposition) did not belong as reimplemented TS bitboard code in `web/` or `ariadne/`, while semantic piece/square summaries still lived inline inside `web/src/minotaur/hudAdapter.ts`.

---

## 2. Decisions

### D1 — `telemetry/` `v0.4.0`: Objective 0/1-Ply Board Geometry & Category A Ray Tactics

Elevate all objective, threshold-free, color-mirror-symmetric 0/1-ply board geometry and Category A ray tactics into the standalone C++20 WASM core (`minotaur_telemetry.wasm`, ~282 KB), strictly isolated from `hce_arasan.{h,cpp}` (zero changes to the 39 Arasan HCE terms or exact `in_tev` / `total_1ply_cp` invariants):

- **Pawn & Development Geometry:** `sides.{w,b}.pawns.fixed[]` (structural pawn-vs-pawn fixation), `sides.{w,b}.pawns.candidate_passed[]`, and `sides.{w,b}.development.rooks_connected`.
- **Raw Color Complex & Bishop Alignment (zero quality labels):** `sides.{w,b}.color_complex.{light,dark}` (`bishops`, `pawns`, `fixed_pawns`, `enemy_pawns`, `holes`, `control_net`, `center_control_net`) and nullable `pieces[].bishop_context` (`complex`, `unopposed`, `same_color_own_pawns`, `same_color_fixed_pawns`, `enemy_same_color_pawns`, `on_long_diagonal`).
- **Category A Ray Tactics (`tactics`):** `tactics.masked_batteries[]` (friendly blocker able to legally vacate a slider ray onto a high-value enemy target or King) and `tactics.skewers[]` (direct unpinned slider attack onto a threatened front piece with a behind target along the same ray).
- **Endgame Geometry (`endgame`):** `endgame.passed_pawns[]` (`sq`, `promo_sq`, `plies_to_queen`, `blocked`, `promo_controlled_by_enemy`, tempo + 2nd/7th-rank double-push-adjusted `rule_of_square`, pawn-endgame `key_squares[]`) and `endgame.opposition` (`none | direct_w | direct_b | diagonal_w | diagonal_b | distant_w | distant_b`).
- **Lockstep Versioning & Real-Corpus Testing:** Bump C++, Draft 2020-12 JSON Schemas, `@minotaur-chess/telemetry`, `minotaur-telemetry` (Python `wasmtime`), and `ariadne` (`SUPPORTED_TELEMETRY_SCHEMA_VERSION`) together to `0.4.0`. Replace hand-typed test FENs across TS, Python, Ariadne, and web with a single CC0-1.0 real Lichess corpus (`telemetry/fixtures/lichess_corpus.json`, 94 real games / 27 curated slots) plus an independent `chess.js` geometric oracle and programmatic legal-move builders.

### D2 — `@minotaur-chess/ariadne`: Semantic Synthesis, Relocated Summaries & 70-Entry `FACT_CATALOG`

Keep all semantic thresholds, classifications, and read-models in canonical `w`/`b` space inside `@minotaur-chess/ariadne` (zero WASM runtime coupling, zero React/DOM/visual coupling):

- **Relocated Summaries & Geometry:** Move inline `web/` signal/terrain aggregation into `ariadne/src/summaries.ts` (`summarizePieceSignals`, `summarizeSquareTerrain`) and add `computeKnightHopGrid` to `ariadne/src/geometry.ts`.
- **New `v0.4.0` Semantic Synthesis Modules:**
  - `ariadne/src/colorComplex.ts` (`analyzeColorComplexes`): 5-tier bishop quality (`dominant | good | neutral | restricted | bad`), complex dominance severity (`0 | 1 | 2`), 4-diagonal weak-square connected components, `bishopConfiguration`, and plain-English `reasons[]`.
  - `ariadne/src/macroMetrics.ts` (`computeMacroMetrics`): Center Diamond (`d4/e4/d5/e5`), Development + Castling + `rooks_connected`, Space & Safe-Mobility ratios, Pawn Skeleton metrics, and Mutual Tactical Tension (`bothSidesSevereExposure >= 200 cp`).
  - `ariadne/src/endgameGeometry.ts` (`analyzeEndgameGeometry`): Race tempo delta (`Δ_clock`), unstoppable passers, opposition & key-square summary.
- **Expanded `FACT_CATALOG` (55 → 70 entries):** Add 15 canonical non-eval facts (`inEval: false`, `cp: null` — 28 non-eval facts total alongside 39 HCE terms and 3 rollups): `dominant_bishop`, `good_bishop`, `restricted_bishop`, `bad_bishop_structural`, `unopposed_bishop`, `color_complex_weakness`, `color_complex_dominance`, `masked_battery`, `skewer`, `zero_flight_king`, `trapped_rim_knight`, `candidate_passed_pawn`, `mutual_tactical_tension`, `passed_pawn_outside_square`, and `king_opposition`. Exact lossless `inEval` sums and exact rank-mirror symmetry are verified across all 94 Lichess positions (+94 mirrors).

### D3 — Retiring `react-chessboard` & Zero-Semantic `@minotaur-chess/hud` (0 Runtime Deps)

- **Retire `react-chessboard` completely:** `@minotaur-chess/hud` drops to **0 runtime dependencies** (`react` and `react-dom` peerDependencies only).
- **Native Pointer-Event `ChessBoardStage` (`hud/src/board/`):** Owns the 8×8 board, `O(1)` bounding-rect hit-testing, 144 Hz pointer-captured drag, click-to-move, live-preview right-click marks and arrows, chorded right-click drag cancel, double-`rAF` FLIP move animations, and native `Z3_PIECE` rendering (`ENTITY_MOD` opacity/tint/scale + ghost pieces).
- **Bundled Permissive Piece Sets (`hud/src/board/pieceSets/`):** Ship **Chessnut** (`LexLuengas/chessnut-pieces`, Apache License 2.0, Copyright 2015 Alexis Luengas) and **Spatial** (`maurimo/chess-art`, MIT License, Copyright Maurizio Monge) with file-header provenance and an extensible caller registry.
- **Strict Zero-Semantic Boundary:** Relocate chess evaluation math and the eval-bar wrapper (`evalMath.ts`, `EvalBar.tsx`) out of `hud/` into `web/` (`web/src/engines/evalMath.ts`, `web/src/components/EvalBar.tsx`). `@minotaur-chess/hud` retains only the generic 1D `<AxisTrack>` primitive. Tighten `hud/src/hudIsolation.test.ts` to scan all subdirectories recursively and forbid static, dynamic, or side-effect imports of `@minotaur-chess/{telemetry,ariadne}`, `web/`, `onnxruntime-web`, or `react-chessboard`, as well as chess evaluation identifiers (`scoreCp`, `scoreMate`, `evalToWhitePercent`, `formatEvalScore`).
- **Chess Renderer Clause:** Because `@minotaur-chess/hud` is unapologetically a chess renderer rather than a generic board-game toolkit, ADR-0003's categorical ban on `chess.js` in `hud/` is relaxed: `chess.js` (BSD-2) is permitted in `hud/` in the future if a board interaction genuinely requires it, though core FEN field-0 rendering (`fenPlacement.ts`) stays dependency-free (~15 lines) so partial/kingless probe swatches render cleanly.

### D4 — Two-Stage Fixed-Function Chess Shader Pipeline, Final Compositor & Peripheral Kit

- **Two-Stage Field Pipeline (`hud/src/pipeline/`):**
  - `GridExpr [8×8]` → Lift (`diffuse` isotropic/ortho/diag, exact `O(W·H)` 2-pass Felzenszwalb-Huttenlocher `edt`/`sdf`, `nearest`, `isoContour`) → `SubpixelExpr [N×N]` with continuous bipolar color ramps (eliminating `sdfWash.ts`'s neutral-zone moat).
  - Serializable JSON Pipeline IR (`ir.ts`) + 1:1 Fluent TS Builder (`builder.ts`) + built-in `Mask64` stencils (`stencils.ts`).
  - Frequency-partitioned per-pass caching (`position` / `hover` / `drag` / `time` in `passRunner.ts`) so 144 Hz hover triggers zero static raster recomputation.
  - **Per-Pass Final Compositor (`compositor.ts`):** Every pass writes an isolated `PassOutput`; the final compositor dynamically resolves stacked rasters (`Z0_FIELD`), ortho/diag regions & SVG `<pattern>` hatches (`Z1_REGION`), auto-nested square frames (`Z2_FLOOR`), merged piece mods/ghosts (`Z3_PIECE`), 7-anchor token slots (`Z4_TOKEN`), and unified-halo vectors with automatic symmetric opposing arcs for parallel edges (`Z5_VECTOR`).
  - **Pluggable `FieldRasterBackend` (`rasterBackend.ts`):** Default `CpuCanvasRasterBackend` runs on zero-GC `Float32Array` scratch pools with W3C `multiply`/`screen` blending and O(1) cached composite identity on hover; an optional MIT **PixiJS v8** WebGL/WebGPU backend can drop in behind `FieldRasterBackend` (+ `time` uniform) later without changing IR or `web/`. Attention animations (`pulse`, `marching-ants`, `fade-in`) use GPU-composited SVG/CSS keyframes (`hud/src/styles/hudAnimations.css`) gated by `reducedMotion`.
- **Plain Zero-Semantic Peripheral Primitives (`hud/src/widgets/`):** Keep peripheral UI outside the shader DSL as composable React primitives (`<AxisTrack>`, `<PipTrack>`, `<MiniGrid>`, `<HudChip>`, `<LegendRow>`, `<PassSwatch>`, `<PiecePicker>`, `<BoardColorPicker>`) with optional hover callbacks writing `soloPass` or `highlightMask` back into board uniforms.

### D5 — `web/src/hud-engine/`, Disagreement Eval Bar, 4-Rail Sovereign Board & Sliced Store

- **Single Semantic-to-Visual Binder (`web/src/hud-engine/`):** Retires `web/src/minotaur/{hudAdapter,layerRegistry}.ts` in favor of `ariadneToBuffers.ts` (~30 typed semantic channels), **21** Fluent TS shader techniques across 6 groups (`territory`, `tactics`, `structure`, `colorComplex`, `endgame`, `dynamic`), **8** presets (`lab`, `tactics`, `positional`, `color-complex`, `pawn-skeleton`, `endgame`, `active-recall`, `quiet`), Hold-to-Peek hotkeys (`Tab/C/P/L/E`), interactive `<PiecePicker>` promotion popover, and upgraded **Shader Lab** + **Visual Key** panels with auto-generated IR controls, live `<PassSwatch>` previews, and JSON preset import/export.
- **4-Rail `SovereignBoardLayer` & Disagreement Eval Bar:** Generalizes the board frame to a 3×3 4-rail grid (`top` Macro RTS strip, `left`/`right` `evalBarMode: 'disagreement' | 'split' | 'both'`, optional `bottom` Color Complex strip). Ships `DisagreementEvalBarView` (`web/src/hud-engine/evalAdapters.ts` over `<AxisTrack>`) combining FEN-gated UCI eval and 1-Ply eval with a hatched horizon-divergence interval, `UCI`/`1P`/drag ticks, and a `Δ` callout — ready for Phase 2 Ariadne PV-Sweep compensation sub-spans with zero `hud/` changes. Moves standalone detachable eval bars (`eval-disagreement`, `eval-uci`, `eval-1ply`) from full FlexLayout panels into lightweight overlay widgets (12 FlexLayout panels + 9 Overlay Widgets total).
- **Sliced Zustand Store & FEN-Gated Analysis:** Splits `workbenchStore.ts` into 5 slices (`gameSlice`, `analysisSlice`, `hudSlice`, `workspaceSlice`, `engineSlice`) and gates both 1-ply telemetry and UCI eval snapshots by `sourceFen === game.fen`.

---

## 3. Consequences

- **Clean single home per concept:** Objective 0/1-ply geometry lives once in C++ WASM (`telemetry/` `v0.4.0`, shared by TS & Python); semantic thresholds & synthesis live once in `ariadne/`; generic chess rendering & peripheral primitives live in zero-dep `hud/`; visual binding & workbench UX live in `web/`.
- **Expressive dev velocity without tech debt:** New board cues compile from small declarative Fluent TS techniques into serializable Pipeline IR, automatically gaining Shader Lab sliders, live `<PassSwatch>` legends, hover-to-solo, and dynamic overdraw composition.
- **Deferred cleanly to dedicated follow-up tasks:** Visual calibration/ergonomics tuning across palettes and presets, wiring all new `v0.4.0`/70-fact readouts into the text inspector panels, an optional Tier 3 textual DSL expression parser, and an optional PixiJS v8 `FieldRasterBackend` are tracked cleanly in [docs/backlog.md](../backlog.md) and [docs/roadmap.md](../roadmap.md).
