# ADR-0001: Minotaur Chess 4-Tool Architecture, WASM Core & Arasan v22.3.0 Provenance

- **Status:** Accepted
- **Date:** 2026-12-10
- **Scope:** Repository-wide baseline (`telemetry/`, `ariadne/`, `hud/`, `web/`)

---

## 1. Context

Minotaur Chess is a standalone, strictly permissive (MIT), browser-first open-source toolkit for perceptual chess telemetry, PV synthesis, and modular board UIs. The repository houses four cleanly separated tools that compose linearly without circular coupling or backend server requirements.

This ADR consolidates the foundational engineering decisions and technical provenance governing the initial baseline (`telemetry` v`0.3.0`).

---

## 2. Decisions

### D1 — Flat Four-Tool Monorepo, Zero Cross-Library Runtime Coupling & Dual-Condition TS Exports
- Organize the repository into four top-level tool directories (`telemetry/`, `ariadne/`, `hud/`, `web/`) plus `tools/` and `docs/` — avoiding nested `packages/` / `apps/` indirection.
- **Zero hard runtime dependencies across libraries:** `telemetry/`, `ariadne/`, and `hud/` are independent peer packages communicating strictly via plain JSON payloads conforming to `telemetry/contracts/` (`ariadne/` and `hud/` list `@minotaur-chess/telemetry` strictly as an optional `peerDependency` + workspace `devDependency` for `import type` checking only). Only `web/` wires all three libraries together at runtime.
- **Lockstep `telemetry` versioning:** `@minotaur-chess/telemetry` (npm) and `minotaur-telemetry` (PyPI) track `schema_version` (`0.3.0` → `1.0.0`) in lockstep so schema changes always bump the library version.
- Keep all distributed dependencies strictly OSI-permissive (**MIT / MIT-0 / BSD / Apache-2.0 / CC0**), enforced by `tools/check_licenses.py`. Large external assets stay out of Git in `data/` via `tools/assets.manifest.json`.
- **Dual-condition TS exports:** `@minotaur-chess/telemetry` (`telemetry/ts`), `@minotaur-chess/ariadne` (`ariadne`), and `@minotaur-chess/hud` (`hud`) publish `"@minotaur-chess/source": "./src/index.ts"` first in `exports["."]` alongside compiled `dist/` entrypoints:
  - Root `tsconfig.base.json` sets `"customConditions": ["@minotaur-chess/source"]` and `web/vite.config.ts` sets `resolve.conditions: ['@minotaur-chess/source']` for zero-build dev, HMR, and workspace typechecking.
  - Each library's `tsconfig.build.json` overrides `"customConditions": []` so `pnpm -r build` compiles topologically against real emitted `dist/*.d.ts` declarations without `TS6059` `rootDir` errors.
- **Non-duplicative test ownership:**
  - `telemetry/ts/src/telemetry.test.ts` (Vitest + `Ajv2020` Draft 2020-12) is the canonical engine & contract verification suite (JSON Schemas, exact accounting invariants, 39-term registry parity, curated real-game test FENs, color-mirror symmetry, bitmask flags, error envelopes, and Arasan HCE regressions). It runs identically in the monorepo and in the exported standalone sandbox.
  - `telemetry/python/tests/test_wasmtime.py` (`pytest`) is a thin `wasmtime` binding test suite verifying the Python bridge against the exact same `minotaur_telemetry.wasm` binary (version, 39 terms, envelopes, preview, flags, and errors).

---

### D2 — Single Standalone WASI/WASM Telemetry Core (No Native C++ DLL)
- Compile `telemetry/engine/` **once** with Emscripten (`-sSTANDALONE_WASM=1 --no-entry -O3 -flto -fno-exceptions -fno-rtti`) into a single platform-independent WASI reactor binary: **`minotaur_telemetry.wasm`** (`238.4 KB` at `v0.3.0`, well under the 2 MB soft threshold).
- **Browser & Node (`telemetry/ts/`):** Instantiates `minotaur_telemetry.wasm` directly via `WebAssembly.instantiate` + a minimal WASI shim (`loadTelemetryWasm` / `instantiateTelemetryWasm`), with zero DOM or framework dependencies.
- **Python (`telemetry/python/`):** Executes the **exact same `minotaur_telemetry.wasm`** binary via `wasmtime` (Apache-2.0, prebuilt wheel, ~3–8 µs/FEN).
- **Why no native `.dll`/`.so`/`.dylib` build:** Eliminates compiler/ABI divergence, removes Visual Studio C++ build-tool requirements on Windows, guarantees bit-for-bit parity between TS and Python consumers, and simplifies packaging. Avoid pulling `<iostream>` or `<sstream>` into `telemetry/engine/`.

---

### D3 — Telemetry Contract Conventions (`v0.3.0`, Pre-1.0 Clean Naming)
Shared contracts live in `telemetry/contracts/` (`telemetry.schema.json`, `preview.schema.json`, `terms.json`) with clean pre-1.0 type names (`PositionTelemetry`, `MovePreview`, `MovePreviewResult`):

