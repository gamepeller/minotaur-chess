# Minotaur Chess — Sources, Prior Art & Licensing Reference

Curated technical references actively used or directly relevant to Minotaur Chess (`telemetry`, `ariadne`, `hud`, `web`), plus the strictly permissive vs. copyleft licensing guardrail table.

---

## 1. Active Core Stack & Dependencies

### Telemetry Core (`telemetry/`)
- **`Disservin/chess-library` (v0.9.12, C++17/20, MIT):** Single-header `chess.hpp` bitboard movegen, FEN/UCI/SAN parsing.
- **`ibireme/yyjson` (C, MIT):** Single-file ultra-fast JSON serializer keeping `minotaur_telemetry.wasm` lean and free of `<iostream>`/`<sstream>` bloat.
- **`Arasan v22.3.0` (`jdart1/arasan-chess`, tag `v22.3.0`, C++, MIT):** Permanently frozen final pre-NNUE classical HCE (~3100 Elo, `PAWN_VALUE = 128`). Texel-tuned parameter tables (`107/113` params wired) isolated in `telemetry/engine/third_party/arasan/arasan_params.h` and faithfully ported in `hce_arasan.{h,cpp}`.
- **`wasmtime` (Python binding, Apache-2.0):** Prebuilt wheel executing the exact same `minotaur_telemetry.wasm` binary in Python (~3–8 µs/FEN).
- **`Ajv` (`Ajv2020`, MIT):** Draft 2020-12 JSON Schema validation in `telemetry/ts/src/telemetry.test.ts`.

### Frontend, Browser Engines & Artwork (`hud/`, `web/`)
- **`@minotaur-chess/hud` native board & shader pipeline (0 runtime deps):** Custom Pointer-Event `ChessBoardStage` and Two-Stage Fixed-Function Chess Shader Pipeline (replaced `react-chessboard` v5 in [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)).
- **`flexlayout-react` (MIT), `zustand` (MIT), `@base-ui/react` (MIT), `lucide-react` (ISC):** Dockable workbench shell, sliced client state, unstyled portal popovers, and UI icons in `web/`.
- **`chess.js` (BSD-2):** Pure JS/TS chess state, move validation, SAN/UCI conversion, PGN parsing, and independent test oracle.
- **`onnxruntime-web` (MIT):** In-browser WASM/WebGPU inference runtime for `Maia-2`.
- **`Maia-2` (`CSSLab/maia2`, MIT):** ~89 MB ResNet+Transformer human-move policy model conditioned on `[elo_self, elo_oppo]` using FEN-only inputs. *(Pre-configured in `web/` via `renatospc/maia2-rapid` MIT ONNX on Hugging Face; loaded on demand.)*
- **Bundled Permissive Piece SVG Sets (`hud/src/board/pieceSets/`):**
  - **Chessnut** (`LexLuengas/chessnut-pieces`, Copyright 2015 Alexis Luengas, **Apache License 2.0**) — bundled in `hud/src/board/pieceSets/chessnut.ts` (XML/Illustrator prologs stripped; geometry preserved verbatim).
  - **Spatial** (`maurimo/chess-art` `spatial/`, Copyright Maurizio Monge, **MIT License**) — bundled in `hud/src/board/pieceSets/spatial.ts` (Inkscape editor metadata & drop-shadow filter stripped; parameterized with official upstream light/dark palette defaults).
  - *(Never bundle CC BY-SA Wikimedia Cburnett SVGs.)*

---

## 2. Permissive Engines & HCE Research References

