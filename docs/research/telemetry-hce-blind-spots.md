# Searchless Chess Evaluation and Perceptual Telemetry: Architectural Synthesis of Evaluation Blind Spots, Optimization Frameworks, and 1-Ply Geometric Heuristics

> **Status: Promoted Reference Catalog (Category A + Color Complex Shipped in `v0.4.0`).**
> This research document catalogs 0/1-ply HCE & SEE blind spots under a strict Category A/B/C scope framework. In [ADR-0005](../adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md), all seven **Category A** items (masked slider batteries, skewers, passed-pawn promotion clocks / Rule of the Square / key squares, candidate passed pawns, plus Ariadne classification for zero-flight king alarms, mutual tactical tension, and trapped rim knights) and **Category B #4** (Color Complex & Good/Bad Bishop alignment) were promoted into `telemetry/` `v0.4.0`, `@minotaur-chess/ariadne`, and `web/src/hud-engine/`'s opt-in shader techniques. Remaining Category B items (zugzwang, fortresses) stay back-pocket in [docs/backlog.md](../backlog.md), Category B #3 (Texel re-tuning) is superseded by the post-1.0 statistical scoring layer, and Category C items remain strictly excluded from `telemetry/` (multi-ply synthesis belongs in `ariadne/`).
>
> *Note on Section 5–6:* The legacy 4-bucket visual summary (`Padlocks`/`Swords`/`Shields`/`Tile Wash`) in Section 5 reflects an earlier HUD draft later generalized into Ariadne's `ChessFact` roles ([ADR-0003](../adr/0003-agnostic-hud-and-ariadne-aggregation.md)) and `@minotaur-chess/hud`'s fixed-function shader pipeline ([ADR-0005](../adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)). The C++20 snippets in Section 6 are illustrative sketches; production implementations live in `telemetry/engine/src/{tactics_1ply,telemetry_extensions}.cpp`.

---

## 1. Introduction and Theoretical Foundation: The Searchless Evaluation Paradox

For over half a century, competitive computer chess architecture has been governed by a strict division of labor between tree search and static leaf evaluation. As formulated in foundational game-playing research from Stuart Russell and Peter Norvig at UC Berkeley and Fritz Reul at Tilburg University, a classical evaluation function does not attempt to evaluate dynamic volatility because minimax search, iterative deepening, alpha-beta pruning, and quiescence search resolve all tactical exchanges, forcing sequences, and transient threats before the evaluation function is ever queried. The static evaluation function is designed to answer a single question: assuming all immediate capture sequences have played out and the board is quiet, what is the positional value of this position?

When this classical evaluation architecture is repurposed into a zero-search (0-ply) or single-ply (1-ply) perceptual telemetry core, this division of labor breaks down. A perceptual board interface aims to eliminate the spatial bookkeeping burden ("board vision tax") that caps early-to-mid-level players: counting attackers and defenders, tracking long-range slider rays across sixty-four squares, spotting absolute and relative pins, and noticing undefended pieces. To make these invisible spatial realities legible without overwhelming cognitive bandwidth, modern tactics game conventions—seen in titles like *Into the Breach*, *Fire Emblem*, *XCOM*, and *Civilization*—surface static, 1-ply board facts and exchange forecasts directly on the board.

In Minotaur Chess, `telemetry/` is bounded by a strict architectural razor: **searchless 0/1-ply facts only**. Under this constraint, `telemetry/` emits 100% human-derivable, static spatial facts and 1-ply combat forecasts. Any mechanism that calculates multi-ply lookaheads, ranks candidate moves by engine quality, or explains multi-move combinations belongs outside `telemetry/` (in external UCI engines and `@minotaur-chess/ariadne`). A diligent user reading the 1-ply HUD ("Chinese Room" baseline) should achieve near-perfect accuracy on basic spatial awareness and piece safety while leaving two-move combinations, quiet setups, sacrifices, and deep plans strictly outside the searchless core.

Operating classical Hand-Crafted Evaluation (HCE) algorithms such as Arasan under zero-search conditions exposes systemic evaluation blind spots. Because classical HCE parameters assume that search will handle tempo, zugzwang, deflection, and promotion races, evaluating a position at 0-ply or 1-ply introduces structural distortions. Understanding these blind spots, exploring mathematical optimization frameworks for searchless evaluators, and identifying non-prescriptive geometric heuristics provides the foundation for finalizing `minotaur_telemetry.wasm`.

---

## 2. Taxonomy of Search-Assumed Blind Spots in 0-Ply and 1-Ply HCE

In an alpha-beta search tree, hundreds of tactical and dynamic phenomena are never explicitly coded into the evaluation function because the tree unrolls them naturally. When search is removed, an evaluation function acts as an isolated oracle. The resulting blind spots can be categorized into six core structural failures:

