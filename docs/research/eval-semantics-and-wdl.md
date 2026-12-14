# 0/1-Ply Telemetry Eval vs. UCI Centipawns & WDL — Technical & Empirical Report

> **Question:** What does Minotaur's `summary.total_1ply_cp` actually measure, how does it relate to UCI `score cp` and `UCI_ShowWDL`, and how should we normalize them without introducing worse distortions?

---

## 1. What `summary.total_1ply_cp` Actually Shows

`summary.total_1ply_cp` (`telemetry/engine/src/telemetry_core.cpp:76-100`) is **not** a search score and **not** a win probability. It is a lossless additive ledger in **Arasan `v22.3.0` Texel-tuned classical pawn units** (`PAWN_VALUE = 128` → `100 cp`), patched with a custom 1-ply capture heuristic and a multiplicative endgame draw scale:

```text
raw_total_cp  = material_cp + positional_total_cp + king_safety_cp + tactical_see_adjustment_cp
total_1ply_cp = ±10000                                if checkmate
              = round(raw_total_cp * endgame_draw_scale)  otherwise
```

### Exact Breakdown of the Five Components

| Component | Source | Exact Semantics & Hidden Scale Quirks |
| :--- | :--- | :--- |
| **`material_cp`** | `hce_arasan.cpp`, `arasan_params.h` | Tapered per side using the **opponent's** remaining material (`MATERIAL_SCALE[mat_level[opp]]`). Because Arasan `v22.3.0` was Texel-tuned with `PAWN_VALUE_MIDGAME = 128`, non-pawn piece values are ~1.25–1.35× textbook 1/3/3/5/9: **P = `100`/`107`**, **N = `394`/`377`**, **B = `405`/`401`**, **R = `594`/`620`**, **Q = `1223`/`1177` cp** (MG/EG). |
| **`positional_total_cp`** | `telemetry_core.cpp` | Exact White-minus-Black integer sum of all 39 pure Arasan `v22.3.0` HCE terms across pieces, squares, and sides (`in_tev: true`). Tuned to sit at the **leaves of a deep alpha-beta + quiescence search**, not as a standalone win predictor. |
| **`king_safety_cp`** | `hce_arasan.cpp` | `sides.w.king.danger_cp − sides.b.king.danger_cp`, mapped through Arasan's nonlinear 150-entry sigmoid `KING_ATTACK_SCALE[]` when the attacker has `mat_level > 12`. |
| **`tactical_see_adjustment_cp`** | `telemetry_extensions.cpp` | Custom searchless fork-rule patch: `stm_sign × (max_see_cp − second_max_threat_cp)`. Credits side-to-move (STM) with its single best pin-aware capture SEE, assumes STM can save 1 threatened piece for free, and subtracts the 2nd-largest exposed piece if ≥ 2 are attacked. Uses tapered Arasan SEE piece values (`Q = 1223`, etc.). |
| **`endgame_draw_scale`** | `telemetry_extensions.cpp` | Multiplicative scale (`0.0`, `0.15`, `0.20`, `0.25`, `0.50`, or `1.0`) across 16 theoretical/fortress drawish endgame classes, driven by which side is ahead in `raw_total_cp`. |

### Four Structural Properties That Matter for Cross-Engine Comparison

1. **Lossless accounting contract (do NOT rescale inside `telemetry/`):**
   Every centipawn of `material_cp + positional_total_cp + king_safety_cp` reconciles exact-to-the-integer with `pieces[].true_effective_value_cp`, `terms[]`, and `sides.*.king.danger_cp`. Rescaling `total_1ply_cp` inside `telemetry/` would break the itemized receipt invariant. Any cross-engine normalization belongs strictly in `web/` (and Phase 2 `ariadne/`).
2. **Zero side-to-move tempo bonus:**
   `hce_arasan.cpp` has no tempo term (`startpos` = `0 cp` for either side to move). On quiet middlegames (`N = 79`), 1-ply systematically trails deep Stockfish by **`−40 cp` relative to STM** — simply the missing ~25–40 cp initiative of having the move.