### Permissive Deep NNUE Engines (Browser UCI WASM Candidates)
- **`Caissa 2.0` (`Witek902/Caissa` + `Witek902/Caissa-Nets`, C++, MIT, ~3600+ Elo, `MultiPV` + `UCI_ShowWDL`):** Pre-configured default MIT browser UCI engine in `web/`, compiled as a single-file UCI-over-WASI `.wasm` (`ratchet-chess/wasi-adapted`, MIT) hosted on Hugging Face (`sac-winged-bat/caissa-wasi-adapted`) and executed via Minotaur's MIT UCI-over-WASI Web Worker adapter (`web/src/engines/uciWasiHost.ts` + `uciWasiWorker.ts`, protocol adapted from `ratchet-chess/uci-over-wasi`, MIT; no COOP/COEP required).
- **`Arasan v26+` (`jdart1/arasan-chess`, C++, MIT, ~3400+ Elo)** and **`Viridithas` (`cosmobobak/viridithas`, Rust, MIT, ~3600+ Elo):** Alternative permissive MIT NNUE engines compatible with custom runtime UCI URLs.
- **`Stockfish` (GPL-3.0):** Used **strictly** as an optional external local binary in gitignored `data/` over UCI subprocess for ad hoc offline benchmarking (`tools/eval_hce_vs_stockfish.py`) — **never** linked or bundled in distributed code or public browser defaults.

