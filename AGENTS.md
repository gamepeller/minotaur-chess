# AGENTS.md — Working Guide for Coding Agents

Read this before editing code, changing contracts, or adding dependencies.

## 1. Source of Truth & Scope Discipline

- **Architecture, philosophy & tool boundaries:** [docs/architecture.md](docs/architecture.md)
- **Technical data model & semantic boundaries:** [docs/data-model.md](docs/data-model.md)
- **Phased roadmap & milestones:** [docs/roadmap.md](docs/roadmap.md)
- **Backlog (priority × complexity matrix) & deferred items:** [docs/backlog.md](docs/backlog.md)
- **Curated references & license traps:** [docs/sources.md](docs/sources.md)
- **Architecture Decision Records:** [docs/adr/](docs/adr/)
- **0/1-ply blind-spot research catalog:** [docs/research/telemetry-hce-blind-spots.md](docs/research/telemetry-hce-blind-spots.md)
- **Pinned toolchains (single source of truth):** [toolchains.json](toolchains.json) (`just doctor` checks local versions against it; `pnpm-lock.yaml` and `telemetry/python/uv.lock` pin dependencies).
- **Shared cross-language telemetry contracts:** `telemetry/contracts/` (`telemetry.schema.json`, `preview.schema.json`, `terms.json`).

**Scope razor:** Minotaur Chess is a stateless, browser-first 4-tool perception, synthesis, and modular HUD toolkit. Keep all four tools free of backend servers, user accounts, database persistence, or embedded LLM API clients. When making a major architectural decision, add a concise ADR under `docs/adr/`.

**Structure is not set in stone (docs, code, schemas, contracts):** If the existing organization, file boundaries, schema shape, or code architecture feels fundamentally lacking or problematic for the task, raise that structural issue with the user and resolve it immediately *before* piling changes onto it — bloating or hacking around the wrong shape only compounds confusion and tech debt.

**Never silently ignore glaring issues:** If you incidentally uncover a serious bug, contradiction, design flaw, or structural problem in docs, code, schemas, or tests, never quietly gloss over it just because it is out of scope for the current task — always bring it explicitly to the user's attention so it can be resolved or tracked.

---

## 2. Hard Architectural & Licensing Rules

1. **Strictly permissive core, libraries & frontend (MIT / MIT-0 / BSD / Apache-2.0 / CC0 only):**
   - **Never** add or link copyleft libraries (`chessground`, `chessops`, `python-chess`, `shakmaty`, `maia3`, `stockfish.wasm`, or CC BY-SA Wikimedia Cburnett SVGs) into `telemetry/`, `ariadne/`, `hud/`, or `web/`.
   - External `Stockfish` (GPL-3.0) is permitted **only** as an optional gitignored local binary in `data/` invoked over UCI subprocess by ad hoc offline scripts in `tools/` (e.g., `tools/eval_hce_vs_stockfish.py`).
   - Built-in browser engine defaults in `web/` (and the sandbox mirror) must use strictly permissive engines (target defaults: **Arasan** MIT NNUE WASM + **Maia-2** MIT ONNX) while keeping custom UCI/Maia URLs runtime-configurable.
   - Every vendored C/C++ library in `telemetry/engine/third_party/` must be logged in [telemetry/engine/third_party/LICENSES.md](telemetry/engine/third_party/LICENSES.md) with clean-room provenance. Never copy CC BY-SA Chess Programming Wiki code verbatim.
   - Run `just check-licenses` after any dependency change.

