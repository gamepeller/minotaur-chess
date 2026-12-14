// PROVENANCE: ARASAN_V22_3_PORT
// Faithful port of Arasan Chess Engine v22.3.0 classical HCE over chess.hpp.
// Upstream reference: jdart1/arasan-chess tag v22.3.0 (MIT, commit 2dbc0649dc6d4f726f041b4c359308e76ffa5795)
//   src/scoring.cpp, src/scoring.h, src/params.cpp, src/params.h, src/material.h, src/board.h
//
// Coverage: 107 / 113 upstream tuned parameters wired (0 dead params).
//
// INTENTIONAL OMISSION MANIFEST (6 / 113 tuned params + excluded upstream routines):
//   1. specialCaseEndgame (KBNK, KRK, KQK mop-up; KING_DISTANCE_BASIS, KING_DISTANCE_MULT)
//      -> Tablebase territory (Syzygy).
//   2. tryBitbase (49 KB KPK bitbase)
//      -> Tablebase territory (Syzygy).
//   3. Additive endgame draw hacks: KN_VS_PAWN_ADJUST, KRMINOR_VS_R_NO_PAWNS,
//      KQMINOR_VS_Q_NO_PAWNS, adjustMaterialScoreNoPawns, KNP-vs-K & bishop-endgame halving
//      -> Replaced by stronger-side-aware multiplicative endgame_draw_scale in telemetry_extensions.cpp.
//   4. SIDE_PROTECTED_PAWN (-4 raw ~= -3 cp horizontal rook-protected pawn penalty in endgame)
//      -> Omitted as negligible noise.
//
// UPSTREAM v22.3.0 QUIRKS PRESERVED VERBATIM (weights were Texel-tuned on these exact rules):
//   - PAWN_PUSH_THREAT (scoring.cpp:1303-1329): upstream shifted pawns 1 rank (`shl8`/`shr8`)
//     and then checked `rank_mask[1]`/`rank_mask[6]` (empty after shift), so only single-step
//     pushes generate pawn_push_threat, and `safe & ~opp_pawn_att` tests the target square.
//   - Rook trapped castling check uses per-side `board.castlingRights().has(col)` (fixing the
//     latent upstream `Board::canCastle(ColorType)` parameter bug on board.h:95).

#include "hce_arasan.h"
#include "board_geom.h"

#include "arasan_params.h"

#include <algorithm>
#include <array>
#include <cstdint>
#include <cstdlib>