### Alternative Clean-Room Classical HCE References (Back-Pocket / Research)
- **`Lynx` (`lynx-chess/Lynx`, C#, MIT, ~3340 CCRL 40/15):** Strongest clean-room pure-HCE engine; strong reference for king-bucketed PSQTs, bad-bishop, long-diagonal, king-ring attacks, and pawn phalanxes.
- **`Euwe` (`JoostHouben/Euwe-chess-engine`, C++23, Apache-2.0):** Self-play Texel-tuned HCE with per-piece king tropism, virtual king mobility, and Rule of the Square / unstoppable passer heuristics.
- **`Publius` (`nescitus/publius`, C++, Public Domain):** Non-incremental single-pass bitboard HCE (`P_VALUE = 100`).
- **`MadChess` (C#, MIT)** & **`RubiChess` (C++, GPL-3.0 — research reference only, do not copy code):** Conceptual references for unstoppable/candidate passed pawns, pawn levers, and safe-square mobility.
- **0/1-Ply Blind-Spot, Iterative SEE & Texel Tuning Literature (24-Source Bibliography):** Consolidated in [docs/research/telemetry-hce-blind-spots.md](research/telemetry-hce-blind-spots.md) (Maughan, Muller, Reul, Österlund, Grant, Swafford, DeepMind *Grandmaster-Level Chess Without Search*).

---

## 3. Open Datasets & Verification Corpora

- **`lichess-org/chess-openings` (GitHub / HF `Lichess/chess-openings`, CC0):** **3,704** entries (~3,500+ unique named variations across ~484–500 `ECO` codes `A00`–`E99`) with `pgn`, `uci`, and transposition-ready `epd` strings. Target dataset for `ariadne/`'s `O(1)` opening/ECO lookup.
- **Lichess Open Puzzle Database (`database.lichess.org/#puzzles`, `lichess_db_puzzle.csv.zst`, CC0):** 6.19M+ puzzles tagged with **73 `Themes`** (57 pure chess motifs/phases/mates + 16 goal/length/origin meta-tags). Target offline verification oracle for testing `ariadne/`'s multi-ply motif recognition and explanations.
- **Lichess Evaluations Database (`database.lichess.org/#evals`, CC0):** 417M+ Stockfish Multi-PV evaluated positions (`cp`/`mate`, `depth`, UCI PVs) useful for offline PV-Sweep benchmarking.
- **Lichess Open Puzzle & Eval Test Corpus (`telemetry/fixtures/lichess_corpus.json`, CC0-1.0):** 94 real games / 27 curated tactical, structural, color-complex, and endgame slots harvested via `tools/fetch_test_corpus.py` from the CC0 Lichess puzzle and evaluation databases, shared across TS, Python, Ariadne, and `web/` presets.
- **Syzygy 3–7 Piece Endgame Tablebases (Public Domain files | Public API `https://tablebase.lichess.ovh/standard?fen=...` | `Fathom` C prober MIT):** Optional exact WDL/DTZ reference for `<= 7`-piece endgames.

---

## 4. Prior Art — Visualizers, Static Analyzers & Engine-to-LLM Bridges

- **Stockfish Evaluation Guide (`hxim.github.io/Stockfish-Evaluation-Guide/`):** Interactive square-by-square visual debugger for classical HCE terms (mobility area, outposts, threats, king danger, pawn shelter/storm, space).
- **`pguntermann/CARA` (Python/PyQt):** Open-source analysis GUI with positional heatmap overlays for weak squares, passed pawns, outposts, piece activity, and king safety.
- **`LiChess Tools` (Siderite):** Browser extension surfacing isolated/backward/hanging pawn markers, pawn breaks, and piece mobility indicators.
- **`ShashGuru` (University of Bologna Master's Thesis, 2024):** Translating deterministic engine features (trapped pieces, king safety, structural imbalances) into structured LLM-consumable pedagogical explanations — direct conceptual ancestor of `ariadne/`.
- **Permissive Static Analysis Reference Libraries:** `cat-null/chesslens` (JS, MIT — 10 tactical + 10 strategic checks), `jecker7/chess-concepts` (Python, Apache-2.0), `oripress/BinProp` (Python, MIT — 192 concept predicates; note `python-chess` GPL runtime dep if ever used), and `OffeneDatenmodellierung/open-chess` (Rust, MIT/Apache-2.0).

---

## 5. Licensing Quick-Reference & Traps to Avoid

All code in `telemetry/`, `ariadne/`, `hud/`, and `web/` must remain strictly permissive (**MIT / MIT-0 / BSD / Apache-2.0 / CC0**), enforced by `tools/check_licenses.py`.

| Resource | License | Allowed in Minotaur Distributed Code? |
| :--- | :--- | :--- |
| **`Disservin/chess-library`, `yyjson`, `Arasan`, `Caissa`, `Viridithas`, `Lynx`, `Maia-2`, `flexlayout-react`, `zustand`, `@base-ui/react`, `onnxruntime-web`, `Ajv`, `Fathom`** | **MIT** | **Yes.** |
| **`lucide-react`** | **ISC** | **Yes.** |
| **`chess.js`** | **BSD-2** | **Yes.** |
| **`wasmtime`, `Euwe`, Chessnut SVGs (`LexLuengas/chessnut-pieces`)** | **Apache-2.0** | **Yes.** |
| **Spatial SVGs (`maurimo/chess-art`)** | **MIT** | **Yes.** |
| **Lichess DBs** (`chess-openings`, `puzzle`, `eval`) | **CC0** (Public Domain) | **Yes**, unrestricted. |
| **Syzygy Tablebase Data** (files / public API) | Public Domain data | **Yes** (use MIT `Fathom` for local probing — not GPL `python-chess`/`shakmaty-syzygy`). |
| **Chess Programming Wiki (CPW) / Wikibooks / Wikimedia Cburnett SVGs** | **CC BY-SA 3.0 / 4.0** | **No** (ShareAlike contagion — never copy CPW code verbatim or bundle Cburnett SVGs). |
| **`Stockfish`, `stockfish.wasm`, `chessground`, `chessops`, `python-chess`, `shakmaty`** | **GPL-3.0** | **No** in distributed packages/frontend. (`Stockfish` permitted only as an external gitignored local binary in `data/` invoked over UCI by offline `tools/` scripts.) |
| **`Maia-3`, `lila`, `lila-openingexplorer`** | **AGPL-3.0** | **No** (consume public HTTP APIs or write clean-room implementations only). |
| **Lichess Studies / Modern YACPDB Compositions** | Author Copyright | **No** (do not scrape or bundle). |

### Common Licensing Traps to Avoid
- **No `LICENSE` file (All Rights Reserved):** `mcthouacbb/Sirius` (even though `Sirius-Tune-2` is MIT) and `CMCanavessi/facon`.
- **Frequently misremembered as MIT (actually GPL-3.0):** `Stockfish`, `Sunfish`, `RubiChess`, `Ethereal`, `Texel`, `Fruit`, and Java/C# `Carballo` (only Kotlin `Karballo` is MIT).
- **Provenance / Bare-PD risk:** `Gull 3 / LazyGull` and `IPPOLIT / IvanHoe` carry reverse-engineering provenance controversy — stick to clean-room OSI-permissive codebases.