2. **Four-tool separation of concerns (zero hard cross-library runtime coupling):**
   - **`telemetry/` (`@minotaur-chess/telemetry`, `minotaur-telemetry`):** Strictly **0/1-ply searchless single-FEN facts** (`FEN + flags -> PositionTelemetry`, `FEN + UCI -> MovePreview`) including isolated Arasan v22.3.0 HCE (39 pure terms), pin-aware SEE, and objective `v0.4.0` geometry & Category A ray tactics (`pawns.{fixed,candidate_passed}`, `rooks_connected`, raw `color_complex` & `bishop_context`, `tactics.{masked_batteries,skewers}`, `endgame.{passed_pawns,opposition}`). Zero multi-ply search, zero semantic quality thresholds, zero UI buckets or display-only centipawn hacks, zero DOM/React imports. Package versions track `schema_version` in lockstep (`0.4.0`).
   - **`ariadne/` (`@minotaur-chess/ariadne`):** Headless semantic aggregation & synthesis library consuming telemetry JSON payloads + optional engine PVs/evals (type-only contract reference; zero hard runtime dependency on WASM or `telemetry/`). Owns canonical `w`/`b` `ChessFact` extraction, **70-entry `FACT_CATALOG`** (39 HCE + 3 rollups + 28 non-eval facts), lossless domain/horizon/role/salience projections, piece/square summaries (`summaries.ts`), color-complex & bishop quality profiles (`colorComplex.ts`), macro metrics & mutual tension (`macroMetrics.ts`), endgame geometry (`endgameGeometry.ts`), Knight-hop BFS & canonical combat tallies/zones (`geometry.ts`), and *(Phase 2)* PV-Sweep ("Unmaterialized Value Curve"), PV-linked static weakness X-ray, ply-to-ply diffs, multi-ply / eval-dependent motif recognition & explanations, deterministic Opening/ECO + glossary lookups, and LLM-consumable structured fact reports. Zero React/DOM, orientation, or visual-channel coupling.
   - **`hud/` (`@minotaur-chess/hud`):** Strictly **zero-semantic, 0-runtime-dependency** React 19 chess renderer, fixed-function shader pipeline, and peripheral primitive library (`react`/`react-dom` peerDependencies only; retired `react-chessboard` in [ADR-0005](docs/adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)). Ships native Pointer-Event `ChessBoardStage`, bundled permissive **Chessnut** (Apache-2.0) & **Spatial** (MIT) SVG piece sets, Two-Stage Fixed-Function Chess Shader Pipeline (`FieldRasterBackend`) + Per-Pass Final Compositor (`Z0`–`Z5`), and plain zero-semantic peripheral primitives (`AxisTrack`, `PipTrack`, `MiniGrid`, `HudChip`, `LegendRow`, `PassSwatch`, `PiecePicker`, `BoardColorPicker`). **Zero imports** (not even `import type`) of `@minotaur-chess/telemetry`, `@minotaur-chess/ariadne`, `web/`, `onnxruntime-web`, or `react-chessboard`, and **zero chess evaluation/scoring semantics** (enforced recursively by `hud/src/hudIsolation.test.ts`; `chess.js` is permitted if ever needed per ADR-0005).
   - **`web/` (`minotaur-web`):** Private standalone browser workbench — the single place that wires `@minotaur-chess/{telemetry,ariadne,hud}` together with browser Web Worker UCI and `onnxruntime-web` Maia-2 clients, owning the semantic-to-visual shader binder (`web/src/hud-engine/`: `ariadneToBuffers`, 21 Fluent TS techniques, 8 presets, Shader Lab, `evalAdapters`), chess eval math & `EvalBar` (`web/src/engines/evalMath.ts`, `web/src/components/EvalBar.tsx`), 4-rail `SovereignBoardLayer` + FlexLayout/Overlay Widget shell (12 panels + 9 overlay widgets), 5-slice FEN-gated Zustand store, game state, and FEN validation. Runs 100% client-side with zero backend server dependency.

3. **Single standalone WASM telemetry core:**
   - `telemetry/engine/` compiles strictly to standalone WASI/WASM (`minotaur_telemetry.wasm`) via Emscripten — no native C++ DLL target.
   - Both `telemetry/ts/` (browser + Node/Vitest) and `telemetry/python/` (`wasmtime`) execute the exact same `.wasm` binary for bit-for-bit identical output.
   - Keep `hce_arasan.{h,cpp}` strictly isolated from searchless 1-ply extensions (`see.*`, `tactics_1ply.*`, `telemetry_extensions.*`, `preview_diff.*`) with top-of-file `PROVENANCE:` headers.
   - Avoid pulling `<iostream>`/`<sstream>` into `telemetry/engine/` to keep `.wasm` lean (logged on build; warns above 2 MB).

