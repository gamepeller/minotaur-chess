// PROVENANCE: CUSTOM_1PLY_TELEMETRY
// Candidate-move 1-ply tactical diff and drag-preview entry point (`preview_move`).

#include "preview_diff.h"
#include "board_geom.h"
#include "see.h"

#include <array>
#include <string>
#include <string_view>

namespace telemetry {

using namespace telemetry::geom;
using chess::Bitboard;
using chess::Board;
using chess::Color;
using chess::Move;
using chess::Movelist;
using chess::Piece;
using chess::PieceType;
using chess::Square;

Bitboard compute_hanging_bb(const Board& board, Color c) noexcept {
    Bitboard occ_nonking = board.us(c) & ~board.pieces(PieceType::KING, c);
    Bitboard hanging = 0ULL;
    while (occ_nonking) {
        const int sq = occ_nonking.pop();
        const Square s(sq);
        if (chess::attacks::attackers(board, ~c, s) && !chess::attacks::attackers(board, c, s)) {
            hanging.set(sq);
        }
    }
    return hanging;
}

void compute_move_tactical_diff(
    const Board& before,
    const Board& after,
    const Move& mv,
    Color mover,
    std::vector<SquarePair>& out_broken_defenses,
    std::vector<SquarePair>& out_new_attacks,
    std::vector<SquarePair>& out_new_defenses,
    std::vector<UncoveredLine>& out_uncovered_lines,
    std::vector<int8_t>& out_newly_hanging
) {
    out_broken_defenses.clear();
    out_new_attacks.clear();
    out_new_defenses.clear();
    out_uncovered_lines.clear();
    out_newly_hanging.clear();

    const int from_sq = mv.from().index();
    const int to_sq = effective_dest_sq(mv, mover);
    const Color opp = ~mover;

    const Piece moved_before = before.at(Square(from_sq));
    const Piece moved_after  = after.at(Square(to_sq));

    const Bitboard att_before = piece_attacks(moved_before.type(), mover, from_sq, before.occ());
    const Bitboard att_after  = piece_attacks(moved_after.type(), mover, to_sq, after.occ());

    // 1. Broken defenses: friendly non-king pieces defended by moved piece before (excluding self/castling rook)
    //    that are no longer defended by it after moving, OR friendly sliders blocked by landing on `to_sq`.
    Bitboard own_nonking_after = after.us(mover) & ~after.pieces(PieceType::KING, mover);
    Bitboard prev_defended = att_before & before.us(mover) & ~before.pieces(PieceType::KING, mover);
    prev_defended.clear(from_sq);
    if (mv.typeOf() == Move::CASTLING) {
        prev_defended.clear(mv.to().index());
    }
    Bitboard lost_def = prev_defended & own_nonking_after & ~att_after;
    while (lost_def) {
        const int target_sq = lost_def.pop();
        if (after.isAttacked(Square(target_sq), opp)) {
            out_broken_defenses.push_back(SquarePair{static_cast<int8_t>(from_sq), static_cast<int8_t>(target_sq)});
        }
    }

    // Also check friendly sliders whose defense of an attacked own piece was intercepted by the moved piece on `to_sq`
    Bitboard own_sliders = after.pieces(PieceType::BISHOP, mover) |
                           after.pieces(PieceType::ROOK, mover) |
                           after.pieces(PieceType::QUEEN, mover);
    own_sliders.clear(to_sq);
    Bitboard sliders_scan = own_sliders;
    while (sliders_scan) {
        const int ssq = sliders_scan.pop();
        const Piece sp = before.at(Square(ssq));
        if (sp == Piece::NONE || sp.color() != mover) continue;
        const Bitboard s_before = piece_attacks(sp.type(), mover, ssq, before.occ());
        const Bitboard s_after  = piece_attacks(sp.type(), mover, ssq, after.occ());
        Bitboard blocked = (s_before & ~s_after) & own_nonking_after;
        blocked.clear(to_sq);
        while (blocked) {
            const int tsq = blocked.pop();
            if (after.isAttacked(Square(tsq), opp)) {
                out_broken_defenses.push_back(SquarePair{static_cast<int8_t>(ssq), static_cast<int8_t>(tsq)});
            }
        }

        // Uncovered lines: enemy pieces NOT attacked by this slider before, NOW attacked after
        Bitboard revealed = (s_after & ~s_before) & after.us(opp);
        while (revealed) {
            const int tsq = revealed.pop();
            // Confirm `from_sq` lay on the ray between `ssq` and `tsq`
            if (squares_between(ssq, tsq).check(from_sq)) {
                out_uncovered_lines.push_back(UncoveredLine{
                    static_cast<int8_t>(ssq),
                    static_cast<int8_t>(tsq),
                    static_cast<int8_t>(from_sq)
                });
            }
        }
    }

    // 2. New attacks on enemy pieces from landing square (excluding targets already attacked from `from_sq`)
    Bitboard newly_hit_opp = att_after & after.us(opp) & ~att_before;
    while (newly_hit_opp) {
        const int tsq = newly_hit_opp.pop();
        out_new_attacks.push_back(SquarePair{static_cast<int8_t>(to_sq), static_cast<int8_t>(tsq)});
    }

    // 3. New defenses of friendly pieces from landing square
    Bitboard newly_def_own = att_after & own_nonking_after & ~att_before;
    newly_def_own.clear(to_sq);
    while (newly_def_own) {
        const int tsq = newly_def_own.pop();
        out_new_defenses.push_back(SquarePair{static_cast<int8_t>(to_sq), static_cast<int8_t>(tsq)});
    }

    // 4. Newly hanging friendly pieces
    const Bitboard hang_before = compute_hanging_bb(before, mover);
    const Bitboard hang_after  = compute_hanging_bb(after, mover);
    Bitboard newly_hang = hang_after & ~hang_before;
    if (hang_after.check(to_sq)) {
        newly_hang.set(to_sq);
    }
    bb_to_sq_vec(newly_hang, out_newly_hanging);
}

PreviewReport preview_move(std::string_view fen, std::string_view uci) {
    PreviewReport out;
    Board board;
    if (!parse_and_validate_fen(fen, board, out.error_message)) {
        out.ok = false;
        out.error_code = "invalid_fen";
        return out;
    }
    if (!is_valid_uci_syntax(uci)) {
        out.ok = false;
        out.error_code = "invalid_uci";
        out.error_message = "Malformed UCI move string (expected e2e4 or e7e8q)";
        return out;
    }

    out.fen_before = board.getFen();
    out.uci = std::string(uci);

    const Color stm = board.sideToMove();
    const int stm_idx = color_idx(stm);

    Movelist legal_moves;
    chess::movegen::legalmoves(legal_moves, board);

    Move matched = Move::NO_MOVE;
    for (const Move& mv : legal_moves) {
        if (chess::uci::moveToUci(mv) == uci) {
            matched = mv;
            break;
        }
    }

    if (matched == Move::NO_MOVE) {
        out.legal = false;
        out.has_fen_after = false;
        return out;
    }

    out.legal = true;
    const int from_sq = matched.from().index();
    const int to_sq = effective_dest_sq(matched, stm);

    const AnalysisReport before_rep = analyze_position(out.fen_before, 0);

    Board after = board;
    after.makeMove(matched);
    out.fen_after = after.getFen();
    out.has_fen_after = true;

    const AnalysisReport after_rep = analyze_position(out.fen_after, 0);

    // Destination SEE
    const int phase24 = compute_phase24(board);
    const std::array<int, 6> see_values = compute_see_piece_values_cp(phase24);
    const std::array<Bitboard, 2> abs_pins = {
        abs_pinned_mask(board, Color::WHITE),
        abs_pinned_mask(board, Color::BLACK)
    };
    const bool is_ep = (matched.typeOf() == Move::ENPASSANT);
    int cap_pt = -1;
    if (is_ep) {
        cap_pt = 0;
    } else if (matched.typeOf() != Move::CASTLING) {
        const Piece cap = board.at(Square(to_sq));
        if (cap != Piece::NONE) cap_pt = pt_idx(cap.type());
    }
    const int moved_pt = pt_idx(board.at(Square(from_sq)).type());
    const int promo_pt = (matched.typeOf() == Move::PROMOTION) ? pt_idx(matched.promotionType()) : -1;

    out.dest_see_cp = (matched.typeOf() == Move::CASTLING)
        ? 0
        : compute_see_move(board, stm, from_sq, to_sq, moved_pt, cap_pt, promo_pt, is_ep, see_values, abs_pins);

    // Destination combat tally after move
    const SquareReport& dest_sr = after_rep.squares[to_sq];
    out.dest_attackers = (stm_idx == 0) ? dest_sr.attackers_b : dest_sr.attackers_w;
    out.dest_defenders = (stm_idx == 0) ? dest_sr.attackers_w : dest_sr.attackers_b;

    compute_move_tactical_diff(
        board, after, matched, stm,
        out.broken_defenses,
        out.new_attacks,
        out.new_defenses,
        out.uncovered_lines,
        out.newly_hanging
    );

    // Safe mobility before -> after for moved piece & side
    for (const PieceReport& pr : before_rep.pieces) {
        if (pr.sq == from_sq) {
            out.piece_mob_before = pr.safe_move_count;
            break;
        }
    }
    for (const PieceReport& pr : after_rep.pieces) {
        if (pr.sq == to_sq) {
            out.piece_mob_after = pr.safe_move_count;
            break;
        }
    }
    out.side_mob_before = before_rep.sides[stm_idx].safe_mobility_total;
    out.side_mob_after  = after_rep.sides[stm_idx].safe_mobility_total;

    // White-relative summary delta
    out.delta_total_1ply_cp = after_rep.summary.total_1ply_cp - before_rep.summary.total_1ply_cp;
    out.delta_positional_total_cp = after_rep.summary.positional_total_cp - before_rep.summary.positional_total_cp;
    out.delta_tactical_see_adjustment_cp =
        after_rep.summary.tactical_see_adjustment_cp - before_rep.summary.tactical_see_adjustment_cp;

    return out;
}

} // namespace telemetry
