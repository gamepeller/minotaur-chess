# AGENTS.md — Minotaur Chess Sandbox Working Guide

Read this before editing files or adding packages in this sandbox repository.

This repository (`minotaur-sandbox`) is a **one-way flattened frontend mirror** of `web/`, vendored workspace packages (`packages/{telemetry,ariadne,hud}/src/`), compiled `public/wasm/minotaur_telemetry.wasm`, shared telemetry contracts (`contracts/`), CC0 Lichess test fixtures (`fixtures/`), and read-only project documentation (`docs/`) from the **Minotaur Chess** monorepo (`minotaur-chess`). Every manual push to `main` automatically opens or updates a Pull Request against monorepo `main` (guarded by full CI + Biome + license checks).

---

## 1. Project Cheat Sheet & Documentation Map (`docs/` is Read-Only)

Full monorepo documentation is mirrored into `docs/` for context. **Do not edit `docs/` here** — it is stripped on upstream PRs; note needed doc updates in `PR_NOTES.md` or `issues/<slug>.md`.

| Document | Purpose & When to Read |
| :--- | :--- |
| [docs/architecture.md](docs/architecture.md) | **Core philosophy & 4-tool boundaries.** Facts (`telemetry/`) vs. Synthesis (`ariadne/`) vs. Binder/Workbench (`web/`) vs. Zero-Semantic Renderer (`hud/`), 4-layer interaction grammar, ply-horizon motif split, and explicit non-goals. |
| [docs/data-model.md](docs/data-model.md) | **Technical data-flow mental map.** Overview of `telemetry/` `v0.4.0` payloads, `ariadne/` 70-fact semantics & synthesis models, `web/src/hud-engine/` semantic-to-visual binding, and `@minotaur-chess/hud`'s zero-semantic boundary. |
| [docs/roadmap.md](docs/roadmap.md) | **Phased build plan.** Phases 1.0–1.3 complete → Phase 1.4 (visual calibration & ergonomics, `v0.4.0`/70-fact inspector wiring, PGN scrubber, live play, Arasan + Maia-2 defaults) → Phase 2 (`ariadne/` PV-Sweep) → Phase 3 (`telemetry/`) → Phase 4 (`1.0.0` freeze). |
| [docs/backlog.md](docs/backlog.md) | **Backlog & deferred items.** Non-milestone chores (small blast radius rated by importance), large blast-radius buckets (Relevant Now / Later / Deferred), open design calls, and back-pocket HCE notes. |
| [docs/adr/](docs/adr/) | **Architecture Decision Records.** Architecture, provenance, sandbox mirroring, FlexLayout workbench (ADR-0004), and `v0.4.0`/native board/shader pipeline decisions (ADR-0005). |
| [docs/sources.md](docs/sources.md) | Curated dependencies, permissive piece artwork provenance (Chessnut Apache-2.0, Spatial MIT), datasets, and licensing traps to avoid. |
| [docs/research/telemetry-hce-blind-spots.md](docs/research/telemetry-hce-blind-spots.md) | 0/1-ply HCE & SEE blind-spot research catalog (Category A + Color Complex promoted to `v0.4.0`). |

### Frontend & Contract Cheat Sheet

- **Core stack:** React 19, TypeScript (strict), Vite, Tailwind CSS v4, `flexlayout-react` (MIT), `zustand` (MIT), `@base-ui/react` (MIT), `lucide-react` (ISC), `chess.js` (BSD-2), `onnxruntime-web` (MIT), Vitest + `Ajv2020` + `happy-dom`. *(Zero `react-chessboard` — `hud/` ships its own 0-runtime-dep native Pointer-Event `ChessBoardStage`.)*
- **Workspace aliases in this flattened sandbox (`vite.config.ts` & `tsconfig.json`):**
  - `@minotaur-chess/hud` → `./packages/hud/src/index.ts` (**editable**)
  - `@minotaur-chess/hud/styles/hudAnimations.css` → `./packages/hud/src/styles/hudAnimations.css` (**editable**)
  - `@minotaur-chess/telemetry` → `./packages/telemetry/src/index.ts` (**read-only**)
  - `@minotaur-chess/ariadne` → `./packages/ariadne/src/index.ts` (**read-only**)
