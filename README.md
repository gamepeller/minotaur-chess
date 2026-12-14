# Minotaur Chess

> **Centaur-era perception for human players — and Ariadne's thread through the labyrinth of deep engine PVs.**

**Minotaur Chess** is a strictly permissive (MIT) open-source toolkit and browser workbench that turns invisible chess geometry and opaque engine principal variations into structured, human- and LLM-legible facts.

Modern turn-based tactics games (*Into the Breach*, *Fire Emblem*, *XCOM*, *Civilization*) make spatial state legible at a glance; chess still ships with 1970s UX and raw centipawn eval bars. Minotaur separates **searchless 0/1-ply board facts**, **multi-ply PV & motif synthesis**, **modular React board HUDs**, and a **standalone browser workbench** into four cleanly isolated tools inside one monorepo.

---

## The Four Tools

```mermaid
flowchart LR
    TEL["telemetry/ (v0.4.0)\nHeadless 0/1-Ply Core\nFEN -> JSON"]
    ENG["External Engine / History (optional)\nPVs, deep evals, PGN"]
    ARI["ariadne/\nAriadne's Thread\nJSON + optional PV -> 70 Facts, Synthesis & Reports"]
    WEB["web/\nMinotaur Web Workbench\nBinds Telemetry + Ariadne + Engines -> HUD Buffers & IR"]
    HUD["hud/ (0 Runtime Deps)\nZero-Semantic React HUD Library\nNative Board, 2-Stage Shader Pipeline & Peripheral Kit"]

    TEL -. "JSON contract" .-> ARI
    ENG -. "PVs / deep evals (optional)" .-> ARI
    TEL --> WEB
    ENG --> WEB
    ARI --> WEB
    WEB -- "Typed Buffers, Pipeline IR & Widget Props" --> HUD
```

| Directory | Package | Role |
| :--- | :--- | :--- |
| [telemetry/](telemetry/README.md) | `@minotaur-chess/telemetry` (TS) · `minotaur-telemetry` (Python) | **Completely headless 0/1-ply telemetry core (`v0.4.0`).** Consumes a FEN (and optional candidate UCI move / flags) and emits lossless structured JSON (`PositionTelemetry`, `MovePreview`): 39 pure Arasan v22.3.0 HCE terms, pin-aware SEE, 1-ply tactics, objective pawn/rook/color-complex/bishop/endgame geometry, masked batteries & skewers, drag-preview diffs, and endgame draw scaling — compiled once to a ~282 KB standalone WASI/WASM module shared bit-for-bit across browser, Node, and Python (`wasmtime`). |
| [ariadne/](ariadne/README.md) | `@minotaur-chess/ariadne` | **Headless semantic aggregation & synthesis library ("Ariadne's Thread").** Consumes telemetry JSON payloads alongside optional engine PVs or move histories (zero hard runtime dependency on WASM or React) to produce orientation-agnostic `ChessFact` streams, 70-entry `FACT_CATALOG` metadata, domain/horizon/role/salience projections, piece/square summaries, color-complex & bishop quality profiles, macro metrics, endgame geometry, canonical combat tallies & zones, and *(Phase 2)* Unmaterialized Value Curves (`Deep Eval - 1-Ply HCE`), ply-to-ply diffs, multi-ply motif explanations, Opening/ECO + glossary lookups, and LLM fact reports. |
| [hud/](hud/README.md) | `@minotaur-chess/hud` | **Zero-semantic, 0-runtime-dependency React chess renderer, shader pipeline & peripheral kit.** Native Pointer-Event `ChessBoardStage` with bundled permissive **Chessnut** (Apache-2.0) & **Spatial** (MIT) SVG piece sets, Two-Stage Fixed-Function Chess Shader Pipeline behind `FieldRasterBackend`, Per-Pass Final Compositor (`Z0`–`Z5`), and plain peripheral primitives (`AxisTrack`, `PipTrack`, `MiniGrid`, `HudChip`, `LegendRow`, `PassSwatch`, `PiecePicker`, `BoardColorPicker`) — **zero imports** from `telemetry/`, `ariadne/`, `web/`, or `onnxruntime-web`. |
| [web/](web/README.md) | `minotaur-web` *(app)* | **Standalone 100% browser-first workbench & semantic-to-visual binder.** Composes `telemetry`, `ariadne`, and `hud` with in-browser Web Worker UCI engines and `onnxruntime-web` (`Maia-2`) inference, binding canonical Minotaur semantics into `hud/` buffers, 21 Fluent TS shader techniques, 8 presets, live **Shader Lab**, **Disagreement Eval Bar**, and a 4-rail Sovereign Board + FlexLayout workbench — zero backend required. |

