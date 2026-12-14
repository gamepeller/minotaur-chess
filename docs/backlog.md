# Minotaur Chess — Backlog

Non-milestone work (fixes, chores, refactors, open design calls, R&D, and explicitly deferred ideas).
Committed phase milestones and exit checks live **only** in [roadmap.md](roadmap.md) — never duplicate them here.

Tasks are split by **blast radius** (how many layers/files they touch and whether they risk architectural churn):

- **[Small Blast Radius](#small-blast-radius):** Contained scope, ≤ 1 session, low/no side effects. Listed flat with an importance rating (`[Critical]` · `[High]` · `[Medium]` · `[Low]`) as a quick triage helper, sorted highest first.
- **[Large Blast Radius](#large-blast-radius):** Multi-session, cross-cutting code/architecture, or open design. Grouped into coarse relevance buckets (`Relevant Now`, `Later / R&D`, `Intentionally Deferred / Back-Pocket`) so big churn only starts when it actually matters.

**Triage rules**
- **Important ≠ Large**, **CI/packaging ≠ Large**, and **Blocked ≠ Large.** Classify by actual session effort and blast radius, not how technical the title sounds.
- Reserve **`[Critical]`** strictly for *"do it yesterday"* active correctness or semantic bugs (even if the code compiles).
- Tag every item with its tool area (`telemetry`, `ariadne`, `hud`, `web`, `devex`). Prefix open design calls with **Decision:**.
- Do not backlog 2-line trivia or yes/no calls — just decide or do them.
- Delete finished items when done instead of leaving `[x]` graveyards; record durable outcomes in `docs/adr/`, `docs/roadmap.md`, or code.

---

## Small Blast Radius

*Contained scope · ≤ 1 session · low/no side effects. Sorted by importance (`[Critical]` → `[Low]`).*

- [ ] `[Critical]` **Normalize cross-engine centipawn scores to WDL / expected score** `web` — Comparing raw centipawns across engines (1-ply Arasan v22.3.0 HCE vs. Caissa 2.0 NNUE / Arasan v26+ NNUE / Stockfish) or running them through one fixed Lichess logistic constant (`web/src/engines/evalMath.ts`) is an apples-to-oranges semantic bug that makes the `Disagreement Eval Bar` misleading today. Parse native `UCI_ShowWDL` when supported, calibrate a cp→WDL mapping for 1-ply Arasan HCE and non-WDL engines, and drive the `Disagreement Eval Bar` and `Δ` callouts from WDL / expected score (reusable by Phase 2 `ariadne/` PV-Sweep).
- [ ] `[High]` **Cross-platform `justfile` + CI calling `just`** `devex` — Convert the Windows PowerShell-specific recipes in `justfile` (`New-Item`, `Copy-Item`, `Set-Location`, `npm.cmd`, `$emsdk`) to cross-platform recipes or a thin Python helper, and have `.github/workflows/ci.yml` call the same `just` recipes so build definitions live in one place.
- [ ] `[High]` **Arasan `v26+` UCI-over-WASI build & HF hosting** `devex` `web` — Set up a GitHub Actions workflow using `wasi-sdk` + `uci-over-wasi` embedding Arasan's latest `.nnue` into a single `wasm32-wasip1` + SIMD128 module pushed to Hugging Face with `SHA256SUMS` and the MIT notice, then swap `web/`'s default UCI URL from `Caissa 2.0` to `Arasan v26+`. Drops straight into `web/src/engines/uciWasiWorker.ts` with zero transport changes and consolidates the engine stack onto Arasan's lineage (alongside `Maia-2`).
- [ ] `[High]` **Publish built `minotaur_telemetry.wasm` as a versioned artifact** `devex` — The binary is gitignored and needs `emsdk`, `cmake`, and `ninja` to build, so `just test` fails on clean checkouts and CI currently recompiles C++ on every non-engine PR. **Decision:** distribute via a GitHub Release asset, npm package, or fetch/build step in the test entrypoint (also shapes the pre-v1 test layout and could shrink sandbox CI).
- [ ] `[High]` **Doc diet (remaining docs): make the docs readable by a stranger** `devex` — `AGENTS.md`, `backlog.md`, and `roadmap.md` task routing are done; finish the pass across `README.md`, `docs/architecture.md`, `docs/data-model.md`, `docs/roadmap.md` (collapse finished Phases 1.0–1.3 to 1 line + ADR link, fix 12 vs. 13 panels drift), package READMEs, and `tools/sandbox_templates/SANDBOX_AGENTS.md`:
  - Separate enduring design (`architecture.md`, `data-model.md`) from disposable `web/` inventory (`web/README.md`).
  - One home per fact (cut repeated counts and component lists; link instead).
  - Newcomer `README.md` (two sentences, screenshot/GIF once ready, quickstart, links — no inventory).
  - Plain words, short wrapped lines, and a small glossary in `architecture.md` for house jargon ("Sovereign Board", "Per-Pass Final Compositor", etc.).
- [ ] `[Medium]` **Pin engine and model URLs + SHA-256 verification** `web` — `DEFAULT_UCI_ENGINE_URL` and `DEFAULT_MAIA_MODEL_URL` point at mutable Hugging Face `main` URLs (fine for dev, not for release). Pin them to fixed revisions, verify SHA-256 in `web/src/engines/assetCache.ts` before caching/instantiating, decide cache revalidation/versioning, and record license provenance in `docs/sources.md`.
- [ ] `[Low]` **Bounds-check consistency in the telemetry serializer** `telemetry` — Route `add_sq_array` and direct `kSquareNames[...]` lookups in `telemetry/engine/src/telemetry_api.cpp` through one checked `sq_str()` helper. Safe today while FEN validation guarantees both kings; defensive C++ hygiene.
- [ ] `[Low]` **Bootstrap stability tags on telemetry contracts** `telemetry` — Prep for [roadmap 3.4](roadmap.md): add an explicit `stability` key (`stable` | `experimental` | `untagged`) to every entry in `terms.json` (39 Arasan HCE terms `stable`, rest `untagged`) and `x-stability` to every field in `telemetry.schema.json` / `preview.schema.json`, plus a contract test failing on any missing key (`Ajv2020` already runs with `strict: false`). Untagged must be written out, never implied by a missing key, so remaining review work stays countable. Optionally surface term stability in `ariadne/`'s `FACT_CATALOG`.
- [ ] `[Low]` **Split monolithic test blocks** `telemetry` `ariadne` — `telemetry.test.ts` and `ariadne.test.ts` pack dozens of assertions into a handful of large `it` blocks so the first failure hides the rest. Split by invariant and use `it.each` over corpus positions so failures name the exact position and rule.
- [ ] `[Low]` **Browser UCI download progress indicator** `web` — Add a lightweight download progress bar/indicator in the Eval Bar / Engines drawer for first-time uncached engine fetches (`web/src/engines/assetCache.ts`).
- [ ] `[Low]` **Configurable Hold-to-Peek hotkey bindings** `web` — Allow customizing Hold-to-Peek keybindings in Shader Lab / settings alongside piece-set, IR parameter, and preset controls.

---

## Large Blast Radius

*Multi-session, cross-cutting code/architecture, or open design — grouped into coarse relevance buckets.*

### Relevant Now
*(None — active multi-session build work is tracked in [roadmap.md](roadmap.md) Phase 1.4.)*

### Later / R&D

#### Open design calls
- [ ] **Decision: FlexLayout tab-redocking sluggishness on Windows Chromium (HTML5 `DoDragDrop`)** `web` — Live Chromium profiling confirmed FlexLayout's JS `dragover` handler takes `0.1–0.2 ms` (`0.4 ms` max, no tab unmount/remount). The sluggishness comes from Windows Chromium's native HTML5 `DoDragDrop` modal loop (30 Hz frame cap plus periodic stalls), which splitter resizing and overlay widgets avoid by using Pointer Events. Either accept native HTML5 tab dragging as-is, or replace it with a Pointer-Event controller driving `model.findDropTargetNode(...)` + `Actions.moveNode(...)` (trading cross-window popout dragging for 144 Hz local redocking).
- [ ] **Decision: `hud/` external consumer styling boundary** `hud` — How should external React applications consume `@minotaur-chess/hud` styles? Ship Tailwind-scanned source plus an optional prebuilt CSS bundle, or split headless hooks/view-models from a default styled kit?

#### Post-Phase-2 & Harvested R&D
- [ ] **Game-level PGN digest** `ariadne` *(Phase 2+)* — Extend `ariadne/` beyond single positions and PV sweeps to summarize full games: turning points, a timeline of pseudo- vs. true sacrifices, positional trajectory curves, and full-game LLM digests.
- [ ] **Pluggable statistical / ML concept-bottleneck scoring layer (post-1.0 endgame)** `telemetry` `ariadne` — Once the deterministic ~100-term `telemetry/` schema is battle-tested and locked (`v1.0.0`), keep the WASM HCE + 1-ply core strictly as a **deterministic labeler** (owning *Existence & Identity* — what is geometrically true on the board and on which exact squares, with 0% hallucination surface) and bypass intermediate classical Texel re-tuning altogether in favor of a pluggable statistical modeling layer owning *Magnitude & Ranking* across **all** verified telemetry terms:
  - *Single unified valuation currency (`cp` / `ΔWDL`):* Currently only the 39 Arasan HCE terms carry real `cp` weights while the remaining tactical, geometric, and concept-graph facts are untuned/display-only across 4 mixed paradigms (*Engine HCE Buckets*, *Static vs. Dynamic Imbalances*, *Typed Concept-Graph*, *Tactics-Game Salience*). Deriving commensurable `cp` weights for every verified term (even when the UI hides raw numbers) replaces brittle ad-hoc salience tiebreakers with a single `cp` comparison while keeping those paradigms as structural/visual views.
  - *Statistical modeling methods:* Evaluate interpretable statistical models — e.g., **GA2Ms / EBMs** (Generalized Additive Models with Pairwise Interactions: `Score = Σ f_i(x_i) + Σ f_ij(x_i, x_j)`), **Neural Additive Models (NAMs)**, or regularized additive/regression models — to capture non-linear feature curves and pairwise synergies (such as `zero_flight_king × masked_slider_battery`) while preserving exact additive itemized-receipt accounting and compiling to tiny, near-zero-overhead WASM lookup tables at inference time.
  - *Hot-swappable scoring profiles (self-play vs. human-factor / other-play):* Train drop-in weight cartridges over the exact same verified telemetry facts — objective self-play / engine-truth `cp` alongside Elo-conditioned human-play (`other-play`) practical win-rate `cp` (e.g., tactical tension & king zone dominating at 1400 Elo vs. pawn-chain keystones & `Δ_promo` at 2400+). Non-spoiler **hint salience** falls out directly from the highest-weighted terms or the largest objective-vs.-human value gaps, with graceful failure (minor weight drift at worst; never a hallucinated pin or phantom threat).
- [ ] **Remaining 0/1-ply spatial lenses** `telemetry` `hud` — Pure 0/1-ply spatial lenses beyond what landed in [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md):
  - *Voronoi / territory ownership & Stockfish space mask* (`c–f` files, 2× weight behind friendly pawns).
  - *King cut-off zones* for pawn and rook endgames.
- [ ] **Shallow-search "Chinese Room" benchmark** `devex` — Automated `tools/` evaluation measuring the Elo ceiling of a pure 1-ply + SEE bot that reads only `minotaur_telemetry.wasm`, i.e. how much spatial bookkeeping the telemetry core resolves without tree search.
- [ ] **Optional permissive Syzygy tablebase probing (`Fathom`, MIT)** `telemetry` `ariadne` — Optional C/WASM or public API (`tablebase.lichess.ovh`) integration for exact `<= 7`-piece WDL/DTZ alongside `endgame_draw_scale`.
- [ ] **Compact binary telemetry wire format** `telemetry` — Optional binary encoding (e.g., flat typed arrays or a compact binary struct layout alongside JSON) to remove `yyjson` stringify + `JSON.parse()` overhead for high-volume PV sweeps and batch corpus evaluation.
- [ ] **Tier 3 textual DSL expression parser for HUD Shader Lab** `hud` `web` — Optional compact formula syntax (e.g., `mask(diffuse(control.net & DARK_SQUARES, diag), DARK_SQUARES)`) compiling to the canonical JSON Pipeline IR so power users can live-edit field expressions directly inside Shader Lab alongside Tier 1 JSON IR and Tier 2 Fluent TS Builder.
- [ ] **Optional PixiJS v8 animated per-pixel `FieldRasterBackend`** `hud` — Pluggable MIT GPU raster backend behind `FieldRasterBackend` (+ `time` uniform) for 60/144 Hz animated per-pixel board shaders if SVG/CSS attention animations are ever outgrown.

### Intentionally Deferred / Back-Pocket

*No plan to do these unless a specific trigger happens — recorded so nobody re-proposes them.*

- **Upstream Arasan `v22.3.0` HCE quirks & Texel weight re-tuning *(superseded)*:**
  - Bugs in upstream Arasan `v22.3.0` itself (specifically `PAWN_PUSH_THREAT` double-push dead code in `scoring.cpp:1303-1329`, `rank_mask[1]`/`[6]` off-by-one plus the target-vs-landing safety mask; `Board::canCastle(ColorType)` is already fixed per side in `hce_arasan.cpp`, with no current impact since `TRAPPED_ROOK == 0`) remain verbatim so Arasan's bootstrap weights (`telemetry/engine/third_party/arasan/arasan_params.h`) stay calibrated without eval drift.
  - **Bypassed as an unnecessary intermediate step:** Neither patching upstream Arasan quirks nor running a classical Texel re-tune of the 39 HCE weights is planned. The endgame plan keeps HCE strictly as a deterministic bootstrapper/labeler and moves directly to deriving unified centipawn weights across all verified telemetry terms via the post-1.0 **statistical / ML concept-bottleneck scoring layer** above.
- **Category B 0/1-ply blind spots ([research/telemetry-hce-blind-spots.md](research/telemetry-hce-blind-spots.md)):**
  - Static endgame zugzwang detection (high false-positive risk without null-move search; better proven in `ariadne/` using engine evals).
  - Geometric fortress & blockade recognition (complex pawn-barrier topology; risk of false draw calls when sacrifices break through).
  - *(Category B item #3 — custom Texel re-tuning of 1-ply HCE weights — is superseded by the post-1.0 statistical / ML scoring layer above; item #4 — Color Complex Dominance Networks — was elevated into `telemetry/` `v0.4.0`, `ariadne/src/colorComplex.ts`, and opt-in `Color Complex` shader techniques in [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md).)*
- **Swappable classical HCE backends:** `hce_arasan.{h,cpp}` is isolated behind `evaluate_arasan_hce(const chess::Board&)`, so alternative permissive HCEs (`Lynx`, MIT, ~3340 CCRL pure-HCE; `Euwe`, Apache-2.0) can still be evaluated or added as alternative deterministic labelers/bootstrappers without changing the telemetry contract.