- **Live telemetry contracts (`contracts/`, read-only):**
  - Schema `0.4.0`: `contracts/telemetry.schema.json` (`PositionTelemetry`), `contracts/preview.schema.json` (`MovePreview`), `contracts/terms.json` (39 pure semantic HCE terms, zero UI buckets) — verified live against `public/wasm/minotaur_telemetry.wasm` and `fixtures/lichess_corpus.json` in `packages/telemetry/src/telemetry.test.ts`.
  - Conventions: integer centipawns (`100 = 1.00 pawn`); piece-, side-, and square-level `cp` are owner-relative (piece `value.terms` sum strictly to `true_effective_value_cp - base_material_cp`); `summary` totals and `square.control` are White-relative.
- **Commands:** `npm install` · `npm run dev` · `npm run typecheck` · `npm test` · `npm run build`

---

## 2. Directory Ownership & Edit Boundaries

### Editable Zones (Flow Back to Monorepo PRs)
- **`packages/hud/src/**`** → maps back to `monorepo/hud/src/` (`@minotaur-chess/hud`).
  - **Zero-semantic, 0-runtime-dependency** React 19 chess renderer, shader pipeline, and peripheral kit:
    - `board/` (`ChessBoardStage.tsx`, `fenPlacement.ts`, `boardGeometry.ts`, `boardColors.ts`, `pieceSets/{index.tsx,chessnut.ts,spatial.ts}`)
    - `pipeline/` (`ir.ts`, `builder.ts`, `stencils.ts`, `fieldOps.ts`, `fieldLifts.ts`, `rasterBackend.ts`, `passRunner.ts`, `compositor.ts`, `renderers/{FieldCanvasLayer,RegionSvgLayer,FloorSvgLayer,TokenOverlayLayer,VectorSvgLayer}.tsx`)
    - `widgets/` (`AxisTrack.tsx`, `PipTrack.tsx`, `MiniGrid.tsx`, `HudChip.tsx`, `LegendRow.tsx`, `PassSwatch.tsx`, `PiecePicker.tsx`, `BoardColorPicker.tsx`)
    - `styles/hudAnimations.css`
  - Keep `packages/hud/src/` strictly free of **any** import (static, dynamic, or `import type`) from `src/` (`web/`), `@minotaur-chess/telemetry`, `@minotaur-chess/ariadne`, `onnxruntime-web`, or `react-chessboard`, and strictly free of chess evaluation/scoring math (`scoreCp`, `scoreMate`, `evalToWhitePercent`, `formatEvalScore`) — enforced recursively by `packages/hud/src/hudIsolation.test.ts` ([ADR-0003](docs/adr/0003-agnostic-hud-and-ariadne-aggregation.md), [ADR-0005](docs/adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)).
- **`src/**` (except `src/engines/sandboxDefaults.json`) & `index.html`** → maps back to `monorepo/web/`.
  - Semantic-to-visual shader binder (`src/hud-engine/`: `ariadneToBuffers.ts`, 21 Fluent TS techniques, 8 presets, `peekHotkeys.ts`, `evalAdapters.ts`, `boardModel.ts`, `theme.ts`), 4-rail Sovereign Board + FlexLayout/Overlay Widget shell (`src/workspace/`), 5-slice Zustand store (`src/state/`), panels/widgets/components (`src/panels/`, `src/widgets/`, `src/components/` including `EvalBar.tsx` and `MinotaurBoardSurface.tsx`), Interaction FSM & Lichess presets (`src/minotaur/`), game state (`src/game/`), styles (`src/index.css`), and workbench tests.
  - **Note on `src/engines/**`:** Browser engine transport, eval math, & runtime hooks (`engineConfig.ts`, `engineTypes.ts`, `evalMath.ts`, `uciWorkerClient.ts`, `uciWasiHost.ts`, `maiaWorkerClient.ts`, `maiaCodec.ts`, `telemetryRuntime.ts`, `useEngineRuntime.ts`, `EngineControllers.tsx`, `assetCache.ts`). Avoid modifying worker transport in `src/engines/**` unless explicitly asked for an engine-adapter fix.