---

## Documentation Map

- [docs/architecture.md](docs/architecture.md) — Core philosophy, 4-tool boundaries, Facts vs. Synthesis vs. UI razor, and ply-horizon motif split
- [docs/data-model.md](docs/data-model.md) — High-level technical map of `telemetry/` outputs, `ariadne/` semantic aggregations, and the `hud/` presentation boundary
- [docs/roadmap.md](docs/roadmap.md) — Phased roadmap (`Frontend Composition & Power → Bootstrap Ariadne → Finalize Telemetry → Freeze Schema 1.0`)
- [docs/backlog.md](docs/backlog.md) — Non-milestone chores, open design calls, R&D, and deferred items (split by blast radius)
- [docs/sources.md](docs/sources.md) — Curated engines, datasets, libraries, prior art, and permissive vs. copyleft licensing reference
- [docs/adr/](docs/adr/) — Architecture Decision Records
- [docs/research/telemetry-hce-blind-spots.md](docs/research/telemetry-hce-blind-spots.md) — 0/1-ply HCE & SEE blind-spot synthesis and Category A/B/C scope framework
- [AGENTS.md](AGENTS.md) — Working rules, workspace conventions, license guardrails, and commands for coding agents

---

## Repository Layout

```text
├── telemetry/             # Headless 0/1-ply core: engine/ (C++20→WASM), contracts/, ts/, python/
├── ariadne/               # Headless PV sweep, multi-ply motif, opening/glossary & LLM report library
├── hud/                   # Modular React 19 UI library (@minotaur-chess/hud)
├── web/                   # Standalone browser workbench app (minotaur-web)
├── tools/                 # License & toolchain checks, sandbox exporter, asset fetcher, ad hoc eval scripts
├── docs/                  # Architecture, roadmap, backlog, sources, ADRs, and research
├── data/                  # Gitignored local external binaries/datasets (e.g., optional Stockfish for eval-sample)
├── toolchains.json        # Single source of truth for pinned tool versions (read by CI & `just doctor`)
└── justfile               # Unified setup, build, test, dev, preview, and sandbox commands
```

---

## Quickstart

Prerequisites for full local builds (including C++20 → WASM): `git`, `just`, `node`, `pnpm`, `uv`, `cmake`, `ninja`, and `emsdk`. Run `just doctor` to compare local versions against [toolchains.json](toolchains.json).

> **Shell note:** `justfile` recipes currently use Windows PowerShell syntax (cross-platform Linux/macOS recipes are queued in [docs/backlog.md](docs/backlog.md)). On Linux/macOS, run the underlying `pnpm`, `uv`, and `emcmake` commands directly (see [.github/workflows/ci.yml](.github/workflows/ci.yml)).

```sh
# 1. Install JS workspace packages and Python binding dependencies
just setup

# 2. Verify local toolchain versions
just doctor

# 3. Compile standalone minotaur_telemetry.wasm, build TS libraries, and build web/dist/
just build-all

# 4. Run full verification (licenses, toolchains, Biome, typecheck, Vitest + WASM/Ajv, Ruff, pytest wasmtime)
just test

# 5. Start local Vite dev server with HMR (http://localhost:5173)
just dev

# 6. Serve the built production web/dist/ bundle locally (http://localhost:4173)
just preview

# 7. Export and verify the flattened standalone sandbox bundle
just test-sandbox
```

---

## Licensing

Minotaur Chess is **MIT-licensed** ([LICENSE](LICENSE)). All distributed dependencies in `telemetry/`, `ariadne/`, `hud/`, and `web/` are enforced by `tools/check_licenses.py` to remain strictly OSI-permissive (**MIT / MIT-0 / BSD / Apache-2.0 / CC0**), with zero copyleft (GPL/AGPL) libraries or CC BY-SA artwork linked into distributed code. See [docs/sources.md](docs/sources.md) and [telemetry/engine/third_party/LICENSES.md](telemetry/engine/third_party/LICENSES.md).
