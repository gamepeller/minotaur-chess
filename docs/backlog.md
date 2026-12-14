# Minotaur Chess — Backlog

Open engineering tasks and decisions, triaged on a **priority × complexity** matrix, plus intentionally deferred items. Canonical architecture lives in [architecture.md](architecture.md); phased milestones live in [roadmap.md](roadmap.md); curated references live in [sources.md](sources.md).

|                   | **Small** (≲ 1 session)                  | **Large** (multi-session / needs a design call) |
| ----------------- | ---------------------------------------- | ----------------------------------------------- |
| **High priority** | [⚡ Quick Wins](#-quick-wins) — finish fast | [🪓 Chip Away](#-chip-away) — make steady incremental progress |
| **Low priority**  | [🧹 Fill-ins](#-fill-ins) — pick up when convenient | [🌱 Someday](#-someday) — phase-gated or opportunistic |

**Triage rules**
- Priority is relative to the **current phase**. Re-triage at every phase boundary (e.g., Phase 2 items move up when Phase 2 starts).
- Tag every item with its tool area (`telemetry`, `ariadne`, `hud`, `web`, `devex`). Prefix items that are open choices rather than build work with **Decision:**.
- Mark finished items `[x]` and delete them at the next triage pass. Durable outcomes go into an ADR, the roadmap, or the code, not into this file.
- If a Quick Win turns out to be large, move it to Chip Away instead of letting it stall.

---

## ⚡ Quick Wins

*High priority · Small*

- [ ] **Bounds-check consistency in the telemetry serializer** `telemetry` — `add_sq_array` and several direct `kSquareNames[...]` lookups in `telemetry/engine/src/telemetry_api.cpp` skip the `0..63` check that `sq_str()` performs. They are safe while FEN validation guarantees both kings, but route them all through one checked helper so a future caller cannot index out of bounds.
- [ ] **Decision: Feature freeze until the core loop ships** `devex` — Add no new architecture (new IR tiers, packages, widget systems, telemetry fields) until a human can load a real game, scrub through it, and see the HUD read clearly. That means the HUD calibration pass and roadmap 1.4 PGN / move-tree scrubbing come first. Agree on it, write it down at the top of the roadmap, and lift it once the hero demo below exists.
- [ ] **Bootstrap stability tags on the telemetry contract** `telemetry` — First step toward the Phase 4 entry condition ([roadmap 3.4](roadmap.md)). Add a `stability` key (`stable` | `experimental` | `untagged`) to every entry in `terms.json`, and an `x-stability` annotation to every field in `telemetry.schema.json` / `preview.schema.json`. Mark the 39 Arasan HCE terms `stable`, since they all feed the TEV and their meaning is fixed by the Arasan port. Mark everything else `untagged`. Add a contract test that fails if any term or field is missing the key. Untagged must be written out, never implied by a missing key, so the remaining review work stays countable. The test's `Ajv2020` already runs with `strict: false`, so the custom keyword validates as is. Optionally have ariadne's `FACT_CATALOG` show the stability of the telemetry term behind each fact.
- [ ] **WYSIWYG default layout polish** `web` — Visually tune the official default `Workbench` and preset JSON trees using the in-app **JSON → Copy Layout JSON** export now that the 4-rail Sovereign Board and overlay eval widgets ([ADR-0004](adr/0004-sovereign-board-flexlayout-workbench.md), [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)) are wired up.

---

## 🪓 Chip Away

*High priority · Large*

- [ ] **Critical: Normalize cross-engine centipawn scores to WDL / expected score** `ariadne` `web` — Comparing raw centipawns across different engines (e.g., 1-ply Arasan v22.3.0 HCE vs. Caissa 2.0 NNUE vs. Arasan v26+ NNUE vs. Stockfish) or running them through one fixed Lichess logistic constant (`web/src/engines/evalMath.ts`) is an apples-to-oranges comparison because each engine defines its own cp scale. Normalize every engine's evaluation to a common WDL / expected-score currency: parse native `UCI_ShowWDL` when the UCI engine supports it, calibrate per-engine cp→WDL mappings for engines/HCEs without native WDL (including our 1-ply Arasan HCE), and drive the `Disagreement Eval Bar`, `Δ` divergence callouts, and Phase 2 `ariadne/` PV-Sweep comparisons (`Deep Eval - 1-Ply HCE`) from WDL / expected score rather than raw cp.
- [ ] **Doc diet: make the docs readable by a stranger** `devex` — The docs work as an agent changelog, not an explanation. Paragraphs are single 1,000-character lines, house jargon goes undefined ("Sovereign Board", "Per-Pass Final Compositor"), and the same inventory (70 facts, 21 techniques, 8 presets, panel and widget lists) is repeated in README, AGENTS, architecture, data-model, roadmap, and the package READMEs. It has already drifted: `roadmap.md` says 13 panels while other docs say 12. Goals:
  - **Separate designed thinking from generated inventory (the main razor).** The deliberate design work (pedagogy, systems and game design: the 4-layer interaction grammar, facts vs. synthesis vs. presentation, the ply-horizon split, the telemetry/ariadne contracts) gets a careful, human-written home in `architecture.md` and `data-model.md`. The LLM-generated list of `web/` panels, widgets, techniques and presets moves to `web/README.md` or is deleted. `web/` is disposable, so its inventory must never sit in the same paragraph as the ideas that outlive it.
  - **One home per fact.** Each count or component list lives in exactly one place (the package README or the code). Everything else links to it or leaves the number out.
  - **README for newcomers.** What it is in two sentences, one screenshot or GIF, quickstart, links. No component inventory.
  - **Plain words first.** Short paragraphs and wrapped lines. Define or rename house jargon, e.g. with a small glossary in `architecture.md`.
  - **`AGENTS.md` keeps rules only.** Cut the product description and point to `architecture.md` (also saves agent context on every run).
  - **Roadmap:** shrink finished phases to one line each with an ADR link. Detail lives in ADRs and git history.
  - **Stop the re-growth.** Add a short doc style rule to `AGENTS.md`: no restated inventories, and no listing every component when a link would do.
- [ ] **Hero demo: the 30-second "whoa"** `web` `devex` — After the calibration pass, record a short GIF/video of the Disagreement Eval Bar and the drag preview on a real tactic (Lichess corpus or puzzle). It becomes the README hero, the acceptance test for whether the HUD actually reads at a glance, and the signal to lift the feature freeze.
- [ ] **Publish the built `minotaur_telemetry.wasm` as a versioned artifact** `devex` — The binary is gitignored and needs `emsdk`, `cmake`, and `ninja` to build, so on a clean checkout the `telemetry/ts`, `ariadne`, `web`, and Python tests fail until `just build-wasm` has run. **Decision:** should tests and contributors get it from a release asset, an npm package, or a build step in the test entrypoint? The answer shapes the test layout in the pre-v1 clean-room and could also shrink the sandbox mirror's CI build.
- [ ] **Cross-platform `justfile` (Linux / macOS + Windows)** `devex` — Convert the Windows PowerShell-specific recipes (`New-Item`, `Copy-Item`, `Set-Location`, `npm.cmd`, `$emsdk`) to cross-platform recipes or thin Python helper entrypoints before the Linux migration. Then have CI call the same `just` recipes, so the build is defined in one place instead of two (`justfile` vs. `.github/workflows/ci.yml`).
- [ ] **Pin engine and model URLs before 1.0** `web` — `DEFAULT_UCI_ENGINE_URL` and `DEFAULT_MAIA_MODEL_URL` point at mutable Hugging Face `main` URLs on community repos, which is fine for development. Before release, pin them to a fixed revision, verify a SHA-256 in the browser before instantiating or caching, and record license provenance for each artifact in `docs/sources.md`. **Decision:** how should the asset cache revalidate or version entries?
- [ ] **Automated up-to-date `Arasan v26+` UCI-over-WASI build & hosting pipeline** `devex` `web` — Set up a reproducible CI build and hosting pipeline. One option is GitHub Actions using `wasi-sdk` plus the `uci-over-wasi` poll helper, embedding Arasan's latest `.nnue` network into a single-file `wasm32-wasip1` + SIMD128 module pushed to Hugging Face with `SHA256SUMS` and the MIT notice. `web/` could then swap its default URL from `Caissa 2.0` to `Arasan v26+`, cutting the engine stack down to as few engines as necessary: Arasan, matching `telemetry/`'s Arasan HCE lineage, alongside `Maia-2`, instead of mixing `Caissa`, `Maia-2`, `Arasan`, and external `Stockfish` offline data. It drops straight into the existing `web/src/engines/uciWasiWorker.ts` adapter with no transport changes.
- [ ] **HUD visual calibration & ergonomics pass** `hud` `web` — Dedicated multi-session live Chromium calibration across curated board palettes (`Classic Wood`, `Slate`, `Walnut`, `Emerald`, `Midnight`) and real Lichess presets: tune default alpha ramps, stroke widths, contrast ratios, token sizing/legibility, ray styling, `Disagreement Eval Bar` end-label/tick polish, `SovereignBoardLayer` rail centering/viewport clamp, `liftDiffuse` normalized diagonal convolution, preset defaults (`Lab` vs. `Quiet Play` vs. `Active Recall`), and overall visual ergonomics (split out from the foundational HUD rework so ergonomic polish doesn't block landing the architecture).
- [ ] **Connect new `telemetry/` `v0.4.0` terms & expanded `ariadne/` facts (70-entry `FACT_CATALOG`) to inspector panels** `web` — Wire the new `v0.4.0` telemetry surfaces (`pawns.fixed`, `pawns.candidate_passed`, `rooks_connected`, raw `color_complex` & `bishop_context`, `tactics.{masked_batteries,skewers}`, `endgame.{passed_pawns,opposition}`) and all 15 new `ariadne/` facts (`dominant_bishop`, `good_bishop`, `restricted_bishop`, `bad_bishop_structural`, `unopposed_bishop`, `color_complex_weakness`, `color_complex_dominance`, `masked_battery`, `skewer`, `zero_flight_king`, `trapped_rim_knight`, `candidate_passed_pawn`, `mutual_tactical_tension`, `passed_pawn_outside_square`, `king_opposition`) into rich foldouts and itemized readouts in `PositionSummaryPanel`, `SquareReceiptPanel`, `LiveContextPanel`, and `TelemetryCards.tsx`.

---

## 🧹 Fill-ins

*Low priority · Small*

- [ ] **Browser UCI engine & WASI adapter polish** `web` — The default MIT `Caissa 2.0` (`caissa-2.0.wasm` via Hugging Face plus the MIT UCI-over-WASI Web Worker adapter in `web/src/engines/`; no COOP/COEP requirement thanks to JSPI) is pre-configured alongside MIT `Maia-2`. Follow-ups: add a lightweight download progress indicator in the Eval Bar / Engines drawer for first-time uncached loads, and optionally bundle or offer a tiny (~1–3 MB) offline MIT HCE fallback.
- [ ] **Decision: Opening EPD dataset packaging (`lichess-org/chess-openings`, CC0)** `ariadne` *(Phase 2)* — Ship a compact pre-indexed EPD→ECO/name bundle directly inside `@minotaur-chess/ariadne` (no network latency), or expose a pluggable/lazy-loaded dataset adapter to keep bundle size small?
- [ ] **Split monolithic test blocks** `telemetry` `ariadne` — `telemetry.test.ts` has 4 `it` blocks (one is ~200 lines) and `ariadne.test.ts` has 8 across ~1,100 lines. The assertions are strong, but the first failure hides every check after it, and the test name doesn't say what broke. Split them by invariant and use `it.each` over corpus positions so a failure names the exact position and rule.
- [ ] **Decision: optional `just serve` alias** `devex` — Alias `serve: preview` in `justfile` for convenience alongside `just dev` and `just preview`?
- [ ] **GitHub issue labels** `devex` — Create lightweight labels (`telemetry`, `ariadne`, `hud`, `web`, `ui-composition`, `sandbox`) when the public repository is pushed.

---

## 🌱 Someday

*Low priority · Large. Phase-gated features, harvested R&D ideas, and open design calls without a forcing function yet.*

### Open design calls
- [ ] **Decision: FlexLayout tab-redocking sluggishness on Windows Chromium (HTML5 `DoDragDrop`)** `web` — Live Chromium profiling confirmed FlexLayout's JS `dragover` handler takes `0.1–0.2 ms` (`0.4 ms` max, no tab unmount/remount). The sluggishness felt during panel tab redocking comes from Windows Chromium's native HTML5 `DoDragDrop` modal loop itself (30 Hz frame cap plus periodic frame stalls), which splitter resizing and overlay widgets avoid because they use Pointer Events. Either accept native HTML5 tab dragging as-is, or replace tab dragging with a Pointer-Event controller driving `model.findDropTargetNode(...)` + `Actions.moveNode(...)`. That trades cross-window popout dragging for 144 Hz local redocking.
- [ ] **Decision: `hud/` external consumer styling boundary** `hud` — How should external React applications consume `@minotaur-chess/hud` styles? Ship Tailwind-scanned source plus an optional prebuilt CSS bundle, or split headless hooks/view-models from a default styled kit?

### Phase 2 (`ariadne/`)
- [ ] **Offline Lichess puzzle corpus verification harness** `ariadne` — Add an ad hoc script under `tools/` that runs `ariadne/`'s multi-ply motif detector and explanations against sampled rows of the CC0 `lichess_db_puzzle.csv` corpus, measuring precision/recall across multi-ply Lichess themes (`deflection`, `attraction`, `interference`, `clearance`, `intermezzo`, `sacrifice`, `quietMove`, etc.).
- [ ] **Game-level PGN digest** `ariadne` — Extend `ariadne/` beyond single positions and PV sweeps to summarize full games: turning points, a timeline of pseudo- vs. true sacrifices, positional trajectory curves, and full-game LLM digests.

### Harvested R&D ideas
Useful enhancements from earlier R&D that fit Minotaur once their prerequisite phase lands:
- [ ] **Pluggable statistical / ML concept-bottleneck scoring layer (post-1.0 endgame)** `telemetry` `ariadne` — Once the deterministic ~100-term `telemetry/` schema is battle-tested and locked (`v1.0.0`), keep the WASM HCE + 1-ply core strictly as a **deterministic labeler** (owning *Existence & Identity* — what is geometrically true on the board and on which exact squares, with 0% hallucination surface) and bypass intermediate classical Texel re-tuning altogether in favor of a pluggable statistical modeling layer owning *Magnitude & Ranking* across **all** verified telemetry terms:
  - *Single unified valuation currency (`cp` / `ΔWDL`):* Currently only the 39 Arasan HCE terms carry real `cp` weights while the remaining tactical, geometric, and concept-graph facts are untuned/display-only across 4 mixed paradigms (*Engine HCE Buckets*, *Static vs. Dynamic Imbalances*, *Typed Concept-Graph*, *Tactics-Game Salience*). Deriving commensurable `cp` weights for every verified term (even when the UI hides raw numbers) replaces brittle ad-hoc salience tiebreakers with a single `cp` comparison while keeping those paradigms as structural/visual views.
  - *Statistical modeling methods:* Evaluate interpretable statistical models — e.g., **GA2Ms / EBMs** (Generalized Additive Models with Pairwise Interactions: `Score = Σ f_i(x_i) + Σ f_ij(x_i, x_j)`), **Neural Additive Models (NAMs)**, or regularized additive/regression models — to capture non-linear feature curves and pairwise synergies (such as `zero_flight_king × masked_slider_battery`) while preserving exact additive itemized-receipt accounting and compiling to tiny, near-zero-overhead WASM lookup tables at inference time.
  - *Hot-swappable scoring profiles (self-play vs. human-factor / other-play):* Train drop-in weight cartridges over the exact same verified telemetry facts — objective self-play / engine-truth `cp` alongside Elo-conditioned human-play (`other-play`) practical win-rate `cp` (e.g., tactical tension & king zone dominating at 1400 Elo vs. pawn-chain keystones & `Δ_promo` at 2400+). Non-spoiler **hint salience** falls out directly from the highest-weighted terms or the largest objective-vs.-human value gaps, with graceful failure (minor weight drift at worst; never a hallucinated pin or phantom threat).
- [ ] **Remaining 0/1-ply spatial lenses** `telemetry` `hud` — Pure 0/1-ply spatial lenses beyond what landed in [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md) (Knight-hop BFS, endgame opposition/key squares, and bad bishop/color-complex lenses are already shipped):
  - *Voronoi / territory ownership & Stockfish space mask* (`c–f` files, 2× weight behind friendly pawns).
  - *King cut-off zones* for pawn and rook endgames.
- [ ] **Shallow-search "Chinese Room" benchmark** `devex` — Automated `tools/` evaluation measuring the Elo ceiling of a pure 1-ply + SEE bot that reads only `minotaur_telemetry.wasm`, i.e. how much spatial bookkeeping the telemetry core resolves without tree search.
- [ ] **Optional permissive Syzygy tablebase probing (`Fathom`, MIT)** `telemetry` `ariadne` — Optional C/WASM or public API (`tablebase.lichess.ovh`) integration for exact `<= 7`-piece WDL/DTZ alongside `endgame_draw_scale`.
- [ ] **Compact binary telemetry wire format** `telemetry` — An optional binary encoding (e.g., flat typed arrays or a compact binary struct layout alongside JSON) to remove `yyjson` stringify + `JSON.parse()` overhead for very high-volume PV sweeps and batch corpus evaluation.
- [ ] **Tier 3 textual DSL expression parser for HUD Shader Lab** `hud` `web` — Optional compact formula syntax (e.g., `mask(diffuse(control.net & DARK_SQUARES, diag), DARK_SQUARES)`) compiling to the canonical JSON Pipeline IR so power users can live-edit field expressions directly inside Shader Lab alongside Tier 1 JSON IR and Tier 2 Fluent TS Builder.
- [ ] **Optional PixiJS v8 animated per-pixel `FieldRasterBackend`** `hud` — Pluggable MIT GPU raster backend behind `FieldRasterBackend` (+ `time` uniform) for 60/144 Hz animated per-pixel board shaders (shimmering fronts, flowing energy gradients, animated SDF ripples) if SVG/CSS attention animations are ever outgrown.

---

## 🧊 Intentionally Deferred / Back-Pocket

*Outside the matrix: no plan to do these unless a specific trigger happens.*

- **Upstream Arasan `v22.3.0` HCE quirks & Texel weight re-tuning *(superseded)*:**
  - Bugs in upstream Arasan `v22.3.0` itself (specifically `PAWN_PUSH_THREAT` double-push dead code in `scoring.cpp:1303-1329`, `rank_mask[1]`/`[6]` off-by-one plus the target-vs-landing safety mask; `Board::canCastle(ColorType)` is already fixed per side in `hce_arasan.cpp`, with no current impact since `TRAPPED_ROOK == 0`) remain verbatim so Arasan's bootstrap weights (`telemetry/engine/third_party/arasan/arasan_params.h`) stay calibrated without eval drift.
  - **Bypassed as an unnecessary intermediate step:** Neither patching upstream Arasan quirks nor running a classical Texel re-tune of the 39 HCE weights is planned. The endgame plan keeps HCE strictly as a deterministic bootstrapper/labeler and moves directly to deriving unified centipawn weights across all verified telemetry terms via the post-1.0 **statistical / ML concept-bottleneck scoring layer** in *Harvested R&D ideas* above.
- **Category B 0/1-ply blind spots ([research/telemetry-hce-blind-spots.md](research/telemetry-hce-blind-spots.md)):**
  - Static endgame zugzwang detection (high false-positive risk without null-move search; better proven in `ariadne/` using engine evals).
  - Geometric fortress & blockade recognition (complex pawn-barrier topology; risk of false draw calls when sacrifices break through).
  - *(Category B item #3 — custom Texel re-tuning of 1-ply HCE weights — is superseded by the post-1.0 statistical / ML scoring layer above; item #4 — Color Complex Dominance Networks — was elevated into `telemetry/` `v0.4.0`, `ariadne/src/colorComplex.ts`, and opt-in `Color Complex` shader techniques in [ADR-0005](adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md).)*
- **Swappable classical HCE backends:** `hce_arasan.{h,cpp}` is isolated behind `evaluate_arasan_hce(const chess::Board&)`, so alternative permissive HCEs (`Lynx`, MIT, ~3340 CCRL pure-HCE; `Euwe`, Apache-2.0) can still be evaluated or added as alternative deterministic labelers/bootstrappers without changing the telemetry contract.
