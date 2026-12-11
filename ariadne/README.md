# Ariadne's Thread (`ariadne/` · `@minotaur-chess/ariadne`)

> **Guiding humans and LLMs out of the labyrinth of deep engine Principal Variations.**

**Status:** **Phase 1.0 complete (`v0.1.0`)** — single-position semantic aggregation (`ChessFact` stream, 55-entry `FACT_CATALOG`, 4 lossless projections, canonical `w`/`b` geometry helpers) is implemented, unit-tested against live WASM telemetry, and wired into `minotaur-web`. Multi-ply synthesis (PV-Sweep, motifs, ECO/glossary, LLM reports) is queued for **Phase 2** (see [docs/roadmap.md](../docs/roadmap.md) and [docs/adr/0003-agnostic-hud-and-ariadne-aggregation.md](../docs/adr/0003-agnostic-hud-and-ariadne-aggregation.md)).

`@minotaur-chess/ariadne` is a completely headless, orientation-agnostic TypeScript synthesis library (zero React/DOM/worker dependencies and zero runtime dependency on WASM or `telemetry/` — type-only contract reference). It consumes `PositionTelemetry` / `MovePreview` JSON payloads (and optionally external engine PVs/evals from `web/` or any headless JS/Python runner) to emit deterministic chess semantics in canonical `w`/`b` POV.

---

## Current Capabilities (Phase 1.0 — Single-Position Semantics)

- **Flat 55-Entry `FACT_CATALOG` (`catalog.ts`):** Canonical static metadata (`domain`, `horizon`, `role`, `scope`, `source`, `labelTemplate`) for all **39 pure Arasan HCE terms** (verified 1:1 against `telemetry/contracts/terms.json`), **3 eval rollups** (`material_balance`, `king_danger`, `tactical_see_balance`), and **13 non-eval 1-ply tactical/king/terrain facts**, plus `formatFactLabel` and `formatEndgameDrawReason`.
- **Composable `ChessFact` Extractors (`extract.ts`):** `extractAtomicFacts`, `extractRollupFacts`, and `extractFacts` normalize raw telemetry into a uniform, deduplicated `ChessFact[]` stream preserving real engine `cp`, `seeCp`, and `inEval` accounting with zero synthetic weight blending.
- **Four Lossless Projections & Indexing (`projections.ts`):**
  - `projectByDomain` — 7 domains (`material`, `activity`, `structure`, `passed_pawns`, `space`, `king_safety`, `threats`) separating full eval from pure HCE (`hceByDomain`)
  - `projectByHorizon` — `static` vs. `dynamic` split with exact eval sums and per-side totals
  - `projectByRole` — `alarm`, `constraint`, `threat`, `positional`, `terrain`, `balance` plus `incomingThreats`, `outgoingThreats`, `assets`, `liabilities`
  - `computeFactSalience` / `projectBySalience` — transparent `critical` / `high` / `medium` / `low` urgency tiers
  - `indexFacts` — `O(1)` lookup maps (`byPiece`, `bySquare`, `bySide`, `position`)
- **Canonical `w`/`b` Geometry Helpers (`geometry.ts`):** `getSquareCombatTally`, `getPassedPawnRunways`, and `getActiveKingDangerZones`.

---

## Planned Capabilities (Phase 2 — Multi-Ply Synthesis)

1. **1-Ply PV-Sweep ("Unmaterialized Value Curve"):**
   - Sweep per-ply telemetry snapshots across every half-move (`Ply 0..N`) of a UCI engine's PV (a few milliseconds per line).
   - Plot `Deep Eval - 1-Ply HCE` across plies to distinguish 1-ply fundamentals, pseudo-sacrifices, and true sacrifices; classify curve shapes (**steady positional ramp**, **double-down sacrifice**, **flat-then-cliff tactical trap**, **persistent prophylaxis/fortress**) and emit stacked domain series showing *when* and *how* compensation converts.
2. **PV-Linked Static Weakness X-Ray & Ply-to-Ply Diffs:**
   - Identify which `Ply 0` static facts (holes, pins, overloaded defenders, weak king ring) the engine PV actually exploits `N` moves later, plus clean structural/tactical diffs between any two plies.
3. **Deterministic Opening / ECO Lookup & Chess Vocabulary Glossary:**
   - `O(1)` EPD lookup against `lichess-org/chess-openings` (CC0, 3,704 named variations, ~500 ECO codes).
   - Plain-English 1-sentence definitions for every telemetry term, positional sin, and tactical motif.
4. **Multi-Ply & Eval-Dependent Motif Recognition & Explanations:**
   - Detect and explain **why** multi-ply motifs occur from consecutive telemetry snapshots + eval deltas (`deflection`, `attraction`, `interference`, `clearance`, `intermezzo`, `capturingDefender`, `sacrifice`, `quietMove`, `zugzwang`, `defensiveMove`, multi-move mating nets) — directly explaining why Lichess puzzles carry those theme tags.
5. **LLM-Consumable Structured Fact Reports:**
   - Compile verified positions, ply diffs, PV sweeps, and motif explanations into compact JSON and Markdown digests so external LLMs can narrate verified chess truth without parsing FENs or hallucinating engine lines.

See [docs/architecture.md](../docs/architecture.md) and [docs/data-model.md](../docs/data-model.md) for boundaries.

---

## Development

```sh
pnpm --filter @minotaur-chess/ariadne typecheck
pnpm --filter @minotaur-chess/ariadne test
pnpm --filter @minotaur-chess/ariadne build
```
