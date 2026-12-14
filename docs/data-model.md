# Minotaur Chess — Data Model & Semantic Boundaries

Technical counterpart to [architecture.md](architecture.md). This document is a **high-level mental map** of what data flows across `telemetry/ → ariadne/ → web/ → hud/`, what each layer owns, and where boundaries sit so raw facts, chess semantics, app-specific mapping, and reusable UI primitives never cross-contaminate.

> Deep per-package API/formula references belong inside each independent package (`telemetry/`, `ariadne/`, `hud/`) rather than here.

---

## 1. Data-Flow Pipeline & Layer Boundaries

```mermaid
flowchart LR
    TEL["telemetry/ (v0.4.0)\n0/1-Ply Facts, Geometry & HCE\nCanonical w/b · Zero UI concepts"]
    ENG["External Engine / History (optional)\nPVs, deep evals, PGN\nBrowser UCI in web/ or headless script"]
    ARI["ariadne/\nSemantic Aggregation & Synthesis\n70-Fact Catalog · Canonical w/b"]
    WEB["web/ (Binder & Workbench)\nariadneToBuffers() + Fluent TS Techniques\nEval Adapters & 4-Rail Workbench"]
    HUD["hud/ (0 Runtime Deps)\nNative ChessBoardStage, 2-Stage Pipeline,\nFinal Compositor & Peripheral Kit"]

    TEL -. "PositionTelemetry / MovePreview JSON" .-> ARI
    ENG -. "PVs / deep evals (optional)" .-> ARI
    TEL --> WEB
    ENG --> WEB
    ARI --> WEB
    WEB -- "Typed Buffers, Pipeline IR & Plain Widget Props" --> HUD
```

