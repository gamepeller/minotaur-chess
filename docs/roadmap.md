# Minotaur Chess — Phased Roadmap

Product philosophy and tool boundaries live in [architecture.md](architecture.md); the priority × complexity backlog and deferred items live in [backlog.md](backlog.md); curated references and licensing rules live in [sources.md](sources.md).

---

## Current Baseline

- **`telemetry/` (`v0.4.0`, package & schema in lockstep):** Standalone `minotaur_telemetry.wasm` (`~282 KB`), isolated faithful Arasan v22.3.0 HCE (39 pure terms, 107/113 params), pin-aware SEE, 1-ply tactics, drag-preview diffs, stronger-side-aware `endgame_draw_scale` + `endgame_draw_reason`, plus `v0.4.0` objective geometry & Category A ray tactics (`pawns.{fixed,candidate_passed}`, `rooks_connected`, raw `color_complex` & `bishop_context`, `tactics.{masked_batteries,skewers}`, `endgame.{passed_pawns,opposition}` including `direct`/`diagonal`/`distant`), Draft 2020-12 JSON Schemas, real CC0 Lichess test corpus (`telemetry/fixtures/lichess_corpus.json`, 94 games / 27 slots) + independent `chess.js` oracle, and verified Vitest + Python `wasmtime` parity.
- **`ariadne/` (`v0.1.0` — Phase 1.0 + 1.2/1.3 synthesis complete):** Headless, orientation-agnostic single-position semantic aggregation & synthesis (`ChessFact` stream, **70-entry `FACT_CATALOG`**, 4 lossless projections, `summaries.ts`, `colorComplex.ts`, `macroMetrics.ts`, `endgameGeometry.ts`, `computeKnightHopGrid`, canonical `w`/`b` combat tallies & strategic zones — mirror-verified across all 94 Lichess positions), ready for Phase 2 multi-ply synthesis.
- **`hud/` (`@minotaur-chess/hud`, 0 runtime deps) & `web/` (`minotaur-web` — Phases 1.1–1.3 complete):** Native Pointer-Event `ChessBoardStage` (retired `react-chessboard`), bundled permissive **Chessnut** (Apache-2.0) & **Spatial** (MIT) piece sets, Two-Stage Fixed-Function Chess Shader Pipeline behind `FieldRasterBackend`, Per-Pass Final Compositor (`Z0`–`Z5`), and zero-semantic peripheral primitives (`AxisTrack`, `PipTrack`, `MiniGrid`, `HudChip`, `LegendRow`, `PassSwatch`, `PiecePicker`, `BoardColorPicker`) composed by `web/src/hud-engine/` (21 techniques, 8 presets, live **Shader Lab**, **Visual Key**, **Disagreement Eval Bar**, Hold-to-Peek, Promotion Picker, Active Recall), 4-rail Sovereign Board + `flexlayout-react` dockable workbench (12 panels + 9 overlay widgets), 5-slice FEN-gated `zustand` store, root-mounted headless WASM/UCI (`Caissa 2.0` MIT)/`Maia-2` controllers, and verified flattened sandbox export (`just test-sandbox`).

---

## Build Order

```text
Phase 1.0–1.3 (Complete): Data Model Map + Ariadne (70 facts) + telemetry v0.4.0 + Native Board & Fixed-Function HUD + 4-Rail Workbench
   └─▶ Phase 1.4 (Next): Visual Calibration & Ergonomics, v0.4.0 Inspector Wiring, Move Tree & Live Play (hud/ + web/)
          └─▶ Phase 2: Full Ariadne Multi-Ply Synthesis (PV-Sweep, Motifs, ECO, LLM Reports)
                 └─▶ Phase 3: Finalize Telemetry (remaining 0/1-ply motif tags & checkmate patterns)
                        └─▶ Phase 4: Freeze Schema 1.0.0 & Public OSS Launch
```

Documenting every telemetry term and aggregation — and pulling all semantic aggregation out of `hud/` into `ariadne/` — **before** the UI overhaul gives the redesigned UI clean, unambiguous semantic primitives to render. Building frontend power and full Ariadne synthesis **before** freezing `telemetry` `1.0.0` then ensures every new C++ field is directly justified by real HUD legibility or multi-ply explanation needs.

---

## Phase 1 — Frontend Composition, Modularity & Workbench Power (`hud/` + `web/`)

