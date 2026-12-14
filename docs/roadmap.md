# Minotaur Chess — Phased Roadmap

Product philosophy and tool boundaries live in [architecture.md](architecture.md); the priority × complexity backlog and deferred items live in [backlog.md](backlog.md); curated references and licensing rules live in [sources.md](sources.md).

---

## Current Baseline

- **`telemetry/` (`v0.3.0`, package & schema in lockstep):** Standalone `minotaur_telemetry.wasm` (`238.4 KB`), isolated faithful Arasan v22.3.0 HCE (39 pure terms, 107/113 params), pin-aware SEE, 1-ply tactics, drag-preview diffs, stronger-side-aware `endgame_draw_scale` + `endgame_draw_reason`, JSON Schemas, and verified Vitest + Python `wasmtime` suites.
- **`ariadne/` (`v0.1.0` — Phase 1.0 complete):** Headless, orientation-agnostic single-position semantic aggregation (`ChessFact` stream, 55-entry `FACT_CATALOG`, 4 lossless projections, canonical `w`/`b` combat tallies & strategic zones), ready for Phase 2 multi-ply synthesis.
- **`hud/` (`@minotaur-chess/hud`) & `web/` (`minotaur-web` — Phase 1.1 complete):** Data-model-agnostic React board/shader/widget primitives (`hud/`, decoupled 3-layer `<MemoizedChessboard>` + direct `<SdfWashCanvas>`, zero imports from `telemetry/`, `ariadne/`, or `chess.js`) composed by `web/`'s 2-layer Sovereign Board + `flexlayout-react` dockable workbench, per-host Overlay Widget system, 13 granular pinnable panels, declarative HUD Layer Registry, Interaction FSM, selector-based `zustand` store, root-mounted headless WASM/UCI (`Caissa 2.0` MIT)/`Maia-2` controllers, and verified flattened sandbox export (`just test-sandbox`).

---

## Build Order

