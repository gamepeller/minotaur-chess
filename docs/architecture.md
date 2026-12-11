# Minotaur Chess — Architecture & Design Philosophy

> **Minotaur** (a play on *Centaur chess*, where human and machine augment each other) + **Ariadne's Thread** (guiding you out of the labyrinth of deep engine Principal Variations).

This document defines Minotaur Chess's core design principles, the strict separation of concerns across its four tools, and the ply-horizon boundary governing telemetry vs. synthesis. For the high-level technical map of data flowing across `telemetry/ → ariadne/ → web/ → hud/`, see [data-model.md](data-model.md).

---

## 1. Core Design Philosophy

### 1.1 "Chess Is a Strategy Game With 1970s UX"
Early-to-mid-level chess is heavily bottlenecked by spatial bookkeeping — counting attackers and defenders, tracking long-range slider rays, spotting pins and overloaded defenders, and noticing hanging pieces or weak squares. Modern turn-based strategy games (*Into the Breach*, *Fire Emblem*, *XCOM*, *Civilization*) eliminate that bookkeeping friction by surfacing static spatial facts and immediate combat forecasts directly on the board.

Minotaur brings that perceptual clarity to chess without turning the board into an opaque oracle:
- **Intercept classical HCE one step before `sum()`:** Instead of collapsing dozens of positional heuristics into one inscrutable scalar (`+0.84`), Minotaur emits every piece's, square's, and side's lossless centipawn breakdown alongside 1-ply bitboard tactics and Static Exchange Evaluation (SEE).
- **4-Layer Contextual Interaction Grammar (Quiet at Rest, Lossless on Demand):**
  1. **Ambient Layer:** Low-contrast SDF territory washes, multi-square structure perimeters (king zones, passed-pawn runways), and quantized visual cues at rest.
  2. **Hover Layer (*Fire Emblem* inspection):** Itemized lossless centipawn receipt, True Effective Value breakdown, direct + X-ray sightlines, Combat Tally, and endgame geometry (e.g., Rule of the Square).
  3. **Drag / Preview Layer (*Into the Breach* diff):** Before releasing a piece, preview destination SEE, broken red dashed defense tethers, new green sightlines, uncovered slider rays, newly hanging pieces, and safe-mobility delta.
  4. **Scrub & Peek Layer:** Scrubbing across move history or an engine PV lets positional cause-and-effect bloom and snap in real time; hold-to-peek hotkeys temporarily solo specific structural views (territory control, loose pieces, pawn skeleton).

### 1.2 Facts vs. Synthesis vs. Presentation
Minotaur enforces a strict boundary between **searchless board facts**, **multi-ply synthesis**, and **UI presentation**:

1. **Searchless 0/1-ply facts (`telemetry/`)** never run tree search, never rank candidate moves by engine quality, and never hardcode visual buckets or display-only centipawn hacks. Because `telemetry/` performs zero multi-ply search or quiescence, 2-move combinations (deflections, sacrifices, quiet setups) naturally fool the 1-ply ledger — preserving clean separation between immediate spatial truth and deep calculation.
2. **Semantic aggregation & multi-ply synthesis (`ariadne/`)** normalizes raw telemetry JSON into orientation-agnostic, UI-free chess semantics (`ChessFact` streams, 55-entry catalog, domain/horizon/role/salience projections, combat tallies, and strategic zones) and — in Phase 2 — bridges the search gap by sweeping telemetry JSON snapshots across every ply of an external engine's PV or game history (a few milliseconds per line). Comparing `Deep Eval` against `1-Ply HCE` across plies exposes *when* and *how* deep ideas materialize, why a move is a true sacrifice vs. a 1-ply fundamental, and **why** multi-ply tactical motifs occur.
3. **Data-model-agnostic presentation (`hud/`)** ships pure React chessboard, SVG overlay, SDF shader, and widget primitives with zero imports from `telemetry/`, `ariadne/`, or `chess.js`. Consuming applications (like `web/`) decide how specific chess semantics map onto `hud/`'s visual layers, bars, and inspector widgets.

