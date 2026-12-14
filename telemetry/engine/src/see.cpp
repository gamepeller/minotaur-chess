// PROVENANCE: CUSTOM_1PLY_TELEMETRY
// Pin-aware swap-off Static Exchange Evaluation (SEE) for searchless 1-ply HUD.

#include "see.h"
#include "board_geom.h"

#include <algorithm>

namespace telemetry {

namespace {

inline int see_val(const std::array<int, 6>& piece_values_cp, int ptype_idx) noexcept {
    if (ptype_idx < 0) return 0;
    if (ptype_idx == 5) return 20000;
    return piece_values_cp[ptype_idx];
}

} // namespace

int compute_see_move(
    const chess::Board& board,
    chess::Color mover,
    int from_sq,
    int to_sq,
    int moved_pt,
    int captured_pt,
    int promo_pt,
    bool is_ep,
    const std::array<int, 6>& piece_values_cp,
    const std::array<chess::Bitboard, 2>& abs_pins
) noexcept {
    using chess::Bitboard;
    using chess::Color;
    using chess::PieceType;
    using chess::Square;

    if (moved_pt < 0) return 0;

    int gain[32];
    int d = 0;

    int init_gain = (captured_pt >= 0) ? see_val(piece_values_cp, captured_pt) : 0;
    int active_pt = moved_pt;
    if (promo_pt >= 0) {
        init_gain += see_val(piece_values_cp, promo_pt) - see_val(piece_values_cp, 0);
        active_pt = promo_pt;
    }
    gain[0] = init_gain;

    Bitboard occ = board.occ();
    occ.clear(from_sq);
    if (is_ep) {
        const int ep_cap_sq = (mover == Color::WHITE) ? (to_sq - 8) : (to_sq + 8);
        occ.clear(ep_cap_sq);
    }
    // Remove any captured piece sitting on `to_sq` from `occ` before scanning attackers
    occ.clear(to_sq);

    const Bitboard diag_sl  = board.pieces(PieceType::BISHOP) | board.pieces(PieceType::QUEEN);
    const Bitboard ortho_sl = board.pieces(PieceType::ROOK)   | board.pieces(PieceType::QUEEN);

    Bitboard attackers = geom::all_attackers_to(board, to_sq, occ);
    // King cannot initiate a capture onto a square defended by the opponent
    // (even by a pinned enemy piece, which still delivers check).
    if (moved_pt == 5 && (attackers & board.us(~mover) & occ)) {
        return 0;
    }
    int att_val = see_val(piece_values_cp, active_pt);
    Color side = ~mover;

    const Square ksq_arr[2] = {board.kingSq(Color::WHITE), board.kingSq(Color::BLACK)};

    while (d < 31) {
        const int sidx = geom::color_idx(side);
        Bitboard side_att = attackers & board.us(side) & occ;

        // Exclude pieces absolutely pinned to their king unless moving along the pin line
        Bitboard pinned = side_att & abs_pins[sidx];
        while (pinned) {
            const int psq = pinned.pop();
            if (!geom::are_collinear(ksq_arr[sidx].index(), psq, to_sq)) {
                side_att.clear(psq);
            }
        }

        if (!side_att) break;

        int chosen_pt = -1;
        const int chosen_sq = geom::least_valuable_attacker_sq(board, side_att, side, chosen_pt);
        if (chosen_sq < 0) break;

        // King cannot recapture if opponent still attacks `to_sq`
        if (chosen_pt == 5) {
            if (attackers & board.us(~side) & occ) {
                break;
            }
        }

        ++d;
        gain[d] = att_val - gain[d - 1];
        att_val = see_val(piece_values_cp, chosen_pt);

        occ.clear(chosen_sq);
        attackers.clear(chosen_sq);
        // Refresh newly revealed sliding X-ray attackers
        attackers |= (chess::attacks::bishop(Square(to_sq), occ) & diag_sl) |
                     (chess::attacks::rook(Square(to_sq), occ)   & ortho_sl);
        attackers &= occ;

        side = ~side;
    }

    while (d > 0) {
        gain[d - 1] = -std::max(-gain[d - 1], gain[d]);
        --d;
    }
    return gain[0];
}

} // namespace telemetry