| Layer | Owns | Coordinate / POV Convention | Must Never Contain |
| :--- | :--- | :--- | :--- |
| **`telemetry/`** | Searchless 0/1-ply board facts, 39 Arasan v22.3.0 HCE terms, pin-aware SEE, objective pawn/rook/color-complex/bishop/endgame geometry, masked batteries & skewers, C++ accounting rollups, `MovePreview` diffs | Piece-, side-, and square-level `cp`: owner-relative (`+` good for owner's side). `summary` `cp` & `square.control`: White-relative (`+` White, `−` Black) | Multi-ply search, semantic quality thresholds, composite heuristic scores, term buckets, `friendly`/`enemy` polarity, UI labels/icons |
| **`ariadne/`** | All orientation-agnostic semantic aggregation & synthesis (runs headless via `web/` or any JS/Python caller): unified `ChessFact` stream, 70-entry `FACT_CATALOG`, lossless projections (domain, static/dynamic horizon, semantic role, salience), piece/square summaries, color-complex & bishop quality profiles, macro metrics & mutual tension, endgame geometry, combat tallies, Knight-hop BFS, semantic zones, and *(Phase 2)* PV-Sweep over optional engine PVs/evals, multi-ply motifs, ECO/glossary, LLM reports | Strictly canonical **`w` / `b`** (never flipped by board orientation) | React/DOM, browser Workers, `boardOrientation`, `friendly`/`enemy`, visual channel names, synthetic blended cp weights, hex colors, glyphs, SVG/pixel geometry |
| **`web/` (binder & workbench)** | Translating Minotaur-specific `telemetry/` + `ariadne/` + UCI/Maia outputs and `boardOrientation` into generic `@minotaur-chess/hud` buffers, Fluent TS shader techniques (`web/src/hud-engine/`), and widget props; chess eval math & `EvalBar` (`evalMath.ts`, `EvalBar.tsx`, `evalAdapters.ts`); browser game state, FEN validation, 4-rail `SovereignBoardLayer`, FlexLayout workbench, and UCI/Maia controllers | Bridges canonical `w`/`b` → orientation-aware visual params (`friendly`/`enemy`, palettes, presets, labels) | Core 0/1-ply chess geometry or reusable low-level rendering primitives that belong in `telemetry/` or `hud/` |
| **`hud/`** | **Zero-semantic, 0-runtime-dependency** React chess renderer, fixed-function Two-Stage Chess Shader Pipeline, and peripheral primitive kit usable with *any* chess engine or analysis schema: native Pointer-Event `ChessBoardStage`, Chessnut/Spatial piece sets, Field Engine (`FieldRasterBackend`), Per-Pass Final Compositor (`Z0`–`Z5`), `<AxisTrack>`, `<PipTrack>`, `<MiniGrid>`, `<HudChip>`, `<LegendRow>`, `<PassSwatch>`, `<PiecePicker>`, `<BoardColorPicker>` | Generic board & visual space (`a1..h8`, `orientation`, `(col, row)`, normalized `[0..1]` tracks, colors, intensities, labels) | **Any** import (not even `import type`) from `telemetry/`, `ariadne/`, `web/`, `onnxruntime-web`, or `react-chessboard`; Minotaur schema knowledge, Arasan terms, chess eval math (`scoreCp`/`scoreMate`), SEE/tactics rules, or UCI/Maia logic |

---

## 2. `telemetry/` Mental Map (`schema_version: 0.4.0`)

Emitted by `minotaur_telemetry.wasm` (`analyzeFen(fen, flags)` → `PositionTelemetry`, `previewMove(fen, uci)` → `MovePreview`). Every key is always present (`null` or `[]` when empty). Bitmask flags: `INCLUDE_MOVES` (`1 << 0`, default on) populates `moves[]`; `RAW_MGEG` (`1 << 1`) adds raw `mg_cp`/`eg_cp` to terms.

### Payload Surface

| Section | Cardinality | What It Contains |
| :--- | :--- | :--- |
| **Envelope** | 1 | `schema_version` (`0.4.0`), `engine` (`core`, `hce`, `build`), `fen`, `side_to_move`, `status` (`ongoing`/`checkmate`/`stalemate`/`insufficient`/`fifty_move`), `in_check` |
| **`pieces[]`** | 2–32 | Per piece: `value` (`base_material_cp`, `true_effective_value_cp`, HCE `terms[]`), `tactics` (`pin`, `attackers`, `defenders`, `xray_attackers`, `xray_defenders`, `attacks`, `sole_defender_of`, `overloaded`, `is_hanging`, `is_loose`, `safe_move_count`, `legal_move_count`, `exposure_see_cp`, `best_capture_see_cp`), and nullable `bishop_context` (non-null iff `type === 'B'`: `complex`, `unopposed`, `same_color_own_pawns`, `same_color_fixed_pawns`, `enemy_same_color_pawns`, `on_long_diagonal`) |
| **`squares[64]`** | 64 | Per square (`a1..h8`): `piece`, `attackers.{w,b}`, `xray.{w,b}`, net `control` (`|W| − |B|`), least-valuable attackers `lva.{w,b}`, 12 boolean `flags` (`pawn_attacked_by_*`, `hole_for_*`, `outpost_for_*`, `king_zone_*`, `space_*`, `center`, `extended_center`), and square `terms[]` |
| **`sides.{w,b}`** | 2 | Per side: `material_cp`, `bishop_pair` (requires both light & dark bishops), `castling.{k,q}`, `development` (`minors_off_back_rank`, `castled`, `rooks_connected`), `pawns` (`islands`, `isolated`, `doubled`, `backward`, `passed`, `fixed`, `candidate_passed`), `color_complex.{light,dark}` (`bishops`, `pawns`, `fixed_pawns`, `enemy_pawns`, `holes`, `control_net`, `center_control_net`), `space`, `safe_mobility_total`, side `terms[]`, and `king` (`sq`, `danger_cp`, `danger_attackers[]`, `danger_base_sum_cp`, `danger_multiplier`, `attack_units`, `shelter_pips`, `flight_squares`, `enemy_safe_checks`, `enemy_mate_in_1`) |
| **`tactics`** | 1 | Board-wide 0-ply ray motifs: `masked_batteries[]` (`{ side, slider, blocker, target, targets_king }` where blocker can legally vacate the ray) and `skewers[]` (`{ side, attacker, front, behind }`) |
| **`endgame`** | 1 | Objective endgame geometry: `passed_pawns[]` (`side`, `sq`, `promo_sq`, `plies_to_queen`, `blocked`, `promo_controlled_by_enemy`, tempo/double-push-adjusted `rule_of_square: { from, to, enemy_king_in_square }`, pawn-endgame `key_squares[]`) and `opposition` (`none \| direct_w \| direct_b \| diagonal_w \| diagonal_b \| distant_w \| distant_b`) |
| **`moves[]`** | 0–N | Legal moves for side-to-move (`uci`, `san`, `piece`, `capture`, `promotion`, `check`, `mate`, `stalemate`, `dest_see_cp`, `hangs`, `breaks_defense_of`, `uncovers`) |
| **`summary`** | 1 | White-relative C++ accounting rollups (`phase_mg_ratio`, `material_cp`, `positional_total_cp`, `king_safety_cp`, `max_see_cp`, `second_max_threat_cp`, `tactical_see_adjustment_cp`, `endgame_draw_scale`, `endgame_draw_reason`, `total_1ply_cp`) |
| **`MovePreview`** | 1 / drag | Candidate move 1-ply diff: `legal`, `fen_after`, `dest_see_cp`, `dest_tally`, `broken_defenses`, `new_attacks`, `new_defenses`, `uncovered_lines`, `newly_hanging`, `safe_mobility` (piece/side before→after), `summary_delta` |

### The 39 Pure HCE Terms ([terms.json](../telemetry/contracts/terms.json))

All 39 terms are tapered Arasan `v22.3.0` HCE terms with `in_tev: true` (zero display-only terms):

| Scope | Group | Term IDs | Short Meaning |
| :--- | :--- | :--- | :--- |
| **Piece (27)** | Placement & Mobility (3) | `pst`, `safe_mobility`, `restricted_mobility` | Piece-square value, safe square reach, mobility penalty |
| | Activity & Outposts (6) | `outpost`, `outpost_supported`, `rook_open_file`, `rook_7th`, `connected_rooks_7th`, `rook_behind_passer` | Strong squares and active rook geometry (`ref` links partner/passer) |
| | Restrictions & Traps (5) | `trapped_bishop`, `trapped_rook`, `bad_bishop`, `queen_out_early`, `pin_abs` | Trapped/hemmed pieces, premature queen, absolute pin (`ref` pinner, `ref2` king) |
| | Pawn Structure (7) | `passed_pawn`, `connected_passer`, `blocked_pawn`, `isolated_pawn`, `doubled_pawn`, `backward_pawn`, `pawn_space` | Per-pawn structural assets, weaknesses, and advanced pawn space |
| | Tactical Threats (3) | `threat_by_lesser`, `pawn_push_threat`, `endgame_king_threat` | Attacked by cheaper piece, imminent pawn push, or endgame king (`ref` attacker) |
| | Endgame King (3) | `king_endgame_activity`, `king_pawn_proximity`, `king_passer_proximity` | Endgame king centralization and proximity to pawns/passers |
| **Square (1)** | Center Control (1) | `center_pawn_control` | Side-attributed pawn control of central squares (`side: w/b`) |
| **Side (11)** | Structure & Safety (5) | `bishop_pair`, `bishop_pawn_placement`, `king_shelter`, `king_defenders`, `outside_passer` | Army-wide bishop synergy, king pawn shield/defenders, outside passer |
| | Material Imbalance (6) | `minor_for_pawns`, `exchange_imbalance`, `rook_vs_two_minors`, `queen_vs_rooks`, `queen_vs_three_minors`, `simplification_bonus` | Non-linear material trade-offs and ahead-in-material simplification bonus |

### C++ Accounting Rollups (Exact Invariants)

```text
piece.true_effective_value_cp      = base_material_cp + Σ(piece.terms where in_tev)
summary.positional_total_cp        = Σ_white(piece + square + side terms) − Σ_black(...)
summary.king_safety_cp             = sides.w.king.danger_cp − sides.b.king.danger_cp
                                     (per side: danger_cp ≈ danger_base_sum_cp × danger_multiplier)
summary.tactical_see_adjustment_cp = stm_sign × (max_see_cp − second_max_threat_cp) // turn-aware fork rule
summary.total_1ply_cp              = round((material_cp + positional_total_cp + king_safety_cp + tactical_see_adjustment_cp) × endgame_draw_scale)
                                     (or ±10000 on checkmate; 16 endgame_draw_reason values scale drawish endgames)
```

---

## 3. `ariadne/` Semantic Aggregation Map

`ariadne/` consumes `PositionTelemetry` (and in Phase 2, `PositionTelemetry[]` + engine PVs/evals) and produces **orientation-agnostic, UI-free semantic models** usable by `web/` or external LLMs directly. Real engine `cp`, `seeCp`, and `inEval` accounting are never blended with synthetic weights.

| Aggregation Unit | Telemetry Inputs | Semantic Output (`ariadne/`) | Chess Meaning |
| :--- | :--- | :--- | :--- |
| **70-Entry `FACT_CATALOG` & Labels** | 39 HCE terms, 3 rollups, 28 non-eval signals, `endgame_draw_reason` | Static metadata per `FactId` (`domain`, `horizon`, `role`, `scope`, `source`, `labelTemplate`) + `formatFactLabel`, `formatEndgameDrawReason` | Single canonical taxonomy tagging every signal across domain, static/dynamic horizon, and semantic role |
| **Composable `ChessFact` Extractors** | `pieces[]`, `squares[]`, `sides.{w,b}`, `tactics`, `endgame`, `summary` | `extractAtomicFacts` (HCE + 28 tactical/king/terrain/bishop/color-complex/endgame facts with `pin_abs` deduplication), `extractRollupFacts` (`material_balance`, `king_danger`, `tactical_see_balance`), `extractFacts` (lossless composition), `indexFacts` (`byPiece`, `bySquare`, `bySide`, `position`) | Normalizes heterogeneous telemetry fields into one typed fact stream with deterministic unique keys and exact `raw_total_cp` accounting |
| **Lossless Projections** | `ChessFact[]` | `projectByDomain` (7 domains, full vs. pure HCE), `projectByHorizon` (`static` vs. `dynamic`), `projectByRole` (`alarm`, `constraint`, `threat`, `positional`, `terrain`, `balance` + incoming/outgoing threat splits), `computeFactSalience` / `projectBySalience` (`critical`, `high`, `medium`, `low`) | Multiple composable analytical lenses over one lossless fact stream without picking a single rigid paradigm |
| **Relocated Piece & Square Summaries (`summaries.ts`)** | `pieces[]`, `squares[]`, indexed `ChessFact[]` | `summarizePieceSignals` (`constraintCount`, `threatCount`, `assetCount`, `urgencyTier`, `isBoosted`, `hasTacticalStrike`, `isZeroFlightKing`, `isTrappedRimKnight`), `summarizeSquareTerrain` (canonical terrain flags + `primaryTerrain`) | Single canonical home for piece/square rollup semantics consumed by both HUD buffers and text inspectors |
| **Color Complex, Macro & Endgame Read-Models** | `sides.{w,b}.{color_complex,pawns,development}`, `pieces[].bishop_context`, `endgame`, `squares[]` | `analyzeColorComplexes` (5-tier bishop quality, complex dominance, 4-diagonal weak clusters, `bishopConfiguration`), `computeMacroMetrics` (Center Diamond, Dev+Rooks, Space/Safe-Mobility, Pawn Skeleton, Mutual Tactical Tension), `analyzeEndgameGeometry` (`Δ_clock` races, unstoppable passers, opposition & key squares) | Objective `v0.4.0` geometry elevated into reusable semantic read-models without reimplementing chess rules |
| **Canonical `w`/`b` Geometry Helpers (`geometry.ts`)** | `squares[]`, `pieces[]`, `sides.{w,b}.{king,pawns}` | `getSquareCombatTally` (direct-first `P..K` attackers/defenders per side), `getPassedPawnRunways` (`w`/`b` promotion lanes), `getActiveKingDangerZones` (per-side active danger zone, severity `0\|1\|2`, member squares), `computeKnightHopGrid` (`0–6` BFS distance grid) | Identifies contested squares, knight reach, and strategic regions in canonical `w`/`b` space without visual geometry |
| **Multi-Ply Synthesis *(Phase 2)*** | `PositionTelemetry[]` across PV/PGN + optional deep eval + CC0 ECO/glossary | PV-Sweep curves (`Deep − 1-Ply`), PV-linked weakness X-ray, ply diffs, multi-ply motif explanations, Opening/ECO, LLM JSON/Markdown reports | Bridges 1-ply telemetry to multi-ply chess explanation |

---

## 4. `hud/` (Zero-Semantic Renderer & Primitives) vs. `web/` (Minotaur Binder)

### What Lives in `hud/` (0 Runtime Deps, Zero Data-Model Coupling)
`@minotaur-chess/hud` knows only generic chessboard rendering, fixed-function visual shaders, and zero-semantic UI primitives — **zero imports (not even `import type`) from `telemetry/`, `ariadne/`, `web/`, `onnxruntime-web`, or `react-chessboard`**, and **zero chess evaluation/scoring semantics**, enforced by `hud/src/hudIsolation.test.ts` (see [ADR-0003](adr/0003-agnostic-hud-and-ariadne-aggregation.md) & [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)):

- **Native board & permissive artwork (`hud/src/board/`):** `ChessBoardStage` (native Pointer Events, 144 Hz drag, click-to-move, live-preview right-click arrows/marks, double-`rAF` FLIP animations, native `Z3_PIECE`), `fenPlacement`, `boardGeometry`, `boardColors`, and built-in **Chessnut** (Apache-2.0) & **Spatial** (MIT) piece sets.
- **Two-Stage Fixed-Function Chess Shader Pipeline (`hud/src/pipeline/`):** Serializable JSON IR (`ir.ts`), Fluent TS Builder (`builder.ts`), `Mask64` stencils (`stencils.ts`), 8×8/`N×N` ALU (`fieldOps.ts`), spatial lifts (`fieldLifts.ts`: `diffuse`, exact Felzenszwalb-Huttenlocher `edt`/`sdf`, `nearest`, `isoContour`), pluggable `FieldRasterBackend` (`rasterBackend.ts`, default `CpuCanvasRasterBackend`), frequency-partitioned caching (`passRunner.ts`), Per-Pass Final Compositor (`compositor.ts`), five layer renderers (`FieldCanvasLayer`, `RegionSvgLayer`, `FloorSvgLayer`, `TokenOverlayLayer`, `VectorSvgLayer`), and GPU-composited SVG/CSS keyframes (`hud/src/styles/hudAnimations.css`).
- **Plain zero-semantic peripheral primitives (`hud/src/widgets/`):** `<AxisTrack>`, `<PipTrack>`, `<MiniGrid>`, `<HudChip>`, `<LegendRow>`, `<PassSwatch>`, `<PiecePicker>`, and `<BoardColorPicker>`.

### What Lives in `web/` (Sole Semantic-to-Visual Binder & Workbench)
`web/` composes `telemetry/` + `ariadne/` + browser UCI/Maia engines and binds Minotaur concepts onto `@minotaur-chess/hud`:

- **`web/src/hud-engine/`:** `ariadneToBuffers.ts` (~30 typed semantic channels), **21** Fluent TS shader techniques across 6 groups (`techniques/{territory,tactics,structure,colorComplex,endgame,dynamic}.ts`), **8** presets (`presets.ts`), Hold-to-Peek (`peekHotkeys.ts`), `spotlightMasks.ts`, `boardModel.ts`, `theme.ts`, and `evalAdapters.ts` (mapping UCI + 1-Ply + Drag Preview + Phase 2 PV-Sweep hook onto `<AxisTrack>`).
- **`web/src/engines/` & `web/src/components/`:** Chess evaluation math & `EvalBar` (`evalMath.ts`, `EvalBar.tsx`), browser UCI/Maia worker clients & headless controllers (`EngineControllers.tsx`, `uciWorkerClient.ts`, `uciWasiHost.ts`, `maiaWorkerClient.ts`, `telemetryRuntime.ts`), `MinotaurBoardSurface.tsx`, and `WorkbenchPrimitives.tsx`.
- **`web/src/state/`, `web/src/workspace/`, `web/src/panels/`, `web/src/widgets/`, `web/src/game/`, `web/src/minotaur/`:** 5-slice Zustand store (`gameSlice`, `analysisSlice`, `hudSlice`, `workspaceSlice`, `engineSlice`), 4-rail `SovereignBoardLayer`, FlexLayout + Overlay Widget shell (12 panels + 9 overlay widgets including `DisagreementEvalBarView`, `MacroRtsBarWidget`, `ColorComplexGaugeWidget`), `ShaderLabPanel`, `VisualKeyPanel`, Interaction FSM (`interactionFsm.ts`), real Lichess presets (`presetPositions.ts`), and `chess.js` game state (`gamePositionState.ts`, `fenUtils.ts`).