### Strictly Read-Only (Automatically Stripped on Upstream PRs — Edits Will Be Discarded)
- `packages/telemetry/**` (`@minotaur-chess/telemetry`, owned by monorepo `telemetry/ts/`)
- `packages/ariadne/**` (`@minotaur-chess/ariadne`, owned by monorepo `ariadne/`)
- `public/wasm/**` (`minotaur_telemetry.wasm`, compiled from C++20 `telemetry/engine/` in monorepo)
- `contracts/**` (schemas and 39-term registry owned by monorepo `telemetry/contracts/`)
- `fixtures/**` (CC0-1.0 real Lichess test corpus owned by monorepo `telemetry/fixtures/`)
- `docs/**` (project documentation mirrored from monorepo)
- Synthesized root configs & mirror metadata: `package.json`, `tsconfig.json`, `vite.config.ts`, `src/engines/sandboxDefaults.json`, `.env`, `.gitignore`, `.github/**`, `.mirror-manifest.json`, `AGENTS.md`, `README.md`, `PR_NOTES.md`, `issues/**`, lockfiles (`package-lock.json`, `bun.lock`, etc.)

*Need a new C++ telemetry field, a contract change, an `ariadne/` feature, or a new npm package? File an issue in `issues/<slug>.md` instead of editing read-only files.*

---

## 3. Hard Architectural, Testing & Licensing Rules (CI-Enforced)

1. **Strictly permissive dependencies only (MIT / MIT-0 / BSD / Apache-2.0 / CC0 / ISC):**
   - **Never** add copyleft packages (`chessground`, `@lichess-org/chessground`, `chessops`, `stockfish`, `stockfish.wasm`) or CC BY-SA piece artwork (Wikimedia Cburnett SVGs).
   - Use permissive piece sets only (**Chessnut** Apache-2.0 or **Spatial** MIT, already bundled under `packages/hud/src/board/pieceSets/`).
   - Monorepo CI runs `tools/check_licenses.py` on every PR and rejects forbidden licenses and Cburnett artwork references.
2. **Real or programmatically constructed FENs only:**
   - Never hand-type or LLM-invent FEN strings (or physically contradictory mutated telemetry payloads) in tests, fixtures, or presets. FENs must **always** either be pulled from real game corpora (`fixtures/lichess_corpus.json`) or constructed programmatically via verified legal move sequences (e.g., via `chess.js` from the standard startpos).
3. **Scope discipline (stateless & browser-first):**
   - Keep `src/` (`web/`) and `packages/hud/` strictly stateless and client-side — do not introduce backend API dependencies, database persistence, user-account plumbing, or embedded LLM API clients.
4. **Deterministic chess truth:**
   - Never use an LLM to invent chess evaluations, tactics, or candidate moves.
5. **Composable shader techniques & peripheral widgets:**
   - Express new board overlays as declarative Fluent TS shader techniques under `src/hud-engine/techniques/` compiling to `@minotaur-chess/hud`'s Pipeline IR (so Shader Lab, `<PassSwatch>`, hover-to-solo, and the Final Compositor pick them up automatically) rather than adding ad hoc React switches.
   - Keep generic peripheral controls in `packages/hud/src/widgets/` free of chess scoring semantics; bind chess evals and Ariadne metrics in `src/widgets/`, `src/panels/`, and `src/hud-engine/evalAdapters.ts`.
6. **Tailwind v4 `@source` header:**
   - Preserve the `@import "tailwindcss" source("../src");` / `@source "../index.html";` / `@source "../packages/hud/src";` header in `src/index.css` so Tailwind v4 stays fast and scoped (the upstream PR workflow asserts and converts it back to monorepo paths).

---

## 4. Pushing PRs & Filing Monorepo Issues

- **Verify before pushing:** Run `npm run typecheck`, `npm test`, and `npm run build` (add Vitest unit tests for pure UI/pipeline helpers).
- **Document every PR in `PR_NOTES.md`:** Replace the placeholder template in `PR_NOTES.md` (removing `<!-- sandbox-pr-notes-template -->` on line 1) with a concise summary of what changed, why, and how it was verified.
- **Raise issues for anything outside `web/` and `hud/` (`issues/*.md`):**
  - Create `issues/<short-slug>.md` (see `issues/README.md`) and push to `main`. The valve automatically opens a deduplicated GitHub Issue on `minotaur-chess` and cross-links it on any PR opened in the same push.
