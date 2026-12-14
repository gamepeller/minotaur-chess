# Minotaur Telemetry (`telemetry/`)

Completely headless, searchless **0/1-ply chess telemetry engine**: consumes a single FEN (plus optional flags or candidate UCI move) and emits lossless structured JSON (`PositionTelemetry`, `MovePreview`).

Compiled **once** from permissive C++20 to a single standalone WASI/WASM module (`minotaur_telemetry.wasm`, ~282 KB) executed bit-for-bit identically in browsers, Node.js, and Python (`wasmtime`).

---

## Layout

```text
telemetry/
├── engine/        # C++20 core (isolated Arasan v22.3.0 HCE port + 1-ply SEE/tactics/geometry/preview) → WASM
├── wasm/          # Committed standalone minotaur_telemetry.wasm (~276 KB, verified bit-for-bit in CI)
├── contracts/     # Canonical Draft 2020-12 JSON Schemas and 39-term registry
├── fixtures/      # CC0-1.0 real Lichess test corpus (94 games / 27 curated slots)
├── ts/            # @minotaur-chess/telemetry — TypeScript SDK, WASM loader, Ajv + WASM + chess.js oracle suite
└── python/        # minotaur-telemetry — Python wasmtime binding + parity tests
```

---

## What It Emits (`v0.4.0`)

Package versions (`@minotaur-chess/telemetry` and `minotaur-telemetry`) track the telemetry contract `schema_version` (`0.4.0`) in lockstep — any schema change bumps the library version.

- **Isolated faithful Arasan `v22.3.0` HCE (`39` pure semantic terms, zero UI buckets):** per-piece `true_effective_value_cp` + itemized `terms[]`, per-side pawn structure / material imbalances / simplification / king shelter, and White-relative `summary` (piece-, side-, and square-level `cp` are owner-relative; `summary` `cp` and `square.control` are White-relative).
- **1-ply searchless bitboard geometry & SEE:** pin-aware Static Exchange Evaluation (`exposure_see_cp`, `best_capture_see_cp`, `dest_see_cp`), absolute & relative pins, sole/overloaded defenders, hanging pieces, X-ray attackers, 1-ply mate/safe checks, centipawn-only King Danger pile-up attribution, turn-aware fork-rule `tactical_see_adjustment_cp`, and stronger-side-aware `endgame_draw_scale` + 16-value `endgame_draw_reason`.
- **Objective `v0.4.0` board geometry & Category A ray tactics ([ADR-0005](../docs/adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)):** `sides.{w,b}.pawns.{fixed,candidate_passed}`, `sides.{w,b}.development.rooks_connected`, raw `sides.{w,b}.color_complex.{light,dark}` & nullable `pieces[].bishop_context` (zero quality labels), `tactics.{masked_batteries,skewers}`, `endgame.passed_pawns[]` (promotion clock, tempo + double-push-adjusted `rule_of_square`, pawn-endgame `key_squares`), and `endgame.opposition` (`none | direct_w | direct_b | diagonal_w | diagonal_b | distant_w | distant_b`).
- **On-demand drag-preview diff (`MovePreview`):** destination SEE, broken defense tethers (filtered to friendly pieces actually attacked post-move), new attacks/defenses, uncovered slider rays, newly hanging pieces, and safe-mobility delta.

See [docs/roadmap.md](../docs/roadmap.md) for remaining Phase 3 0/1-ply motif tags before the `1.0.0` freeze.

---

## Usage

### TypeScript / Browser / Node (`@minotaur-chess/telemetry`)

```ts
import {
  loadTelemetryWasm,
  TELEMETRY_FLAGS_DEFAULT,
  TELEMETRY_FLAG_RAW_MGEG,
} from '@minotaur-chess/telemetry';

// Pass a fetchable URL (browser) or ArrayBuffer / Uint8Array (Node / Worker)
const engine = await loadTelemetryWasm('/wasm/minotaur_telemetry.wasm');

const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const position = engine.analyzeFen(fen, TELEMETRY_FLAGS_DEFAULT);
const withRawMgEg = engine.analyzeFen(fen, TELEMETRY_FLAGS_DEFAULT | TELEMETRY_FLAG_RAW_MGEG);
const preview = engine.previewMove(fen, 'e7e5');
```

### Python (`minotaur-telemetry` via `wasmtime`)

```python
from minotaur_telemetry import TelemetryEngine, TELEMETRY_FLAGS_DEFAULT

# Auto-discovers minotaur_telemetry.wasm (or set MINOTAUR_TELEMETRY_WASM=/path/to.wasm)
engine = TelemetryEngine()

fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1"
position = engine.analyze_fen(fen, TELEMETRY_FLAGS_DEFAULT)
preview = engine.preview_move(fen, "e7e5")
```

---

## Build & Test

From the repository root:

```sh
# Rebuild telemetry/wasm/minotaur_telemetry.wasm (only needed after editing telemetry/engine/)
just build-wasm

# Verify committed telemetry/wasm/minotaur_telemetry.wasm matches telemetry/engine/ bit-for-bit
just check-wasm

# Canonical contract + Ajv Draft 2020-12 + WASM test suite
pnpm --filter @minotaur-chess/telemetry test

# Python wasmtime binding tests
uv run --project telemetry/python ruff check telemetry/python
uv run --project telemetry/python pytest telemetry/python/tests
```