### 1.3 Deterministic Chess Truth
Generative AI never computes chess evaluations, tactics, or candidate moves in Minotaur. Deterministic chess engines and bitboard geometry own 100% of chess truth. `ariadne/` compiles those verified facts into compact structured JSON and Markdown reports so external LLMs can narrate positions accurately without parsing FENs or hallucinating lines.

### 1.4 Strictly Permissive & Browser-First
Every distributed package (`telemetry`, `ariadne`, `hud`, `web`) is strictly **MIT / BSD / Apache-2.0 / CC0**, with zero copyleft dependencies and zero required backend server. The C++20 telemetry core compiles once to a single standalone WASI/WASM binary (`minotaur_telemetry.wasm`) executed identically in the browser, Node.js, and Python (`wasmtime`).

---

## 2. The Four-Tool Architecture

```mermaid
flowchart LR
    TEL["telemetry/\n@minotaur-chess/telemetry · minotaur-telemetry\nSingle FEN + flags -> PositionTelemetry / MovePreview JSON"]
    ENG["External Engine / History (optional)\nBrowser UCI in web/ or headless script\nPVs, deep evals, PGN"]
    ARI["ariadne/\n@minotaur-chess/ariadne\nJSON + optional PV/Eval -> ChessFacts, Projections, Curves, Motifs, LLM Reports"]
    WEB["web/\nminotaur-web (Adapter & Browser Workbench)\nWires Telemetry + Ariadne + UCI/Maia -> Generic HUD Props"]
    HUD["hud/\n@minotaur-chess/hud\nData-Model-Agnostic React Board, SDF Wash, Overlays & Widgets"]

    TEL -. "JSON contract" .-> ARI
    ENG -. "PVs / deep evals (optional)" .-> ARI
    TEL --> WEB
    ENG --> WEB
    ARI --> WEB
    WEB -- "Generic visual & widget props" --> HUD
```

The three library packages (`telemetry/`, `ariadne/`, `hud/`) have **zero hard runtime dependencies on each other**: `ariadne/` references `telemetry/` strictly via `import type` (zero WASM runtime coupling), and `hud/` has **zero imports** (not even `import type`) from `telemetry/`, `ariadne/`, or `chess.js` ([ADR-0003](adr/0003-agnostic-hud-and-ariadne-aggregation.md)). Only `web/` wires all three libraries together into a runnable app.

| Tool | Inputs | Outputs | Allowed Runtime Dependencies | Forbidden Dependencies |
| :--- | :--- | :--- | :--- | :--- |
| **`telemetry/`** | Single FEN + bitmask flags, or FEN + candidate UCI move | Lossless `PositionTelemetry` & `MovePreview` JSON, 39-term registry | Permissive C++20 (`chess.hpp`, `yyjson`, `arasan_params.h`), standalone WASI/WASM, thin TS/Python loaders (`wasmtime`) | Multi-ply search, UI buckets, React/DOM, GPL/AGPL libs |
| **`ariadne/`** | `PositionTelemetry` / `MovePreview` JSON payloads, optional PVs / PGN move histories & deep engine evals, CC0 opening/glossary data | Unified `ChessFact` stream, domain/horizon/role/salience projections, canonical `w`/`b` tallies & zones, and *(Phase 2)* PV-Sweep, PV-linked X-ray, ply diffs, multi-ply motifs, ECO/glossary, LLM JSON/Markdown reports | Pure TS/JS helpers (`chess.js` in Phase 2), CC0 static data *(type-only contract reference to `telemetry`; zero WASM runtime coupling)* | `@minotaur-chess/telemetry` runtime import, React/DOM, `boardOrientation`, visual channels, browser Workers, `onnxruntime-web`, LLM API clients |
| **`hud/`** | Generic visual & interaction props (`SdfFieldSample[]`, declarative `SquareUnderlay`/`SquareOverlay` specs, `HudOverlayLine[]`, `EvalSnapshot`, board colors/orientation, callbacks) | Data-model-agnostic React chessboard adapter, SDF wash shader, island/tile overlays, unified eval bar, legend/toggle chrome, color picker, hover tracker | React 19, `react-chessboard` v5, permissive SVGs | **Any** import (even `import type`) of `@minotaur-chess/{telemetry,ariadne}`, `chess.js`, `web/`, `onnxruntime-web`, engine worker transport, backend APIs |
| **`web/`** | User interaction, FEN/PGN, browser UCI WASM + `Maia-2` ONNX | Standalone browser workbench + Minotaur→HUD translation adapter (`web/src/minotaur/`) & Ariadne-backed inspector | `@minotaur-chess/{telemetry,ariadne,hud}`, `chess.js`, `onnxruntime-web`, browser Web Workers & Cache Storage | Backend servers, database persistence, GPL bundled binaries |

