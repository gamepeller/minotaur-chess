// PROVENANCE: CUSTOM_1PLY_TELEMETRY
// Intentional searchless 1-ply extensions that bridge the gap between static HCE
// and deep alpha-beta / quiescence search:
//   - Nonlinear king-danger pile-up attribution (solo base_cp + shared multiplier)
//   - Fork-rule tactical SEE summary adjustment (max_see_cp - second_max_threat_cp)
//   - Stronger-side-aware multiplicative endgame_draw_scale + endgame_draw_reason

#ifndef CHESS_TELEMETRY_EXTENSIONS_H
#define CHESS_TELEMETRY_EXTENSIONS_H

#include "hce_arasan.h"
#include "telemetry_core.h"

#include "chess.hpp"

#include <string>

namespace telemetry {

struct TacticalSeeAdjustment {
    int max_see_cp = 0;
    int second_max_threat_cp = 0;
    int tactical_see_adjustment_cp = 0;
};

struct DrawScaleResult {
    double      scale = 1.0;
    const char* reason = nullptr; // null when scale == 1.0
};

// Populate sides[def].king_attack_units, king_danger_cp, king_danger_attackers,
// king_danger_base_sum_cp, and king_danger_multiplier from Arasan's raw king-danger output.
// Never mutates Arasan's total_danger_cp and emits no display-only piece terms.
void populate_king_danger_decomp(const HceEvalOutput& hce_out, AnalysisReport& report);

// Compute searchless 1-ply fork-rule SEE adjustment for side to move.
TacticalSeeAdjustment compute_tactical_see_adjustment(
    const AnalysisReport& report,
    int stm_idx
) noexcept;

// Compute stronger-side-aware multiplicative endgame draw scale in [0.0, 1.0]
// with a machine-readable reason string (or nullptr when scale == 1.0).
DrawScaleResult compute_endgame_draw_scale(
    const chess::Board& board,
    const std::string& status,
    int raw_total_cp
) noexcept;

// Populate deterministic 0-ply endgame geometry: passed-pawn promotion clocks,
// Rule of the Square, pawn-endgame key squares, and king opposition.
// Must run after evaluate_arasan_hce populates sides[c].passed_pawns.
void populate_endgame_geometry(
    const chess::Board& board,
    int stm_idx,
    AnalysisReport& report
);

} // namespace telemetry

#endif // CHESS_TELEMETRY_EXTENSIONS_H
