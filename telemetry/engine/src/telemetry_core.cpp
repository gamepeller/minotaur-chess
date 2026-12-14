// PROVENANCE: ORCHESTRATOR
// Thin orchestration layer joining:
//   1. tactics_1ply.cpp         (CUSTOM_1PLY_TELEMETRY: board facts, tactical flags, move ledger)
//   2. hce_arasan.cpp           (ARASAN_V22_3_PORT:     faithful Arasan v22.3.0 classical HCE)
//   3. telemetry_extensions.cpp (CUSTOM_1PLY_TELEMETRY: king-danger pile-up, fork-rule SEE, draw scale)
// Zero chess scoring constants or UI concepts live in this file.

#include "telemetry_core.h"
#include "telemetry_api.h"
#include "board_geom.h"
#include "hce_arasan.h"
#include "tactics_1ply.h"
#include "telemetry_extensions.h"

#include "chess.hpp"

#include <cmath>
#include <cstdint>
#include <string_view>

namespace telemetry {

AnalysisReport analyze_position(std::string_view fen, uint32_t flags) {
    AnalysisReport report;
    chess::Board board;
    if (!geom::parse_and_validate_fen(fen, board, report.error_message)) {
        report.ok = false;
        report.error_code = "invalid_fen";
        return report;
    }

    const int stm_idx = geom::color_idx(board.sideToMove());
    const int phase24 = geom::compute_phase24(board);
    const std::array<int, 6> see_values_cp = compute_see_piece_values_cp(phase24);
    const bool include_moves = (flags & TELEMETRY_FLAG_INCLUDE_MOVES) != 0;

    // 1. Custom 1-ply board facts, square maps/flags, piece tactics, enemy checks & move ledger
    const TacticsContext ctx = populate_tactics_1ply(board, see_values_cp, include_moves, report);

    // 2. Faithful Arasan v22.3.0 HCE (material, piece/square/side terms, raw king danger)
    const HceEvalOutput hce_out = evaluate_arasan_hce(board, ctx.sq_to_piece_idx, report);

    // 2b. Deterministic 0-ply endgame geometry (depends on sides[c].passed_pawns from step 2)
    populate_endgame_geometry(board, stm_idx, report);

    // 3. Custom nonlinear king-danger pile-up attribution
    populate_king_danger_decomp(hce_out, report);

    // 4. Sum pure HCE terms into piece TEV and global positional_total_cp (White POV)
    int positional_total_w = 0;
    for (PieceReport& pr : report.pieces) {
        int tev_delta = 0;
        for (const TermEntry& t : pr.terms) {
            if (term_meta(t.id).in_tev) {
                tev_delta += t.cp;
            }
        }
        pr.true_effective_value_cp = pr.base_material_cp + tev_delta;
        positional_total_w += (pr.color == 0) ? tev_delta : -tev_delta;
    }
    for (const SquareReport& sr : report.squares) {
        for (const TermEntry& t : sr.terms) {
            if (term_meta(t.id).in_tev) {
                positional_total_w += (t.side == 0) ? t.cp : -t.cp;
            }
        }
    }
    for (int c = 0; c < 2; ++c) {
        for (const TermEntry& t : report.sides[c].terms) {
            if (term_meta(t.id).in_tev) {
                positional_total_w += (c == 0) ? t.cp : -t.cp;
            }
        }
    }

    // 5. Fork-rule SEE adjustment + stronger-side-aware endgame draw scale
    const TacticalSeeAdjustment tac_adj = compute_tactical_see_adjustment(report, stm_idx);
    const int material_cp    = report.sides[0].material_cp - report.sides[1].material_cp;
    const int king_safety_cp = report.sides[0].king_danger_cp - report.sides[1].king_danger_cp;
    const int raw_total_cp   = material_cp + positional_total_w + king_safety_cp + tac_adj.tactical_see_adjustment_cp;

    const DrawScaleResult draw = compute_endgame_draw_scale(board, report.status, raw_total_cp);

    report.summary.phase_mg_ratio             = geom::round4(static_cast<double>(phase24) / 24.0);
    report.summary.material_cp                = material_cp;
    report.summary.positional_total_cp        = positional_total_w;
    report.summary.king_safety_cp             = king_safety_cp;
    report.summary.max_see_cp                 = tac_adj.max_see_cp;
    report.summary.second_max_threat_cp       = tac_adj.second_max_threat_cp;
    report.summary.tactical_see_adjustment_cp = tac_adj.tactical_see_adjustment_cp;
    report.summary.endgame_draw_scale         = geom::round2(draw.scale);
    report.summary.endgame_draw_reason        = draw.reason;

    if (report.status == "checkmate") {
        report.summary.total_1ply_cp = (stm_idx == 0) ? -10000 : 10000;
    } else {
        report.summary.total_1ply_cp = static_cast<int>(
            std::lround(static_cast<double>(raw_total_cp) * draw.scale)
        );
    }

    return report;
}

} // namespace telemetry