---

## 3. The Ply-Horizon Motif Split (`telemetry/` vs. `ariadne/`)

Tactical and positional pattern detection splits cleanly along a **mathematical ply-horizon boundary** rather than duplicating geometry across languages:

| Horizon | Examples | Inputs Required | Owner | Rationale |
| :--- | :--- | :--- | :--- | :--- |
| **0-Ply Static Board State** | `hangingPiece`, absolute & relative `pin`, `skewer`, masked slider battery ("loaded gun"), `trappedPiece` (`safe_mobility == 0`), `xRayAttack`, `overloaded` / `sole_defender`, `exposedKing`, zero-flight king alarm, `attackingF2F7`, `advancedPawn`, passed-pawn promotion clock, mutual tactical tension, phase & endgame class (`pawnEndgame`, `rookEndgame`, etc.), terminal checkmate geometry (`backRankMate`, `smotheredMate`, `arabianMate`, `bodenMate`, etc. on a checkmate FEN) | **Single FEN only** (zero search) | **`telemetry/`** (C++ bitboards) | Runs in microseconds inside `minotaur_telemetry.wasm`. Gives `hud/`, `ariadne/`, and Python `wasmtime` bit-for-bit identical geometric primitives without reimplementing bitboards in TS or Python. |
| **1-Ply Immediate Move Action** | `mateIn1`, 1-ply `fork` (move attacks ≥2 targets), `discoveredAttack` / `discoveredCheck`, `doubleCheck`, `promotion` / `underPromotion`, `enPassant`, `castling`, broken defense tethers, destination SEE | **Single FEN + 1 legal move** (`moves[]` & `MovePreview`) | **`telemetry/`** (C++ bitboards) | Remains 100% searchless and directly powers live drag-preview diffs, ambient alarms, and Python tooling. |
| **Multi-Ply Sequence & Eval-Dependent Motifs** | `deflection`, `attraction`, `interference`, `clearance`, `intermezzo` (`zwischenzug`), `capturingDefender` (2-ply), `sacrifice` (deep eval positive despite negative 1-ply SEE/material), `quietMove` (non-tactical winning engine move), `zugzwang`, `defensiveMove`, multi-move mating nets | **PV / move sequence (`PositionTelemetry[]`) + optional deep engine eval** | **`ariadne/`** | Cannot be detected honestly from 1 FEN without breaking `telemetry/`'s searchless invariant. Sweeping `telemetry/` across PV plies makes multi-ply motifs fall out naturally (`Ply 0` sole defender → `Ply 1` attacks/captures defender → `Ply 2` wins guarded piece = `deflection` / `capturingDefender`) and lets `ariadne/` explain **why** a line or Lichess puzzle carries those tags. |

---

## 4. Explicit Non-Goals (Scope Razor)

Minotaur Chess stays strictly focused on **perception (`telemetry/`), synthesis (`ariadne/`), modular UI (`hud/`), and a stateless browser workbench (`web/`)**:

- **No backend server or persistence:** No server APIs, user accounts, cloud sync, or database storage — everything runs locally in the browser (or headless via Node/Python for `telemetry/`).
- **No embedded LLM inference or chat backends:** `ariadne/` produces deterministic JSON and Markdown fact reports for external LLMs to consume, without bundling model inference, API keys, or chat UIs.
- **No opinionated product/progression wrappers:** Rating systems, curricula, matchmaking, and game-mode progression stay outside this repository so all four tools remain small, composable, and unopinionated.