### Dynamic Tempo and Mutual Tactical Tension
In sharp, highly volatile middlegame positions where both sides have created major threats, the evaluation of the position depends entirely on whose turn it is to move. If White threatens an immediate checkmate on h7 while Black threatens a rook capture on e1, alpha-beta search assigns a massive winning advantage to whoever holds the initiative. By contrast, classical static evaluation functions evaluate the board from a stationary perspective, applying either a minor tempo bonus of ten to twenty centipawns or no tempo weight at all. When both sides have simultaneous, unresolved tactical strikes, linear HCE terms sum the threats together, cancelling them out and reporting an approximately equal evaluation. The engine is blind to the dynamic reality that possessing the initiative in an open tactical duel is frequently worth several hundred centipawns.

### The Obligation to Move and Monotonic Mobility
Classical evaluation functions score piece mobility monotonically: having legal destination squares yields zero or positive centipawns. In minimax search, the compulsion to move is handled by game rules where every legal branch leads to a deteriorating score. In pure static evaluation, the engine cannot recognize reciprocal or unilateral zugzwang. In endgame positions where a king or pawn is forced to yield ground upon moving, static HCE rewards the side to move for possessing legal squares, completely missing that every available move destroys the defensive barrier.

### Independent Passed Pawn Valuation vs. Dynamic Promotion Clocks
In classical HCE, passed pawns are evaluated through independent additive terms based on their rank, file, connectedness, and proximity to friendly or opposing kings. In a deep search, a pawn race is resolved in a fraction of a millisecond: the search determines which pawn queens first, whether the promotion delivers check, and whether the promoted queen controls the opposing queening square. In a searchless regime, if White holds an unblocked passed pawn on the seventh rank and Black holds an unblocked passer on the fourth rank, static evaluation scores both pawns positively, awarding each side bonuses without computing the relative promotion clock delta:

$$\Delta_{\text{clock}} = \text{Plies to White Promotion} - \text{Plies to Black Promotion}$$

Consequently, static evaluation cannot differentiate between an unstoppable, game-winning passer and an opponent's passer that arrives three tempi too late.

### Cross-Square Tactical Volatility and Deflection
Static Exchange Evaluation (SEE) resolves capture sequences occurring on a single target square. However, human chess tactics routinely operate across multiple coordinated squares. In a two-ply deflection sequence, capturing a piece on square A draws a critical defender away from square B, leaving square B hanging on the subsequent ply. Because single-square SEE assumes that all defenders remain committed to their assigned posts, it treats deflected pieces as fully qualified defenders right up until the moment they are pulled away.

### Latent Slider Pressure and Battery Tension
A long-range slider aligned behind a friendly piece targeting an enemy piece constitutes a latent discovered attack. In tree search, moving the obstructing piece instantly exposes the attack, allowing alpha-beta pruning to find the tactic. At 0-ply at rest, static evaluation functions generally evaluate only direct sightlines. While drag-preview systems can calculate uncovered lines dynamically when a piece is picked up, the board at rest displays no ambient tension indicating that a friendly piece is obstructing a powerful line of fire.

### Fortress Stagnation vs. Material Superiority
When an engine possesses an extra rook or minor piece but the position is locked behind an impenetrable pawn barrier, deep search eventually detects the inability to make progress through repetition detection or fifty-move counters. Static evaluation functions sum piece values and open-space masks linearly, reporting an overwhelming advantage of five hundred to eight hundred centipawns for the side with material superiority, unaware that no physical entry point exists.

---

## 3. Static Exchange Evaluation (SEE): Algorithmic Mechanics, Mathematical Formulations, and Failure Modes

Static Exchange Evaluation is the primary mathematical tool employed by chess engines to evaluate tactical exchanges without initiating a full game-tree search. Formalized by Steve Maughan and thoroughly analyzed by Fritz Reul, SEE calculates the net material outcome of a sequence of captures on a single target square.

### Swap-Off Mechanics and Least Valuable Attacker Ordering
SEE models a capture sequence as a deterministic, zero-sum exchange where both players execute captures on a designated square using their Least Valuable Attacker (LVA). The sequence begins with a move onto target square $S$, capturing whatever piece resides there. Once that move is made, the defending side must determine whether recapturing yields a net material gain. If recapturing results in a net positive or equal material balance, the defender captures with their lowest-valued available piece, continuing the swap-off until one side exhausts their attackers or decides to stand pat.

Let $V(p)$ denote the material value of piece type $p$, where conventional centipawn assignments are:

$$V(\text{Pawn}) = 100, \quad V(\text{Knight}) = 325, \quad V(\text{Bishop}) = 325, \quad V(\text{Rook}) = 500, \quad V(\text{Queen}) = 975, \quad V(\text{King}) = 20000$$

The swap-off sequence generates a list of gains $G = [g_0, g_1, g_2, \dots, g_n]$, where $g_0$ is the value of the initial target piece on square $S$, and each subsequent gain $g_{i}$ represents the value of the piece captured by move $i$ minus the value of the capturing piece. The exchange is evaluated backwards via negamax folding from the terminal capture $n$ back to the initial move:

$$\text{SEE}_n = g_n$$

$$\text{SEE}_i = \max(0, g_i - \text{SEE}_{i+1})$$

