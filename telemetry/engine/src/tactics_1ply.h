// PROVENANCE: CUSTOM_1PLY_TELEMETRY
// Searchless 1-ply perceptual & tactical facts built for the HUD and Tier 1-2 detectors:
// direct/X-ray square maps, human-facing square flags, abs/rel pins (all pieces incl. pawns),
// sole/overloaded defenders, hanging/loose status, exposure/best-capture SEE, safe/legal
// move counts, king shelter pips, flight squares, enemy safe checks & mate-in-1, and moves[].
// Zero Arasan HCE weights or scoring formulas live here.

#ifndef CHESS_TELEMETRY_TACTICS_1PLY_H
#define CHESS_TELEMETRY_TACTICS_1PLY_H

#include "telemetry_core.h"

#include "chess.hpp"

#include <array>
#include <cstdint>

namespace telemetry {

struct TacticsContext {
    std::array<chess::Movelist, 2> legal_moves;
    std::array<chess::Bitboard, 2> pawn_att = {0ULL, 0ULL};
    std::array<chess::Bitboard, 2> abs_pins = {0ULL, 0ULL};
    std::array<int, 2> ksq = {0, 0};
    std::array<chess::Bitboard, 2> kzone = {0ULL, 0ULL};
    std::array<chess::Bitboard, 2> knear = {0ULL, 0ULL};
    std::array<int, 64> sq_to_piece_idx;

    TacticsContext() {
        sq_to_piece_idx.fill(-1);
    }
};

// Populate all custom 1-ply tactical/geometric fields of `report` (position status,
// squares[64] maps & flags, pieces[] tactical fields, sides[] factual metadata,
// enemy safe checks / mate-in-1, and optional moves[] ledger).
TacticsContext populate_tactics_1ply(
    const chess::Board& board,
    const std::array<int, 6>& see_piece_values_cp,
    bool include_moves,
    AnalysisReport& report
);

} // namespace telemetry

#endif // CHESS_TELEMETRY_TACTICS_1PLY_H