3. **The fork-rule SEE patch has a specific double-tempo overshoot:**
   Empirically, `tactical_see_adjustment_cp` helps overall on SEE-active positions (moving closer to Stockfish in **65%** of cases and cutting median error from `219 cp` → `148 cp`). However, when STM has **both** a winning capture (`max_see_cp > 0`) **and** 1 exposed piece (`stm_exposures.size() == 1`), `second_max_threat_cp` is `0` — crediting STM with making the capture *and* saving its threatened piece on the same move. It also ignores multi-square counter-captures (desperados) and trapped pieces that cannot actually escape.
4. **Mixed units in endgames:**
   Because `endgame_draw_scale` multiplies `raw_total_cp` by `0.0–0.5`, `total_1ply_cp` already folds draw probability into centipawns in theoretical draw endgames, while leaving concrete pawn-race endgames unscaled (where static HCE cannot calculate tempo races).

---

## 2. Three Completely Different Currencies in the Chess Ecosystem

"Centipawns" is no longer one shared unit across engines. Today there are **three** distinct scales:

| Currency | Engines | Definition of `+100` | Phase / Strength Behavior |
| :--- | :--- | :--- | :--- |
| **1. Material-anchored classical cp** | Arasan `v22.3.0` HCE (`telemetry/`), Stockfish ≤ 11, older HCE engines | ~1 midgame pawn in the engine's internal unit (`128` in Arasan) | No fixed win-rate guarantee; a pawn in a sharp middlegame ≠ a pawn in a pure endgame. |
| **2. WDL-normalized engine cp** | Stockfish 16/17+, modern NNUE engines adopting SF's convention (e.g., Caissa) | **50% win probability** in equal-strength engine LTC self-play (`NormalizeToPawnValue = a(m)`) | Decoupled from material. A clean extra pawn often reads `+1.50` to `+2.20` because a 3600-Elo engine converts it > 50% of the time. |
| **3. Raw `UCI_ShowWDL` `(W, D, L)`** | Stockfish 16+, **Caissa 2.0** *(supported)*; **NOT Arasan** *(no `UCI_ShowWDL`)* | Direct per-mille Win / Draw / Loss probabilities (`W + D + L = 1000`) in engine LTC self-play | Ultra-steep supercomputer cliff: `0 cp` ≈ 99% draw; `+100 cp` ≈ 50% win (`E = 75%`); **`+200 cp` ≈ 99.3% win (`E = 99.7%`)**. |

### Exact Numerical Comparison: Stockfish 16+ Self-Play WDL vs. Lichess Human Win-Chance

Using Stockfish 16/17's cubic material polynomial (`as[]`, `bs[]`, standard midgame material `m = 58` → `a = 304.2`, `b = 60.6`; endgame `m = 29` → `a = 320.1`, `b = 59.0`) against Lichess's human win-chance formula currently hardcoded in `web/src/engines/evalMath.ts` (`1 / (1 + exp(−0.00368208 · cp))`):

| Normalized `cp` | SF16+ `W / D / L` (MG) | SF16+ Expected Score `E = W + 0.5·D` (MG) | SF16+ `E` (EG) | Lichess Human `E` (`evalMath.ts`) | Gap `SF16 E − Lichess E` |
| ---: | ---: | ---: | ---: | ---: | ---: |
| `+0` | `0.7 / 98.7 / 0.7%` | `50.0%` | `50.0%` | `50.0%` | `+0.0%` |
| `+50` | `7.5 / 92.4 / 0.1%` | `53.7%` | `53.1%` | `54.6%` | `−0.9%` |
| `+75` | `22.2 / 77.8 / 0.0%` | `61.1%` | `60.2%` | `56.9%` | `+4.2%` |
| **`+100`** | **`50.0 / 50.0 / 0.0%`** | **`75.0%`** | **`75.0%`** | **`59.1%`** | **`+15.9%`** |
| **`+125`** | **`77.8 / 22.2 / 0.0%`** | **`88.9%`** | **`89.8%`** | **`61.3%`** | **`+27.6%`** |
| **`+150`** | **`92.5 / 7.5 / 0.0%`** | **`96.2%`** | **`96.9%`** | **`63.5%`** | **`+32.8%`** |
| **`+200`** | **`99.3 / 0.7 / 0.0%`** | **`99.7%`** | **`99.8%`** | **`67.6%`** | **`+32.1%`** |
| `+300` | `100.0 / 0.0 / 0.0%` | `100.0%` | `100.0%` | `75.1%` | `+24.9%` |
| `+400` | `100.0 / 0.0 / 0.0%` | `100.0%` | `100.0%` | `81.3%` | `+18.7%` |
| `+600` | `100.0 / 0.0 / 0.0%` | `100.0%` | `100.0%` | `90.1%` | `+9.9%` |