```text
Phase 1.0–1.1 (Complete): Data Model Map + Ariadne Bootstrap + Agnostic hud/ + Sovereign-Board Workbench
   └─▶ Phase 1.2–1.4 (Next): Piece Sets, Click-to-Move/Peek, Macro HUD Widgets & Move Tree (hud/ + web/)
          └─▶ Phase 2: Full Ariadne Multi-Ply Synthesis (PV-Sweep, Motifs, ECO, LLM Reports)
                 └─▶ Phase 3: Finalize Telemetry (0/1-ply blind spots & geometric motifs)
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

### 1.2 Core Board UX & Permissive Piece Artwork (`hud/`)
- [ ] Bundle permissive piece SVG sets (**Chessnut** Apache-2.0 and **Fantasy / Spatial** MIT) with a clean piece-set switcher via `react-chessboard`'s `pieces` stage.
- [ ] Implement click-to-move and promotion picker popover inside the new interaction layer (alongside existing board flip).
- [ ] Implement hold-to-peek hotkeys (e.g., hold `Tab` / `Shift` to solo Territory Control, Loose Pieces, or Pawn Skeleton without cluttering the resting board).

### 1.3 High-Power Modular HUD Widgets (`hud/`)
- [ ] **Macro RTS Top-Bar:** Center Control Diamond (`d4/e4/d5/e5`), Development Meter (deployed minors + castling status), and Space & Safe-Mobility Squeeze Counter.
- [ ] **Pawn Skeleton Isolation (`isolatePawnSkeleton`):** Dim minor/major pieces (~80% transparent) to expose pawn structure, chains, holes, and breaks.
- [ ] **Ghost Plan Overlay:** Render translucent ghost pieces and multi-step path arrows on future target squares (reused by Ariadne PV playback in Phase 2).
- [ ] **Endgame Geometry Overlays:** Rule of the Square box on hovered passed pawns; opposition and key-square markers.
- [ ] **Active-Recall Mask Mode *(optional preset)*:** Inspect bare board → mark weak squares/threats → reveal lossless HUD mask to self-check board vision.

### 1.4 Full Browser Workbench & Permissive Default Engines (`web/`)
- [ ] **HUD Visual Calibration & Ergonomics Pass:** Dedicated visual polish pass tuning default alpha ramps, stroke widths, contrast ratios across all curated palettes, token sizing, and `Lab` / `Quiet Play` / `Active Recall` preset ergonomics after the foundational shader pipeline & peripheral kit land.
- [ ] **Inspector Panel Wiring for `v0.4.0` Terms & Expanded Ariadne Facts:** Surface all `v0.4.0` telemetry fields (fixed/candidate pawns, connected rooks, masked batteries, skewers, color complexes, bishop context, endgame passed-pawn clocks/Rule of the Square/opposition) and the 15 new `FACT_CATALOG` entries inside `PositionSummaryPanel`, `SquareReceiptPanel`, and `LiveContextPanel`.
- [ ] **PGN / FEN / Move-Tree Navigation & Ply Scrubber:** Load FEN or PGN, step through full move history and variations, and scrub plies with live **Ply-Scrubbing X-Ray** watching holes, pins, and tethers bloom/snap in real time.
- [ ] **Expanded Live Play & Clock:** Extend existing `Maia-2` auto-reply into full play-vs.-bot mode (supporting both `Maia-2` at selectable Elo and the configured UCI engine, side selection, and an optional configurable clock like `5+3`).
- [ ] **HUD Layer Studio Polish:** Extend the Phase 1.1 `HUD Controls` and `Visual Key` panels with Phase 1.2 piece-set selection and configurable hold-to-peek hotkey bindings.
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

- [ ] **3.1 Proven 0/1-Ply Blind-Spot Extensions (Category A):**
  - Masked slider batteries ("loaded guns" — latent discovered attacks at rest)
  - Skewers & reverse-ray geometry (higher-value piece attacked in front of lower-value piece)
  - Zero-flight king alarms (`king_flight_squares == 0`)
  - Mutual tactical tension index (simultaneous severe negative SEE exposure on both sides)
  - Relative passed-pawn promotion clocks (`Δ_promo`, unobstructed plies-to-queen)
  - Trapped rim knights (edge-file knights with `safe_mobility == 0`)
  - Candidate passed pawns, structural pawn levers, and pawn-chain base ("keystone") flags
- [ ] **3.2 Complete 0/1-Ply Geometric Motif Primitives & Move Tags:**
  - Emit clean 0-ply static states (endgame classes, phase, terminal checkmate-pattern geometry like `backRankMate` / `smotheredMate` / `arabianMate` / `bodenMate` on checkmate FENs) and 1-ply action tags on `moves[]` / `MovePreview` (`fork`, `discoveredAttack`, `discoveredCheck`, `doubleCheck`, `promotion`, `underPromotion`, `enPassant`, `castling`).
- [ ] **3.3 Maintain Strict Provenance & Parity:**
  - Keep `hce_arasan.{h,cpp}` isolated from all custom 1-ply extensions; keep `.wasm` well under the 2 MB soft threshold; maintain 100% bit-for-bit parity across `telemetry/ts/` (Vitest + Ajv) and `telemetry/python/` (`wasmtime` pytest).

---

## Phase 4 — Freeze Schema `1.0.0` & Public OSS Launch

- [ ] Freeze `telemetry/contracts/` (`telemetry.schema.json`, `preview.schema.json`, `terms.json`) and bump `@minotaur-chess/telemetry` + `minotaur-telemetry` in lockstep to **`1.0.0`** with full schema, invariant, symmetry, and rule-regression coverage across every HCE term and 0/1-ply geometric primitive.
- [ ] Finalize public package exports, READMEs, and publishing workflows (`@minotaur-chess/{telemetry,ariadne,hud}` on npm; `minotaur-telemetry` on PyPI).
- [ ] Add automated static deployment (e.g., GitHub Pages) for `minotaur-web` running out-of-the-box with permissive `Arasan + Maia-2` defaults.
- [ ] Verify `just build-all`, `just test`, and `just test-sandbox` green across CI before public release.
