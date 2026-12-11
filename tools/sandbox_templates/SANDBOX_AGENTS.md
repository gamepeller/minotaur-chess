# AGENTS.md — Minotaur Chess Sandbox Working Guide

Read this before editing files or adding packages in this sandbox repository.

This repository (`minotaur-sandbox`) is a **one-way flattened frontend mirror** of `web/`, vendored workspace packages (`packages/{telemetry,ariadne,hud}/src/`), compiled `public/wasm/minotaur_telemetry.wasm`, shared telemetry contracts (`contracts/`), and read-only project documentation (`docs/`) from the **Minotaur Chess** monorepo (`minotaur-chess`). Every manual push to `main` automatically opens or updates a Pull Request against monorepo `main` (guarded by full CI + license checks).

---

## 1. Project Cheat Sheet & Documentation Map (`docs/` is Read-Only)

Full monorepo documentation is mirrored into `docs/` for context. **Do not edit `docs/` here** — it is stripped on upstream PRs; note needed doc updates in `PR_NOTES.md` or `issues/<slug>.md`.

| Document | Purpose & When to Read |
| :--- | :--- |
| [docs/architecture.md](docs/architecture.md) | **Core philosophy & 4-tool boundaries.** Facts (`telemetry/`) vs. Synthesis (`ariadne/`) vs. Adapter/Workbench (`web/`) vs. Agnostic Presentation (`hud/`), 4-layer interaction grammar, ply-horizon motif split, and explicit non-goals. |
| [docs/data-model.md](docs/data-model.md) | **Technical data-flow mental map.** Concise overview of `telemetry/` payloads, `ariadne/` `ChessFact` semantics, `web/` Minotaur→HUD translation, and `@minotaur-chess/hud`'s agnostic boundary. |
| [docs/roadmap.md](docs/roadmap.md) | **Phased build plan.** Phase 1 (`hud/` + `web/` UI composition overhaul, permissive piece SVGs, modular widgets, PGN scrubber, Arasan + Maia-2 defaults) → Phase 2 (`ariadne/`) → Phase 3 (`telemetry/`) → Phase 4 (`1.0.0` freeze). |
| [docs/backlog.md](docs/backlog.md) | **Backlog & deferred items.** Priority × complexity task matrix (Quick Wins / Chip Away / Fill-ins / Someday), open decisions, and back-pocket HCE notes. |
| [docs/adr/](docs/adr/) | **Architecture Decision Records.** Architecture, provenance, and sandbox mirroring decisions. |
| [docs/sources.md](docs/sources.md) | Curated dependencies, permissive piece artwork licenses, datasets, and licensing traps to avoid. |
| [docs/research/telemetry-hce-blind-spots.md](docs/research/telemetry-hce-blind-spots.md) | 0/1-ply HCE & SEE blind-spot research catalog (Category A/B/C framework). |

### Frontend & Contract Cheat Sheet

- **Core stack:** React 19, TypeScript (strict), Vite, Tailwind CSS v4, `react-chessboard` v5 (MIT), `chess.js` (BSD-2), `onnxruntime-web` (MIT), Vitest + `Ajv2020`.
- **Workspace aliases in this flattened sandbox (`vite.config.ts` & `tsconfig.json`):**
  - `@minotaur-chess/hud` → `./packages/hud/src/index.ts` (**editable**)
  - `@minotaur-chess/telemetry` → `./packages/telemetry/src/index.ts` (**read-only**)
  - `@minotaur-chess/ariadne` → `./packages/ariadne/src/index.ts` (**read-only**)
- **Live telemetry contracts (`contracts/`, read-only):**
  - Schema `0.3.0`: `contracts/telemetry.schema.json` (`PositionTelemetry`), `contracts/preview.schema.json` (`MovePreview`), `contracts/terms.json` (39 pure semantic HCE terms, zero UI buckets) — verified live against `public/wasm/minotaur_telemetry.wasm` in `packages/telemetry/src/telemetry.test.ts`.
  - Conventions: integer centipawns (`100 = 1.00 pawn`); piece `value.terms` are owner-relative and sum strictly to `true_effective_value_cp - base_material_cp`; `summary` totals are White-relative.
- **Commands:** `npm install` · `npm run dev` · `npm run typecheck` · `npm test` · `npm run build`

---

## 2. Directory Ownership & Edit Boundaries

### Editable Zones (Flow Back to Monorepo PRs)
- **`packages/hud/src/**`** → maps back to `monorepo/hud/src/` (`@minotaur-chess/hud`).
  - **100% data-model-agnostic** React chessboard & shader primitive library: board wrapper (`ChessBoardView.tsx`), SVG overlay (`HudOverlay.tsx`), declarative square layers (`SquareVisualLayer.tsx`), generic two-channel SDF wash (`sdfWash.ts`), board/island geometry (`squareGeometry.ts`), unified `EvalBar.tsx` + `evalMath.ts`, legend/toggle chrome (`HudChrome.tsx`), board colors (`BoardColorPicker.tsx`, `boardColors.ts`), hover reconciliation (`squareHoverTracker.ts`), piece SVGs, and unit tests.
  - Keep `packages/hud/src/` strictly free of **any** import (even `import type`) from `src/` (`web/`), `@minotaur-chess/telemetry`, `@minotaur-chess/ariadne`, `chess.js`, or `onnxruntime-web` — enforced by `packages/hud/src/hudIsolation.test.ts` ([ADR-0003](docs/adr/0003-agnostic-hud-and-ariadne-aggregation.md)).
