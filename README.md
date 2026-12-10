# Minotaur Chess

> **Centaur-era perception for human players — and Ariadne's thread through the labyrinth of deep engine PVs.**

**Minotaur Chess** is a strictly permissive (MIT) open-source toolkit and browser workbench that turns invisible chess geometry and opaque engine principal variations into structured, human- and LLM-legible facts.

Modern turn-based tactics games (*Into the Breach*, *Fire Emblem*, *XCOM*, *Civilization*) make spatial state legible at a glance; chess still ships with 1970s UX and raw centipawn eval bars. Minotaur separates **searchless 0/1-ply board facts**, **multi-ply PV & motif synthesis**, **modular React board HUDs**, and a **standalone browser workbench** into four cleanly isolated tools inside one monorepo.

---

## The Four Tools

```mermaid
flowchart LR
    TEL["telemetry/\nHeadless 0/1-Ply Core\nFEN -> JSON"]
    ARI["ariadne/\nAriadne's Thread\nJSON + PV -> Curves, Motifs & Reports"]
    HUD["hud/\nModular React HUD Library\nJSON Props -> Board & Widgets"]
    WEB["web/\nMinotaur Web Workbench\nComposes All Three + Browser Engines"]

    TEL -. "JSON contract" .-> ARI
    TEL -. "JSON contract" .-> HUD
    ARI -. "JSON contract" .-> HUD
    TEL --> WEB
    ARI --> WEB
    HUD --> WEB
```

| Directory | Package | Role |
| :--- | :--- | :--- |
| [telemetry/](telemetry/README.md) | `@minotaur-chess/telemetry` (TS) · `minotaur-telemetry` (Python) | **Completely headless 0/1-ply telemetry core.** Consumes a FEN (and optional candidate UCI move / flags) and emits lossless structured JSON (`PositionTelemetry`, `MovePreview`): 39 pure Arasan v22.3.0 HCE terms, pin-aware SEE, 1-ply tactics, drag-preview diffs, and endgame draw scaling — compiled once to a ~238 KB standalone WASI/WASM module shared bit-for-bit across browser, Node, and Python (`wasmtime`). |
| [ariadne/](ariadne/README.md) | `@minotaur-chess/ariadne` | **Headless synthesis library ("Ariadne's Thread").** Consumes telemetry JSON payloads alongside engine PVs or move histories (zero hard runtime dependency on WASM) to produce Unmaterialized Value Curves (`Deep Eval - 1-Ply HCE`), ply-to-ply diffs, multi-ply motif recognition & explanations, deterministic Opening/ECO & glossary lookups, and structured fact reports LLMs can narrate without hallucinating. *(Scaffolded — Phase 2 build.)* |
| [hud/](hud/README.md) | `@minotaur-chess/hud` | **Modular React UI library.** Pluggable chessboard adapter (`react-chessboard` v5), SDF territory washes, ambient/hover/drag-diff overlays, lossless telemetry inspector, eval bars, Maia panels, and composable presets — consuming plain JSON props with zero hard runtime dependency on `telemetry/`, `ariadne/`, or `web/`. |
| [web/](web/README.md) | `minotaur-web` *(app)* | **Standalone 100% browser-first workbench.** Composes `telemetry`, `ariadne`, and `hud` with in-browser Web Worker UCI engines and `onnxruntime-web` (`Maia-2`) inference — zero backend required. |

---

## Documentation Map

- [docs/architecture.md](docs/architecture.md) — Core philosophy, 4-tool boundaries, Facts vs. Synthesis vs. UI razor, and ply-horizon motif split
- [docs/roadmap.md](docs/roadmap.md) — Phased roadmap (`Frontend Composition & Power → Bootstrap Ariadne → Finalize Telemetry → Freeze Schema 1.0`)
- [docs/backlog.md](docs/backlog.md) — Active open calls, promoted ideas, and deferred engineering items
- [docs/sources.md](docs/sources.md) — Curated engines, datasets, libraries, prior art, and permissive vs. copyleft licensing reference
- [docs/adr/](docs/adr/) — Architecture Decision Records ([ADR-0001](docs/adr/0001-minotaur-architecture-and-provenance.md), [ADR-0002](docs/adr/0002-sandbox-mirror-valve.md))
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

# 4. Run full verification (licenses, toolchains, typecheck, Vitest + WASM/Ajv, Ruff, pytest wasmtime)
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