### 1.0 ✅ Completed — Data Model Map, Ariadne Bootstrap & Data-Model-Agnostic `hud/`
Completed in [ADR-0003](adr/0003-agnostic-hud-and-ariadne-aggregation.md) and documented at a high level in [data-model.md](data-model.md):

- [x] **Concise Cross-Layer Data Model Map:** Documented `telemetry/ → ariadne/ → web/ → hud/` boundaries, payload surfaces, 39 HCE terms, and C++ accounting invariants in [docs/data-model.md](data-model.md).
- [x] **Bootstrap `@minotaur-chess/ariadne` Single-Position Semantics:** Implemented composable `ChessFact` extractors, 55-entry `FACT_CATALOG`, 4 lossless projections (`projectByDomain`, `projectByHorizon`, `projectByRole`, `computeFactSalience`/`projectBySalience`), `indexFacts`, and canonical `w`/`b` geometry helpers (`getSquareCombatTally`, `getPassedPawnRunways`, `getActiveKingDangerZones`) — retiring synthetic cp-weight blending and legacy 4 UI buckets.
- [x] **Make `@minotaur-chess/hud` 100% Data-Model-Agnostic:** Generalized `hud/` into pure board/SDF/overlay/bar/chrome primitives (`react-chessboard` as sole runtime dependency; zero imports from `telemetry/`, `ariadne/`, or `chess.js`, enforced by `hudIsolation.test.ts`), relocated Minotaur→HUD translation & Ariadne inspector into `web/src/minotaur/`, and relocated game/engine modules into `web/src/game/` and `web/src/engines/`.
- [x] **Sync Repo Boundaries & Flowcharts:** Added [ADR-0003](adr/0003-agnostic-hud-and-ariadne-aggregation.md) and aligned flowcharts and boundary descriptions across `README.md`, `AGENTS.md`, `docs/architecture.md`, `docs/data-model.md`, package READMEs, and `SANDBOX_AGENTS.md`.

### 1.1 ✅ Completed — Sovereign-Board `flexlayout-react` Workbench & Composable UI Core
Completed in [ADR-0004](adr/0004-sovereign-board-flexlayout-workbench.md):

- [x] **Self-contained HUD Layer Registry (`web/src/minotaur/layerRegistry.ts`):** Every board visual cue registers once and drives board rendering, per-cue/per-group toggles, 4 HUD presets (`1-Ply Facts`, `Tactics`, `Positional`, `Clean Board`), hover-to-solo, and the standalone `Visual Key` panel.
- [x] **Conflict-free Board Interaction FSM (`web/src/minotaur/interactionFsm.ts`):** Pure-TS discriminated-union state machine (`idle`, `hovering`, `selected`, `dragging`, `promoting`, `soloPreview`, `peeking`) with sticky `lastHoveredSquare` and explicit precedence rules ready for Phase 1.2 click-to-move, promotion, and hold-to-peek hotkeys.
- [x] **2-Layer Sovereign Board + High-Density `flexlayout-react` Shell & Overlay Widgets (`web/src/workspace/`):** Layer 0 renders the sovereign Board at exact user-set `sizePx` (never auto-grows/shrinks from panels, `Pin to Center` toggle, built-in + standalone dockable Eval Bars); Layer 1 hosts `flexlayout-react` with an indestructible transparent click-through `board-spacer` (allowing panels to be placed freely *over* the board + synced `Board Mirror`); a dedicated Overlay Widget system (`overlayWidgets.ts`, `OverlayWidgetSystem.tsx`) lets lightweight toolbars (`board-controls`, `board-stage-tools`, `hud-quick`, `engine-status`) with micro grip handles dock on the 34px Top Rail, dock **inside and on top of** any panel or the board viewport edge (horizontal or auto-vertical), or free-float with collapsible icon pills, container-query flexible panel margins, and WYSIWYG `Copy / Import Layout JSON`.
- [x] **Granular Pinnable Panels, Board Drag Performance & Headless Engine Controllers:** Replaced monolithic `GameView.tsx` and `MinotaurInspectorPanel.tsx` with a selector-based `zustand` store (`web/src/state/`), root-mounted `EngineRuntimeProvider`, and 13 focused panels (`position-summary`, multi-instance sticky/pinnable `square-receipt`, `move-preview`, `live-context`, `hud-controls`, `visual-key`, `board-mirror`, `eval-uci`, `eval-1ply`, `position`, `uci-engine`, `maia`, `engine-settings`); eliminated board drag/drop stutter via `allowDragOffBoard: true`, 3-layer `<MemoizedChessboard>` decoupling, and direct `<SdfWashCanvas>` rendering — verified by Node + `happy-dom` tests, `Biome`, live Chromium checks, and `just test-sandbox`.