4. **Deterministic chess truth:**
   - Neither `telemetry/`, `ariadne/`, `hud/`, nor `web/` may ask an LLM to evaluate positions, compute tactics, or pick moves. `ariadne/` produces verified deterministic fact payloads so external LLMs can narrate positions accurately without parsing FENs or hallucinating analysis.

5. **No large assets in Git:**
   - Keep `Maia-2` ONNX weights, `Arasan` NNUE weights/WASM blobs, Lichess CSVs, and optional local `Stockfish` binaries out of Git (`data/` and `web/public/wasm/` are gitignored; register downloaded local assets in `tools/assets.manifest.json`).

---

## 3. Testing & Verification

- **Real or programmatically constructed FENs only:** Never hand-type or LLM-invent FEN strings (or physically contradictory mutated telemetry payloads) in tests, fixtures, or presets. FENs must **always** either be pulled from real game corpora (e.g., `telemetry/fixtures/lichess_corpus.json`) or constructed programmatically via verified legal move sequences (e.g., via `chess.js` from the standard startpos).
- **`telemetry/ts/src/telemetry.test.ts` (Vitest + `Ajv2020`):** Canonical engine & contract test suite (Draft 2020-12 schemas, accounting invariants, 39-term registry, curated test FENs, mirror symmetry, flags, errors, Arasan HCE regressions). Runs identically in the monorepo and the exported sandbox.
- **`telemetry/python/tests/test_wasmtime.py` (`pytest`):** Thin `wasmtime` binding suite verifying the Python bridge against the exact same `minotaur_telemetry.wasm` binary (version, 39 terms, envelope, preview, flags, errors).
- **`ariadne/`, `hud/`, `web/`:** Co-located Vitest unit tests per package.
- **Ad hoc scripts (`tools/`):** Offline benchmarks like `tools/eval_hce_vs_stockfish.py` are run manually and excluded from automated `just test`.
- **Subsystem details:** See package READMEs (`telemetry/`, `ariadne/`, `hud/`, `web/`) and [docs/adr/](docs/adr/) for workspace export mechanics, native board/pipeline architecture ([ADR-0005](docs/adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)), and sandbox mirroring rules.

---

## 4. Common Commands (`justfile`)

- `just setup` — Install JS (`pnpm`) and Python (`uv`) dependencies
- `just doctor` — Verify local installed tool versions match `toolchains.json`
- `just check-licenses` — Run permissive license guardrail across JS manifests, Python `pyproject.toml`, and `telemetry/engine/third_party/`
- `just check-toolchains` — Verify repo pin files match `toolchains.json`
- `just build-wasm` — Compile C++20 telemetry core to standalone `minotaur_telemetry.wasm` into `telemetry/ts/dist/` and `web/public/wasm/`
- `just build-libs` — Build `@minotaur-chess/{telemetry,ariadne,hud}` into `dist/`
- `just build-web` — Typecheck and build Vite production bundle into `web/dist/`
- `just build-all` — Build standalone WASM core, all TS libraries, and web production bundle
- `just test` — Run license check, toolchain check, `pnpm exec biome check`, `pnpm -r typecheck`, `pnpm -r test` (Vitest + WASM/Ajv), `ruff check`, and `pytest` (`wasmtime`)
- `just dev` — Run Vite HMR dev server for `minotaur-web` (`http://localhost:5173`)
- `just preview` — Serve built `web/dist/` locally (`http://localhost:4173`)
- `just export-sandbox` — Stage flattened standalone frontend + vendored workspace packages + compiled WASM + contracts + docs into `build/sandbox/`
- `just test-sandbox` — Export sandbox and verify standalone `npm install` / `typecheck` / `test` / `build`
- `just fetch-assets` — Download and verify SHA-256 external local assets into `data/`
- `just eval-sample` — Sample random real-game positions, evaluate 1-Ply HCE vs. external Stockfish, and write logs to `build/eval-logs/`
