# Minotaur Chess — Backlog & Open Engineering Calls

Active open engineering decisions, promoted ideas queued for upcoming phases, and intentionally deferred items. Canonical architecture lives in [architecture.md](architecture.md); phased milestones live in [roadmap.md](roadmap.md); curated references live in [sources.md](sources.md).

---

## 🟡 Active Open Engineering Calls

### Phase 1 (`hud/` + `web/`)
- **WYSIWYG Default Layout Polish (Phase 1.1 follow-up):** Tune the official default `Workbench` and preset JSON trees visually using the in-app **JSON → Copy Layout JSON** export now that Phase 1.1 (`ADR-0004`) is wired up.
- **FlexLayout Tab-Redocking Sluggishness on Windows Chromium (HTML5 `DoDragDrop`):** Live Chromium profiling confirmed FlexLayout's JS `dragover` handler takes `0.1–0.2 ms` (`0.4 ms` max, zero tab unmount/remount); the perceived sluggishness during panel tab redocking comes inherently from Windows Chromium's native HTML5 `DoDragDrop` modal loop (30 Hz frame cap + periodic frame stalls, unlike Pointer-Event splitter resize and overlay widgets). Decide whether to accept native HTML5 tab dragging as-is or replace tab dragging with a Pointer-Event controller driving `model.findDropTargetNode(...)` + `Actions.moveNode(...)` (trading cross-window popout dragging for 144 Hz local redocking).
- **Replace placeholder engine and model URLs before 1.0:** `DEFAULT_UCI_ENGINE_URL` and `DEFAULT_MAIA_MODEL_URL` point at mutable Hugging Face `main` URLs on community repos, which is fine for development. Before release, pin them to a fixed revision, verify a SHA-256 in the browser before instantiating or caching, and record license provenance for each artifact in `docs/sources.md`. Also decide how the asset cache should revalidate or version entries.
- **`hud/` External Consumer Styling Boundary:** Decide how external React applications consume `@minotaur-chess/hud` styles — shipping Tailwind-scanned source + an optional prebuilt CSS bundle vs. splitting headless hooks/view-models from a default styled kit.
- **TODO — Automated Up-to-Date `Arasan v26+` UCI-over-WASI Build & Hosting Pipeline:** Set up a reproducible CI build + hosting pipeline (e.g., GitHub Actions using `wasi-sdk` + `uci-over-wasi` poll helper, embedding Arasan's latest `.nnue` network into a single-file `wasm32-wasip1` + SIMD128 module pushed to Hugging Face with `SHA256SUMS` & MIT notice) so `web/` can swap its default URL from `Caissa 2.0` to up-to-date `Arasan v26+` — consolidating the engine stack to as few engines as necessary (matching `telemetry/`'s Arasan HCE lineage alongside `Maia-2`, rather than mixing `Caissa` + `Maia-2` + `Arasan` + external `Stockfish` offline data). Drops straight into the existing `web/src/engines/uciWasiWorker.ts` adapter with zero transport changes.
- **Browser UCI Engine & WASI Adapter Polish:** Default MIT `Caissa 2.0` (`caissa-2.0.wasm` via Hugging Face + MIT UCI-over-WASI Web Worker adapter in `web/src/engines/`, zero COOP/COEP requirement via JSPI) is pre-configured alongside MIT `Maia-2`. Optional follow-ups: add a lightweight download progress indicator in the Eval Bar / Engines drawer for first-time uncached loads, and optionally bundle or offer a tiny (~1–3 MB) offline MIT HCE fallback.
- **Macro Spatial & Endgame Geometry Derivation Boundary:** Determine which macro spatial & endgame metrics (Center Control Diamond `d4/e4/d5/e5`, Development count, Total Army Safe Moves, Rule of the Square, Opposition / Key Squares) should be derived in TypeScript inside `ariadne/` from existing `squares[]` + `pieces[]` vs. which genuinely benefit from C++ bitboard fields in Phase 3.

### Phase 2 (`ariadne/`)
- **Opening EPD Dataset Packaging (`lichess-org/chess-openings`, CC0):** Decide whether to ship a compact pre-indexed EPD→ECO/name bundle directly inside `@minotaur-chess/ariadne` (zero network latency) or expose a pluggable/lazy-loaded dataset adapter to keep bundle size minimal.
- **Offline Lichess Puzzle Corpus Verification Harness:** Add an ad hoc verification script under `tools/` that runs `ariadne/`'s multi-ply motif detector and explanations against sampled rows of the CC0 `lichess_db_puzzle.csv` corpus to measure precision/recall across multi-ply Lichess themes (`deflection`, `attraction`, `interference`, `clearance`, `intermezzo`, `sacrifice`, `quietMove`, etc.).
- **Game-Level PGN Digest:** Extend `ariadne/` beyond single-position and PV sweeps to summarize full games (turning points, pseudo- vs. true sacrifice timeline, positional trajectory curves, and full-game LLM digests).

