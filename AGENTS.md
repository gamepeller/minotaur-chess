# AGENTS.md — Working Rules for Coding Agents

Read before editing code, changing contracts, or adding dependencies.

## 1. Sources of Truth

- [docs/architecture.md](docs/architecture.md) · [docs/data-model.md](docs/data-model.md) · [docs/roadmap.md](docs/roadmap.md) · [docs/backlog.md](docs/backlog.md) · [docs/sources.md](docs/sources.md) · [docs/adr/](docs/adr/) · [toolchains.json](toolchains.json)
- Run `just --list` for repo commands (`justfile`).

## 2. Working Discipline

- **Scope razor:** Stateless, browser-first 4-tool toolkit — no backend servers, user accounts, database persistence, or embedded LLM API clients. Record major architectural decisions in `docs/adr/`.
- **Structure is not set in stone:** If existing file boundaries, schemas, docs, or architecture feel wrong for the task, raise it with the user and fix the shape before piling changes onto it.
- **Never silently ignore glaring issues:** Explicitly surface incidental bugs, contradictions, or design flaws even when out of scope.
- **Task placement:** Committed phase milestones and exit checks live **only** in [docs/roadmap.md](docs/roadmap.md); all other work (fixes, chores, refactors, decisions, R&D, deferred items) lives in [docs/backlog.md](docs/backlog.md). Never double-file across both. Follow the blast-radius triage rules at the top of `docs/backlog.md` — do not backlog 2-line trivia or yes/no calls.
- **Doc hygiene:** One home per fact. Counts and component/file inventories live in package READMEs or code — never repeat them in `AGENTS.md`, `README.md`, or design docs (link instead). Keep disposable `web/` inventories out of `architecture.md` and `data-model.md`. Prefer deleting stale text over appending; keep prose short and plain.

## 3. Hard Guardrails

1. **Strictly permissive licenses only (MIT / MIT-0 / BSD / Apache-2.0 / CC0):**
   - Never add or link copyleft libraries (`chessground`, `chessops`, `python-chess`, `shakmaty`, `maia3`, `stockfish.wasm`) or CC BY-SA artwork (Wikimedia Cburnett SVGs) into `telemetry/`, `ariadne/`, `hud/`, or `web/`.
   - External GPL `Stockfish` is allowed **only** as an optional gitignored local binary in `data/` invoked over UCI subprocess by offline scripts in `tools/`.
   - Keep built-in browser engine defaults strictly permissive and custom engine URLs runtime-configurable.
   - Log every vendored C/C++ library in [telemetry/engine/third_party/LICENSES.md](telemetry/engine/third_party/LICENSES.md) with clean-room provenance; never copy CC BY-SA Chess Programming Wiki code verbatim.
   - Run `just check-licenses` after any dependency change.

2. **Four-tool isolation (zero hard cross-library runtime coupling):**
   - **`telemetry/`:** Strictly searchless 0/1-ply single-FEN facts and HCE. No multi-ply search, semantic quality thresholds, UI buckets, display-only centipawn hacks, or DOM/React imports. Package versions track `schema_version` in lockstep.
   - **`ariadne/`:** Headless semantic aggregation and synthesis. Type-only reference to `telemetry/` contracts (no WASM runtime coupling); no React/DOM, board-orientation, or visual-channel coupling.
   - **`hud/`:** Zero-semantic, 0-runtime-dependency React 19 library (`react`/`react-dom` peerDeps only; `chess.js` permitted if ever needed per [ADR-0005](docs/adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)). Zero imports (not even `import type`) from `telemetry/`, `ariadne/`, `web/`, `onnxruntime-web`, or `react-chessboard`, and zero chess evaluation/scoring math (enforced by `hud/src/hudIsolation.test.ts`).
   - **`web/`:** The sole package that wires `telemetry/`, `ariadne/`, `hud/`, and browser engines together. 100% client-side.

3. **Single standalone WASM core:**
   - `telemetry/engine/` compiles strictly to standalone WASI/WASM (`telemetry/wasm/minotaur_telemetry.wasm`, committed and verified bit-for-bit in CI via `just check-wasm`) executed identically by `telemetry/ts/` and `telemetry/python/` (`wasmtime`) — no native C++ DLL target.
   - Keep `hce_arasan.{h,cpp}` strictly isolated from 1-ply extensions with top-of-file `PROVENANCE:` headers; avoid `<iostream>`/`<sstream>` (2 MB soft cap).

4. **Deterministic chess truth:**
   - Never ask an LLM to evaluate positions, compute tactics, or pick moves.

5. **No large assets in Git:**
   - Keep model weights, external NNUE/UCI WASM blobs, Lichess CSVs, and optional local Stockfish out of Git (`data/` and `web/public/wasm/` stay gitignored; register downloaded local assets in `tools/assets.manifest.json`). Only the compact standalone `telemetry/wasm/minotaur_telemetry.wasm` (< 2 MB soft cap) is committed.

6. **Real or programmatically constructed FENs only:**
   - Never hand-type or LLM-invent FENs (or physically contradictory mutated telemetry payloads) in tests, fixtures, or presets. Pull FENs from real game corpora (`telemetry/fixtures/lichess_corpus.json`) or generate them via verified legal move sequences (e.g., `chess.js` from startpos).