The choice to stand pat—represented by the zero bound in the maximization step—reflects that a rational player will decline to recapture if continuing the exchange loses material.

### Pruning Conditions in Iterative SEE
In his doctoral dissertation at Tilburg University, Fritz Reul established that Static Exchange Evaluation can be optimized by replacing recursive move generation with an iterative alpha-beta window $[\alpha, \beta]$. Rather than constructing an exhaustive array of all attackers and sorting them backwards, iterative SEE applies forward pruning conditions that terminate computation the moment the qualitative or quantitative outcome is determined.

The three primary pruning conditions formulated by Reul are:

```text
                              Iterative SEE Evaluation
                                         │
        ┌────────────────────────────────┼────────────────────────────────┐
        ▼                                ▼                                ▼
  King-Alpha Pruning             Quantitative Alpha               Qualitative Beta
       (Kα)                            (QNα)                            (QLβ)
Illegal King capture onto       Material deficit exceeds        Exchange is guaranteed
a defended square returns       remaining opponent capture      winning (lower bound > 0),
immediate failure (α = -∞).     capacity, pruning exchange.     allowing early termination.
```

1. **King-Alpha Pruning ($K_\alpha$):** If the capturing piece is a King and the target square remains defended by any opposing piece (including direct or X-ray attackers), the King cannot legally capture. The routine immediately returns $-\infty$ without further calculation.
2. **Quantitative Alpha-Pruning ($QN_\alpha$):** If the current accumulated score plus the maximum possible material value that can be captured in future iterations cannot exceed the search threshold $\alpha$, the swap-off is guaranteed to fail low, permitting immediate termination.
3. **Qualitative Beta-Pruning ($QL_\beta$):** When an engine only requires a qualitative assessment (whether an exchange is non-negative, SEE ≥ 0), computation terminates as soon as the upper bound $\beta$ drops below zero or the lower bound $\alpha$ exceeds zero. Reul demonstrated that qualitative beta-pruning reduces the average iterations required to evaluate complex exchanges by approximately 15% to 19%.

### Inherent Deficiencies of Single-Square SEE
Despite its precision on a designated square, SEE exhibits critical failure modes that stem directly from its localized, single-square scope:
* **Soft Pins on Queens and Rooks:** Classical SEE algorithms detect absolute pins to the King by verifying whether removing an attacking piece exposes the King to check. However, as noted by H.G. Muller in his architectural analysis of Micro-Max, SEE routinely ignores soft pins where an attacker or defender is aligned in front of a friendly Queen or Rook. A Knight that appears to defend a square may be paralyzed because stepping away drops a Queen, yet SEE treats it as a fully mobile defender.
* **Overloaded Defenders:** When a single piece is assigned to defend two distinct squares simultaneously, independent SEE evaluations on each square treat that piece as available for both exchanges. If White captures on square A, the defender recaptures; if White simultaneously captures on square B, the same defender is assumed to recapture there as well. Single-square SEE has no shared state to penalize overloaded commitments.
* **Cross-Square Counter-Attacks and Zwischenzugs:** SEE evaluates an exchange under the rigid assumption that both players must respond exclusively on square $S$. It cannot perceive that instead of recapturing, a player can insert a devastating in-between check on the opposite side of the board or execute a counter-threat against an undefended major piece.

---

## 4. Optimization Frameworks for Searchless and Shallow Evaluation Engines

Tuning an evaluation function that operates without tree search requires fundamentally different mathematical techniques than tuning an evaluation function embedded in a standard alpha-beta engine. Over the past decade, computer chess research has developed rigorous methodologies for optimizing static evaluation parameters.

### Linear Evaluation Deconstruction
Classical Hand-Crafted Evaluation functions represent the positional score of a board configuration as the inner product of a sparse feature vector $\mathbf{f}(pos)$ and a dense weight vector $\mathbf{w}$:

$$\text{Eval}(pos) = \sum_{i=1}^{M} f_i(pos) \cdot w_i = \mathbf{f}(pos) \cdot \mathbf{w}$$

The feature vector $\mathbf{f}(pos)$ encodes the presence and count of specific board attributes, including piece-square table positions, safe mobility counts, pawn structure patterns (isolated, doubled, backward, passed), outposts, and king-shelter configurations. Game phase tapering is integrated by maintaining separate middlegame ($\mathbf{w}_{\text{mg}}$) and endgame ($\mathbf{w}_{\text{eg}}$) weights, blended dynamically based on the remaining non-pawn material:

$$\text{Eval}(pos) = \frac{\text{Phase}_{\text{mg}} \cdot (\mathbf{f} \cdot \mathbf{w}_{\text{mg}}) + \text{Phase}_{\text{eg}} \cdot (\mathbf{f} \cdot \mathbf{w}_{\text{eg}})}{\text{Phase}_{\text{total}}}$$

### The Texel Tuning Method and Logistic Regression
Formulated by Peter Österlund in the Texel engine and expanded by Andrew Grant in Ethereal, automated parameter tuning frames evaluation optimization as a non-linear least squares regression problem against actual game outcomes.