- **Coordinates & structure:** Squares are algebraic strings (`"e4"`); `squares[]` is a fixed 64-entry array (`A1 = 0 .. H8 = 63`); `sides` is `{ "w", "b" }`. Every key is always present (`null` or `[]` when empty).
- **Units & signs:** Integer centipawns (`100 = 1.00 pawn`). Piece-level `value.terms[]` are **owner-relative**; `sides` and `summary` totals are **White-relative**. Raw `mg_cp` / `eg_cp` pairs are emitted only when debug bit1 (`TELEMETRY_FLAG_RAW_MGEG`) is set.
- **Pure HCE terms only in C++ `terms[]` (zero UI buckets):**
  - `telemetry/contracts/terms.json` and `telemetry_term_ids()` export `{ id, scope, in_tev, provenance }` for all **39** semantic HCE terms with **zero** UI buckets (`padlocks`/`swords`/`shields`/`wash`) and **zero** invented display-only tactical penalties.
  - `piece.value.true_effective_value_cp == base_material_cp + sum(piece.value.terms)` holds strictly without double-counting against `summary.tactical_see_adjustment_cp` or `summary.king_safety_cp`.
  - All tactical flags (`pin`, `sole_defender_of`, `overloaded`, `xray_attackers`, `is_hanging`, `exposure_see_cp`, `king.danger_attackers`) are emitted losslessly; `hud/` owns all visual bucketing, icon quantization, labels, and tactical badge synthesis for zero-recompile UI iteration.
