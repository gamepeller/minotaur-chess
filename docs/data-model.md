# Minotaur Chess — Data Model & Semantic Boundaries

Technical counterpart to [architecture.md](architecture.md). This document is a **high-level mental map** of what data flows across `telemetry/ → ariadne/ → web/ → hud/`, what each layer owns, and where boundaries sit so raw facts, chess semantics, app-specific mapping, and reusable UI primitives never cross-contaminate.

> Deep per-package API/formula references belong inside each independent package (`telemetry/`, `ariadne/`, `hud/`) rather than here.

---

## 1. Data-Flow Pipeline & Layer Boundaries

```mermaid
flowchart LR
    TEL["telemetry/ (v0.3.0)\n0/1-Ply Facts & HCE Accounting\nCanonical w/b · Zero UI concepts"]
    ENG["External Engine / History (optional)\nPVs, deep evals, PGN\nBrowser UCI in web/ or headless script"]
    ARI["ariadne/\nSemantic Aggregation & Synthesis\nCanonical w/b · Runs headless"]
    WEB["web/ (Adapter & Workbench)\nTranslates Minotaur + engine data\ninto generic UI & shader params"]
    HUD["hud/\nData-Model-Agnostic Chess UI Kit\nBoard, SDF washes, overlays, widgets"]

    TEL -. "PositionTelemetry / MovePreview JSON" .-> ARI
    ENG -. "PVs / deep evals (optional)" .-> ARI
    TEL --> WEB
    ENG --> WEB
    ARI --> WEB
    WEB -- "Generic visual & widget props" --> HUD
```

