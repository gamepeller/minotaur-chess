# Ariadne's Thread (`ariadne/` · `@minotaur-chess/ariadne`)

> **Guiding humans and LLMs out of the labyrinth of deep engine Principal Variations.**

**Status:** Scaffolded (`v0.1.0`) — scheduled for **Phase 2** in [docs/roadmap.md](../docs/roadmap.md).

`@minotaur-chess/ariadne` is a completely headless TypeScript synthesis library (zero React/DOM/worker dependencies and zero hard runtime dependency on WASM or `telemetry/`). It consumes `PositionTelemetry` / `MovePreview` JSON payloads alongside move histories and deep engine PVs to synthesize rich, deterministic explanations.

---

## Planned Capabilities (Phase 2)

1. **1-Ply PV-Sweep ("Unmaterialized Value Curve"):**
   - Sweep per-ply telemetry snapshots across every half-move (`Ply 0..N`) of a UCI engine's PV (a few milliseconds per line).
   - Plot `Deep Eval - 1-Ply HCE` across plies to distinguish 1-ply fundamentals, pseudo-sacrifices, and true sacrifices; classify curve shapes (**steady positional ramp**, **double-down sacrifice**, **flat-then-cliff tactical trap**, **persistent prophylaxis/fortress**) and emit stacked bucket series showing *when* and *how* compensation converts.
2. **PV-Linked Static Weakness X-Ray & Ply-to-Ply Diffs:**
   - Identify which `Ply 0` static facts (holes, pins, overloaded defenders, weak king ring) the engine PV actually exploits `N` moves later, plus clean structural/tactical diffs between any two plies.
3. **Deterministic Opening / ECO Lookup & Chess Vocabulary Glossary:**
   - `O(1)` EPD lookup against `lichess-org/chess-openings` (CC0, 3,704 named variations, ~500 ECO codes).
   - Plain-English 1-sentence definitions for every telemetry term, positional sin, and tactical motif.
4. **Multi-Ply & Eval-Dependent Motif Recognition & Explanations:**
   - Detect and explain **why** multi-ply motifs occur from consecutive telemetry snapshots + eval deltas (`deflection`, `attraction`, `interference`, `clearance`, `intermezzo`, `capturingDefender`, `sacrifice`, `quietMove`, `zugzwang`, `defensiveMove`, multi-move mating nets) — directly explaining why Lichess puzzles carry those theme tags.
5. **LLM-Consumable Structured Fact Reports:**
   - Compile verified positions, ply diffs, PV sweeps, and motif explanations into compact JSON and Markdown digests so external LLMs can narrate verified chess truth without parsing FENs or hallucinating engine lines.

See [docs/architecture.md](../docs/architecture.md) for the ply-horizon boundary between `telemetry/` and `ariadne/`.

---

## Development

```sh
pnpm --filter @minotaur-chess/ariadne typecheck
pnpm --filter @minotaur-chess/ariadne test
pnpm --filter @minotaur-chess/ariadne build
```