A game outcome $R \in \{1.0, 0.5, 0.0\}$ (win, draw, loss) is compared against the engine's static evaluation through a logistic sigmoid mapping function that transforms centipawns into win probability:

$$P(\text{Win} \mid \text{Eval}) = \sigma\left(\frac{\text{Eval}}{K}\right) = \frac{1}{1 + 10^{-\text{Eval} / K}}$$

The scaling constant $K$ calibrates the sensitivity of the sigmoid. In standard tuning benchmarks, $K$ is set between 1.13 and 1.25 per 400 centipawns, matching the empirical Elo win-probability curve. The objective function minimizes Mean Squared Error (MSE) across a corpus of $N$ positions:

$$\mathcal{L}(\mathbf{w}) = \frac{1}{N} \sum_{j=1}^{N} \left( R_j - \sigma\left(\frac{\mathbf{f}(pos_j) \cdot \mathbf{w}}{K}\right) \right)^2$$

### Quiet Leaf Dataset Sampling
The central hazard of tuning a searchless evaluation function is training on positions contaminated by unresolved tactical exchanges. If an optimizer attempts to tune static weights against a position where a Queen is mid-capture, the optimizer will distort positional parameters (such as bishop mobility or pawn structure) to compensate for the transient material deficit.

To eliminate this noise, modern tuning pipelines adopt the Quiet Leaf Principle established by Andrew Grant and James Swafford. Positions are harvested by executing high-depth alpha-beta searches on self-play games and extracting the terminal position of the Principal Variation (PV). By definition, the leaf node of a deep PV is quiescent—all tactical strikes have resolved, checks have been parried, and trades have settled. Using datasets such as the Zurichess 725k quiet position corpus enables direct optimization of static weights without requiring an auxiliary quiescence search during training.

### Analytical Gradient Descent vs. SPSA
Early engine tuning relied on local coordinate search or Simultaneous Perturbation Stochastic Approximation (SPSA), where parameters were perturbed randomly by small deltas to estimate numerical gradients. However, because the linear evaluation function is differentiable with respect to its weights, Andrew Grant demonstrated that the exact analytical gradient can be computed in closed form:

$$\frac{\partial \mathcal{L}}{\partial w_i} = -\frac{2}{N \ln(10) \cdot K} \sum_{j=1}^{N} (R_j - P_j) \cdot P_j \cdot (1 - P_j) \cdot f_i(pos_j)$$

Evaluating this gradient across sparse bitboards allows Mini-Batch Stochastic Gradient Descent (SGD) or Adam optimizers to update hundreds of positional parameters in parallel, converging in minutes rather than weeks.

### Empirical Scaling Limits of Pure Searchless Evaluation
In a comprehensive 2024 study conducted by Google DeepMind titled *Grandmaster-Level Chess Without Search*, researchers trained a 270-million parameter transformer solely to predict Stockfish state-action values from board configurations without any search tree. While the neural model achieved a blitz rating of 2895 Elo against human players on Lichess, it suffered an immediate deficit of approximately 600 Elo when matched against search-backed engines. DeepMind's error analysis revealed that searchless evaluation functions, regardless of parameter scale, remain susceptible to tactical blindness, threefold repetition traps, and quiet intermezzos. This empirical finding reinforces the architectural thesis that `telemetry/` should focus on perceptual clarity and fundamental spatial truth while `ariadne/` bridges the search gap by sweeping telemetry across external engine PVs.

---

## 5. The Three-Category Architectural Scope Framework for `telemetry/`

To prevent feature creep and preserve the strict boundary between `telemetry/` and `ariadne/`, all prospective heuristics, evaluation blind-spot fixes, and tactical metrics are evaluated under a three-tier classification framework:

| Category | Definition | Architectural Boundary |
| :--- | :--- | :--- |
| **Category A** | **Direct Telemetry & HUD Benefit** | 0-ply or 1-ply descriptive spatial/geometric facts that directly reduce the board vision tax without prescribing player action. *(Queued for Phase 3 in `telemetry/`.)* |
| **Category B** | **High Complexity / High Risk** | Valid descriptive concepts that describe board reality but carry high false-positive rates, excessive runtime overhead, or provenance/clutter friction. *(Back-pocket in `docs/backlog.md`.)* |
| **Category C** | **Strictly Out of Scope for `telemetry/`** | Multi-ply lookaheads, candidate-move rankings, or prescriptive advice. *(Multi-ply PV synthesis belongs in `ariadne/`, never in `telemetry/`.)* |

The C++ WebAssembly engine (`telemetry/engine/`) emits unbundled, objective geometric facts and 39 pure semantic HCE terms, while the modular frontend library (`hud/`) owns all visual buckets, quantization, layers, and presets:
* **Padlocks:** Restriction, paralysis, absolute/relative pins, overloaded duties, trapped pieces, and zero safe mobility.
* **Swords:** Direct threats, negative SEE exposure, pawn push attacks, and king-ring pressure.
* **Shields:** Pawn chain support, defended outposts, positive SEE holds, and king shelter pips.
* **Tile Wash:** Low-contrast ambient real estate tints, SDF territory control, open files, space masks, outposts, and holes.