| Layer | Owns | Coordinate / POV Convention | Must Never Contain |
| :--- | :--- | :--- | :--- |
| **`telemetry/`** | Searchless 0/1-ply board facts, 39 Arasan v22.3.0 HCE terms, pin-aware SEE, C++ accounting rollups, `MovePreview` diffs | Piece `cp`: owner-relative (`+` good for piece's side). Side/summary `cp` & square `control`: White-relative (`+` White, `−` Black) | Multi-ply search, composite heuristic scores, term buckets, `friendly`/`enemy` polarity, UI labels/icons |
| **`ariadne/`** | All orientation-agnostic semantic aggregation & synthesis (runs headless via `web/` or any JS/Python caller): unified `ChessFact` stream, 55-entry `FACT_CATALOG`, lossless projections (domain, static/dynamic horizon, semantic role, salience), combat tallies, semantic zones, and *(Phase 2)* PV-Sweep over optional engine PVs/evals, multi-ply motifs, ECO/glossary, LLM reports | Strictly canonical **`w` / `b`** (never flipped by board orientation) | React/DOM, browser Workers, `boardOrientation`, `friendly`/`enemy`, visual channel names (`padlocks`, `dashedOutline`, `innerGlow`), synthetic blended cp weights, hex colors, glyphs, SVG/pixel geometry |
| **`web/` (adapter)** | Translating Minotaur-specific `telemetry/` + `ariadne/` + UCI/Maia outputs and `boardOrientation` into generic `@minotaur-chess/hud` props (`web/src/minotaur/`), plus browser game state, FEN validation, viewport layout, and UCI/Maia panels (`web/src/game/`, `web/src/engines/`) | Bridges canonical `w`/`b` → orientation-aware visual params (`friendly`/`enemy`, palettes, presets, labels) | Core chess evaluation logic or reusable low-level rendering primitives that belong in `hud/` |
| **`hud/`** | **Completely data-model-agnostic** React chessboard UI & shader primitive library usable with *any* chess engine or schema (`react-chessboard` as sole runtime dependency): board wrapper, two-channel SDF wash shader, island geometry, declarative square underlays/overlays, SVG sightlines, unified eval bar, legend/toggle chrome, board colors, hover tracker | Generic board & visual space (`a1..h8`, `orientation`, `(col, row)`, colors, intensities, labels) | **Any** import (not even `import type`) from `telemetry/`, `ariadne/`, `chess.js`, or `onnxruntime-web`; Minotaur schema knowledge, Arasan terms, SEE/tactics rules, or UCI/Maia logic |

---

## 2. `telemetry/` Mental Map (`schema_version: 0.3.0`)

Emitted by `minotaur_telemetry.wasm` (`analyzeFen(fen, flags)` → `PositionTelemetry`, `previewMove(fen, uci)` → `MovePreview`). Every key is always present (`null` or `[]` when empty). Bitmask flags: `INCLUDE_MOVES` (`1 << 0`, default on) populates `moves[]`; `RAW_MGEG` (`1 << 1`) adds raw `mg_cp`/`eg_cp` to terms.

### Payload Surface

| Section | Cardinality | What It Contains |
| :--- | :--- | :--- |
| **Envelope** | 1 | `schema_version`, `engine` (`core`, `hce`, `build`), `fen`, `side_to_move`, `status` (`ongoing`/`checkmate`/`stalemate`/`insufficient`/`fifty_move`), `in_check` |
| **`pieces[]`** | 2–32 | Per piece: `value` (`base_material_cp`, `true_effective_value_cp`, HCE `terms[]`) and `tactics` (`pin`, `attackers`, `defenders`, `xray_attackers`, `xray_defenders`, `attacks`, `sole_defender_of`, `overloaded`, `is_hanging`, `is_loose`, `safe_move_count`, `legal_move_count`, `exposure_see_cp`, `best_capture_see_cp`) |
| **`squares[64]`** | 64 | Per square (`a1..h8`): `piece`, `attackers.{w,b}`, `xray.{w,b}`, net `control` (`|W| − |B|`), least-valuable attackers `lva.{w,b}`, 12 boolean `flags` (`pawn_attacked_by_*`, `hole_for_*`, `outpost_for_*`, `king_zone_*`, `space_*`, `center`, `extended_center`), and square `terms[]` |
| **`sides.{w,b}`** | 2 | Per side: `material_cp`, `bishop_pair`, `castling.{k,q}`, `development` (`minors_off_back_rank`, `castled`), `pawns` (`islands`, `isolated`, `doubled`, `backward`, `passed`), `space`, `safe_mobility_total`, side `terms[]`, and `king` (`sq`, `danger_cp`, `danger_attackers[]`, `danger_base_sum_cp`, `danger_multiplier`, `attack_units`, `shelter_pips`, `flight_squares`, `enemy_safe_checks`, `enemy_mate_in_1`) |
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
| **55-Entry `FACT_CATALOG` & Labels** | 39 HCE terms, 3 rollups, 13 non-eval signals, `endgame_draw_reason` | Static metadata per `FactId` (`domain`, `horizon`, `role`, `scope`, `source`, `labelTemplate`) + `formatFactLabel`, `formatEndgameDrawReason` | Single canonical taxonomy tagging every signal across domain, static/dynamic horizon, and semantic role |
| **Composable `ChessFact` Extractors** | `pieces[]`, `squares[]`, `sides.{w,b}`, `summary` | `extractAtomicFacts` (HCE + 13 tactical/king/terrain facts with `pin_abs` deduplication), `extractRollupFacts` (`material_balance`, `king_danger`, `tactical_see_balance`), `extractFacts` (lossless composition), `indexFacts` (`byPiece`, `bySquare`, `bySide`, `position`) | Normalizes heterogeneous telemetry fields into one typed fact stream with deterministic unique keys and exact `raw_total_cp` accounting |
| **Lossless Projections** | `ChessFact[]` | `projectByDomain` (7 domains, full vs. pure HCE), `projectByHorizon` (`static` vs. `dynamic`), `projectByRole` (`alarm`, `constraint`, `threat`, `positional`, `terrain`, `balance` + incoming/outgoing threat splits), `computeFactSalience` / `projectBySalience` (`critical`, `high`, `medium`, `low`) | Multiple composable analytical lenses over one lossless fact stream without picking a single rigid paradigm |
| **Canonical `w`/`b` Geometry Helpers** | `squares[]`, `pieces[]`, `sides.{w,b}.{king,pawns}` | `getSquareCombatTally` (direct-first `P..K` attackers/defenders per side), `getPassedPawnRunways` (`w`/`b` promotion lanes), `getActiveKingDangerZones` (per-side active danger zone, severity `0\|1\|2`, member squares) | Identifies contested squares and strategic regions in canonical `w`/`b` space without visual geometry |
| **Multi-Ply Synthesis *(Phase 2)*** | `PositionTelemetry[]` across PV/PGN + optional deep eval + CC0 ECO/glossary | PV-Sweep curves (`Deep − 1-Ply`), PV-linked weakness X-ray, ply diffs, multi-ply motif explanations, Opening/ECO, LLM JSON/Markdown reports | Bridges 1-ply telemetry to multi-ply chess explanation |

---

## 4. `hud/` (Agnostic UI Primitives) vs. `web/` (Minotaur Adapter)

### What Lives in `hud/` (Zero Data-Model Coupling)
`@minotaur-chess/hud` knows only generic chessboard visuals and UI primitives — **zero imports (not even `import type`) from `telemetry/`, `ariadne/`, `chess.js`, or `onnxruntime-web`**, enforced by `hud/src/hudIsolation.test.ts` (see [ADR-0003](adr/0003-agnostic-hud-and-ariadne-aggregation.md)):

- **Board & vector/shader layers:** `ChessBoardView`, `HudOverlay` (`HudOverlayLine[]`), `squareGeometry` (visual grid mapping, island edge/concave masks, SVG perimeter paths), `sdfWash` (two-channel 64-square SDF shader over `SdfFieldSample[]`), and declarative `SquareVisualLayer` (`SquareUnderlay`, `SquareOverlay`, `RadialRoundedRingMarks`, `SquareIconGlyph`).
- **Generic widgets & utilities:** Unified `EvalBar` + `evalMath` (classic & comparison/preview bars), `HudChrome` (`HudToggleChip`, `HudKeySwatch`, `HudKeyRow`), `BoardColorPicker` + `boardColors`, and `squareHoverTracker`.

### What Lives in `web/` (Minotaur Adapter & Workbench)
`web/` composes `telemetry/` + `ariadne/` + browser UCI/Maia engines and **translates Minotaur concepts into `@minotaur-chess/hud` props**:

- **`web/src/minotaur/`:** `hudAdapter.ts` (maps canonical `w`/`b` `ariadne` facts, projections, zones, and `PositionTelemetry`/`MovePreview` + `boardOrientation` → `SdfFieldSample[]`, `SquareUnderlayProps`, `SquareOverlayProps`, `HudOverlayLine[]`, `EvalSnapshot`, and solo-preview states), `MinotaurInspectorPanel.tsx` (Ariadne-backed receipts & visual key), and `presetPositions.ts`.
- **`web/src/game/` & `web/src/engines/`:** Browser UCI/Maia worker clients & types (`engineTypes.ts`, `uciWorkerClient.ts`, `maiaWorkerClient.ts`), `fenUtils.ts`, `gamePositionState.ts`, `boardLayout.ts`, `MaiaMovesPanel.tsx`, `UciEngineNotice.tsx`, and `GameView.tsx`.