namespace telemetry {

namespace {

using namespace telemetry::geom;
using chess::Bitboard;
using chess::Board;
using chess::Color;
using chess::Piece;
using chess::PieceType;
using chess::Square;

// Arasan per-side materialLevel (material.cpp:17-18; N=3, B=3, R=5, Q=9, clamped 0..31)
inline int compute_arasan_material_level(const Board& board, int c) noexcept {
    const Color col = idx_to_color(c);
    int lvl = 0;
    lvl += board.pieces(PieceType::KNIGHT, col).count() * arasan_v22_3::MATERIAL_LEVELS[2];
    lvl += board.pieces(PieceType::BISHOP, col).count() * arasan_v22_3::MATERIAL_LEVELS[3];
    lvl += board.pieces(PieceType::ROOK, col).count()   * arasan_v22_3::MATERIAL_LEVELS[4];
    lvl += board.pieces(PieceType::QUEEN, col).count()  * arasan_v22_3::MATERIAL_LEVELS[5];
    return std::min(31, lvl);
}

// Blend raw Arasan MG/EG scores with `mg_scale` in 0..128 (MATERIAL_SCALE[opp_mat])
// BEFORE converting from PAWN_VALUE=128 to centipawns (100=1 pawn) in one rounding step.
// Matches Arasan Scoring::Scores::blend(opp_mat): (mg*scale + eg*(128-scale)) / 128.
inline int blend_arasan_to_cp(int mg_raw, int eg_raw, int mg_scale) noexcept {
    const int64_t num = (static_cast<int64_t>(mg_raw) * mg_scale +
                         static_cast<int64_t>(eg_raw) * (128 - mg_scale)) * 100LL;
    constexpr int64_t den = static_cast<int64_t>(arasan_v22_3::PAWN_VALUE) * 128LL; // 16384
    if (num >= 0) return static_cast<int>((num + den / 2) / den);
    return -static_cast<int>((-num + den / 2) / den);
}

// Split-phase blend for terms whose MG and EG contributions belong to opposite Sides in Arasan
// (specifically PIN_MULTIPLIER_MID on opp_scores.mid vs PIN_MULTIPLIER_END on scores.end).
inline int blend_arasan_split_to_cp(int mg_raw, int mg_scale, int eg_raw, int eg_weight) noexcept {
    const int64_t num = (static_cast<int64_t>(mg_raw) * mg_scale +
                         static_cast<int64_t>(eg_raw) * eg_weight) * 100LL;
    constexpr int64_t den = static_cast<int64_t>(arasan_v22_3::PAWN_VALUE) * 128LL; // 16384
    if (num >= 0) return static_cast<int>((num + den / 2) / den);
    return -static_cast<int>((-num + den / 2) / den);
}

inline void add_piece_term(
    PieceReport& piece,
    TermId id,
    int mg_raw,
    int eg_raw,
    int mg_scale,
    int8_t ref = -1,
    int8_t ref2 = -1
) {
    const int cp = blend_arasan_to_cp(mg_raw, eg_raw, mg_scale);
    if (cp == 0) return;
    piece.terms.push_back(TermEntry{
        id, cp, arasan_v22_3::to_cp(mg_raw), arasan_v22_3::to_cp(eg_raw), ref, ref2, -1
    });
}

inline void add_piece_term_split(
    PieceReport& piece,
    TermId id,
    int mg_raw,
    int mg_scale,
    int eg_raw,
    int eg_weight,
    int8_t ref = -1,
    int8_t ref2 = -1
) {
    const int cp = blend_arasan_split_to_cp(mg_raw, mg_scale, eg_raw, eg_weight);
    if (cp == 0) return;
    piece.terms.push_back(TermEntry{
        id, cp, arasan_v22_3::to_cp(mg_raw), arasan_v22_3::to_cp(eg_raw), ref, ref2, -1
    });
}

inline void add_side_term(
    SideReport& side,
    TermId id,
    int mg_raw,
    int eg_raw,
    int mg_scale
) {
    const int cp = blend_arasan_to_cp(mg_raw, eg_raw, mg_scale);
    if (cp == 0) return;
    side.terms.push_back(TermEntry{
        id, cp, arasan_v22_3::to_cp(mg_raw), arasan_v22_3::to_cp(eg_raw), -1, -1, -1
    });
}

// Arasan calcCover for a single 0-based file `f0` (scoring.cpp:534-596)
int arasan_cover_file(const Board& board, int c, int f0, int king_rel_r1) noexcept {
    int cover = arasan_v22_3::KING_COVER_BASE;
    if (king_rel_r1 > 2) return cover;
    const int ff = arasan_v22_3::fold_file0(f0);
    const Color own_c = idx_to_color(c);
    const Color opp_c = ~own_c;
    const Bitboard fmask = Bitboard(file_mask(f0));
    const Bitboard own_pawns = board.pieces(PieceType::PAWN, own_c) & fmask;
    if (!own_pawns) {
        const Bitboard opp_pawns = board.pieces(PieceType::PAWN, opp_c) & fmask;
        cover += (!opp_pawns) ? arasan_v22_3::KING_COVER[5][ff] : arasan_v22_3::KING_COVER[4][ff];
    } else {
        const int psq = (c == 0) ? own_pawns.lsb() : own_pawns.msb();
        const int pr1 = rel_rank1(psq, c);
        const int rank_dist = std::clamp(pr1 - 2, 0, 3);
        cover += arasan_v22_3::KING_COVER[rank_dist][ff];
    }
    return cover;
}

// Arasan calcCover around square `ksq` (scoring.cpp:602-636)
int arasan_cover_at_sq(const Board& board, int c, int ksq) noexcept {
    int cover = 0;
    const int kf0 = sq_file0(ksq);
    const int kr1 = rel_rank1(ksq, c);
    int f_lo = 0, f_hi = 2;
    if (kf0 >= 5) {
        f_lo = 5; f_hi = 7;
    } else if (kf0 <= 2) {
        f_lo = 0; f_hi = 2;
    } else {
        f_lo = kf0 - 1; f_hi = kf0 + 1;
    }
    for (int f = f_lo; f <= f_hi; ++f) {
        cover += arasan_cover_file(board, c, f, kr1);
    }
    return std::min(0, cover);
}

// Arasan calcCover with castling-rights weighting (scoring.cpp:638-744)
int arasan_calc_cover(const Board& board, int c) noexcept {
    int kp = board.kingSq(idx_to_color(c)).index();
    if (c == 0) {
        if (kp == 7) kp = 6; // H1 -> G1
        if (kp == 0) kp = 1; // A1 -> B1
    } else {
        if (kp == 63) kp = 62; // H8 -> G8
        if (kp == 56) kp = 57; // A8 -> B8
    }
    const int cover = arasan_cover_at_sq(board, c, kp);
    const auto cr = board.castlingRights();
    const Color col = idx_to_color(c);
    const bool ck = cr.has(col, Board::CastlingRights::Side::KING_SIDE);
    const bool cq = cr.has(col, Board::CastlingRights::Side::QUEEN_SIDE);
    const int k_sq = (c == 0) ? 6 : 62; // G1 / G8
    const int q_sq = (c == 0) ? 1 : 57; // B1 / B8
    if (ck && cq) {
        const int kc = arasan_cover_at_sq(board, c, k_sq);
        const int qc = arasan_cover_at_sq(board, c, q_sq);
        return (cover * 2) / 3 + std::min(kc, qc) / 3;
    }
    if (ck) {
        return (cover * 2) / 3 + arasan_cover_at_sq(board, c, k_sq) / 3;
    }
    if (cq) {
        return (cover * 2) / 3 + arasan_cover_at_sq(board, c, q_sq) / 3;
    }
    return cover;
}

// Arasan calcStorm + pawn_attacks for defending side `c` (scoring.cpp:746-797)
void arasan_calc_storm(
    const Board& board,
    int c,
    Bitboard opp_pawn_attacks,
    int& out_storm,
    int& out_pawn_attacks
) noexcept {
    const Color opp_c = idx_to_color(1 - c);
    const int ksq = board.kingSq(idx_to_color(c)).index();
    const int kr1 = rel_rank1(ksq, c);
    int kf0 = sq_file0(ksq);
    if (kf0 == 0) kf0 = 1;
    if (kf0 == 7) kf0 = 6;

    // Zone 0: rank kr1+1 on files kf0-1..kf0+1 (kingPawnProximity[side][0][ksq])
    Bitboard z0 = 0ULL;
    if (kr1 + 1 <= 8) {
        for (int f = kf0 - 1; f <= kf0 + 1; ++f) {
            z0.set(make_sq(f, kr1 + 1, c));
        }
    }
    out_pawn_attacks = arasan_v22_3::PAWN_ATTACK_FACTOR * (opp_pawn_attacks & z0).count();
    out_storm = 0;

    const Bitboard opp_pawns = board.pieces(PieceType::PAWN, opp_c);
    const Bitboard own_pawns = board.pieces(PieceType::PAWN, idx_to_color(c));

    for (int f = std::max(0, kf0 - 1); f <= std::min(7, kf0 + 1); ++f) {
        const int base_sq = make_sq(f, kr1, c);
        Bitboard ahead_opp = opp_pawns & Bitboard(file_ahead_mask(base_sq, c));
        if (ahead_opp) {
            const int opp_sq = (c == 0) ? ahead_opp.lsb() : ahead_opp.msb();
            const int opp_dist = rel_rank1(opp_sq, c) - kr1;
            if (opp_dist >= 0 && opp_dist < 5) {
                const int ff = arasan_v22_3::fold_file0(f);
                const int block_sq = (c == 0) ? (opp_sq - 8) : (opp_sq + 8);
                const int blocked = (block_sq >= 0 && block_sq < 64 && own_pawns.check(block_sq)) ? 1 : 0;
                out_storm += arasan_v22_3::PAWN_STORM[blocked][ff][opp_dist];
            }
        }
    }
}

// Arasan BISHOP_TRAP_PATTERN[side][4] (scoring.cpp:250-300, 875-883)
struct BishopTrapMasks {
    uint64_t bishop_mask;
    uint64_t pawn_mask;
};

inline constexpr BishopTrapMasks kBishopTrapPatterns[2][4] = {
    { // White
        {(1ULL << 48) | (1ULL << 57),                             (1ULL << 41) | (1ULL << 50)},               // A7/B8 vs B6/C7
        {(1ULL << 55) | (1ULL << 62),                             (1ULL << 46) | (1ULL << 53)},               // H7/G8 vs G6/F7
        {(1ULL << 47) | (1ULL << 54) | (1ULL << 63) | (1ULL << 61), (1ULL << 38) | (1ULL << 45) | (1ULL << 52)}, // H6/G7/H8/F8 vs G5/F6/E7
        {(1ULL << 40) | (1ULL << 49) | (1ULL << 56) | (1ULL << 58), (1ULL << 33) | (1ULL << 42) | (1ULL << 51)}, // A6/B7/A8/C8 vs B5/C6/D7
    },
    { // Black
        {(1ULL << 8)  | (1ULL << 1),                              (1ULL << 17) | (1ULL << 10)},               // A2/B1 vs B3/C2
        {(1ULL << 15) | (1ULL << 6),                              (1ULL << 22) | (1ULL << 13)},               // H2/G1 vs G3/F2
        {(1ULL << 23) | (1ULL << 14) | (1ULL << 7)  | (1ULL << 5),  (1ULL << 30) | (1ULL << 21) | (1ULL << 12)}, // H3/G2/H1/F1 vs G4/F3/E2
        {(1ULL << 16) | (1ULL << 9)  | (1ULL << 0)  | (1ULL << 2),  (1ULL << 25) | (1ULL << 18) | (1ULL << 11)}, // A3/B2/A1/C1 vs B4/C3/D2
    }
};

// Arasan Crafty-style outside passed pawn check (scoring.cpp:235-248)
bool has_outside_passer(uint8_t passer_files, uint8_t all_pawn_files) noexcept {
    if (passer_files == 0 || all_pawn_files == 0) return false;
    int first_p = -1, last_p = -1;
    for (int f = 0; f < 8; ++f) {
        if (passer_files & (1u << f)) {
            if (first_p < 0) first_p = f;
            last_p = f;
        }
    }
    const uint8_t left_of_first = static_cast<uint8_t>((1u << first_p) - 1u);
    uint8_t near_right = 0;
    if (first_p + 1 < 8) near_right |= static_cast<uint8_t>(1u << (first_p + 1));
    if (first_p + 2 < 8) near_right |= static_cast<uint8_t>(1u << (first_p + 2));
    if (first_p <= 3 && (all_pawn_files & 0xF0u) && !(all_pawn_files & left_of_first) && !(all_pawn_files & near_right)) {
        return true;
    }

    const uint8_t right_of_last = static_cast<uint8_t>(~((1u << (last_p + 1)) - 1u));
    uint8_t near_left = 0;
    if (last_p - 1 >= 0) near_left |= static_cast<uint8_t>(1u << (last_p - 1));
    if (last_p - 2 >= 0) near_left |= static_cast<uint8_t>(1u << (last_p - 2));
    if (last_p >= 4 && (all_pawn_files & 0x0Fu) && !(all_pawn_files & right_of_last) && !(all_pawn_files & near_left)) {
        return true;
    }
    return false;
}

// Arasan backward-pawn weak test (scoring.cpp:1453-1503):
// Scans 1 step ahead (or up to 2 steps from relative rank 2), stopping if blocked by any pawn.
// On adjacent files, counts enemy pawn attacking `sq2` vs. own unblocked pawn on ranks 2..r2-1.
bool is_arasan_backward_weak(
    const Board& board,
    int c,
    int sq,
    Bitboard own_pawns,
    Bitboard opp_pawns
) noexcept {
    const int f0 = sq_file0(sq);
    const int r1 = rel_rank1(sq, c);
    if (r1 >= 6) return false;
    if ((own_pawns.getBits() & pawn_support_behind_mask(sq, c)) != 0) return false;

    const int incr = (c == 0) ? 8 : -8;
    const int limit = (r1 == 2) ? 3 : 2;
    int i = 0;
    for (int sq2 = sq + incr;
         ++i < limit && sq2 >= 0 && sq2 < 64 && board.at(Square(sq2)).type() != PieceType::PAWN;
         sq2 += incr) {
        int attackers = 0;
        int defenders = 0;
        const int r2 = rel_rank1(sq2, c);

        if (f0 != 0) {
            const int att_sq = (c == 0) ? (sq2 + 7) : (sq2 - 9);
            if (att_sq >= 0 && att_sq < 64 && opp_pawns.check(att_sq)) {
                ++attackers;
            }
            for (int r = r2 - 1; r >= 2; --r) {
                const int dsq = make_sq(f0 - 1, r, c);
                if (opp_pawns.check(dsq)) break;
                if (own_pawns.check(dsq)) {
                    ++defenders;
                    break;
                }
            }
        }
        if (f0 != 7) {
            const int att_sq = (c == 0) ? (sq2 + 9) : (sq2 - 7);
            if (att_sq >= 0 && att_sq < 64 && opp_pawns.check(att_sq)) {
                ++attackers;
            }
            for (int r = r2 - 1; r >= 2; --r) {
                const int dsq = make_sq(f0 + 1, r, c);
                if (opp_pawns.check(dsq)) break;
                if (own_pawns.check(dsq)) {
                    ++defenders;
                    break;
                }
            }
        }
        if (attackers > defenders) {
            return true;
        }
    }
    return false;
}

// Compute all squares attacked by pawns in `pawns_bb` of color `c`
inline Bitboard pawn_bb_attacks(int c, Bitboard pawns_bb) noexcept {
    if (c == 0) {
        return chess::attacks::pawnLeftAttacks<Color::WHITE>(pawns_bb) |
               chess::attacks::pawnRightAttacks<Color::WHITE>(pawns_bb);
    }
    return chess::attacks::pawnLeftAttacks<Color::BLACK>(pawns_bb) |
           chess::attacks::pawnRightAttacks<Color::BLACK>(pawns_bb);
}

// Strict Arasan pinCheck helper (board.h:320-356, 446-456):
// Returns pinned square (0..63) if `pinner_sq` pins a single piece matching `target_mask`
// to `okp` with zero other pieces in between, else -1.
int find_arasan_pinned_sq(int pinner_sq, int okp, Bitboard occ, Bitboard target_mask) noexcept {
    const Bitboard btwn = squares_between(pinner_sq, okp);
    const Bitboard pin = btwn & target_mask;
    if (pin.count() == 1 && (btwn & occ) == pin) {
        return pin.lsb();
    }
    return -1;
}

// Right-of-square mask on same rank (Arasan Attacks::rank_mask_right[sq])
inline constexpr uint64_t rank_right_mask(int sq) noexcept {
    const int f0 = sq_file0(sq);
    const int r0 = sq_rank0(sq);
    uint64_t m = 0ULL;
    for (int f = f0 + 1; f < 8; ++f) {
        m |= 1ULL << (r0 * 8 + f);
    }
    return m;
}

} // namespace

// Symmetric phase24-tapered Arasan piece values for SEE & relative-pin comparisons
std::array<int, 6> compute_see_piece_values_cp(int phase24) noexcept {
    const auto taper_sym = [phase24](int mg_raw, int eg_raw) -> int {
        const int64_t num = (static_cast<int64_t>(mg_raw) * phase24 +
                             static_cast<int64_t>(eg_raw) * (24 - phase24)) * 100LL;
        constexpr int64_t den = static_cast<int64_t>(arasan_v22_3::PAWN_VALUE) * 24LL;
        if (num >= 0) return static_cast<int>((num + den / 2) / den);
        return -static_cast<int>((-num + den / 2) / den);
    };
    return {
        taper_sym(arasan_v22_3::PAWN_VALUE_MIDGAME,   arasan_v22_3::PAWN_VALUE_ENDGAME),
        taper_sym(arasan_v22_3::KNIGHT_VALUE_MIDGAME, arasan_v22_3::KNIGHT_VALUE_ENDGAME),
        taper_sym(arasan_v22_3::BISHOP_VALUE_MIDGAME, arasan_v22_3::BISHOP_VALUE_ENDGAME),
        taper_sym(arasan_v22_3::ROOK_VALUE_MIDGAME,   arasan_v22_3::ROOK_VALUE_ENDGAME),
        taper_sym(arasan_v22_3::QUEEN_VALUE_MIDGAME,  arasan_v22_3::QUEEN_VALUE_ENDGAME),
        0
    };
}

int arasan_king_attack_curve_cp(int raw_weight, int mat_scale) noexcept {
    if (raw_weight <= 0 || mat_scale <= 0) return 0;
    const int idx = std::clamp(
        raw_weight / arasan_v22_3::KING_ATTACK_FACTOR_RESOLUTION,
        0,
        arasan_v22_3::KING_ATTACK_SCALE_SIZE - 1
    );
    const int raw_kattack = arasan_v22_3::KING_ATTACK_SCALE[idx];
    return -blend_arasan_to_cp(raw_kattack, 0, mat_scale);
}

int arasan_solo_attacker_units(int piece_units, int near_hits, int ring_sz) noexcept {
    const int safe_ring = std::max(1, ring_sz);
    return piece_units +
           arasan_v22_3::KING_ATTACK_COUNT +
           (8 * arasan_v22_3::KING_ATTACK_SQUARES * near_hits) / safe_ring;
}

HceEvalOutput evaluate_arasan_hce(
    const Board& board,
    const std::array<int, 64>& sq_to_piece_idx,
    AnalysisReport& report
) {
    HceEvalOutput out;

    const std::array<int, 2> mat_level = {
        compute_arasan_material_level(board, 0),
        compute_arasan_material_level(board, 1)
    };
    // Per-side blend scale: side `c` blends by MATERIAL_SCALE[mat_level[1 - c]] (scoring.cpp:1756)
    const std::array<int, 2> side_scale = {
        arasan_v22_3::MATERIAL_SCALE[mat_level[1]],
        arasan_v22_3::MATERIAL_SCALE[mat_level[0]]
    };

    const std::array<int, 2> ksq = {
        board.kingSq(Color::WHITE).index(),
        board.kingSq(Color::BLACK).index()
    };
    const std::array<Bitboard, 2> kzone = {
        king_zone_mask(ksq[0], 0),
        king_zone_mask(ksq[1], 1)
    };
    const std::array<Bitboard, 2> knear = {
        king_near_proximity(ksq[0]),
        king_near_proximity(ksq[1])
    };
    const std::array<Bitboard, 2> pawn_att = {
        all_pawn_attacks(board, 0),
        all_pawn_attacks(board, 1)
    };

    const Bitboard occ = board.occ();
    const Bitboard w_pawns = board.pieces(PieceType::PAWN, Color::WHITE);
    const Bitboard b_pawns = board.pieces(PieceType::PAWN, Color::BLACK);
    const Bitboard all_pawns = w_pawns | b_pawns;

    // ------------------------------------------------------------------------
    // 1. Per-Side Base Material & Attack Maps (scoring.cpp:905-1176)
    // ------------------------------------------------------------------------
    static constexpr int kPieceValMg[6] = {
        arasan_v22_3::PAWN_VALUE_MIDGAME,
        arasan_v22_3::KNIGHT_VALUE_MIDGAME,
        arasan_v22_3::BISHOP_VALUE_MIDGAME,
        arasan_v22_3::ROOK_VALUE_MIDGAME,
        arasan_v22_3::QUEEN_VALUE_MIDGAME,
        0
    };
    static constexpr int kPieceValEg[6] = {
        arasan_v22_3::PAWN_VALUE_ENDGAME,
        arasan_v22_3::KNIGHT_VALUE_ENDGAME,
        arasan_v22_3::BISHOP_VALUE_ENDGAME,
        arasan_v22_3::ROOK_VALUE_ENDGAME,
        arasan_v22_3::QUEEN_VALUE_ENDGAME,
        0
    };

    std::array<Bitboard, 2> all_att_bb = {pawn_att[0], pawn_att[1]};
    std::array<Bitboard, 2> knight_att_bb = {0ULL, 0ULL};
    std::array<Bitboard, 2> bishop_att_bb = {0ULL, 0ULL};
    std::array<Bitboard, 2> rook_att_bb   = {0ULL, 0ULL};
    std::array<Bitboard, 2> queen_att_bb  = {0ULL, 0ULL};

    report.sides[0].material_cp = 0;
    report.sides[1].material_cp = 0;

    for (PieceReport& pr : report.pieces) {
        const int c = pr.color;
        pr.base_material_cp = blend_arasan_to_cp(kPieceValMg[pr.type], kPieceValEg[pr.type], side_scale[c]);
        report.sides[c].material_cp += pr.base_material_cp;

        const Bitboard pa = piece_attacks(idx_to_pt(pr.type), idx_to_color(c), pr.sq, occ);
        all_att_bb[c] |= pa;
        if (pr.type == 1) knight_att_bb[c] |= pa;
        else if (pr.type == 2) bishop_att_bb[c] |= pa;
        else if (pr.type == 3) rook_att_bb[c] |= pa;
        else if (pr.type == 4) queen_att_bb[c] |= pa;
    }

    // ------------------------------------------------------------------------
    // 2. Material Imbalances & Practical Simplification (scoring.cpp:359-435)
    // ------------------------------------------------------------------------
    {
        std::array<int, 2> cnt_p{}, cnt_n{}, cnt_b{}, cnt_r{}, cnt_q{};
        std::array<uint32_t, 2> mat_sig{};
        for (int c = 0; c < 2; ++c) {
            const Color col = idx_to_color(c);
            cnt_p[c] = board.pieces(PieceType::PAWN, col).count();
            cnt_n[c] = board.pieces(PieceType::KNIGHT, col).count();
            cnt_b[c] = board.pieces(PieceType::BISHOP, col).count();
            cnt_r[c] = board.pieces(PieceType::ROOK, col).count();
            cnt_q[c] = board.pieces(PieceType::QUEEN, col).count();
            mat_sig[c] = static_cast<uint32_t>(cnt_p[c]) |
                         (static_cast<uint32_t>(cnt_n[c]) << 4) |
                         (static_cast<uint32_t>(cnt_b[c]) << 8) |
                         (static_cast<uint32_t>(cnt_r[c]) << 12) |
                         (static_cast<uint32_t>(cnt_q[c]) << 16);
        }

        // Arasan evalu8 (scoring.cpp:1655-1664): runs adjustMaterialScore when material
        // signatures differ and at least one side has pawns.
        if (mat_sig[0] != mat_sig[1] && (cnt_p[0] > 0 || cnt_p[1] > 0)) {
            for (int c = 0; c < 2; ++c) {
                const int o = 1 - c;
                const int own_minors = cnt_n[c] + cnt_b[c];
                const int opp_minors = cnt_n[o] + cnt_b[o];
                // Material::majorCount() = 2*Q + R (material.h:143-146)
                const int own_majors = 2 * cnt_q[c] + cnt_r[c];
                const int opp_majors = 2 * cnt_q[o] + cnt_r[o];

                switch (own_majors - opp_majors) {
                    case 0:
                        if (cnt_q[c] == cnt_q[o] && own_minors == opp_minors + 1 &&
                            cnt_p[c] > 0 && cnt_p[o] > cnt_p[c]) {
                            add_side_term(report.sides[c], TermId::MinorForPawns,
                                          arasan_v22_3::MINOR_FOR_PAWNS_MIDGAME,
                                          arasan_v22_3::MINOR_FOR_PAWNS_ENDGAME, side_scale[c]);
                        }
                        if (cnt_q[c] == cnt_q[o] + 1 && cnt_r[c] == cnt_r[o] - 2) {
                            add_side_term(report.sides[c], TermId::QueenVsRooks,
                                          arasan_v22_3::QR_ADJUST_MIDGAME,
                                          arasan_v22_3::QR_ADJUST_ENDGAME, side_scale[c]);
                        }
                        break;
                    case 1:
                        if (cnt_r[c] == cnt_r[o] + 1) {
                            if (own_minors == opp_minors - 1) {
                                add_side_term(report.sides[c], TermId::ExchangeImbalance,
                                              arasan_v22_3::RB_ADJUST_MIDGAME,
                                              arasan_v22_3::RB_ADJUST_ENDGAME, side_scale[c]);
                            } else if (own_minors == opp_minors - 2) {
                                add_side_term(report.sides[c], TermId::RookVsTwoMinors,
                                              arasan_v22_3::RBN_ADJUST_MIDGAME,
                                              arasan_v22_3::RBN_ADJUST_ENDGAME, side_scale[c]);
                            }
                        }
                        break;
                    case 2:
                        if (cnt_q[c] > 0 && cnt_r[c] == cnt_r[o] && (opp_minors - own_minors) == 3) {
                            add_side_term(report.sides[c], TermId::QueenVsThreeMinors,
                                          arasan_v22_3::Q_VS_3MINORS_MIDGAME,
                                          arasan_v22_3::Q_VS_3MINORS_ENDGAME, side_scale[c]);
                        }
                        break;
                    default:
                        break;
                }

                // Trade down pieces (not pawns) when ahead in material (scoring.cpp:425-434)
                if (mat_level[c] < 16) {
                    const int piece_diff = mat_level[c] - mat_level[o];
                    if (piece_diff > 0) {
                        int adj = arasan_v22_3::TRADE_DOWN1 +
                                  ((piece_diff >= 5) ? arasan_v22_3::TRADE_DOWN2 : 0);
                        adj += std::min(3, cnt_p[c]) * arasan_v22_3::TRADE_DOWN3;
                        const int td_raw = adj * (4 - mat_level[c] / 4);
                        add_side_term(report.sides[c], TermId::SimplificationBonus,
                                      td_raw, td_raw, side_scale[c]);
                    }
                }
            }
        }
    }

    // ------------------------------------------------------------------------
    // 3. Center Pawn Control (square-scope, scoring.cpp:1598-1602)
    // ------------------------------------------------------------------------
    {
        constexpr int kCenterSqs[4] = {27, 28, 35, 36}; // d4, e4, d5, e5
        const int mg_cp = arasan_v22_3::to_cp(arasan_v22_3::PAWN_CENTER_SCORE_MID);
        const int w_cp = blend_arasan_to_cp(arasan_v22_3::PAWN_CENTER_SCORE_MID, 0, side_scale[0]);
        const int b_cp = blend_arasan_to_cp(arasan_v22_3::PAWN_CENTER_SCORE_MID, 0, side_scale[1]);
        for (int sq : kCenterSqs) {
            SquareReport& sr = report.squares[sq];
            if (w_cp != 0 && (w_pawns.check(sq) || pawn_att[0].check(sq))) {
                sr.terms.push_back(TermEntry{TermId::CenterPawnControl, w_cp, mg_cp, 0, -1, -1, 0});
            }
            if (b_cp != 0 && (b_pawns.check(sq) || pawn_att[1].check(sq))) {
                sr.terms.push_back(TermEntry{TermId::CenterPawnControl, b_cp, mg_cp, 0, -1, -1, 1});
            }
        }
    }

    // ------------------------------------------------------------------------
    // 4. Pawn Structure (scoring.cpp:1339-1629, 1781-1922)
    // ------------------------------------------------------------------------
    std::array<uint8_t, 2> pawn_file_mask = {0, 0};
    std::array<uint8_t, 2> passer_file_mask = {0, 0};
    std::array<Bitboard, 2> passers_bb = {0ULL, 0ULL};
    std::array<int, 2> light_sq_pawns = {0, 0};
    std::array<int, 2> dark_sq_pawns  = {0, 0};

    for (int c = 0; c < 2; ++c) {
        SideReport& sr = report.sides[c];
        const Color col = idx_to_color(c);
        const Color opp = ~col;
        const Bitboard own_pawns = board.pieces(PieceType::PAWN, col);
        const Bitboard opp_pawns = board.pieces(PieceType::PAWN, opp);
        const bool opp_has_major = (board.pieces(PieceType::ROOK, opp) | board.pieces(PieceType::QUEEN, opp)) != Bitboard(0ULL);
        const int sc = side_scale[c];

        Bitboard pscan = own_pawns;
        while (pscan) {
            const int sq = pscan.pop();
            const int f0 = sq_file0(sq);
            const int r1 = rel_rank1(sq, c);
            const int ff = arasan_v22_3::fold_file0(f0);
            PieceReport& pr = report.pieces[sq_to_piece_idx[sq]];

            pawn_file_mask[c] |= static_cast<uint8_t>(1u << f0);
            if (kLightSquares & (1ULL << sq)) light_sq_pawns[c]++;
            else dark_sq_pawns[c]++;

            const Bitboard ahead_own = own_pawns & Bitboard(file_ahead_mask(sq, c));
            const bool is_doubled = !ahead_own.empty();
            bool is_passed = (opp_pawns.getBits() & passed_pawn_mask(sq, c)) == 0;
            const bool is_isolated = (own_pawns.getBits() & adjacent_files_mask(f0)) == 0;

            if (is_doubled) {
                is_passed = false; // rear doubled pawn is not scored as passed (scoring.cpp:1419)
                sr.doubled_pawns.push_back(static_cast<int8_t>(sq));
                if (ahead_own.count() > 1) {
                    add_piece_term(pr, TermId::DoubledPawn,
                                   arasan_v22_3::TRIPLED_PAWNS[0][ff],
                                   arasan_v22_3::TRIPLED_PAWNS[1][ff], sc);
                } else {
                    add_piece_term(pr, TermId::DoubledPawn,
                                   arasan_v22_3::DOUBLED_PAWNS[0][ff],
                                   arasan_v22_3::DOUBLED_PAWNS[1][ff], sc);
                }
            }

            if (is_isolated && !is_passed) {
                sr.isolated_pawns.push_back(static_cast<int8_t>(sq));
                int iso_mg = arasan_v22_3::ISOLATED_PAWN[0][ff];
                int iso_eg = arasan_v22_3::ISOLATED_PAWN[1][ff];
                if (opp_has_major && (opp_pawns.getBits() & file_mask(f0)) == 0) {
                    iso_mg += arasan_v22_3::WEAK_ON_OPEN_FILE_MID;
                    iso_eg += arasan_v22_3::WEAK_ON_OPEN_FILE_END;
                }
                add_piece_term(pr, TermId::IsolatedPawn, iso_mg, iso_eg, sc);
            } else if (is_arasan_backward_weak(board, c, sq, own_pawns, opp_pawns)) {
                sr.backward_pawns.push_back(static_cast<int8_t>(sq));
                int wk_mg = arasan_v22_3::WEAK_PAWN_MID;
                int wk_eg = arasan_v22_3::WEAK_PAWN_END;
                if (!is_passed && opp_has_major && (opp_pawns.getBits() & file_mask(f0)) == 0) {
                    wk_mg += arasan_v22_3::WEAK_ON_OPEN_FILE_MID;
                    wk_eg += arasan_v22_3::WEAK_ON_OPEN_FILE_END;
                }
                add_piece_term(pr, TermId::BackwardPawn, wk_mg, wk_eg, sc);
            }

            if (is_passed) {
                sr.passed_pawns.push_back(static_cast<int8_t>(sq));
                passers_bb[c].set(sq);
                passer_file_mask[c] |= static_cast<uint8_t>(1u << f0);

                int pp_mg = (arasan_v22_3::PASSED_PAWN[0][r1] * arasan_v22_3::PASSED_PAWN_FILE_ADJUST[ff]) / 64;
                int pp_eg = (arasan_v22_3::PASSED_PAWN[1][r1] * arasan_v22_3::PASSED_PAWN_FILE_ADJUST[ff]) / 64;

                const Bitboard ahead_all = Bitboard(file_ahead_mask(sq, c));
                if (!(all_att_bb[1 - c] & ahead_all) && !(occ & ahead_all)) {
                    pp_mg += arasan_v22_3::QUEENING_PATH_CLEAR[0][r1 - 2];
                    pp_eg += arasan_v22_3::QUEENING_PATH_CLEAR[1][r1 - 2];
                }
                if (r1 >= 5 && r1 <= 7) {
                    const int path_sq = make_sq(f0, r1 + 1, c);
                    if (board.us(col).check(path_sq)) {
                        add_piece_term(pr, TermId::BlockedPawn,
                                       arasan_v22_3::PP_OWN_PIECE_BLOCK[0][r1 - 5],
                                       arasan_v22_3::PP_OWN_PIECE_BLOCK[1][r1 - 5], sc);
                    } else if (board.us(opp).check(path_sq)) {
                        add_piece_term(pr, TermId::BlockedPawn,
                                       arasan_v22_3::PP_OPP_PIECE_BLOCK[0][r1 - 5],
                                       arasan_v22_3::PP_OPP_PIECE_BLOCK[1][r1 - 5], sc);
                    } else {
                        if (all_att_bb[c].check(path_sq)) {
                            pp_mg += arasan_v22_3::QUEENING_PATH_CONTROL[0][r1 - 5];
                            pp_eg += arasan_v22_3::QUEENING_PATH_CONTROL[1][r1 - 5];
                        }
                        if (all_att_bb[1 - c].check(path_sq)) {
                            pp_mg += arasan_v22_3::QUEENING_PATH_OPP_CONTROL[0][r1 - 5];
                            pp_eg += arasan_v22_3::QUEENING_PATH_OPP_CONTROL[1][r1 - 5];
                        }
                    }
                }
                add_piece_term(pr, TermId::PassedPawn, pp_mg, pp_eg, sc);
            } else if (r1 >= 4) {
                // Arasan pawn space / duo bonus (scoring.cpp:1530-1550)
                const bool duo = (f0 < 7 && own_pawns.check(sq + 1));
                const int sp = (r1 - 3) * (duo ? 2 : 1) * arasan_v22_3::SPACE;
                add_piece_term(pr, TermId::PawnSpace, sp, sp, sc);
            }

            // Center pawn blocked on d2/e2 or d7/e7 by own non-pawn piece (scoring.cpp:1812-1839)
            if ((c == 0 && (sq == 11 || sq == 12)) || (c == 1 && (sq == 51 || sq == 52))) {
                const int front_sq = (c == 0) ? (sq + 8) : (sq - 8);
                const Piece front_p = board.at(Square(front_sq));
                if (front_p != Piece::NONE && front_p.color() == col && front_p.type() != PieceType::PAWN) {
                    add_piece_term(pr, TermId::BlockedPawn, arasan_v22_3::CENTER_PAWN_BLOCK, 0, sc);
                }
            }
        }

        // Connected / adjacent passers (scoring.cpp:1559-1596)
        // Note: Arasan Attacks::pawn_attacks[sq][side] stores squares diagonally BEHIND `sq`
        // from which a friendly pawn protects `sq` -> chess::attacks::pawn(opp, sq).
        Bitboard p2 = passers_bb[c];
        while (p2) {
            const int sq = p2.pop();
            const int f0 = sq_file0(sq);
            const int r1 = rel_rank1(sq, c);
            PieceReport& pr = report.pieces[sq_to_piece_idx[sq]];
            if (f0 < 7 && passers_bb[c].check(sq + 1)) {
                add_piece_term(pr, TermId::ConnectedPasser,
                               arasan_v22_3::CONNECTED_PASSER[0][r1],
                               arasan_v22_3::CONNECTED_PASSER[1][r1], sc);
            } else if (chess::attacks::pawn(opp, Square(sq)) & passers_bb[c]) {
                add_piece_term(pr, TermId::ConnectedPasser,
                               arasan_v22_3::ADJACENT_PASSER[0][r1],
                               arasan_v22_3::ADJACENT_PASSER[1][r1], sc);
            }
        }
    }

    // Outside passed pawn (side-scope, scoring.cpp:865-873)
    const uint8_t all_pawn_files = static_cast<uint8_t>(pawn_file_mask[0] | pawn_file_mask[1]);
    const bool w_outside = has_outside_passer(passer_file_mask[0], all_pawn_files);
    const bool b_outside = has_outside_passer(passer_file_mask[1], all_pawn_files);
    if (w_outside && !b_outside) {
        add_side_term(report.sides[0], TermId::OutsidePasser,
                      arasan_v22_3::OUTSIDE_PASSER_MID, arasan_v22_3::OUTSIDE_PASSER_END, side_scale[0]);
    } else if (b_outside && !w_outside) {
        add_side_term(report.sides[1], TermId::OutsidePasser,
                      arasan_v22_3::OUTSIDE_PASSER_MID, arasan_v22_3::OUTSIDE_PASSER_END, side_scale[1]);
    }

    // ------------------------------------------------------------------------
    // 5. Trapped Bishop Patterns (scoring.cpp:875-883)
    // ------------------------------------------------------------------------
    for (int c = 0; c < 2; ++c) {
        const Bitboard own_bishops = board.pieces(PieceType::BISHOP, idx_to_color(c));
        const Bitboard opp_pawns   = board.pieces(PieceType::PAWN, idx_to_color(1 - c));
        for (int i = 0; i < 4; ++i) {
            const Bitboard hit = own_bishops & Bitboard(kBishopTrapPatterns[c][i].bishop_mask);
            const uint64_t pmask = kBishopTrapPatterns[c][i].pawn_mask;
            if (hit && (opp_pawns.getBits() & pmask) == pmask) {
                const int bsq = hit.lsb();
                add_piece_term(report.pieces[sq_to_piece_idx[bsq]], TermId::TrappedBishop,
                               arasan_v22_3::BISHOP_TRAPPED, arasan_v22_3::BISHOP_TRAPPED, side_scale[c]);
            }
        }
    }

    // ------------------------------------------------------------------------
    // 6. Per-Piece Positional Terms, Pins & King Attack Gathering (scoring.cpp:888-1246)
    // ------------------------------------------------------------------------
    std::array<int, 2> cover_raw = {0, 0};
    for (int c = 0; c < 2; ++c) {
        // Arasan getKPEntry (scoring.cpp:2148): cover computed only when opp_mat > MIDGAME_THRESHOLD
        if (mat_level[1 - c] > arasan_v22_3::MIDGAME_THRESHOLD) {
            cover_raw[c] = arasan_calc_cover(board, c);
        }
    }

    std::array<std::vector<RawKingAttacker>, 2> raw_king_attackers;
    std::array<int, 2> simple_attack_weight = {0, 0};

    for (PieceReport& pr : report.pieces) {
        const int sq = pr.sq;
        const int c = pr.color;
        const int opp_idx = 1 - c;
        const Color col = idx_to_color(c);
        const Color opp = ~col;
        const int sc = side_scale[c];
        const int pst_sq = (c == 0) ? sq : (63 - sq);
        const Bitboard own_pawns = board.pieces(PieceType::PAWN, col);
        const Bitboard opp_pawns = board.pieces(PieceType::PAWN, opp);
        const Bitboard opp_pawn_att = pawn_att[opp_idx];
        const bool deep_endgame = (mat_level[c] <= arasan_v22_3::MIDGAME_THRESHOLD);
        const Bitboard enemy_kzone = kzone[opp_idx];
        const Bitboard enemy_knear = knear[opp_idx];
        const int okp = ksq[opp_idx];

        if (pr.type == 1) { // Knight (scoring.cpp:916-954)
            add_piece_term(pr, TermId::Pst, arasan_v22_3::KNIGHT_PST[0][pst_sq], arasan_v22_3::KNIGHT_PST[1][pst_sq], sc);
            const Bitboard katt = chess::attacks::knight(Square(sq));
            const int mob = std::clamp((katt & ~occ & ~opp_pawn_att).count(), 0, 8);
            const int mob_raw = arasan_v22_3::KNIGHT_MOBILITY[mob];
            add_piece_term(pr, mob_raw >= 0 ? TermId::SafeMobility : TermId::RestrictedMobility, mob_raw, mob_raw, sc);

            if (rel_rank1(sq, c) > 4 && (opp_pawns.getBits() & outpost_enemy_pawn_mask(sq, c)) == 0) {
                const bool def_by_pawn = (chess::attacks::pawn(opp, Square(sq)) & own_pawns) != Bitboard(0ULL);
                add_piece_term(pr, def_by_pawn ? TermId::OutpostSupported : TermId::Outpost,
                               arasan_v22_3::KNIGHT_OUTPOST[0][def_by_pawn ? 1 : 0],
                               arasan_v22_3::KNIGHT_OUTPOST[1][def_by_pawn ? 1 : 0], sc);
            }

            if (!deep_endgame) {
                const Bitboard kz_hits = katt & enemy_kzone;
                if (kz_hits) {
                    const int cnt = kz_hits.count();
                    const int units = arasan_v22_3::MINOR_ATTACK_FACTOR + arasan_v22_3::MINOR_ATTACK_BOOST * (cnt - 1);
                    raw_king_attackers[opp_idx].push_back(RawKingAttacker{static_cast<int8_t>(sq), units, (katt & enemy_knear).count()});
                    simple_attack_weight[opp_idx] += 4 + 2 * std::max(0, cnt - 1);
                }
            }
        } else if (pr.type == 2) { // Bishop (scoring.cpp:956-1002)
            add_piece_term(pr, TermId::Pst, arasan_v22_3::BISHOP_PST[0][pst_sq], arasan_v22_3::BISHOP_PST[1][pst_sq], sc);
            const Bitboard batt = chess::attacks::bishop(Square(sq), occ);
            const int mob = std::clamp((batt & ~occ & ~opp_pawn_att).count(), 0, 14);
            const int mob_raw = arasan_v22_3::BISHOP_MOBILITY[mob];
            add_piece_term(pr, mob_raw >= 0 ? TermId::SafeMobility : TermId::RestrictedMobility, mob_raw, mob_raw, sc);

            if (rel_rank1(sq, c) > 4 && (opp_pawns.getBits() & outpost_enemy_pawn_mask(sq, c)) == 0) {
                const bool def_by_pawn = (chess::attacks::pawn(opp, Square(sq)) & own_pawns) != Bitboard(0ULL);
                add_piece_term(pr, def_by_pawn ? TermId::OutpostSupported : TermId::Outpost,
                               arasan_v22_3::BISHOP_OUTPOST[0][def_by_pawn ? 1 : 0],
                               arasan_v22_3::BISHOP_OUTPOST[1][def_by_pawn ? 1 : 0], sc);
            }

            // Bad bishop (scoring.cpp:808-832)
            if (board.pieces(PieceType::BISHOP, col).count() == 1) {
                const bool is_light = (kLightSquares & (1ULL << sq)) != 0;
                const int same_p = is_light ? light_sq_pawns[c] : dark_sq_pawns[c];
                const int diff_p = is_light ? dark_sq_pawns[c]  : light_sq_pawns[c];
                if ((same_p + diff_p) > 4 && same_p > diff_p + 2) {
                    const int d = same_p - diff_p;
                    add_piece_term(pr, TermId::BadBishop,
                                   arasan_v22_3::BAD_BISHOP_MID * d,
                                   arasan_v22_3::BAD_BISHOP_END * d, sc);
                }
            }

            // Diagonal absolute pin (scoring.cpp:992, board.h:340-356: Knight or Rook only)
            if ((chess::attacks::bishop(Square(okp), Bitboard(0ULL)) & Bitboard::fromSquare(sq)) != Bitboard(0ULL)) {
                const Bitboard kr = board.pieces(PieceType::KNIGHT, opp) | board.pieces(PieceType::ROOK, opp);
                const int pinned_sq = find_arasan_pinned_sq(sq, okp, occ, kr);
                if (pinned_sq >= 0) {
                    const int pin_mg = (!deep_endgame) ? -arasan_v22_3::PIN_MULTIPLIER_MID : 0;
                    add_piece_term_split(report.pieces[sq_to_piece_idx[pinned_sq]], TermId::PinAbs,
                                         pin_mg, side_scale[opp_idx],
                                         -arasan_v22_3::PIN_MULTIPLIER_END, 128 - side_scale[c],
                                         static_cast<int8_t>(sq), static_cast<int8_t>(okp));
                }
            }

            if (!deep_endgame) {
                Bitboard kz_hits = batt & enemy_kzone;
                if (!kz_hits && (batt & board.pieces(PieceType::QUEEN, col))) {
                    const Bitboard occ_no_q = occ & ~board.pieces(PieceType::QUEEN, col);
                    kz_hits = chess::attacks::bishop(Square(sq), occ_no_q) & enemy_kzone;
                }
                if (kz_hits) {
                    const int cnt = kz_hits.count();
                    const int units = arasan_v22_3::MINOR_ATTACK_FACTOR + arasan_v22_3::MINOR_ATTACK_BOOST * (cnt - 1);
                    raw_king_attackers[opp_idx].push_back(RawKingAttacker{static_cast<int8_t>(sq), units, (kz_hits & enemy_knear).count()});
                    simple_attack_weight[opp_idx] += 4 + 2 * std::max(0, cnt - 1);
                }
            }
        } else if (pr.type == 3) { // Rook (scoring.cpp:1004-1070)
            add_piece_term(pr, TermId::Pst, arasan_v22_3::ROOK_PST[0][pst_sq], arasan_v22_3::ROOK_PST[1][pst_sq], sc);
            const Bitboard ratt = chess::attacks::rook(Square(sq), occ);
            const Bitboard own_rq = board.pieces(PieceType::ROOK, col) | board.pieces(PieceType::QUEEN, col);
            const Bitboard ratt_xray = chess::attacks::rook(Square(sq), occ & ~own_rq);
            const int mob = std::clamp((ratt_xray & ~occ & ~opp_pawn_att).count(), 0, 14);
            const int mob_mg = arasan_v22_3::ROOK_MOBILITY[0][mob];
            const int mob_eg = arasan_v22_3::ROOK_MOBILITY[1][mob];
            const int mob_cp = blend_arasan_to_cp(mob_mg, mob_eg, sc);
            add_piece_term(pr, mob_cp >= 0 ? TermId::SafeMobility : TermId::RestrictedMobility, mob_mg, mob_eg, sc);

            const int f0 = sq_file0(sq);
            if ((all_pawns.getBits() & file_mask(f0)) == 0ULL) {
                add_piece_term(pr, TermId::RookOpenFile, arasan_v22_3::ROOK_ON_OPEN_FILE_MID, arasan_v22_3::ROOK_ON_OPEN_FILE_END, sc);
            }

            const int r1 = rel_rank1(sq, c);
            const uint64_t r7_mask = rank_mask(c == 0 ? 6 : 1);
            if (r1 == 7 && (rel_rank1(okp, c) == 8 || (opp_pawns.getBits() & r7_mask) != 0ULL)) {
                add_piece_term(pr, TermId::Rook7th, arasan_v22_3::ROOK_ON_7TH_MID, arasan_v22_3::ROOK_ON_7TH_END, sc);
                // Match Arasan scoring.cpp:1017 (right neighbor on 7th) and split evenly onto both rooks
                const Bitboard right_partner = ratt & Bitboard(rank_right_mask(sq)) & board.pieces(PieceType::ROOK, col);
                if (right_partner) {
                    const int psq = right_partner.lsb();
                    add_piece_term(pr, TermId::ConnectedRooks7th,
                                   arasan_v22_3::TWO_ROOKS_ON_7TH_MID / 2,
                                   arasan_v22_3::TWO_ROOKS_ON_7TH_END / 2, sc,
                                   static_cast<int8_t>(psq));
                    add_piece_term(report.pieces[sq_to_piece_idx[psq]], TermId::ConnectedRooks7th,
                                   arasan_v22_3::TWO_ROOKS_ON_7TH_MID / 2,
                                   arasan_v22_3::TWO_ROOKS_ON_7TH_END / 2, sc,
                                   static_cast<int8_t>(sq));
                }
            }

            // Rook behind own passed pawn (scoring.cpp:1852-1862)
            const Bitboard passers_on_file = passers_bb[c] & Bitboard(file_ahead_mask(sq, c));
            if (passers_on_file) {
                const int psq = (c == 0) ? passers_on_file.lsb() : passers_on_file.msb();
                if ((ratt & Bitboard::fromSquare(psq)) != Bitboard(0ULL)) {
                    add_piece_term(pr, TermId::RookBehindPasser,
                                   arasan_v22_3::ROOK_BEHIND_PP_MID,
                                   arasan_v22_3::ROOK_BEHIND_PP_END, sc,
                                   static_cast<int8_t>(psq));
                }
            }

            // Orthogonal absolute pin (scoring.cpp:1066, board.h:322-336: Knight or Bishop only)
            if ((chess::attacks::rook(Square(okp), Bitboard(0ULL)) & Bitboard::fromSquare(sq)) != Bitboard(0ULL)) {
                const Bitboard kb = board.pieces(PieceType::KNIGHT, opp) | board.pieces(PieceType::BISHOP, opp);
                const int pinned_sq = find_arasan_pinned_sq(sq, okp, occ, kb);
                if (pinned_sq >= 0) {
                    const int pin_mg = (!deep_endgame) ? -arasan_v22_3::PIN_MULTIPLIER_MID : 0;
                    add_piece_term_split(report.pieces[sq_to_piece_idx[pinned_sq]], TermId::PinAbs,
                                         pin_mg, side_scale[opp_idx],
                                         -arasan_v22_3::PIN_MULTIPLIER_END, 128 - side_scale[c],
                                         static_cast<int8_t>(sq), static_cast<int8_t>(okp));
                }
            }

            // Trapped rook by own king & king attack units (scoring.cpp:1044-1065)
            if (!deep_endgame) {
                const int kf0 = sq_file0(ksq[c]);
                if (mob <= 5 && rel_rank1(ksq[c], c) == 1 && r1 == 1 && (kf0 < 4) == (f0 < kf0)) {
                    const int hmob = (ratt & Bitboard(rank_mask(sq_rank0(sq))) & ~occ).count();
                    if (hmob <= 3) {
                        const int tr_raw = board.castlingRights().has(col)
                            ? arasan_v22_3::TRAPPED_ROOK
                            : arasan_v22_3::TRAPPED_ROOK_NO_CASTLE;
                        add_piece_term(pr, TermId::TrappedRook, tr_raw, 0, sc);
                    }
                }
                const Bitboard kz_hits = ratt_xray & enemy_kzone;
                if (kz_hits) {
                    const int near_cnt = (kz_hits & enemy_knear).count();
                    const int boost = std::max(0, near_cnt - 1);
                    const int units = arasan_v22_3::ROOK_ATTACK_FACTOR + arasan_v22_3::ROOK_ATTACK_BOOST * boost;
                    raw_king_attackers[opp_idx].push_back(RawKingAttacker{static_cast<int8_t>(sq), units, near_cnt});
                    simple_attack_weight[opp_idx] += 5 + 3 * boost;
                }
            }
        } else if (pr.type == 4) { // Queen (scoring.cpp:1072-1136)
            add_piece_term(pr, TermId::Pst, arasan_v22_3::QUEEN_PST[0][pst_sq], arasan_v22_3::QUEEN_PST[1][pst_sq], sc);
            const Bitboard batt = chess::attacks::bishop(Square(sq), occ);
            const Bitboard ratt = chess::attacks::rook(Square(sq), occ);
            const Bitboard qatt = batt | ratt;
            const int mob = std::clamp((qatt & ~occ & ~opp_pawn_att).count(), 0, 23);
            const int mob_mg = arasan_v22_3::QUEEN_MOBILITY[0][mob];
            const int mob_eg = arasan_v22_3::QUEEN_MOBILITY[1][mob];
            const int mob_cp = blend_arasan_to_cp(mob_mg, mob_eg, sc);
            add_piece_term(pr, mob_cp >= 0 ? TermId::SafeMobility : TermId::RestrictedMobility, mob_mg, mob_eg, sc);

            // Diagonal & orthogonal absolute pins (scoring.cpp:1081, 1132)
            if ((chess::attacks::bishop(Square(okp), Bitboard(0ULL)) & Bitboard::fromSquare(sq)) != Bitboard(0ULL)) {
                const Bitboard kr = board.pieces(PieceType::KNIGHT, opp) | board.pieces(PieceType::ROOK, opp);
                const int pinned_sq = find_arasan_pinned_sq(sq, okp, occ, kr);
                if (pinned_sq >= 0) {
                    const int pin_mg = (!deep_endgame) ? -arasan_v22_3::PIN_MULTIPLIER_MID : 0;
                    add_piece_term_split(report.pieces[sq_to_piece_idx[pinned_sq]], TermId::PinAbs,
                                         pin_mg, side_scale[opp_idx],
                                         -arasan_v22_3::PIN_MULTIPLIER_END, 128 - side_scale[c],
                                         static_cast<int8_t>(sq), static_cast<int8_t>(okp));
                }
            }
            if ((chess::attacks::rook(Square(okp), Bitboard(0ULL)) & Bitboard::fromSquare(sq)) != Bitboard(0ULL)) {
                const Bitboard kb = board.pieces(PieceType::KNIGHT, opp) | board.pieces(PieceType::BISHOP, opp);
                const int pinned_sq = find_arasan_pinned_sq(sq, okp, occ, kb);
                if (pinned_sq >= 0) {
                    const int pin_mg = (!deep_endgame) ? -arasan_v22_3::PIN_MULTIPLIER_MID : 0;
                    add_piece_term_split(report.pieces[sq_to_piece_idx[pinned_sq]], TermId::PinAbs,
                                         pin_mg, side_scale[opp_idx],
                                         -arasan_v22_3::PIN_MULTIPLIER_END, 128 - side_scale[c],
                                         static_cast<int8_t>(sq), static_cast<int8_t>(okp));
                }
            }

            if (!deep_endgame) {
                const int r1 = rel_rank1(sq, c);
                if (r1 > 3) {
                    const uint64_t back_rank = (c == 0) ? kRank1 : kRank8;
                    const int undeveloped = ((board.pieces(PieceType::KNIGHT, col) | board.pieces(PieceType::BISHOP, col)) & Bitboard(back_rank)).count();
                    if (undeveloped > 0) {
                        const int qout = (arasan_v22_3::QUEEN_OUT - (r1 - 4) / 2) * undeveloped;
                        add_piece_term(pr, TermId::QueenOutEarly, qout, 0, sc);
                    }
                }

                Bitboard kz_hits = batt & enemy_kzone;
                if (!kz_hits && (batt & (board.pieces(PieceType::BISHOP, col) | board.pieces(PieceType::QUEEN, col)))) {
                    const Bitboard occ_no_bq = occ & ~(board.pieces(PieceType::BISHOP, col) | board.pieces(PieceType::QUEEN, col));
                    kz_hits = chess::attacks::bishop(Square(sq), occ_no_bq) & enemy_kzone;
                }
                if (ratt & enemy_kzone) {
                    kz_hits |= (ratt & enemy_kzone);
                } else if (ratt & (board.pieces(PieceType::ROOK, col) | board.pieces(PieceType::QUEEN, col))) {
                    const Bitboard occ_no_rq = occ & ~(board.pieces(PieceType::ROOK, col) | board.pieces(PieceType::QUEEN, col));
                    kz_hits |= (chess::attacks::rook(Square(sq), occ_no_rq) & enemy_kzone);
                }
                if (kz_hits) {
                    const int near_cnt = (kz_hits & enemy_knear).count();
                    const int boost = std::max(0, near_cnt - 1);
                    const int units = arasan_v22_3::QUEEN_ATTACK_FACTOR + arasan_v22_3::QUEEN_ATTACK_BOOST * boost;
                    raw_king_attackers[opp_idx].push_back(RawKingAttacker{static_cast<int8_t>(sq), units, near_cnt});
                    simple_attack_weight[opp_idx] += 6 + 4 * boost;
                }
            }
        } else if (pr.type == 5) { // King (scoring.cpp:1173, 1178-1184, 2024-2103)
            const bool early_endgame_for_me = (mat_level[opp_idx] <= arasan_v22_3::ENDGAME_THRESHOLD);
            const int k_pst_mg = arasan_v22_3::KING_PST[0][pst_sq];

            if (early_endgame_for_me) {
                // Arasan KING_MOBILITY_ENDGAME (scoring.cpp:1178-1184): empty squares not attacked by enemy
                const int kmob = std::clamp((chess::attacks::king(Square(sq)) & ~occ & ~all_att_bb[opp_idx]).count(), 0, 4);
                add_piece_term(pr, TermId::KingEndgameActivity, 0, arasan_v22_3::KING_MOBILITY_ENDGAME[kmob], sc);
            }

            if (early_endgame_for_me && all_pawns) {
                // Arasan calcKingEndgamePosition + scoreEndgame low-material scaling (scoring.cpp:2024-2103)
                const int k_pst_eg = arasan_v22_3::KING_PST[1][pst_sq];

                int k_side = 0;
                const int kf0 = sq_file0(sq);
                if ((all_pawns.getBits() & kFilesABCD) == 0ULL) {
                    k_side = (kf0 > 3) ? arasan_v22_3::PAWN_SIDE_BONUS : -arasan_v22_3::PAWN_SIDE_BONUS;
                } else if ((all_pawns.getBits() & kFilesEFGH) == 0ULL) {
                    k_side = (kf0 <= 3) ? arasan_v22_3::PAWN_SIDE_BONUS : -arasan_v22_3::PAWN_SIDE_BONUS;
                }

                int own_opp_adj = 0;
                int passer_adj = 0;
                Bitboard p_it = own_pawns;
                while (p_it) {
                    const int psq = p_it.pop();
                    own_opp_adj += (4 - chebyshev_dist(sq, psq)) * arasan_v22_3::KING_OWN_PAWN_DISTANCE;
                }
                p_it = opp_pawns;
                while (p_it) {
                    const int psq = p_it.pop();
                    const int r1_opp = rel_rank1(psq, opp_idx);
                    own_opp_adj += (4 - chebyshev_dist(sq, psq)) * arasan_v22_3::KING_OPP_PAWN_DISTANCE;
                    if (passers_bb[opp_idx].check(psq) && rel_rank1(sq, opp_idx) >= r1_opp) {
                        const int queen_sq = make_sq(sq_file0(psq), 8, opp_idx);
                        passer_adj += ((4 - chebyshev_dist(sq, psq)) + (4 - chebyshev_dist(sq, queen_sq))) *
                                      arasan_v22_3::KING_OPP_PASSER_DISTANCE[r1_opp - 2] / 2;
                    }
                }

                const int total_adj_div4 = (own_opp_adj + passer_adj) / 4;
                const int passer_div4    = passer_adj / 4;
                const int pawn_div4      = total_adj_div4 - passer_div4;

                // Material::pieceCount() = N + B + R + Q (material.h:83-85)
                const int own_pieces =
                    board.pieces(PieceType::KNIGHT, col).count() +
                    board.pieces(PieceType::BISHOP, col).count() +
                    board.pieces(PieceType::ROOK, col).count() +
                    board.pieces(PieceType::QUEEN, col).count();
                const int low_mult = (own_pieces < 3) ? arasan_v22_3::KING_POSITION_LOW_MATERIAL[own_pieces] : 128;

                const int pst_eg_scaled    = (k_pst_eg * low_mult) / 128;
                const int pawn_eg_scaled   = ((k_side + pawn_div4) * low_mult) / 128;
                const int passer_eg_scaled = (passer_div4 * low_mult) / 128;

                add_piece_term(pr, TermId::Pst, k_pst_mg, pst_eg_scaled, sc);
                add_piece_term(pr, TermId::KingPawnProximity, 0, pawn_eg_scaled, sc);
                add_piece_term(pr, TermId::KingPasserProximity, 0, passer_eg_scaled, sc);
            } else {
                // Midgame or pawnless endgame: no endgame king PST (scoring.cpp:2035)
                add_piece_term(pr, TermId::Pst, k_pst_mg, 0, sc);
            }
        }
    }

    // ------------------------------------------------------------------------
    // 7. Threat Scoring (scoring.cpp:1248-1337, attributed negatively to victims)
    // ------------------------------------------------------------------------
    for (int atk_c = 0; atk_c < 2; ++atk_c) {
        const int def_c = 1 - atk_c;
        const Color atk_col = idx_to_color(atk_c);
        const Color def_col = idx_to_color(def_c);
        // In Arasan threatScore<atk_c> adds to atk_c's Scores -> blended by side_scale[atk_c]
        const int atk_sc = side_scale[atk_c];
        const bool early_endgame = (mat_level[atk_c] <= arasan_v22_3::ENDGAME_THRESHOLD);

        const Bitboard weak = (all_att_bb[atk_c] & ~all_att_bb[def_c]) | ~pawn_att[def_c];
        const Bitboard safe = ~all_att_bb[def_c] | all_att_bb[atk_c];
        const Bitboard def_nonpawns = board.us(def_col) & ~board.pieces(PieceType::PAWN, def_col);
        const Bitboard safe_atk_pawns = board.pieces(PieceType::PAWN, atk_col) & safe;
        const Bitboard safe_pawn_att = pawn_bb_attacks(atk_c, safe_atk_pawns);

        // 7a) Pawn threats against non-pawns (scoring.cpp:1272-1278)
        Bitboard pt_hits = safe_pawn_att & def_nonpawns;
        while (pt_hits) {
            const int vsq = pt_hits.pop();
            const int vidx = sq_to_piece_idx[vsq];
            if (vidx < 0) continue;
            PieceReport& vpr = report.pieces[vidx];
            if (vpr.type < 1 || vpr.type > 5) continue;
            const Bitboard src = chess::attacks::pawn(def_col, Square(vsq)) & safe_atk_pawns;
            const int8_t ref = src ? static_cast<int8_t>(src.lsb()) : static_cast<int8_t>(-1);
            add_piece_term(vpr, TermId::ThreatByLesser,
                           -arasan_v22_3::THREAT_BY_PAWN[0][vpr.type - 1],
                           -arasan_v22_3::THREAT_BY_PAWN[1][vpr.type - 1], atk_sc, ref);
        }

        const Bitboard def_weak_pawns  = board.pieces(PieceType::PAWN, def_col) & weak;
        const Bitboard def_weak_minors = (board.pieces(PieceType::KNIGHT, def_col) | board.pieces(PieceType::BISHOP, def_col)) & weak;
        const Bitboard def_rooks       = board.pieces(PieceType::ROOK, def_col);
        const Bitboard def_queens      = board.pieces(PieceType::QUEEN, def_col);
        Bitboard def_targets = (board.us(def_col) & weak);
        def_targets.clear(ksq[def_c]);

        // 7b) Knight threats (scoring.cpp:1280-1285)
        Bitboard nt_hits = knight_att_bb[atk_c] & (def_weak_minors | def_rooks | def_queens | def_weak_pawns);
        while (nt_hits) {
            const int vsq = nt_hits.pop();
            PieceReport& vpr = report.pieces[sq_to_piece_idx[vsq]];
            if (vpr.type < 0 || vpr.type > 4) continue;
            const Bitboard src = chess::attacks::knight(Square(vsq)) & board.pieces(PieceType::KNIGHT, atk_col);
            const int8_t ref = src ? static_cast<int8_t>(src.lsb()) : static_cast<int8_t>(-1);
            add_piece_term(vpr, TermId::ThreatByLesser,
                           -arasan_v22_3::THREAT_BY_KNIGHT[0][vpr.type],
                           -arasan_v22_3::THREAT_BY_KNIGHT[1][vpr.type], atk_sc, ref);
        }

        // 7c) Bishop threats (scoring.cpp:1287-1292)
        Bitboard bt_hits = bishop_att_bb[atk_c] & (def_weak_minors | def_rooks | def_queens | def_weak_pawns);
        while (bt_hits) {
            const int vsq = bt_hits.pop();
            PieceReport& vpr = report.pieces[sq_to_piece_idx[vsq]];
            if (vpr.type < 0 || vpr.type > 4) continue;
            const Bitboard src = chess::attacks::bishop(Square(vsq), occ) & board.pieces(PieceType::BISHOP, atk_col);
            const int8_t ref = src ? static_cast<int8_t>(src.lsb()) : static_cast<int8_t>(-1);
            add_piece_term(vpr, TermId::ThreatByLesser,
                           -arasan_v22_3::THREAT_BY_BISHOP[0][vpr.type],
                           -arasan_v22_3::THREAT_BY_BISHOP[1][vpr.type], atk_sc, ref);
        }

        // 7d) Rook threats (scoring.cpp:1294-1299)
        Bitboard rt_hits = rook_att_bb[atk_c] & (def_queens | def_targets);
        while (rt_hits) {
            const int vsq = rt_hits.pop();
            PieceReport& vpr = report.pieces[sq_to_piece_idx[vsq]];
            if (vpr.type < 0 || vpr.type > 4) continue;
            const Bitboard src = chess::attacks::rook(Square(vsq), occ) & board.pieces(PieceType::ROOK, atk_col);
            const int8_t ref = src ? static_cast<int8_t>(src.lsb()) : static_cast<int8_t>(-1);
            add_piece_term(vpr, TermId::ThreatByLesser,
                           -arasan_v22_3::THREAT_BY_ROOK[0][vpr.type],
                           -arasan_v22_3::THREAT_BY_ROOK[1][vpr.type], atk_sc, ref);
        }

        // 7e) Pawn push threats (scoring.cpp:1300-1329, single-step matching v22.3.0)
        const uint64_t own_p_bits = board.pieces(PieceType::PAWN, atk_col).getBits();
        const uint64_t push_bits = (atk_c == 0)
            ? ((own_p_bits << 8) & ~(occ.getBits() | kRank8))
            : ((own_p_bits >> 8) & ~(occ.getBits() | kRank1));
        const Bitboard push_dests(push_bits);
        Bitboard push_targets = pawn_bb_attacks(atk_c, push_dests) & safe & ~pawn_att[def_c] & def_nonpawns;
        while (push_targets) {
            const int vsq = push_targets.pop();
            const int vidx = sq_to_piece_idx[vsq];
            if (vidx < 0) continue;
            const Bitboard dest_src = chess::attacks::pawn(def_col, Square(vsq)) & push_dests;
            int8_t ref = -1;
            if (dest_src) {
                const int dsq = dest_src.lsb();
                ref = static_cast<int8_t>((atk_c == 0) ? (dsq - 8) : (dsq + 8));
            }
            add_piece_term(report.pieces[vidx], TermId::PawnPushThreat,
                           -arasan_v22_3::PAWN_PUSH_THREAT_MID,
                           -arasan_v22_3::PAWN_PUSH_THREAT_END, atk_sc, ref);
        }

        // 7f) Endgame king threat on weak enemy pieces/pawns (scoring.cpp:1330-1336)
        if (early_endgame) {
            Bitboard kt_hits = chess::attacks::king(Square(ksq[atk_c])) & board.us(def_col) & weak;
            while (kt_hits) {
                const int vsq = kt_hits.pop();
                const int vidx = sq_to_piece_idx[vsq];
                if (vidx < 0) continue;
                add_piece_term(report.pieces[vidx], TermId::EndgameKingThreat,
                               0, -arasan_v22_3::ENDGAME_KING_THREAT, atk_sc,
                               static_cast<int8_t>(ksq[atk_c]));
            }
        }
    }

    // ------------------------------------------------------------------------
    // 8. Side-Scope Bishop/Pawn Placement, Shelter, Defenders & King Danger
    // ------------------------------------------------------------------------
    for (int c = 0; c < 2; ++c) {
        const int o = 1 - c;
        const Color col = idx_to_color(c);
        const Bitboard own_bishops = board.pieces(PieceType::BISHOP, col);
        const int b_cnt = own_bishops.count();

        if (b_cnt == 1) {
            // Arasan scoreBishopAndPawns (scoring.cpp:833-843):
            // Penalizes OPPONENT (`o`) in endgame for pawns on the same color as `c`'s single bishop.
            const int total_opp_pawns = light_sq_pawns[o] + dark_sq_pawns[o];
            if (total_opp_pawns > 0) {
                const bool b_is_light = (own_bishops.getBits() & kLightSquares) != 0ULL;
                const int opp_same = b_is_light ? light_sq_pawns[o] : dark_sq_pawns[o];
                const int bpp_raw = (opp_same * arasan_v22_3::BISHOP_PAWN_PLACEMENT_END) / total_opp_pawns;
                add_side_term(report.sides[o], TermId::BishopPawnPlacement, 0, bpp_raw, side_scale[o]);
            }
        } else if (b_cnt >= 2) {
            add_side_term(report.sides[c], TermId::BishopPair,
                          arasan_v22_3::BISHOP_PAIR_MID, arasan_v22_3::BISHOP_PAIR_END, side_scale[c]);
        }
    }

    for (int def_c = 0; def_c < 2; ++def_c) {
        const int atk_c = 1 - def_c;
        SideReport& def_sr = report.sides[def_c];
        const int def_sc = side_scale[def_c]; // MATERIAL_SCALE[mat_level[atk_c]]

        // King shelter / cover (scoring.cpp:886, 2148): active when atk_mat > MIDGAME_THRESHOLD
        if (mat_level[atk_c] > arasan_v22_3::MIDGAME_THRESHOLD && cover_raw[def_c] != 0) {
            add_side_term(def_sr, TermId::KingShelter, cover_raw[def_c], 0, def_sc);
        }

        // King attack & own-piece king defenders (scoring.cpp:1185-1243)
        // Gated on mat_level[atk_c] > MIDGAME_THRESHOLD ONLY (no !attackers.empty() gate).
        HceSideKingDangerInput& kd = out.king_danger[def_c];
        kd.mat_scale = def_sc;
        kd.ring_sz   = std::max(1, knear[def_c].count());

        if (mat_level[atk_c] > arasan_v22_3::MIDGAME_THRESHOLD) {
            kd.active = true;

            int storm_raw = 0, pawn_att_raw = 0;
            arasan_calc_storm(board, def_c, pawn_att[atk_c], storm_raw, pawn_att_raw);

            int total_units = 0;
            for (const auto& ra : raw_king_attackers[def_c]) {
                total_units += ra.units;
            }
            total_units += pawn_att_raw + storm_raw;
            total_units += arasan_v22_3::KING_ATTACK_COVER_BOOST_BASE -
                           (cover_raw[def_c] * arasan_v22_3::KING_ATTACK_COVER_BOOST_SLOPE) / arasan_v22_3::PAWN_VALUE;

            const int attacked_ring_sq = (knear[def_c] & all_att_bb[atk_c]).count();
            total_units += arasan_v22_3::KING_ATTACK_COUNT * static_cast<int>(raw_king_attackers[def_c].size()) +
                           (8 * arasan_v22_3::KING_ATTACK_SQUARES * attacked_ring_sq) / kd.ring_sz;
            total_units = std::max(0, total_units);

            kd.total_units     = total_units;
            kd.total_danger_cp = arasan_king_attack_curve_cp(total_units, def_sc);
            kd.attackers       = std::move(raw_king_attackers[def_c]);

            // Own-piece king defense bonus (scoring.cpp:1198-1215)
            const int saw = simple_attack_weight[def_c] / 2;
            if (saw >= arasan_v22_3::OWN_PIECE_KING_PROXIMITY_MIN) {
                const Color def_col = idx_to_color(def_c);
                int minor_prox = (kzone[def_c] & (board.pieces(PieceType::KNIGHT, def_col) | board.pieces(PieceType::BISHOP, def_col))).count();
                if (minor_prox > 2) minor_prox -= (minor_prox - 2) / 2;
                const int rook_prox = (kzone[def_c] & board.pieces(PieceType::ROOK, def_col)).count();
                int queen_prox = 0;
                Bitboard qbb = board.pieces(PieceType::QUEEN, def_col);
                while (qbb) {
                    queen_prox += 4 - chebyshev_dist(ksq[def_c], qbb.pop());
                }
                const int def_bonus = (arasan_v22_3::OWN_PIECE_KING_PROXIMITY_MULT[std::min(15, saw)] *
                                       (arasan_v22_3::OWN_MINOR_KING_PROXIMITY * minor_prox +
                                        arasan_v22_3::OWN_ROOK_KING_PROXIMITY * rook_prox +
                                        arasan_v22_3::OWN_QUEEN_KING_PROXIMITY * queen_prox)) / 64;
                if (def_bonus > 0) {
                    add_side_term(def_sr, TermId::KingDefenders, def_bonus, 0, def_sc);
                }
            }
        }
    }

    return out;
}

} // namespace telemetry
