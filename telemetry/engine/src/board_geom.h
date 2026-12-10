// PROVENANCE: SHARED_GEOMETRY
// Engine-agnostic bitboard masks, coordinate conversions, ray/pin geometry,
// and strict FEN/UCI validators shared across HCE, SEE, 1-ply tactics, and drag preview.
// Zero HCE weights, zero UI concepts.

#ifndef CHESS_TELEMETRY_BOARD_GEOM_H
#define CHESS_TELEMETRY_BOARD_GEOM_H

#include "chess.hpp"

#include <cmath>
#include <cstdint>
#include <cstdlib>
#include <string>
#include <string_view>
#include <vector>

namespace telemetry::geom {

using chess::Bitboard;
using chess::Board;
using chess::Color;
using chess::Move;
using chess::PieceType;
using chess::Square;

// Bitboard constants (A1 = 0 .. H8 = 63)
inline constexpr uint64_t kFileA = 0x0101010101010101ULL;
inline constexpr uint64_t kRank1 = 0x00000000000000FFULL;
inline constexpr uint64_t kRank8 = 0xFF00000000000000ULL;
inline constexpr uint64_t kLightSquares = 0x55AA55AA55AA55AAULL;
inline constexpr uint64_t kDarkSquares  = 0xAA55AA55AA55AA55ULL;
inline constexpr uint64_t kCenterMask =
    (1ULL << 27) | (1ULL << 28) | (1ULL << 35) | (1ULL << 36); // d4, e4, d5, e5
inline constexpr uint64_t kExtendedCenterMask =
    0x00003C3C3C3C0000ULL; // c3..f6
inline constexpr uint64_t kFilesCtoF =
    (kFileA << 2) | (kFileA << 3) | (kFileA << 4) | (kFileA << 5);
inline constexpr uint64_t kSpaceMaskW =
    kFilesCtoF & ((kRank1 << 8) | (kRank1 << 16) | (kRank1 << 24)); // c2..f4
inline constexpr uint64_t kSpaceMaskB =
    kFilesCtoF & ((kRank1 << 32) | (kRank1 << 40) | (kRank1 << 48)); // c5..f7
inline constexpr uint64_t kFilesABCD =
    (kFileA << 0) | (kFileA << 1) | (kFileA << 2) | (kFileA << 3);
inline constexpr uint64_t kFilesEFGH =
    (kFileA << 4) | (kFileA << 5) | (kFileA << 6) | (kFileA << 7);

inline constexpr int color_idx(Color c) noexcept {
    return (c == Color::WHITE) ? 0 : 1;
}

inline constexpr Color idx_to_color(int idx) noexcept {
    return (idx == 0) ? Color::WHITE : Color::BLACK;
}

inline int pt_idx(PieceType pt) noexcept {
    switch (pt.internal()) {
        case PieceType::underlying::PAWN:   return 0;
        case PieceType::underlying::KNIGHT: return 1;
        case PieceType::underlying::BISHOP: return 2;
        case PieceType::underlying::ROOK:   return 3;
        case PieceType::underlying::QUEEN:  return 4;
        case PieceType::underlying::KING:   return 5;
        default:                            return -1;
    }
}

inline PieceType idx_to_pt(int idx) noexcept {
    static constexpr PieceType kMap[6] = {
        PieceType::PAWN, PieceType::KNIGHT, PieceType::BISHOP,
        PieceType::ROOK, PieceType::QUEEN,  PieceType::KING
    };
    return (idx >= 0 && idx < 6) ? kMap[idx] : PieceType::NONE;
}

inline constexpr int sq_file0(int sq) noexcept { return sq & 7; }
inline constexpr int sq_rank0(int sq) noexcept { return sq >> 3; }

// 1-based rank from `c`'s perspective: 1 = own back rank, 8 = opponent back rank
inline constexpr int rel_rank1(int sq, int c) noexcept {
    const int r0 = sq >> 3;
    return (c == 0) ? (r0 + 1) : (8 - r0);
}

inline constexpr int make_sq(int file0, int rel_r1, int c) noexcept {
    const int r0 = (c == 0) ? (rel_r1 - 1) : (8 - rel_r1);
    return r0 * 8 + file0;
}

inline int chebyshev_dist(int sq1, int sq2) noexcept {
    const int dr = std::abs(sq_rank0(sq1) - sq_rank0(sq2));
    const int df = std::abs(sq_file0(sq1) - sq_file0(sq2));
    return dr > df ? dr : df;
}

inline constexpr uint64_t file_mask(int f0) noexcept {
    return kFileA << f0;
}

inline constexpr uint64_t rank_mask(int r0) noexcept {
    return kRank1 << (r0 * 8);
}

inline constexpr uint64_t file_ahead_mask(int sq, int c) noexcept {
    const int f0 = sq_file0(sq);
    const int r0 = sq_rank0(sq);
    uint64_t m = 0;
    if (c == 0) {
        for (int r = r0 + 1; r < 8; ++r) m |= 1ULL << (r * 8 + f0);
    } else {
        for (int r = r0 - 1; r >= 0; --r) m |= 1ULL << (r * 8 + f0);
    }
    return m;
}

inline constexpr uint64_t adjacent_files_mask(int f0) noexcept {
    uint64_t m = 0;
    if (f0 > 0) m |= file_mask(f0 - 1);
    if (f0 < 7) m |= file_mask(f0 + 1);
    return m;
}

// Enemy pawns on same or adjacent files strictly ahead of `sq`
inline constexpr uint64_t passed_pawn_mask(int sq, int c) noexcept {
    const int f0 = sq_file0(sq);
    const int r0 = sq_rank0(sq);
    uint64_t files = file_mask(f0) | adjacent_files_mask(f0);
    uint64_t ranks = 0;
    if (c == 0) {
        for (int r = r0 + 1; r < 8; ++r) ranks |= rank_mask(r);
    } else {
        for (int r = r0 - 1; r >= 0; --r) ranks |= rank_mask(r);
    }
    return files & ranks;
}

// Enemy pawns on adjacent files strictly ahead of `sq` (outpost blocker mask)
inline constexpr uint64_t outpost_enemy_pawn_mask(int sq, int c) noexcept {
    const int f0 = sq_file0(sq);
    const int r0 = sq_rank0(sq);
    uint64_t files = adjacent_files_mask(f0);
    uint64_t ranks = 0;
    if (c == 0) {
        for (int r = r0 + 1; r < 8; ++r) ranks |= rank_mask(r);
    } else {
        for (int r = r0 - 1; r >= 0; --r) ranks |= rank_mask(r);
    }
    return files & ranks;
}

// Own pawns on adjacent files on strictly earlier ranks (ranks 2..r1-1)
inline constexpr uint64_t pawn_support_behind_mask(int sq, int c) noexcept {
    const int f0 = sq_file0(sq);
    const int r0 = sq_rank0(sq);
    uint64_t files = adjacent_files_mask(f0);
    uint64_t ranks = 0;
    if (c == 0) {
        for (int r = 1; r < r0; ++r) ranks |= rank_mask(r);
    } else {
        for (int r = r0 + 1; r < 7; ++r) ranks |= rank_mask(r);
    }
    return files & ranks;
}

// Own pawns on adjacent files on same or earlier ranks
inline constexpr uint64_t pawn_support_behind_or_same_mask(int sq, int c) noexcept {
    const int f0 = sq_file0(sq);
    const int r0 = sq_rank0(sq);
    uint64_t files = adjacent_files_mask(f0);
    uint64_t ranks = 0;
    if (c == 0) {
        for (int r = 1; r <= r0; ++r) ranks |= rank_mask(r);
    } else {
        for (int r = r0; r < 7; ++r) ranks |= rank_mask(r);
    }
    return files & ranks;
}

// All squares attacked by pawns of color `c`
inline Bitboard all_pawn_attacks(const Board& board, int c) noexcept {
    const Bitboard pawns = board.pieces(PieceType::PAWN, idx_to_color(c));
    if (c == 0) {
        return chess::attacks::pawnLeftAttacks<Color::WHITE>(pawns) |
               chess::attacks::pawnRightAttacks<Color::WHITE>(pawns);
    }
    return chess::attacks::pawnLeftAttacks<Color::BLACK>(pawns) |
           chess::attacks::pawnRightAttacks<Color::BLACK>(pawns);
}

// Clamped 3x3 near-king ring (including king square) — shared between HCE king safety and HUD flags
inline Bitboard king_near_proximity(int ksq) noexcept {
    return chess::attacks::king(Square(ksq)) | Bitboard::fromSquare(ksq);
}

// Clamped 3x3 around king + 1 rank forward toward enemy (matches Arasan Scoring::kingProximity)
// Kept in shared geometry so HCE king-zone scoring and SquareFlags.king_zone_w/b never drift apart.
inline Bitboard king_zone_mask(int ksq, int c) noexcept {
    int kp = ksq;
    const int f0 = sq_file0(kp);
    if (f0 == 7) kp -= 1;
    if (f0 == 0) kp += 1;
    Bitboard z = chess::attacks::king(Square(kp)) | Bitboard::fromSquare(kp);
    const int kpf = sq_file0(kp);
    const int kr1 = rel_rank1(ksq, c);
    if (kr1 <= 6) {
        for (int f = kpf - 1; f <= kpf + 1; ++f) {
            if (f >= 0 && f < 8) {
                z.set(make_sq(f, kr1 + 2, c));
            }
        }
    }
    return z;
}

inline constexpr int round_div(int num, int den) noexcept {
    if (num >= 0) return (num + den / 2) / den;
    return -((-num + den / 2) / den);
}

inline double round2(double x) noexcept {
    double r = std::round(x * 100.0) / 100.0;
    return (r == 0.0) ? 0.0 : r;
}

inline double round4(double x) noexcept {
    double r = std::round(x * 10000.0) / 10000.0;
    return (r == 0.0) ? 0.0 : r;
}

// Standard symmetric game phase in 0..24 (N=1, B=1, R=2, Q=4 across both sides, clamped to 24)
inline int compute_phase24(const Board& board) noexcept {
    int p = 0;
    p += board.pieces(PieceType::KNIGHT).count() * 1;
    p += board.pieces(PieceType::BISHOP).count() * 1;
    p += board.pieces(PieceType::ROOK).count() * 2;
    p += board.pieces(PieceType::QUEEN).count() * 4;
    return (p > 24) ? 24 : p;
}

inline void bb_to_sq_vec(Bitboard bb, std::vector<int8_t>& out) {
    out.clear();
    while (bb) {
        out.push_back(static_cast<int8_t>(bb.pop()));
    }
}

// Direct pseudo-legal attacks of a single piece on `sq`
inline Bitboard piece_attacks(PieceType pt, Color c, int sq, Bitboard occ) noexcept {
    const Square s(sq);
    switch (pt.internal()) {
        case PieceType::underlying::PAWN:   return chess::attacks::pawn(c, s);
        case PieceType::underlying::KNIGHT: return chess::attacks::knight(s);
        case PieceType::underlying::BISHOP: return chess::attacks::bishop(s, occ);
        case PieceType::underlying::ROOK:   return chess::attacks::rook(s, occ);
        case PieceType::underlying::QUEEN:  return chess::attacks::queen(s, occ);
        case PieceType::underlying::KING:   return chess::attacks::king(s);
        default:                            return Bitboard(0ULL);
    }
}

// Effective destination square for a move (handling chess.hpp king-captures-rook castling encoding)
inline int effective_dest_sq(const Move& move, Color mover) noexcept {
    if (move.typeOf() == Move::CASTLING) {
        const bool kingside = move.to().index() > move.from().index();
        return Square::castling_king_square(kingside, mover).index();
    }
    return move.to().index();
}

// Non-inline geometry / validation routines in board_geom.cpp
Bitboard all_attackers_to(const Board& board, int sq, Bitboard occ) noexcept;
Bitboard xray_attackers_to(const Board& board, Color atk_c, int sq) noexcept;
int      least_valuable_attacker_sq(const Board& board, Bitboard candidates, Color c, int& out_pt) noexcept;
Bitboard squares_between(int sq1, int sq2) noexcept;
bool     are_collinear(int a, int b, int c) noexcept;
Bitboard abs_pinned_mask(const Board& board, Color c) noexcept;

bool parse_and_validate_fen(std::string_view fen, Board& out_board, std::string& err_msg);
bool is_valid_uci_syntax(std::string_view uci) noexcept;

} // namespace telemetry::geom

#endif // CHESS_TELEMETRY_BOARD_GEOM_H