- **Centipawn-only King Danger breakdown:** Each king reports owner-relative `danger_cp <= 0` (from Arasan's sigmoid `KING_ATTACK_SCALE`), per-attacker `danger_attackers[{ attacker, units, base_cp }]`, `danger_base_sum_cp`, shared pile-up `danger_multiplier = danger_cp / danger_base_sum_cp` (`>= 1.0`), and raw debug `attack_units`. `summary.king_safety_cp = sides.w.king.danger_cp - sides.b.king.danger_cp`.
- **Turn-aware fork-rule SEE adjustment & total:**
  - `summary.tactical_see_adjustment_cp = stm_sign * (max_see_cp - second_max_threat_cp)`.
  - `summary.total_1ply_cp = round((material_cp + positional_total_cp + king_safety_cp + tactical_see_adjustment_cp) * endgame_draw_scale)`, except terminal `checkmate` which reports `±10000`.
- **Move ledger & drag-preview ABI:**
  - `telemetry_analyze(fen, flags)` emits lightweight `moves[]` for all legal moves when bit0 (`TELEMETRY_FLAG_INCLUDE_MOVES`, default on) is set.
  - `telemetry_preview_move(fen, uci)` emits the on-demand *Into the Breach* drag-preview diff (`MovePreview`), filtering `broken_defenses` strictly to friendly pieces actually attacked post-move to avoid false-positive tether noise.
  - Invalid FEN or malformed UCI returns a structured JSON error envelope `{ schema_version, error: { code, message } }`; `NULL` is reserved strictly for OOM.

---

### D4 — Arasan `v22.3.0` Faithful Isolated Port & Strict C++ Layer Separation

Because `minotaur_telemetry.wasm` performs **zero multi-ply search and zero quiescence search**, it necessarily combines a classical Texel-tuned HCE with custom searchless 1-ply extensions (pin-aware SEE, hanging/loose detection, relative pins, sole/overloaded defenders, 1-ply mate/safe checks, drag-preview diffs, king-danger pile-up attribution, fork-rule SEE adjustment, and stronger-side-aware endgame draw scaling).

To eliminate ambiguity between upstream HCE rules and intentional 1-ply extensions:

1. **Isolated faithful port (`hce_arasan.{h,cpp}`):**
   - Vendor `Disservin/chess-library` (`v0.9.12`, MIT), `yyjson` (MIT), and verbatim `Arasan v22.3.0` (`jdart1/arasan-chess`, commit `2dbc0649dc6d4f726f041b4c359308e76ffa5795`, MIT) parameter tables (`telemetry/engine/third_party/arasan/arasan_params.h`), reporting `engine.core = "minotaur_telemetry"` and `engine.hce = "arasan@v22.3.0-port"`.
   - **Why isolated port over `chess.hpp` instead of compiling upstream `scoring.cpp` directly:** Upstream `Scoring::evalu8` returns a single scalar `int` with no per-piece attribution, spans ~13.7k LOC with `<iostream>`/`<sstream>`/`<thread>` dependencies, falls back to slow 32-bit magic-bitboard math on `wasm32`, and adds ~2.7 MB of duplicate tables + ~350–650 KB of `libc++` stream WASM bloat. Because Arasan `v22.3.0` (Apr 2021) is the permanently frozen final pre-NNUE HCE release, there are no upstream HCE merges to track.
   - `107 / 113` (**94.7%**, 0 dead constants) of upstream Arasan `params.cpp` weights are wired across 39 semantic HCE terms, including endgame king-pawn/passer proximity, true material imbalances (`minor_for_pawns`, `exchange_imbalance`, `rook_vs_two_minors`, `queen_vs_rooks`, `queen_vs_three_minors`), and `simplification_bonus` (`TRADE_DOWN1/2/3`).
2. **Blending & SEE value symmetry:**
   - `hce_arasan.cpp` uses Arasan's true asymmetric per-side blending (`mid * MATERIAL_SCALE[opp_mat] / 128 + end * (128 - MATERIAL_SCALE[opp_mat]) / 128`, converting via `to_cp(x) = round(x * 100 / 128)` *after* blending to eliminate pre-taper rounding drift). `summary.phase_mg_ratio` remains symmetric `phase24 / 24.0` for UI display.
   - `compute_see_piece_values_cp(phase24)` uses symmetric `phase24`-tapered piece values so equal captures (`QxQ`) always evaluate to `0 cp`.
   - `SquareFlags.outpost_for_w/b` matches Arasan's exact square rule (`rel_rank1 > 4` with no adjacent-file enemy pawns ahead, without requiring pawn defense), while `hud/` filters quiet ambient tile washes by `outpost_for_w && pawn_attacked_by_w` (and symmetrically for Black).
3. **Stronger-side-aware `endgame_draw_scale` & omission manifest:**
   - Replaces Arasan's additive pawnless draw hacks with a stronger-side-aware multiplicative `scale ∈ [0.0, 1.0]` and a closed 16-value `summary.endgame_draw_reason` enum (`stalemate`, `insufficient_material`, `fifty_move`, `knn_vs_k`, `wrong_bishop_rook_pawn`, `no_mating_material_minor_only`, 9 pawnless material imbalances, and `opposite_colored_bishops`).
   - Remaining `6 / 113` Arasan params (`specialCaseEndgame` mop-up tables, 49 KB KPK `tryBitbase`, additive draw hacks, and `-3 cp` `SIDE_PROTECTED_PAWN`) are intentionally excluded (tablebase territory or superseded by `endgame_draw_scale`).
   - Upstream Arasan `v22.3.0` scoring quirks (specifically `PAWN_PUSH_THREAT` double-push `rank_mask[1]`/`[6]` off-by-one) are preserved verbatim to protect Texel weight calibration and logged in [docs/backlog.md](../backlog.md).
4. **Module boundary & provenance headers (`telemetry/engine/src/`):**

```mermaid
flowchart TD
    PARAMS["third_party/arasan/arasan_params.h\n[VERBATIM_ARASAN_V22_3_DATA]"]
    GEOM["src/board_geom.{h,cpp}\n[SHARED_GEOMETRY]"]
    ARASAN["src/hce_arasan.{h,cpp}\n[ARASAN_V22_3_PORT]\nZero HUD · Zero SEE"]
    SEE["src/see.{h,cpp}\n[CUSTOM_1PLY_TELEMETRY]"]
    TAC["src/tactics_1ply.{h,cpp}\n[CUSTOM_1PLY_TELEMETRY]"]
    EXT["src/telemetry_extensions.{h,cpp}\n[CUSTOM_1PLY_TELEMETRY]"]
    PREV["src/preview_diff.{h,cpp}\n[CUSTOM_1PLY_TELEMETRY]"]
    CORE["src/telemetry_core.{h,cpp}\n[ORCHESTRATOR]"]
    API["src/telemetry_api.cpp\n[CONTRACT_ABI]"]

    PARAMS --> ARASAN
    GEOM --> ARASAN
    GEOM --> SEE
    GEOM --> TAC
    GEOM --> PREV
    SEE --> TAC
    SEE --> PREV
    ARASAN --> EXT
    TAC --> EXT
    ARASAN --> CORE
    TAC --> CORE
    EXT --> CORE
    PREV --> CORE
    CORE --> API
```

`hce_arasan.{h,cpp}` includes **only** `chess.hpp`, `arasan_params.h`, `board_geom.h`, and `telemetry_terms.h` — never `see.h`, `tactics_1ply.h`, `preview_diff.h`, or any UI concept. Every C++ file carries a top-of-file `PROVENANCE:` tag.

---

### D5 — `react-chessboard` v5 Wrapper Caveats (`hud/`)
- Wrap `Clariity/react-chessboard` v5 (MIT, React 19) strictly behind `hud/src/ChessBoardView.tsx`.
- Keep drag and hover handlers behind refs (`ChessboardProvider` omits `onPieceDrag`/`onPieceDrop` from its memo deps, so direct closures risk stale state when opponent moves land mid-drag), and preserve `reconcileSquareHover` (`hud/src/squareHoverTracker.ts`) against out-of-order `onMouseOutSquare` events.
- Use `options.squareRenderer` for per-square layers and `options.pieces` for custom permissive SVG sets (Chessnut / Fantasy) and piece dimming.
- Reserve built-in `options.arrows` exclusively for player right-click arrows; render HUD sightlines, broken red dashed defense tethers, X-ray rays, and endgame boxes in our sibling board-space SVG layer.

---

## 3. Consequences

- Clean four-tool dependency graph with zero circular imports and zero backend server coupling.
- Bit-for-bit identical telemetry across browser, Node, and Python from a single ~238 KB `.wasm` artifact.
- Unambiguous C++ provenance enabling future HCE swaps (`Lynx`/`Euwe`) and rapid zero-recompile UI iteration in `hud/`.