**Key implications from rows `+125` to `+200`:**
1. **Self-play WDL saturates into a wall at `+2.00`:** Plotting raw `UCI_ShowWDL` expected score (`E = W + 0.5·D`) directly as eval bar height slams the bar to `99.7%` at `+2.00`, erasing all visual distinction between `+2.0`, `+4.0`, `+8.0`, and `Mate in 3`.
2. **Mixing self-play WDL with Lichess human `E` invents fake `+33%` disagreements:** If UCI outputs `+1.50` (`wdl 925 75 0` → `E = 96.2%`) and 1-ply outputs `+1.50` (passed through Lichess `0.00368208` → `E = 63.5%`), the Disagreement Eval Bar would scream **`Δ+33% hidden White advantage`** when **both evaluators literally agree it is `+1.50`**.

---

## 3. Empirical Reality Check (443 Independent Real Lichess Positions)

Two independent random probes were run through `minotaur_telemetry.wasm` (`v0.4.0`) against `Lichess/chess-position-evaluations` (median Stockfish depth 21, non-mate positions).

### Probe A — Quiet vs. Tactical vs. SEE-Active (`N = 167` independent positions)

| Subset | N | MAE `1-Ply` (Med `\|Δ\|`) | MAE `0-Ply` (No SEE) | STM Bias `1P` / `0P` | Best-Fit `k_1P` vs. Lichess `E(SF)` | Sign Agree (`\|SF\| ≥ 1.0`) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| **All non-mate** | 167 | `209 cp` (`80`) | `225 cp` (`84`) | `−32` / `−81 cp` | `0.00178` | `56 / 77` (73%) |
| **Quiet** (`see == 0`, no hanging) | 97 | `187 cp` (`62`) | `187 cp` (`62`) | `−26` / `−26 cp` | `0.00234` | `26 / 36` (72%) |
| **Quiet Midgame** (`phase ≥ 0.5`) | 79 | `115 cp` (`62`) | `115 cp` (`62`) | **`−40`** / `−40 cp` | `0.00170` | `20 / 29` (69%) |
| **Quiet Endgame** (`phase < 0.5`) | 18 | `504 cp` (`136`) | `504 cp` (`136`) | `+48` / `+48 cp` | `0.00372` | `6 / 7` (86%) |
| **Tactical** (`see ≠ 0` or hanging) | 70 | `238 cp` (`126`) | `277 cp` (`147`) | `−42` / `−165 cp` | `0.00128` | `30 / 41` (73%) |
| **SEE Active** (`see ≠ 0`) | 51 | `272 cp` (`148`) | `325 cp` (`219`) | `−26` / `−197 cp` | **`0.00061`** | `21 / 32` (66%) |
| **SEE + 1 Exposed Piece** | 22 | `261 cp` (`161`) | `310 cp` (`330`) | **`+44`** / `−132 cp` | `0.00168` | `9 / 15` (60%) |

*Additional SEE finding (`N = 51`):* SEE moved closer to Stockfish in **65%** (`33/51`) of positions, farther in **35%** (`18/51`), and overshot STM-optimistic by `> 100 cp` in **33%** (`17/51`) of positions.

### Probe B — Quiet Material Buckets & Disagreement Bar False-Alarm Rate (`N = 276` independent positions, `147` quiet)

| Quiet Material Bucket | N | Med `\|mat\|` | Med `\|1-Ply\|` | Med `\|SF\|` | Med `\|1P\| / \|SF\|` *(sign-agree, `\|SF\| ≥ 40`)* | Med `\|Δ\|` |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: |
| Equal material (`\|mat\| < 50`) | 92 | `0` | `54` | `56` | `0.79` `(n=41)` | `46 cp` |
| ~1–2 Pawns (`50 ≤ \|mat\| < 250`) | 40 | `101` | `108` | `117` | `0.60` `(n=23)` | `84 cp` |
| ~Minor / Exchange (`250 ≤ \|mat\| < 500`) | 10 | `307` | `327` | `316` | **`0.99`** `(n=8)` | `106 cp` |
| Rook+ (`\|mat\| ≥ 500`) | 5 | `626` | `797` | `733` | **`0.95`** `(n=5)` | `230 cp` |

