// PROVENANCE: CUSTOM_1PLY_TELEMETRY
// Pin-aware swap-off Static Exchange Evaluation (SEE) built specifically for
// searchless 1-ply HUD truth (NOT Arasan's src/see.cpp, which skips pin checks
// and uses fixed move-ordering SEE_PIECE_VALUES).

#ifndef CHESS_TELEMETRY_SEE_H
#define CHESS_TELEMETRY_SEE_H

#include "chess.hpp"

#include <array>

namespace telemetry {

// Exact swap-off SEE for a candidate move (quiet, capture, promotion, or EP)
// from `mover`'s perspective. Returns signed centipawns (+ wins, - loses).
// `piece_values_cp` supplies centipawn values for {P, N, B, R, Q, K} (index 5
// is mapped internally to 20000 for king recapture ordering).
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
) noexcept;

} // namespace telemetry

#endif // CHESS_TELEMETRY_SEE_H
