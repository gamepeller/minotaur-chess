// PROVENANCE: ARASAN_V22_3_PORT
// Faithful port of Arasan v22.3.0 classical HCE (Scoring::evalu8, positionalScore,
// threatScore, calcPawnData, pawnScore, calcCover, calcStorm, calcKingEndgamePosition,
// scoreEndgame, adjustMaterialScore) over Disservin's chess.hpp.
//
// Strict boundary (ADR-0005 D1):
//   - Zero SEE, zero 1-ply HUD tactics, zero drag-preview diff, zero UI buckets.
//   - Only Arasan v22.3.0 weights and scoring rules live here.

#ifndef CHESS_TELEMETRY_HCE_ARASAN_H
#define CHESS_TELEMETRY_HCE_ARASAN_H

#include "telemetry_core.h"

#include "chess.hpp"

#include <array>
#include <cstdint>
#include <vector>

namespace telemetry {

struct RawKingAttacker {
    int8_t sq = -1;
    int    units = 0;
    int    near_hits = 0;
};

struct HceSideKingDangerInput {
    bool active = false;          // true when mat_level[atk] > MIDGAME_THRESHOLD (12)
    int  mat_scale = 0;           // MATERIAL_SCALE[mat_level[atk]] in 0..128
    int  ring_sz = 1;             // popcount(knear[def]), >= 1
    int  total_units = 0;         // clamped >= 0
    int  total_danger_cp = 0;     // owner-relative <= 0 (Arasan sigmoid blended by mat_scale/128)
    std::vector<RawKingAttacker> attackers;
};

struct HceEvalOutput {
    // Indexed by DEFENDING side [0=White, 1=Black]
    std::array<HceSideKingDangerInput, 2> king_danger;
};

// Evaluate Arasan v22.3.0 KING_ATTACK_SCALE sigmoid for `raw_weight` attack units,
// scaled by `mat_scale` (MATERIAL_SCALE[atk_mat] in 0..128), returning owner-relative <= 0 cp.
int arasan_king_attack_curve_cp(int raw_weight, int mat_scale) noexcept;

// Compute solo attacker units for a single piece (used by D9 pile-up attribution).
int arasan_solo_attacker_units(int piece_units, int near_hits, int ring_sz) noexcept;

// Populate all Arasan v22.3.0 base_material_cp, piece/square/side HCE terms,
// pawn-structure lists on sides[], and raw king-danger outputs on `report`.
HceEvalOutput evaluate_arasan_hce(
    const chess::Board& board,
    const std::array<int, 64>& sq_to_piece_idx,
    AnalysisReport& report
);

} // namespace telemetry

#endif // CHESS_TELEMETRY_HCE_ARASAN_H