**Quiet Equal Noise Floor (`\|SF\| ≤ 50 cp`, `N = 57` quiet positions):**
- `\|1-Ply − SF\|` distribution: **`p50 = 32 cp`**, **`p75 = 57 cp`**, **`p90 = 96 cp`**.
- **Current false-alarm bug in `web/src/hud-engine/evalAdapters.ts`:** `DISAGREEMENT_CALLOUT_MIN_CP = 25` fires a "Horizon Divergence" badge on **`63%` (`36/57`) of completely quiet, dead-equal positions**. Raising the deadband to `~75–100 cp` (or `~6–8%` expected score) cuts quiet false alarms from **63% down to ~11%**.

---

## 4. Three Mathematical Traps to Avoid

### Trap 1: Confusing "Predictive Win Probability of 1-Ply" with "Common Valuation Ruler" (Attenuation Bias)

In Probe A, regressing `total_1ply_cp` against `E(Stockfish)` across **all** positions collapses the logistic slope `k_1P` to `0.00178` (and `0.00061` on tactical positions) due to **regression dilution**: because 1-ply is blind to 2+ ply tactics, an optimizer minimizing outcome error hedges toward 50% even when 1-ply says `+4.00`.

Plugging that attenuated `k_1P = 0.00178` into the Disagreement Eval Bar causes a **dead-quiet, obvious piece-up position** (`1-Ply = +400`, `SF = +400`) to plot `1-Ply` at `67%` and `SF` at `81%` — manufacturing a fake horizon disagreement on a completely quiet position.

**The Ruler Principle:** The Disagreement Eval Bar measures the **Horizon Gap** (*"what does multi-ply search see that 0/1-ply cannot?"*). `1-Ply` must therefore be calibrated to match the deep engine **on quiet, settled positions** (where 0/1-ply *is* the truth), **not** flattened to hedge against tactical blindness. When both evaluators see the same quiet reality, their ticks overlap (`Δ ≈ 0`); when deep search finds a hidden tactic, sacrifice, or fortress, the gap lights up cleanly.

### Trap 2: Using Raw Engine Self-Play WDL Directly as Eval-Bar Height

Engine self-play WDL (`UCI_ShowWDL`) models 3600-Elo supercomputers at LTC: `+1.50` is `96.2%` and `+2.00` is `99.7%`. It is valuable as:
1. A native **W / D / L readout** in the UCI engine inspector (`W 50% · D 50% · L 0%`), and
2. An **engine-agnostic calibration signal** (removing arbitrary cp scaling between Stockfish, Caissa, Komodo, etc. in the unsaturated `|W − L| < 0.95` band).

It is poor as raw vertical bar height for humans because everything above `±2.0` slams flat against the top/bottom edge.

### Trap 3: Comparing One Engine's Self-Play Scale Against Another's Human Scale

Both ticks (`UCI` and `1-Ply`) on the Disagreement Eval Bar must share the **same reference strength curve** (e.g., human-legible Lichess expected score `E_display`), after each engine's raw units have first been normalized into one common canonical scale.

---

## 5. Recommended Two-Stage Normalization Architecture

Separate **Stage 1 (Engine Ruler Normalization)** from **Stage 2 (Human-Legible Display Curve)**:

```mermaid
flowchart LR
    UCI["UCI Engine Output\n(scoreCp, scoreMate, optional wdl)"]
    TEL["1-Ply Telemetry\n(total_1ply_cp — untouched in WASM)"]

    NORM_UCI["Stage 1a: Normalize UCI\nIf unsaturated wdl: invert SF WDL model -> cp_canon\nElse: engine scale factor * scoreCp"]
    NORM_1P["Stage 1b: Normalize 1-Ply\nQuiet-position scale factor * total_1ply_cp\n(no attenuation bias)"]

    DISP["Stage 2: Shared Display Curve\nHuman-legible E_display(cp_canon) in [0, 1]\n(Lichess-style logistic, readable from 0 to +/-6)"]

    BAR["Disagreement Eval Bar & Phase 2 PV-Sweep\nTicks at E_uci & E_1ply · Gap = E_uci - E_1ply\nDeadband >= ~6-8% (eliminates 63% quiet false alarms)"]

    UCI --> NORM_UCI --> DISP
    TEL --> NORM_1P --> DISP
    DISP --> BAR
```