### 1.2 ✅ Completed — Native Board, Fixed-Function Shader Pipeline & Core UX (`telemetry/` `v0.4.0` + `ariadne/` + `hud/` + `web/`)
Completed in [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md):

- [x] **Retire `react-chessboard` & Bundle Permissive Piece Sets (`hud/src/board/`):** Built 0-runtime-dependency native Pointer-Event `ChessBoardStage` (144 Hz drag, live-preview right-click marks/arrows, chorded right-click drag cancel, double-`rAF` FLIP animations, native `Z3_PIECE`) with verified **Chessnut** (Apache-2.0) and **Spatial** (MIT) SVG sets and a live piece-set switcher.
- [x] **Two-Stage Fixed-Function Chess Shader Pipeline & Per-Pass Compositor (`hud/src/pipeline/`, `web/src/hud-engine/`):** Replaced `SquareVisualLayer`/`sdfWash`/`HudOverlay`/`hudAdapter`/`layerRegistry` with `GridExpr → Lift (diffuse/edt/sdf/nearest) → SubpixelExpr`, `FieldRasterBackend` seam, frequency-partitioned pass caching, Per-Pass Final Compositor (`Z0`–`Z5`), 21 Fluent TS shader techniques across 6 groups, 8 presets, live **Shader Lab**, and `<PassSwatch>`-backed **Visual Key**.
- [x] **Click-to-Move, Interactive Promotion Picker & Hold-to-Peek Hotkeys:** Wired click-to-move, `@base-ui/react` `<PiecePicker>` promotion popover (eliminating hardcoded `'q'` promotions), Hold-to-Peek hotkeys (`Tab`, `C`, `P`, `L`, `E`), and `reducedMotion` animation gating.

### 1.3 ✅ Completed — Peripheral React Kit, Disagreement Eval Bar, 4-Rail Board Frame & Advanced HUD Modes (`telemetry/` `v0.4.0` + `ariadne/` + `hud/` + `web/`)
Completed in [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md):

- [x] **Zero-Semantic Peripheral Kit & Combined Disagreement Eval Bar (`hud/src/widgets/`, `web/`):** Shipped `<AxisTrack>`, `<PipTrack>`, `<MiniGrid>`, `<HudChip>`, `<LegendRow>`, `<PassSwatch>`, `<PiecePicker>`, and `<BoardColorPicker>` in `hud/` (relocating chess `evalMath.ts` + `EvalBar.tsx` into `web/`); built FEN-gated `DisagreementEvalBarView` (`evalBarMode: 'disagreement' | 'split' | 'both'`, Phase 1 hatched horizon-divergence interval + `UCI`/`1P`/drag ticks + `Δ` callout; Phase 2 PV-Sweep compensation slices hook ready), 4-rail `SovereignBoardLayer`, and lightweight overlay eval widgets (`eval-disagreement`, `eval-uci`, `eval-1ply`).
- [x] **Macro RTS Top-Bar & Color Complex Gauge (`MacroRtsBarWidget`, `ColorComplexGaugeWidget`):** `2×2` Center Control Diamond (`d4/e4/d5/e5`), Development + Castling + `rooks_connected`, Space & Safe-Mobility balance, Mutual Tactical Tension alert, and `1×2` Light/Dark Color Complex dominance + Good/Bad Bishop breakdown with hover-to-solo board spotlights.
- [x] **Pawn Skeleton Isolation (`structure.pawnSkeleton`), Ghost Pieces (`Z3_PIECE`), Endgame Geometry Overlays & Active-Recall Mode:** Dim non-pawns to expose chains/weak pawns; render native `Z3_PIECE` drag destination ghosts (reused by Phase 2 PV playback); surface Rule of the Square boxes, promotion-clock pills, opposition, and pawn-endgame key squares; ship 1-click **Active-Recall** quick toggle preserving custom Shader Lab configurations.