### DevEx & Infrastructure
- **Publish the built `minotaur_telemetry.wasm` as a versioned artifact:** The binary is gitignored and needs `emsdk`, `cmake`, and `ninja` to build, so on a clean checkout the `telemetry/ts`, `ariadne`, `web`, and Python tests fail until `just build-wasm` has run. Decide whether tests and contributors get it from a release asset or npm package, or from a build step in the test entrypoint. This decision shapes the test layout in the pre-v1 clean-room and could also shrink the sandbox mirror's CI build.
- **Cross-Platform `justfile` (Linux / macOS + Windows):** Convert Windows PowerShell-specific recipes (`New-Item`, `Copy-Item`, `Set-Location`, `npm.cmd`, `$emsdk`) in `justfile` to cross-platform recipes (or thin Python helper entrypoints) ahead of Linux migration.
- **Frontend Linting / Formatting CI Wiring:** `@biomejs/biome` (`biome.json`) is installed and used locally; wire `pnpm exec biome check` into `just test` and CI across `telemetry/ts/`, `ariadne/`, `hud/`, and `web/`.
- **Optional `just serve` Alias:** Decide whether to alias `serve: preview` in `justfile` for convenience alongside `just dev` and `just preview`.
- **GitHub Issue Labels:** Create lightweight GitHub Issue labels (`telemetry`, `ariadne`, `hud`, `web`, `ui-composition`, `sandbox`) when the public repository is pushed.

---

## 💡 Promoted Ideas Queue (Harvested R&D)

Useful enhancements preserved from earlier R&D that fit naturally into Minotaur once their prerequisite phase lands:

- **9-Category Bitboard Heuristic Highlights:** Beyond Phase 3's Category A items, additional pure 0/1-ply spatial lenses worth evaluating on demand:
  - *Exact BFS Knight-Hop Distance Map (`0–6` hops)* on hover over a knight or target square.
  - *Voronoi / Territory Ownership & Stockfish Space Mask* (`c–f` files, 2× weight behind friendly pawns).
  - *King Cut-Off Zones & Endgame Opposition / 3 Key Squares* masks for pawn and rook endgames.
  - *Bad Bishop / Pawn-Color Clash & Long-Diagonal Control* lenses.
- **Shallow-Search "Chinese Room" Benchmark (`tools/`):** Automated evaluation measuring the Elo ceiling of a pure 1-ply + SEE bot reading only `minotaur_telemetry.wasm` (benchmarking how much spatial bookkeeping the telemetry core resolves without tree search).
- **Optional Permissive Syzygy Tablebase Probing (`Fathom`, MIT):** Optional C/WASM or public API (`tablebase.lichess.ovh`) integration for exact `<= 7`-piece WDL/DTZ alongside `endgame_draw_scale`.
- **Low-Priority — Compact Binary Telemetry Schema / Wire Format:** Add an optional binary encoding (e.g., flat typed arrays / compact binary struct layout alongside JSON) to eliminate `yyjson` stringify + `JSON.parse()` overhead for ultra-high-volume PV sweeps and batch corpus evaluation.

---

## 🧊 Intentionally Deferred / Back-Pocket

- **Upstream Arasan `v22.3.0` HCE Quirks & Potential Weight Re-Tuning:**
  - Bugs found inside upstream Arasan `v22.3.0` itself are intentionally preserved verbatim inside `telemetry/engine/src/hce_arasan.cpp` so Arasan's Texel-tuned weights (`telemetry/engine/third_party/arasan/arasan_params.h`) remain calibrated without eval drift.
  - Specifically tracked: `PAWN_PUSH_THREAT` double-push dead code (`scoring.cpp:1303-1329`, `rank_mask[1]`/`[6]` off-by-one + target-vs-landing safety mask). (`Board::canCastle(ColorType)` is already fixed per-side in `hce_arasan.cpp` with zero current impact since `TRAPPED_ROOK == 0`.)
  - Revisit only if running a full Texel re-tuning pass or swapping/adding another classical HCE backend.
- **Category B 0/1-Ply Blind Spots ([research/telemetry-hce-blind-spots.md](research/telemetry-hce-blind-spots.md)):**
  - Static endgame zugzwang detection (high false-positive risk without null-move search — better proven in `ariadne/` using engine evals).
  - Geometric fortress & blockade recognition (complex pawn-barrier topology; risk of false draw calls when sacrifices break through).
  - Custom Texel re-tuning of 1-ply HCE weights (breaks upstream Arasan `v22.3.0` provenance parity).
  - Full color-complex dominance hole networks (risks violating quiet-by-default HUD legibility).
- **Swappable Classical HCE Backends:** `hce_arasan.{h,cpp}` is isolated behind `evaluate_arasan_hce(const chess::Board&)` so alternative permissive HCEs (`Lynx` MIT ~3340 CCRL pure-HCE, `Euwe` Apache-2.0) can be evaluated or added later without changing the telemetry contract.