```text
┌────────────────────────────────────────────────────────────────────────┐
│                   telemetry/engine/ (C++20 → WASM)                     │
│  - Raw Bitboard Geometry (Ray attacks, pins, king zones)               │
│  - 39 Pure Arasan v22.3.0 HCE Terms (Normalized centipawns)            │
│  - Custom 1-Ply Extensions (Pin-aware SEE, broken tethers, diffs)      │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │ Pure Deterministic JSON
                                    ▼
┌────────────────────────────────────────────────────────────────────────┐
│              ariadne/ (Synthesis)  &  hud/ (Presentation)              │
│  - ariadne/: PV-Sweep curves, multi-ply motifs, openings, LLM reports  │
│  - hud/: Quantization, visual buckets, layers, presets, 4-layer UX     │
└────────────────────────────────────────────────────────────────────────┘
```

### Detailed Categorization of Evaluated Heuristics

#### Category A: High-Value 0/1-Ply Extensions (Shipped in `v0.4.0` + `ariadne/`)

*(All seven items below landed in `telemetry/` `v0.4.0` and `@minotaur-chess/ariadne` per [ADR-0005](../adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md); structural pawn levers & pawn-chain keystones remain optional Phase 3 refinements.)*

##### 1. Relative Passed Pawn Promotion Clocks
* **The Blind Spot:** Static evaluation rewards passed pawns with independent bonuses, blind to which side promotes first in racing positions.
* **Descriptive Fact:** A static bitboard calculation comparing the distance to promotion adjusted by whether the path is unobstructed and whether the promotion square is covered:

$$\Delta_{\text{promo}} = (\text{Ranks to Queen})_{\text{White}} - (\text{Ranks to Queen})_{\text{Black}}$$

* **HUD Representation:** Displayed on hover over passed pawns (e.g., "2 plies to Q") and along the promotion runway.

##### 2. Masked Slider Battery Warnings ("Loaded Guns")
* **The Blind Spot:** Batteries (e.g., Bishop aligned behind Knight against the enemy Queen) are only detected during drag preview. At rest, no tension is indicated.
* **Descriptive Fact:** Identifying friendly pieces that occupy a ray between a friendly slider and an enemy piece of higher value or the enemy King.
* **HUD Representation:** Ambient Swords token on the masked enemy target and a subtle dashed sightline on hover.

##### 3. Zero-Flight King Alarms
* **The Blind Spot:** Kings with zero legal escape squares are tracked internally, but unless an immediate checkmate exists, no ambient alert is surfaced.
* **Descriptive Fact:** Static spatial condition where all squares adjacent to the King are blocked or attacked.
* **HUD Representation:** Ambient Padlock on the King square warning of back-rank or corner paralysis.

##### 4. Mutual Tactical Tension Index
* **The Blind Spot:** Simultaneous hanging pieces on both sides cancel out in static centipawn sums, masking high volatility.
* **Descriptive Fact:** Detecting that both White and Black possess pieces with severe negative exposure (SEE < -200 cp).
* **HUD Representation:** Alert badge on the Combat Tally header indicating active open tension where having the move grants immediate tactical initiative.

##### 5. Trapped Rim Knights (Domination)
* **The Blind Spot:** Arasan penalizes trapped bishops and rooks, but knights trapped on edge files (e.g., a8, h8, a1, h1) with zero safe mobility squares escape severe static penalties.
* **Descriptive Fact:** Knight located on an edge file with `safe_mobility == 0`.
* **HUD Representation:** Ambient Padlock indicating piece paralysis.

##### 6. Candidate Passed Pawns and Structural Levers
* **The Blind Spot:** In engines like RubiChess and MadChess, pawns that are not yet passed but can force a passed pawn via push levers (such as a 2-on-1 wing majority) receive no early visual recognition.
* **Descriptive Fact:** A pawn with no opposing pawns on its file and a numerical pawn majority on adjacent files.
* **HUD Representation:** Ambient Tile Wash highlighting potential breakthrough files.

##### 7. Skewers and Reverse-Ray Geometry
* **The Blind Spot:** Pins are tracked where a lower-value piece shields a higher-value piece, but skewers (higher-value piece in front of a lower-value piece) are not visually differentiated.
* **Descriptive Fact:** Ray alignment where an enemy major piece is directly attacked, and vacating the square exposes an undefended piece behind it.
* **HUD Representation:** Ambient Swords indicator highlighting the skewer ray.

---

#### Category B: High Complexity / High Risk (Back-Pocket)

##### 1. Static Endgame Zugzwang Detection
* **The Problem:** In king-and-pawn endgames, every legal move can lead to decisive disadvantage. Detecting this statically without null-move search is notoriously error-prone and generates false alarms if quiet waiting moves exist. *(Better proven in `ariadne/` using engine evals.)*
* **Implementation Barrier:** High false-positive rate. Requires strict endgame restriction (≤ 6 pieces, locked pawn structures, no Queens) where 100% of legal moves break an existing defense tether or produce negative destination SEE.