### 1.4 Full Browser Workbench & Permissive Default Engines (`hud/` + `web/`)
- [ ] **HUD Visual Calibration & Ergonomics Pass:** Dedicated multi-session live Chromium polish pass tuning default alpha ramps, stroke widths, contrast ratios across all curated palettes, token sizing, `Disagreement Eval Bar` end-label/tick polish, `SovereignBoardLayer` rail centering/viewport clamp, `liftDiffuse` normalized diagonal convolution, and `Lab` / `Quiet Play` / `Active Recall` preset ergonomics.
- [ ] **Inspector Panel Wiring for `v0.4.0` Terms & Expanded Ariadne Facts (70-entry `FACT_CATALOG`):** Surface all `v0.4.0` telemetry fields (fixed/candidate pawns, connected rooks, masked batteries, skewers, color complexes, bishop context, endgame passed-pawn clocks/Rule of the Square/opposition) and all 15 new `FACT_CATALOG` entries inside `PositionSummaryPanel`, `SquareReceiptPanel`, and `LiveContextPanel`.
- [ ] **PGN / FEN / Move-Tree Navigation & Ply Scrubber:** Load FEN or PGN, step through full move history and variations, and scrub plies with live **Ply-Scrubbing X-Ray** watching holes, pins, and tethers bloom/snap in real time.
- [ ] **Expanded Live Play & Clock:** Extend existing `Maia-2` auto-reply into full play-vs.-bot mode (supporting both `Maia-2` at selectable Elo and the configured UCI engine, side selection, and an optional configurable clock like `5+3`).
- [ ] **Shader Lab & Hotkey Ergonomics:** Add configurable Hold-to-Peek hotkey bindings alongside Shader Lab's existing piece-set selection, IR parameter controls, and JSON preset import/export.
- [ ] **Unified Permissive Engine Defaults (`Arasan v26+` WASI Pipeline + `Maia-2`, Both MIT):** Keep custom UCI/Maia URLs runtime-configurable; `web/` and the sandbox mirror now ship with MIT `Caissa 2.0` (`caissa-2.0.wasm` via our MIT UCI-over-WASI adapter) + MIT `Maia-2` pre-configured out of the box, with a queued CI build & hosting pipeline for up-to-date single-file `Arasan v26+` WASI to consolidate the runtime engine stack.
- [x] **Fresh Sandbox Linkage:** Connect `minotaur-chess` to a fresh `minotaur-sandbox` repository + fresh Google AI Studio project via the one-way sandbox mirror workflow.

---

## Phase 2 — Full `@minotaur-chess/ariadne` Multi-Ply Synthesis ("Ariadne's Thread")

Building on the single-position telemetry aggregation and term-definition foundation moved into `ariadne/` in **Phase 1.0**, expand the headless synthesis library (`ariadne/`, zero React/DOM dependencies and zero hard runtime dependency on `telemetry/`) with multi-ply analysis and mount its outputs into the modular Phase 1 UI via pure prop interfaces:

- [ ] **2.1 1-Ply PV-Sweep ("Unmaterialized Value Curve"):**
  - Sweep per-ply telemetry snapshots across every ply (`Ply 0..N`) of a deep engine's Principal Variation (a few milliseconds per line).
  - Compute `Deep Eval - 1-Ply HCE` at each ply; classify moves (`1-ply fundamental` vs. `pseudo-sacrifice` vs. `true sacrifice` / `concrete exception`).
  - Classify curve shapes (**steady positional ramp**, **double-down sacrifice**, **flat-then-cliff tactical trap**, **persistent prophylaxis/fortress**) and emit stacked bucket series (Material, Piece Activity, Pawn Structure, King Pressure) showing *when* and *how* compensation converts.
- [ ] **2.2 PV-Linked Static Weakness X-Ray & Ply-to-Ply Diffs:**
  - Cross-reference `Ply 0` static facts (holes, pins, overloaded defenders, weak king ring) against later plies in the PV to report *which static weaknesses the engine line exploits `N` moves later*.
  - Emit structured ply-to-ply structural/tactical diffs for any move or PGN sequence.
- [ ] **2.3 Deterministic Opening / ECO Lookup & Chess Vocabulary Glossary:**
  - `O(1)` EPD lookup against `lichess-org/chess-openings` (CC0, 3,704 named variations, ~500 ECO codes).
  - Plain-English 1-sentence glossary definitions for every telemetry term, positional sin, and tactical motif (powering hoverable tooltips in `hud/`).
