// PROVENANCE: SHARED_GEOMETRY
// Ray/attack queries, absolute-pin detection, and strict FEN/UCI validation.

#include "board_geom.h"

namespace telemetry::geom {

Bitboard all_attackers_to(const Board& board, int sq, Bitboard occ) noexcept {
    const Square s(sq);
    const Bitboard pawns_w  = board.pieces(PieceType::PAWN, Color::WHITE);
    const Bitboard pawns_b  = board.pieces(PieceType::PAWN, Color::BLACK);
    const Bitboard knights  = board.pieces(PieceType::KNIGHT);
    const Bitboard kings    = board.pieces(PieceType::KING);
    const Bitboard diag_sl  = board.pieces(PieceType::BISHOP) | board.pieces(PieceType::QUEEN);
    const Bitboard ortho_sl = board.pieces(PieceType::ROOK) | board.pieces(PieceType::QUEEN);

    Bitboard att = 0ULL;
    att |= chess::attacks::pawn(Color::BLACK, s) & pawns_w;
    att |= chess::attacks::pawn(Color::WHITE, s) & pawns_b;
    att |= chess::attacks::knight(s) & knights;
    att |= chess::attacks::king(s) & kings;
    att |= chess::attacks::bishop(s, occ) & diag_sl;
    att |= chess::attacks::rook(s, occ) & ortho_sl;
    return att & occ;
}

Bitboard xray_attackers_to(const Board& board, Color atk_c, int sq) noexcept {
    const Square s(sq);
    const Bitboard occ = board.occ();
    const Bitboard direct_b = chess::attacks::bishop(s, occ);
    const Bitboard direct_r = chess::attacks::rook(s, occ);

    const Bitboard blockers_b = direct_b & occ;
    const Bitboard blockers_r = direct_r & occ;

    const Bitboard diag_sl  = board.pieces(PieceType::BISHOP, atk_c) | board.pieces(PieceType::QUEEN, atk_c);
    const Bitboard ortho_sl = board.pieces(PieceType::ROOK, atk_c)   | board.pieces(PieceType::QUEEN, atk_c);

    const Bitboard xray_b = (chess::attacks::bishop(s, occ & ~blockers_b) & ~direct_b) & diag_sl;
    const Bitboard xray_r = (chess::attacks::rook(s, occ & ~blockers_r)   & ~direct_r) & ortho_sl;
    return xray_b | xray_r;
}

int least_valuable_attacker_sq(const Board& board, Bitboard candidates, Color c, int& out_pt) noexcept {
    for (int p = 0; p < 6; ++p) {
        Bitboard sub = candidates & board.pieces(idx_to_pt(p), c);
        if (sub) {
            out_pt = p;
            return sub.lsb();
        }
    }
    out_pt = -1;
    return -1;
}

Bitboard squares_between(int sq1, int sq2) noexcept {
    const Square s1(sq1), s2(sq2);
    if (chess::attacks::bishop(s1, 0ULL).check(sq2)) {
        return chess::attacks::bishop(s1, Bitboard::fromSquare(sq2)) &
               chess::attacks::bishop(s2, Bitboard::fromSquare(sq1));
    }
    if (chess::attacks::rook(s1, 0ULL).check(sq2)) {
        return chess::attacks::rook(s1, Bitboard::fromSquare(sq2)) &
               chess::attacks::rook(s2, Bitboard::fromSquare(sq1));
    }
    return Bitboard(0ULL);
}

bool are_collinear(int a, int b, int c) noexcept {
    if (a == b || b == c || a == c) return true;
    const Square sa(a), sb(b);
    if (chess::attacks::bishop(sa, 0ULL).check(b) &&
        chess::attacks::bishop(sa, 0ULL).check(c) &&
        chess::attacks::bishop(sb, 0ULL).check(c)) {
        return true;
    }
    if (chess::attacks::rook(sa, 0ULL).check(b) &&
        chess::attacks::rook(sa, 0ULL).check(c) &&
        chess::attacks::rook(sb, 0ULL).check(c)) {
        return true;
    }
    return false;
}

Bitboard abs_pinned_mask(const Board& board, Color c) noexcept {
    const Square ksq = board.kingSq(c);
    const int ksq_i = ksq.index();
    const Bitboard occ = board.occ();
    const Bitboard us_bb = board.us(c);
    const Bitboard opp_b = board.pieces(PieceType::BISHOP, ~c) | board.pieces(PieceType::QUEEN, ~c);
    const Bitboard opp_r = board.pieces(PieceType::ROOK, ~c)   | board.pieces(PieceType::QUEEN, ~c);

    Bitboard pinned = 0ULL;

    Bitboard direct_b = chess::attacks::bishop(ksq, occ) & us_bb;
    Bitboard xray_b = (chess::attacks::bishop(ksq, occ & ~direct_b) & ~chess::attacks::bishop(ksq, occ)) & opp_b;
    while (xray_b) {
        const int pinner_sq = xray_b.pop();
        Bitboard between = squares_between(ksq_i, pinner_sq);
        Bitboard blockers = between & us_bb;
        if (blockers.count() == 1 && (between & occ) == blockers) pinned |= blockers;
    }

    Bitboard direct_r = chess::attacks::rook(ksq, occ) & us_bb;
    Bitboard xray_r = (chess::attacks::rook(ksq, occ & ~direct_r) & ~chess::attacks::rook(ksq, occ)) & opp_r;
    while (xray_r) {
        const int pinner_sq = xray_r.pop();
        Bitboard between = squares_between(ksq_i, pinner_sq);
        Bitboard blockers = between & us_bb;
        if (blockers.count() == 1 && (between & occ) == blockers) pinned |= blockers;
    }

    return pinned;
}

bool parse_and_validate_fen(std::string_view fen, Board& out_board, std::string& err_msg) {
    if (fen.empty()) {
        err_msg = "FEN string is empty";
        return false;
    }
    Board b;
    if (!b.setFen(fen)) {
        err_msg = "Malformed FEN syntax";
        return false;
    }
    if (b.pieces(PieceType::KING, Color::WHITE).count() != 1 ||
        b.pieces(PieceType::KING, Color::BLACK).count() != 1) {
        err_msg = "FEN must contain exactly one white king and one black king";
        return false;
    }
    if (b.pieces(PieceType::PAWN) & Bitboard(kRank1 | kRank8)) {
        err_msg = "FEN contains a pawn on rank 1 or rank 8";
        return false;
    }
    const Color stm = b.sideToMove();
    if (b.isAttacked(b.kingSq(~stm), stm)) {
        err_msg = "Opponent king is already in check (illegal position)";
        return false;
    }
    out_board = b;
    return true;
}

bool is_valid_uci_syntax(std::string_view uci) noexcept {
    if (uci.size() != 4 && uci.size() != 5) return false;
    auto is_file = [](char c) { return c >= 'a' && c <= 'h'; };
    auto is_rank = [](char c) { return c >= '1' && c <= '8'; };
    if (!is_file(uci[0]) || !is_rank(uci[1]) || !is_file(uci[2]) || !is_rank(uci[3])) {
        return false;
    }
    if (uci[0] == uci[2] && uci[1] == uci[3]) return false;
    if (uci.size() == 5) {
        const char p = uci[4];
        if (p != 'n' && p != 'b' && p != 'r' && p != 'q') return false;
    }
    return true;
}

} // namespace telemetry::geom