##### 2. Geometric Fortress and Blockade Recognition
* **The Problem:** Static HCE evaluates a material advantage positively even when completely locked behind an impenetrable pawn chain.
* **Implementation Barrier:** Requires complex topological graph analysis of pawn barriers, king entry squares, and sacrifice break patterns. A faulty static detector risks declaring a position a draw when a concrete piece sacrifice breaks the blockade.

##### 3. Texel Re-Tuning of 1-Ply HCE Weights *(Superseded)*
* **The Problem:** Upstream Arasan v22.3.0 parameters were tuned for deep search rather than 0-ply leaf stability.
* **Implementation Barrier:** `telemetry/engine/` maintains a clean, isolated port of upstream Arasan parameters to ensure strict provenance. Running offline gradient descent over quiet leaf corpora alters the parameter baseline, severing upstream verification parity.
* **Current Direction:** Bypassed as an unnecessary intermediate step — see [docs/backlog.md](../backlog.md). Classical Arasan HCE remains verbatim as a bootstrapper and deterministic labeler, while the post-1.0 endgame moves directly to a pluggable statistical / ML concept-bottleneck scoring layer deriving unified centipawn weights across all verified telemetry terms.

##### 4. Color Complex Dominance Networks *(Promoted in `v0.4.0` + `ariadne/`)*
* **The Problem:** When one side loses a bishop and fixes pawns on the opposite color, the vacant color complex becomes permanently weak.
* **Resolution ([ADR-0005](../adr/0005-telemetry-v04-fixed-function-hud-and-native-board.md)):** Objective raw per-complex geometry (`sides.{w,b}.color_complex.{light,dark}`) and per-bishop alignment (`pieces[].bishop_context`) now live in `telemetry/` `v0.4.0`, semantic 5-tier bishop quality and 4-diagonal weak-square connected components live in `ariadne/src/colorComplex.ts`, and visual overlays (`complex.colorComplex`, `complex.bishops`) ship as opt-in shader techniques/presets so quiet resting presets remain uncluttered.

---

#### Category C: Strictly Out of Scope for `telemetry/` (Search / Multi-Ply / Advice)

##### 1. Quiescence Search and Multi-Ply Extensions
* **Why Excluded:** Running a two-to-four ply capture/check search breaks the searchless 0/1-ply invariant. Two-move combinations (sacrifices, deflections, quiet setups) should remain invisible to `telemetry/` so `Deep Eval - 1-Ply HCE` in `ariadne/` cleanly measures the hidden multi-ply idea.

##### 2. Multi-Square Tactical Deflection Chains
* **Why Excluded:** Tracking whether capturing piece A pulls defender B away from square C requires multi-ply move sequences — owned by `ariadne/` via PV telemetry sweeps, not single-FEN `telemetry/`.

##### 3. Candidate Move Rankings and Best-Move Recommendations
* **Why Excluded:** Ranking legal moves by engine quality is the job of external UCI engines (`Arasan` / custom UCI), never the 0/1-ply telemetry core.

##### 4. Prescriptive Move-Plausibility Filters
* **Why Excluded:** Systems like Zugwise apply heuristic quality filters to judge what a player ought to play. `telemetry/` remains strictly descriptive and preserves player agency.

---

## 6. Illustrative Implementation Blueprints (Category A Sketches)

The following C++20 sketches illustrate how Category A descriptive facts fit into `telemetry/engine/src/` without introducing search or violating layer boundaries:

### Blueprint 1: Relative Passed Pawn Promotion Clock

```cpp
// Illustrative geometric 0-ply sketch of passed pawn race tempo delta
struct PawnRaceClock {
    int white_min_plies = 99;
    int black_min_plies = 99;
    int tempo_delta = 0; // Positive favors White, negative favors Black
};

inline PawnRaceClock compute_pawn_race_clocks(const chess::Board& board) noexcept {
    PawnRaceClock clock;
    const chess::Bitboard w_passers = board.pieces(chess::PieceType::PAWN, chess::Color::WHITE);
    const chess::Bitboard b_passers = board.pieces(chess::PieceType::PAWN, chess::Color::BLACK);

    // Evaluate White passers (filter to actual passed pawns in production)
    chess::Bitboard wp = w_passers;
    while (wp) {
        int sq = wp.pop();
        int r = sq / 8;
        int plies = (7 - r);
        if (board.occ().check(sq + 8)) plies += 1;
        if (plies < clock.white_min_plies) clock.white_min_plies = plies;
    }

    // Evaluate Black passers (filter to actual passed pawns in production)
    chess::Bitboard bp = b_passers;
    while (bp) {
        int sq = bp.pop();
        int r = sq / 8;
        int plies = r;
        if (board.occ().check(sq - 8)) plies += 1;
        if (plies < clock.black_min_plies) clock.black_min_plies = plies;
    }

    // Side to move receives a one-ply tempo advantage (wire properly in production)
    int stm_offset = (board.sideToMove() == chess::Color::WHITE) ? 0 : 0;
    (void)stm_offset;
    clock.tempo_delta = clock.black_min_plies - clock.white_min_plies;
    return clock;
}
```