- [ ] **2.4 Multi-Ply & Eval-Dependent Motif Recognition & Explanations:**
  - Detect and **explain why** multi-ply motifs occur from consecutive telemetry snapshots + eval deltas (`deflection`, `attraction`, `interference`, `clearance`, `intermezzo`, `capturingDefender`, `sacrifice`, `quietMove`, `zugzwang`, `defensiveMove`, multi-move mating nets).
  - Build an offline verification harness checking `ariadne/`'s explanations and motif tags against the CC0 Lichess puzzle corpus (`lichess_db_puzzle.csv`).
- [ ] **2.5 LLM-Consumable Structured Fact Reports & UI Integration:**
  - Emit compact, token-efficient JSON and Markdown position/move/PV fact reports so external LLMs can narrate verified chess truth without parsing FENs or hallucinating lines.
  - Wire PV-Sweep stacked charts, hoverable vocabulary tooltips, opening badges, motif breakdowns, and a 1-click **"Copy LLM Report"** drawer into `hud/` + `web/`.

---

## Phase 3 — Finalize `telemetry/` (`minotaur_telemetry.wasm` & Contracts)

Extend `telemetry/engine/` strictly with searchless 0/1-ply geometric facts validated by Phases 1–2 (see [research/telemetry-hce-blind-spots.md](research/telemetry-hce-blind-spots.md)):

- [x] **3.1 Proven 0/1-Ply Blind-Spot Extensions (Category A — Landed in `v0.4.0`, [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)):**
  - [x] Masked slider batteries (`tactics.masked_batteries`), skewers (`tactics.skewers`), fixed & candidate passed pawns (`pawns.{fixed,candidate_passed}`), connected rooks (`development.rooks_connected`), raw color complex & bishop context (`sides.{w,b}.color_complex`, `pieces[].bishop_context`), passed-pawn promotion clocks + Rule of the Square + key squares (`endgame.passed_pawns`), and direct/diagonal/distant king opposition (`endgame.opposition`); plus Ariadne semantic classification for zero-flight king alarms, mutual tactical tension, and trapped rim knights.
  - [ ] Remaining structural refinements (optional before `1.0.0`): structural pawn levers and pawn-chain base ("keystone") flags.
- [ ] **3.2 Complete 0/1-Ply Geometric Motif Primitives & Move Tags:**
  - Emit clean 0-ply static states (endgame classes, phase, terminal checkmate-pattern geometry like `backRankMate` / `smotheredMate` / `arabianMate` / `bodenMate` on checkmate FENs) and 1-ply action tags on `moves[]` / `MovePreview` (`fork`, `discoveredAttack`, `discoveredCheck`, `doubleCheck`, `promotion`, `underPromotion`, `enPassant`, `castling`).
- [ ] **3.3 Maintain Strict Provenance & Parity:**
  - Keep `hce_arasan.{h,cpp}` isolated from all custom 1-ply extensions; keep `.wasm` well under the 2 MB soft threshold; maintain 100% bit-for-bit parity across `telemetry/ts/` (Vitest + Ajv) and `telemetry/python/` (`wasmtime` pytest).
- [ ] **3.4 Tag every term and field `stable` or `experimental` (Phase 3 exit):**
  - Every term in `terms.json` and every field in the schemas carries a stability tag: `stable`, `experimental`, or `untagged` (not reviewed yet).
  - A field becomes `stable` once a real consumer (a HUD feature or Ariadne synthesis) has used it and its definition held up, edge cases included. Fields with no consumer yet stay `experimental` and still ship.
  - Phase 3 is done when nothing is `untagged`.

---

## Phase 4 — Freeze Schema `1.0.0` & Public OSS Launch

**Entry condition:** zero `untagged` terms or fields (3.4). The `1.0.0` freeze covers only `stable` fields. `experimental` fields keep shipping in the payload and may change in a minor release.

- [ ] Freeze the `stable` surface of `telemetry/contracts/` (`telemetry.schema.json`, `preview.schema.json`, `terms.json`) and bump `@minotaur-chess/telemetry` + `minotaur-telemetry` in lockstep to **`1.0.0`** with full schema, invariant, symmetry, and rule-regression coverage across every HCE term and 0/1-ply geometric primitive.
- [ ] Finalize public package exports, READMEs, and publishing workflows (`@minotaur-chess/{telemetry,ariadne,hud}` on npm; `minotaur-telemetry` on PyPI).
- [ ] Add automated static deployment (e.g., GitHub Pages) for `minotaur-web` running out-of-the-box with permissive `Arasan + Maia-2` defaults.
- [ ] Verify `just build-all`, `just test`, and `just test-sandbox` green across CI before public release.