- **`src/**` (except `src/engines/sandboxDefaults.json`) & `index.html`** → maps back to `monorepo/web/`.
  - Minotaur→HUD translation adapter & Ariadne-backed inspector (`src/minotaur/**`), workbench shell (`src/app/App.tsx`), game views/state/FEN/layout/engine panels (`src/game/**`), styles (`src/index.css`), and workbench tests.
  - **Note on `src/engines/**`:** Browser engine transport & runtime hooks (`engineConfig.ts`, `engineTypes.ts`, `uciWorkerClient.ts`, `uciWasiHost.ts`, `maiaWorkerClient.ts`, `maiaCodec.ts`, `telemetryRuntime.ts`, `useEngineRuntime.ts`, `assetCache.ts`). Avoid modifying `src/engines/**` unless explicitly asked for an engine-adapter fix.

### Strictly Read-Only (Automatically Stripped on Upstream PRs — Edits Will Be Discarded)
- `packages/telemetry/**` (`@minotaur-chess/telemetry`, owned by monorepo `telemetry/ts/`)
- `packages/ariadne/**` (`@minotaur-chess/ariadne`, owned by monorepo `ariadne/`)
- `public/wasm/**` (`minotaur_telemetry.wasm`, compiled from C++20 `telemetry/engine/` in monorepo)
- `contracts/**` (schemas and 39-term registry owned by monorepo `telemetry/contracts/`)
- `docs/**` (project documentation mirrored from monorepo)
- Synthesized root configs & mirror metadata: `package.json`, `tsconfig.json`, `vite.config.ts`, `src/engines/sandboxDefaults.json`, `.env`, `.gitignore`, `.github/**`, `.mirror-manifest.json`, `AGENTS.md`, `README.md`, `PR_NOTES.md`, `issues/**`, lockfiles (`package-lock.json`, `bun.lock`, etc.)

*Need a new C++ telemetry field, a contract change, an `ariadne/` feature, or a new npm package? File an issue in `issues/<slug>.md` instead of editing read-only files.*

---

## 3. Hard Architectural & Licensing Rules (CI-Enforced)

1. **Strictly permissive dependencies only (MIT / MIT-0 / BSD / Apache-2.0 / CC0):**
   - **Never** add copyleft packages (`chessground`, `@lichess-org/chessground`, `chessops`, `stockfish`, `stockfish.wasm`) or CC BY-SA piece artwork (Wikimedia Cburnett SVGs).
   - Use permissive piece sets only (**Chessnut** Apache-2.0 or **Fantasy / Spatial** MIT).
   - Monorepo CI runs `tools/check_licenses.py` on every PR and rejects forbidden licenses.
2. **Scope discipline (stateless & browser-first):**
   - Keep `web/` and `packages/hud/` strictly stateless and client-side — do not introduce backend API dependencies, database persistence, user-account plumbing, or embedded LLM API clients.
3. **Deterministic chess truth:**
   - Never use an LLM to invent chess evaluations, tactics, or candidate moves.
4. **Modular HUD design (`packages/hud/src/`):**
   - Keep HUD layers and widgets cleanly composable across presets (`"1-Ply Facts"`, `"Tactics"`, `"Positional"`, `"Full Workbench"`) via configuration rather than hardcoding workbench panels together.
   - Keep Phase 1's UI composition goal front-of-mind (see `docs/roadmap.md`): prefer clean composable layers, hooks, and sub-widgets over growing `src/game/GameView.tsx` or `src/minotaur/hudAdapter.ts` further.
5. **`react-chessboard` v5 & Tailwind v4 caveats:**
   - Keep `react-chessboard` wrapped behind `packages/hud/src/ChessBoardView.tsx` with ref-stabilized drag callbacks, and preserve `reconcileSquareHover` (`packages/hud/src/squareHoverTracker.ts`).
   - Reserve built-in `options.arrows` exclusively for player right-click arrows; render HUD sightlines, broken red dashed defense tethers, X-ray rays, and boxes in the sibling SVG overlay.
   - Preserve the `@import "tailwindcss" source("../src");` / `@source` header in `src/index.css` so Tailwind v4 stays fast and scoped (the upstream PR workflow automatically converts it back to monorepo paths).

---

## 4. Pushing PRs & Filing Monorepo Issues

- **Verify before pushing:** Run `npm run typecheck`, `npm test`, and `npm run build` (add Vitest unit tests for pure UI helpers).
- **Document every PR in `PR_NOTES.md`:** Replace the placeholder template in `PR_NOTES.md` (removing `<!-- sandbox-pr-notes-template -->` on line 1) with a concise summary of what changed, why, and how it was verified.
- **Raise issues for anything outside `web/` and `hud/` (`issues/*.md`):**
  - Create `issues/<short-slug>.md` (see `issues/README.md`) and push to `main`. The valve automatically opens a deduplicated GitHub Issue on `minotaur-chess` and cross-links it on any PR opened in the same push.