### Concrete Implementation Sketch

1. **Wire `UCI_ShowWDL` in `web/src/engines/uciWorkerClient.ts` & `EngineControllers.tsx`:**
   - `parseUciInfoLine` already parses `wdl` and `advertisedOptions` already records UCI options.
   - Send `setoption name UCI_ShowWDL value true` on init when `uci_showwdl` is advertised, and flip `(W, D, L)` to White's perspective (`[L, D, W]` when Black is to move) in `UciEvalSnapshot`.
2. **Stage 1a — Canonicalize any UCI engine into `cp_canon` (anchored to SF16+ `100 cp = 50% self-play win`):**
   - **When `wdl` is present and unsaturated** (`W` and `L` both `< 985` per-mille, `W + L > 5`): invert the standard Stockfish WDL model to recover `cp_canon` directly from `(W, D, L)`. Observing unsaturated `(scoreCp, wdl)` pairs during search also yields that engine's live ratio `r = cp_canon / scoreCp` so saturated `wdl` (`1000 0 0` above `±2.5`) falls back seamlessly to `r × scoreCp`.
   - **When `wdl` is absent** (`Arasan v26+` or custom engines without `UCI_ShowWDL`): multiply `scoreCp` by a small known-engine scale profile keyed by UCI `id name` (calibrated offline on quiet positions against Stockfish/WDL; default `1.0`).
3. **Stage 1b — Canonicalize `total_1ply_cp` on quiet positions:**
   - Keep `total_1ply_cp` 100% untouched in `telemetry/` so itemized receipts never break.
   - Calibrate `1-Ply → cp_canon` strictly on **quiet, settled positions** against pure Stockfish 16+ (WDL-normalized) and `Caissa 2.0` / `Arasan v26+` (not just Lichess's mixed-version eval dataset).
4. **Stage 2 — Shared Human-Legible Axis + Deadband in `web/src/hud-engine/evalAdapters.ts`:**
   - Pass both `cp_canon_uci` and `cp_canon_1ply` through the same display curve `E_display(cp_canon)`.
   - Drive the `Disagreement Eval Bar` ticks, hatched span, and `Δ` divergence from `ΔE = E_uci − E_1ply` (percentage points, e.g., `Δ+14%`), with a quiet-noise deadband of **`|ΔE| ≥ 6–8%`** (matching the ~`75–100 cp` `p90` static noise floor).
   - Keep each engine's native readout (`+1.4`, `1P +0.3`, optional `W/D/L`) in end-labels/tooltips so users never see fabricated centipawns that contradict the piece receipt panels.

---

## 6. Open Design Decisions Before Implementing

1. **Eval bar vertical axis:** Keep a human-legible Lichess-style logistic curve fed by WDL-normalized `cp_canon` *(recommended)*, or also offer an optional toggle to raw engine self-play WDL?
2. **`Δ` callout unit:** Show expected-score percentage points (`Δ+14%`) on the bar badge while keeping native engine scores in end-labels/tooltips *(recommended)*, or show canonical pawns (`Δ+1.4`)?
3. **1-ply fork-rule double-tempo quirk (`telemetry_extensions.cpp`):** When STM has both `max_see_cp > 0` and `1` exposed piece, `tactical_see_adjustment_cp` currently assumes STM can both win the capture and save its threatened piece (`+44 cp` STM bias on that subset). Decide whether to tighten that rule in `telemetry/` or leave it as part of the 1-ply horizon gap.
4. **Pure-reference offline fit:** Before locking Stage 1b's constant, run a dedicated offline calibration against pure Stockfish 16+ (WDL-normalized) and `Caissa 2.0` rather than Lichess's mixed-version eval dataset.
