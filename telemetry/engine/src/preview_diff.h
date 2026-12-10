// PROVENANCE: CUSTOM_1PLY_TELEMETRY
// Candidate-move 1-ply tactical diff ("Into the Breach" drag preview):
// broken defense tethers, new attacks/defenses, uncovered slider rays,
// newly hanging pieces, safe mobility delta, and 1-ply summary delta.

#ifndef CHESS_TELEMETRY_PREVIEW_DIFF_H
#define CHESS_TELEMETRY_PREVIEW_DIFF_H

#include "telemetry_core.h"

#include "chess.hpp"

#include <cstdint>
#include <vector>

namespace telemetry {

// Non-king pieces of color `c` attacked by `~c` and undefended by `c`.
chess::Bitboard compute_hanging_bb(const chess::Board& board, chess::Color c) noexcept;

// Compute broken defenses, new attacks/defenses, uncovered slider rays, and
// newly hanging pieces for a single legal move `mv` from `before` -> `after`.
void compute_move_tactical_diff(
    const chess::Board& before,
    const chess::Board& after,
    const chess::Move& mv,
    chess::Color mover,
    std::vector<SquarePair>& out_broken_defenses,
    std::vector<SquarePair>& out_new_attacks,
    std::vector<SquarePair>& out_new_defenses,
    std::vector<UncoveredLine>& out_uncovered_lines,
    std::vector<int8_t>& out_newly_hanging
);

} // namespace telemetry

#endif // CHESS_TELEMETRY_PREVIEW_DIFF_H
