# Minotaur Chess — Phased Roadmap

Product philosophy and tool boundaries live in [architecture.md](architecture.md); open engineering calls and deferred items live in [backlog.md](backlog.md); curated references and licensing rules live in [sources.md](sources.md).

---

## Current Baseline

- **`telemetry/` (`v0.3.0`, package & schema in lockstep):** Standalone `minotaur_telemetry.wasm` (`238.4 KB`), isolated faithful Arasan v22.3.0 HCE (39 pure terms, 107/113 params), pin-aware SEE, 1-ply tactics, drag-preview diffs, stronger-side-aware `endgame_draw_scale` + `endgame_draw_reason`, JSON Schemas, and verified Vitest + Python `wasmtime` suites.
- **`ariadne/` (`v0.1.0` — Phase 1.0 complete):** Headless, orientation-agnostic single-position semantic aggregation (`ChessFact` stream, 55-entry `FACT_CATALOG`, 4 lossless projections, canonical `w`/`b` combat tallies & strategic zones), ready for Phase 2 multi-ply synthesis.
- **`hud/` (`@minotaur-chess/hud`) & `web/` (`minotaur-web`):** Data-model-agnostic React board/shader/widget primitives (`hud/`, zero imports from `telemetry/`, `ariadne/`, or `chess.js`) composed by `web/src/minotaur/` + `web/src/game/` with 1-ply SDF control wash, Ariadne-backed inspector & corner badges, drag-preview diff, board flip, unified 1-ply & UCI eval bars, Maia-2 `onnxruntime-web` predictions + auto-reply, random FEN fetcher, and verified flattened sandbox export (`just test-sandbox`).

---

## Build Order

```text
Phase 1.0 (Complete): Data Model Map + Ariadne Bootstrap + Agnostic hud/ Extraction
   └─▶ Phase 1.1–1.4 (Next): Frontend Composition Overhaul & Workbench Power (hud/ + web/)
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

### 1.1 Rethink UI Composition & Abstractions (Next — Informed by `1.0`)
**The Problem:** Phase 1.0 cleanly separated chess semantics (`ariadne/`), Minotaur visual mapping (`web/src/minotaur/`), and agnostic UI primitives (`hud/`), but composition inside `web/` still has structural scaling bottlenecks:
- `web/src/game/GameView.tsx` (25+ `useState` hooks) hardcodes a rigid 3-column layout, prop-drills 15+ props per panel, and mixes board layout/resizing, WASM caching, UCI streaming, Maia auto-play, and FEN loading in one component.
- `web/src/minotaur/hudAdapter.ts` and `web/src/minotaur/MinotaurInspectorPanel.tsx` still wire visual channels, legend swatches, and solo filters across multiple manual switch/render touchpoints whenever a new visual cue is added.
- Interaction modes (`dragFrom`, `hoveredSquare`, `soloOverlay`, `hoveredMaiaMove`) rely on manual state resets scattered across callbacks — before click-to-move, promotion, hold-to-peek hotkeys, ply-scrubbing, or active-recall are even added.

**Required Outcomes (concrete React/state architecture designed before refactoring):**
- [ ] **Self-contained HUD layers:** Adding a new visual cue registers once and automatically wires into board rendering, toggles, solo-preview, hold-to-peek hotkeys, presets, and the visual key legend.
- [ ] **Composable `hud/` exports:** Independently mountable board, layer controls, visual legend, receipts, bars, and charts with first-class presets (`"1-Ply Facts"`, `"Tactics"`, `"Positional"`, `"Full Workbench"`, custom profiles).
- [ ] **Conflict-free board interactions:** Cleanly coordinate hover, drag, click-to-move, promotion picker, solo-preview, hold-to-peek hotkeys, and ply-scrubbing without fighting flags.
- [ ] **Thin composable `web/` workbench shell:** Break `GameView.tsx` into isolated hooks (telemetry, UCI, Maia, game tree) and toggleable/dockable workbench panels.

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
- [ ] **PGN / FEN / Move-Tree Navigation & Ply Scrubber:** Load FEN or PGN, step through full move history and variations, and scrub plies with live **Ply-Scrubbing X-Ray** watching holes, pins, and tethers bloom/snap in real time.
- [ ] **Expanded Live Play & Clock:** Extend existing `Maia-2` auto-reply into full play-vs.-bot mode (supporting both `Maia-2` at selectable Elo and the configured UCI engine, side selection, and an optional configurable clock like `5+3`).
- [ ] **HUD Layer Studio:** Panel/preset switcher to toggle individual layers, presets, piece sets, and board colors cleanly.
- [ ] **Unified Permissive Engine Defaults (`Arasan v26+` WASI Pipeline + `Maia-2`, Both MIT):** Keep custom UCI/Maia URLs runtime-configurable; `web/` and the sandbox mirror now ship with MIT `Caissa 2.0` (`caissa-2.0.wasm` via our MIT UCI-over-WASI adapter) + MIT `Maia-2` pre-configured out of the box, with a queued CI build & hosting pipeline for up-to-date single-file `Arasan v26+` WASI to consolidate the runtime engine stack.
- [ ] **Fresh Sandbox Linkage:** Connect `minotaur-chess` to a fresh `minotaur-sandbox` repository + fresh Google AI Studio project via the one-way sandbox mirror workflow.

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