### Blueprint 2: Masked Slider Battery ("Loaded Gun") Detection

```cpp
// Static detection of friendly pieces masking long-range slider attacks
struct MaskedBatteryRay {
    uint8_t slider_sq;
    uint8_t masking_sq;
    uint8_t target_sq;
    bool targets_king;
};

inline std::vector<MaskedBatteryRay> detect_masked_batteries(
    const chess::Board& board,
    chess::Color mover
) noexcept {
    std::vector<MaskedBatteryRay> rays;
    const chess::Color opp = ~mover;
    const chess::Bitboard opp_valuable = board.pieces(chess::PieceType::QUEEN, opp) |
                                         board.pieces(chess::PieceType::ROOK, opp)  |
                                         board.pieces(chess::PieceType::KING, opp);

    const chess::Bitboard friendly_sliders = board.pieces(chess::PieceType::BISHOP, mover) |
                                             board.pieces(chess::PieceType::ROOK, mover)   |
                                             board.pieces(chess::PieceType::QUEEN, mover);

    chess::Bitboard sliders = friendly_sliders;
    while (sliders) {
        int s_sq = sliders.pop();
        chess::Piece p = board.at(chess::Square(s_sq));

        // Compute pseudo-attacks assuming the board is completely empty
        chess::Bitboard empty_ray = chess::attacks::sliding(chess::Square(s_sq), 0ULL, p.type());
        chess::Bitboard potential_targets = empty_ray & opp_valuable;

        while (potential_targets) {
            int t_sq = potential_targets.pop();
            chess::Bitboard between = chess::attacks::between(chess::Square(s_sq), chess::Square(t_sq));
            // A masked battery exists if exactly one friendly piece obstructs the line
            if (between.count() == 1 && (between & board.us(mover))) {
                int mask_sq = between.pop();
                bool is_k = (board.at(chess::Square(t_sq)).type() == chess::PieceType::KING);
                rays.push_back({static_cast<uint8_t>(s_sq), static_cast<uint8_t>(mask_sq), static_cast<uint8_t>(t_sq), is_k});
            }
        }
    }
    return rays;
}
```

---

## 7. Consolidated Deduplicated Source Catalog and Bibliography

The following curated repository comprises the twenty-four unique academic papers, technical engine monographs, and formal documentation sources synthesized across all research cycles:

| # | Source Title | Author / Organization | Year | Primary Technical Contribution |
|---|---|---|---|---|
| 1 | [Static Exchange Evaluation in Chess](https://www.chessprogramming.net/static-exchange-evaluation-in-chess/) | Steve Maughan (Maverick) | 2013 | Classical swap-off algorithm, LVA move ordering, stand-pat logic, threshold pruning. |
| 2 | [Quiescence Search & Static Exchange Evaluation in Micro-Max](https://home.hccnet.nl/h.g.muller/mvv.html) | H.G. Muller (Micro-Max / WinBoard) | 2007 | SEE failure modes: soft pins on Queens/Rooks, overloaded defenders, cross-square threats. |
| 3 | [Chess Engine, Pt. 5: Quiescence Search, Endgames, Repetition Avoidance & SEE](https://www.dogeystamp.com/chess5/) | DogeyStamp | 2024 | Practical analysis of the horizon effect, stand-pat limits, and capture quiescence boundaries. |
| 4 | [New Architectures in Computer Chess: Recursive vs Iterative SEE, Pins & X-Rays](https://repository.tilburguniversity.edu/bitstreams/89fdf221-3a4e-4c3d-9d18-baecc1e799ff/download) | Fritz Reul (Tilburg University Dissertation) | 2009 | Iterative vs. recursive SEE, qualitative beta-pruning, quantitative alpha-pruning formulations. |
| 5 | [Adversarial Search: Quiescence Search and the Horizon Effect](https://aima.cs.berkeley.edu/4th-ed/pdfs/newchap06.pdf) | Stuart Russell & Peter Norvig (UC Berkeley) | 2020 | Theoretical foundations of adversarial search, non-quiescent state volatility, singular extensions. |
| 6 | [Giraffe: Using Deep Reinforcement Learning to Play Chess](https://arxiv.org/pdf/1509.01549) | Matthew Lai (Imperial College London / arXiv) | 2015 | Evaluating dynamic tempo and tension without deep search, TDLeaf(lambda), selective search. |
| 7 | [Zugwise: Domain-Aware Game Reconstruction for Digitizing Handwritten Chess Scoresheets](https://arxiv.org/html/2611.14544) | Gerhard Trippen (Univ. of Toronto / arXiv) | 2026 | Repurposing SEE and quiescence as static absurdity detectors; design rule excluding quality signals. |
| 8 | [Non-Quiet Positions After Quiescence & Tactical Horizon Blind Spots](https://talkchess.com/viewtopic.php?t=76266) | Simon Reed, abulmo2 et al. (TalkChess) | 2021 | Practical engine discussions on quiet moves escaping capture-only searches; horizon traps. |
| 9 | [Weaknesses In Stockfish 17.1: Blind Spots, Fortresses & Composed Problems](https://lichess.org/forum/general-chess-discussion/weaknesses-in-the-current-stockfish-171) | Lichess Community Contributors | 2024 | Evaluation failures in locked-pawn fortresses, anti-positional moves, and long-range trades. |
| 10 | [Learn Chess Endgames: Rule of the Square & Passed Pawn Race Calculations](https://chessrankings.com/blog/learn-chess-endgames-with-ai/) | ChessRankings Technical Staff | 2026 | Geometric endgame heuristics bypassing multi-ply calculation: Rule of the Square, key squares. |
| 11 | [Evaluation & Tuning in Chess Engines](https://talkchess.com/viewtopic.php?t=74877) | Andrew Grant (Ethereal / TalkChess) | 2020 | Closed-form analytical gradients for linear terms, quiet PV leaf dataset sampling, phase tapering. |
| 12 | [Automated Parameter Tuning in chess4j](https://jamesswafford.dev/automated-parameter-tuning-in-chess4j/) | James Swafford (chess4j / Prophet) | 2022 | Texel tuning implementation via mini-batch SGD, sigmoid scaling constant K, Zurichess corpus. |
| 13 | [Grandmaster-Level Chess Without Search](https://arxiv.org/html/2402.04494v1) | Anian Ruoss, Grégoire Delétang et al. (DeepMind) | 2024 | Pure searchless transformer evaluation at scale; ~600 Elo deficit against search-backed engines. |
| 14 | [The Texel Evaluation Function Optimization Algorithm](https://github.com/peterosterlund2/texel) | Peter Österlund (Texel) | 2014 | Foundational MSE minimization method over game outcomes using logistic sigmoid mapping. |
| 15 | [A Hybrid of SPSA and Local Optimization](https://talkchess.com/viewtopic.php?t=77420) | Niels Abildskov, Amanj Sherwany, Jim Dart | 2021 | Vectorizing HCE evaluation terms into sparse dot products for million-position/sec SGD. |
| 16 | [Automatic Tuning of a Chess Evaluation Function](https://www.chessprogramming.net/automatic-tuning-of-a-chess-evaluation-function/) | Steve Maughan (Maverick) | 2013 | Population-Based Incremental Learning (PBIL) and genetic algorithms for PSTs and king tropism. |
| 17 | [DeepChess: End-to-End Deep Neural Network for Automatic Learning in Chess](https://arxiv.org/abs/1711.09667) | O.E. David, N.S. Netanyahu, L. Wolf | 2016 | Pairwise position comparison learning without human heuristics or minimax tree search. |
| 18 | [Euwe Chess Engine: King Tropism, Virtual King Mobility & HCE Features](https://github.com/JoostHouben/Euwe-chess-engine) | Joost Houben (Euwe) | 2024 | King tropism tables, inner/outer king rings, virtual queen mobility, bad bishops, square rule. |
| 19 | [Passed Pawn – MadChess](https://www.madchess.net/tag/passed-pawn/) | Erik Madsen (MadChess 3.0) | 2024 | Static bitboards for unstoppable passed pawns, free passers, and king-escorted passers. |
| 20 | [GC Chess Engine: Positional Heuristics, Bad Bishops & King Safety](https://github.com/DhaniAAA/GC-Chess_Engine) | DhaniAAA (GC-Chess) | 2024 | Knight tropism, king rings, bad bishops, connected rooks, weighted attack tables. |
| 21 | [Playing Chess with Limited Look Ahead](https://arxiv.org/html/2007.02130v1) | Arman Maesumi (UT Austin / arXiv) | 2020 | Static evaluation encoding lookahead semantics; artificial dataset expansion via perturbation. |
| 22 | [ShashGuru: Bridging Chess Engines and LLMs for Human-Interpretable Analysis](https://amslaurea.unibo.it/id/eprint/35457/1/ShashGuru%20Bridging%20Chess%20Engines%20and%20Large%20Language%20Models%20for%20Human-Interpretable%20Analysis.pdf) | Master's Thesis, University of Bologna | 2024 | Translating static engine features (trapped pieces, king safety) into human pedagogical explanations. |
| 23 | [RubiChess: Candidate Passed Pawns, Levers & HCE Evaluation](https://github.com/Matthies/RubiChess) | Andreas Matthies (RubiChess) | 2024 | Static candidate passed pawns, pawn phalanxes, levers, and hanging piece tables. |
| 24 | [Chess Evaluation Metrics Explained: Color Weakness and Pawn Formations](https://www.scribd.com/document/273804209/Ocena-pozicije) | Computer Chess Literature (Ocena Pozicije) | 2015 | Color complex hole networks, bad bishop pawn fixations, and king shelter geometry. |
