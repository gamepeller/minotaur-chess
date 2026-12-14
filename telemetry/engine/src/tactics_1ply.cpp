// PROVENANCE: CUSTOM_1PLY_TELEMETRY
// Searchless 1-ply board-fact bitboards, tactical flags, enemy check/mate-in-1 scan,
// and legal-move ledger (`moves[]`). Zero Arasan HCE dependencies.

#include "tactics_1ply.h"
#include "board_geom.h"
#include "preview_diff.h"
#include "see.h"

#include <algorithm>
#include <array>
#include <string>
#include <vector>

namespace telemetry {

namespace {

using namespace telemetry::geom;
using chess::Bitboard;
using chess::Board;
using chess::Color;
using chess::Move;
using chess::Movelist;
using chess::Piece;
using chess::PieceType;
using chess::Square;

// Compute 0..3 visual shelter pips (intact shield pawns in front of king)
int compute_shelter_pips(const Board& board, int c) noexcept {
    const int ksq = board.kingSq(idx_to_color(c)).index();
    const int kr1 = rel_rank1(ksq, c);
    if (kr1 > 2) return 0;
    int kf0 = sq_file0(ksq);
    if (kf0 == 0) kf0 = 1;
    if (kf0 == 7) kf0 = 6;
    const Bitboard own_pawns = board.pieces(PieceType::PAWN, idx_to_color(c));
    int pips = 0;
    for (int f = kf0 - 1; f <= kf0 + 1; ++f) {
        const int s1 = make_sq(f, kr1 + 1, c);
        const int s2 = make_sq(f, kr1 + 2, c);
        if (own_pawns.check(s1) || own_pawns.check(s2)) {
            ++pips;
        }
    }
    return std::min(3, pips);
}

// Compute legal moves for BOTH sides (using makeNullMove on a copy for ~stm).
// Note: ~stm's king is guaranteed not in check in any validated chess position.
void generate_both_sides_legal_moves(
    const Board& board,
    std::array<Movelist, 2>& out_moves
) {
    const Color stm = board.sideToMove();
    chess::movegen::legalmoves(out_moves[color_idx(stm)], board);

    Board flipped = board;
    flipped.makeNullMove();
    Movelist raw_opp;
    chess::movegen::legalmoves(raw_opp, flipped);
    // When `stm` is in check, null-move generation lets `~stm` pseudo-capture `stm`'s king.
    // Strip any king-capture move so mobility and best_capture_see_cp stay strictly legal.
    const Square stm_ksq = board.kingSq(stm);
    out_moves[color_idx(~stm)].clear();
    for (const Move& mv : raw_opp) {
        if (mv.to() == stm_ksq) continue;
        out_moves[color_idx(~stm)].add(mv);
    }
}

// Compute safe_move_count for each piece (and side total) given legal moves for both sides
void compute_piece_mobility_counts(
    const Board& board,
    const std::array<Movelist, 2>& side_moves,
    const std::array<int, 6>& see_values,
    const std::array<Bitboard, 2>& abs_pins,
    std::array<int, 64>& out_legal_cnt,
    std::array<int, 64>& out_safe_cnt,
    std::array<int, 2>& out_side_safe_total
) {
    out_legal_cnt.fill(0);
    out_safe_cnt.fill(0);
    out_side_safe_total = {0, 0};

    for (int c = 0; c < 2; ++c) {
        const Color mover = idx_to_color(c);
        for (const Move& mv : side_moves[c]) {
            const int from_sq = mv.from().index();
            const int to_sq = effective_dest_sq(mv, mover);
            const Piece p = board.at(Square(from_sq));
            const int pti = pt_idx(p.type());
            if (pti < 0) continue;

            out_legal_cnt[from_sq]++;

            int cap_pt = -1;
            const bool is_ep = (mv.typeOf() == Move::ENPASSANT);
            if (is_ep) {
                cap_pt = 0;
            } else if (mv.typeOf() != Move::CASTLING) {
                const Piece cap = board.at(Square(to_sq));
                if (cap != Piece::NONE) cap_pt = pt_idx(cap.type());
            }
            const int promo_pt = (mv.typeOf() == Move::PROMOTION) ? pt_idx(mv.promotionType()) : -1;

            int see = 0;
            if (mv.typeOf() == Move::CASTLING) {
                see = 0; // castling is always legal and king-safe
            } else {
                see = compute_see_move(board, mover, from_sq, to_sq, pti, cap_pt, promo_pt, is_ep, see_values, abs_pins);
            }
            if (see >= 0) {
                out_safe_cnt[from_sq]++;
                if (pti >= 1 && pti <= 4) {
                    out_side_safe_total[c]++;
                }
            }
        }
    }
}

} // namespace

TacticsContext populate_tactics_1ply(
    const Board& board,
    const std::array<int, 6>& see_piece_values_cp,
    bool include_moves,
    AnalysisReport& report
) {
    TacticsContext ctx;

    const Color stm = board.sideToMove();
    const int stm_idx = color_idx(stm);

    report.fen = board.getFen();
    report.side_to_move = static_cast<int8_t>(stm_idx);
    report.in_check = board.inCheck();

    generate_both_sides_legal_moves(board, ctx.legal_moves);

    // Status
    if (ctx.legal_moves[stm_idx].empty()) {
        report.status = report.in_check ? "checkmate" : "stalemate";
    } else if (board.isInsufficientMaterial()) {
        report.status = "insufficient";
    } else if (board.isHalfMoveDraw()) {
        report.status = "fifty_move";
    } else {
        report.status = "ongoing";
    }

    ctx.pawn_att = {
        all_pawn_attacks(board, 0),
        all_pawn_attacks(board, 1)
    };
    ctx.abs_pins = {
        abs_pinned_mask(board, Color::WHITE),
        abs_pinned_mask(board, Color::BLACK)
    };
    ctx.ksq = {
        board.kingSq(Color::WHITE).index(),
        board.kingSq(Color::BLACK).index()
    };
    ctx.kzone = {
        king_zone_mask(ctx.ksq[0], 0),
        king_zone_mask(ctx.ksq[1], 1)
    };
    ctx.knear = {
        king_near_proximity(ctx.ksq[0]),
        king_near_proximity(ctx.ksq[1])
    };

    // Precompute per-piece legal & safe move counts
    std::array<int, 64> piece_legal_cnt{};
    std::array<int, 64> piece_safe_cnt{};
    std::array<int, 2> side_safe_total{};
    compute_piece_mobility_counts(
        board, ctx.legal_moves, see_piece_values_cp, ctx.abs_pins,
        piece_legal_cnt, piece_safe_cnt, side_safe_total
    );

    // ------------------------------------------------------------------------
    // 1. Populate squares[64] attack maps, x-rays, LVA, flags & pieces[] skeleton
    // ------------------------------------------------------------------------
    const Bitboard w_pawns = board.pieces(PieceType::PAWN, Color::WHITE);
    const Bitboard b_pawns = board.pieces(PieceType::PAWN, Color::BLACK);

    // Stockfish-style space rear masks (squares behind own pawns on c..f)
    uint64_t behind_w_pawns = 0ULL;
    {
        uint64_t p = w_pawns.getBits();
        p = (p >> 8) | (p >> 16) | (p >> 24);
        behind_w_pawns = p;
    }
    uint64_t behind_b_pawns = 0ULL;
    {
        uint64_t p = b_pawns.getBits();
        p = (p << 8) | (p << 16) | (p << 24);
        behind_b_pawns = p;
    }

    report.pieces.reserve(32);

    for (int sq = 0; sq < 64; ++sq) {
        SquareReport& sr = report.squares[sq];
        sr.sq = static_cast<int8_t>(sq);

        const Piece p = board.at(Square(sq));
        if (p != Piece::NONE) {
            sr.piece_color = static_cast<int8_t>(color_idx(p.color()));
            sr.piece_type  = static_cast<int8_t>(pt_idx(p.type()));

            ctx.sq_to_piece_idx[sq] = static_cast<int>(report.pieces.size());
            PieceReport pr;
            pr.sq = static_cast<int8_t>(sq);
            pr.color = sr.piece_color;
            pr.type = sr.piece_type;
            pr.legal_move_count = piece_legal_cnt[sq];
            pr.safe_move_count = piece_safe_cnt[sq];
            report.pieces.push_back(std::move(pr));
        }

        const Bitboard aw = chess::attacks::attackers(board, Color::WHITE, Square(sq));
        const Bitboard ab = chess::attacks::attackers(board, Color::BLACK, Square(sq));
        const Bitboard xw = xray_attackers_to(board, Color::WHITE, sq);
        const Bitboard xb = xray_attackers_to(board, Color::BLACK, sq);

        bb_to_sq_vec(aw, sr.attackers_w);
        bb_to_sq_vec(ab, sr.attackers_b);
        bb_to_sq_vec(xw, sr.xray_w);
        bb_to_sq_vec(xb, sr.xray_b);

        sr.control = static_cast<int>(sr.attackers_w.size()) - static_cast<int>(sr.attackers_b.size());

        int lva_pt_w = -1, lva_pt_b = -1;
        least_valuable_attacker_sq(board, aw, Color::WHITE, lva_pt_w);
        least_valuable_attacker_sq(board, ab, Color::BLACK, lva_pt_b);
        sr.lva_w = static_cast<int8_t>(lva_pt_w);
        sr.lva_b = static_cast<int8_t>(lva_pt_b);

        const int r0 = sq_rank0(sq);
        const uint64_t sq_bit = 1ULL << sq;
        sr.flags.pawn_attacked_by_w = ctx.pawn_att[0].check(sq);
        sr.flags.pawn_attacked_by_b = ctx.pawn_att[1].check(sq);

        // Hole for White: ranks 3..6 (r0 in 2..5) unreachable by any White pawn from behind
        sr.flags.hole_for_w = (r0 >= 2 && r0 <= 5) && ((pawn_support_behind_mask(sq, 0) & w_pawns.getBits()) == 0);
        sr.flags.hole_for_b = (r0 >= 2 && r0 <= 5) && ((pawn_support_behind_mask(sq, 1) & b_pawns.getBits()) == 0);

        // Outpost candidate squares matching Arasan Scoring::outpost():
        // relative rank >= 5 and no enemy pawns on adjacent files strictly ahead.
        // Own-pawn support is independently exposed via flags.pawn_attacked_by_w/b.
        sr.flags.outpost_for_w = (rel_rank1(sq, 0) > 4) &&
                                 ((outpost_enemy_pawn_mask(sq, 0) & b_pawns.getBits()) == 0);
        sr.flags.outpost_for_b = (rel_rank1(sq, 1) > 4) &&
                                 ((outpost_enemy_pawn_mask(sq, 1) & w_pawns.getBits()) == 0);

        sr.flags.king_zone_w = ctx.kzone[0].check(sq);
        sr.flags.king_zone_b = ctx.kzone[1].check(sq);
        sr.flags.space_w = ((kSpaceMaskW & sq_bit) != 0) && ((behind_w_pawns & sq_bit) != 0) && !sr.flags.pawn_attacked_by_b;
        sr.flags.space_b = ((kSpaceMaskB & sq_bit) != 0) && ((behind_b_pawns & sq_bit) != 0) && !sr.flags.pawn_attacked_by_w;
        sr.flags.center = (kCenterMask & sq_bit) != 0;
        sr.flags.extended_center = (kExtendedCenterMask & sq_bit) != 0;

        if (sr.flags.space_w) report.sides[0].space++;
        if (sr.flags.space_b) report.sides[1].space++;
    }

    // ------------------------------------------------------------------------
    // 2. Populate piece tactics: attackers, defenders, xrays, pins, sole defenders, SEE
    // ------------------------------------------------------------------------
    std::array<std::vector<int8_t>, 64> sole_def_map;

    for (PieceReport& pr : report.pieces) {
        const int sq = pr.sq;
        const int c = pr.color;
        const Color own_c = idx_to_color(c);
        const Color opp_c = ~own_c;
        const SquareReport& sr = report.squares[sq];

        pr.attackers      = (c == 0) ? sr.attackers_b : sr.attackers_w;
        pr.defenders      = (c == 0) ? sr.attackers_w : sr.attackers_b;
        pr.xray_attackers = (c == 0) ? sr.xray_b      : sr.xray_w;
        pr.xray_defenders = (c == 0) ? sr.xray_w      : sr.xray_b;

        bb_to_sq_vec(piece_attacks(idx_to_pt(pr.type), own_c, sq, board.occ()), pr.attacks);

        if (pr.type != 5) {
            pr.is_loose   = pr.defenders.empty();
            pr.is_hanging = !pr.attackers.empty() && pr.defenders.empty();
            if (pr.defenders.size() == 1) {
                sole_def_map[pr.defenders[0]].push_back(static_cast<int8_t>(sq));
            }
        }

        // Detect absolute pin (to own king) or relative pin (to higher-value friendly piece)
        if (pr.type != 5) {
            const int my_ksq = ctx.ksq[c];
            const Bitboard occ = board.occ();
            const Bitboard opp_b = board.pieces(PieceType::BISHOP, opp_c) | board.pieces(PieceType::QUEEN, opp_c);
            const Bitboard opp_r = board.pieces(PieceType::ROOK, opp_c)   | board.pieces(PieceType::QUEEN, opp_c);

            // Absolute pin check (reports ALL pinned pieces, including pawns, for HUD truth)
            bool found_abs = false;
            if (ctx.abs_pins[c].check(sq)) {
                Bitboard occ_no_me = occ;
                occ_no_me.clear(sq);
                Bitboard diag_p = (chess::attacks::bishop(Square(my_ksq), occ_no_me) & ~chess::attacks::bishop(Square(my_ksq), occ)) & opp_b;
                Bitboard orth_p = (chess::attacks::rook(Square(my_ksq), occ_no_me)   & ~chess::attacks::rook(Square(my_ksq), occ)) & opp_r;
                Bitboard pinners = diag_p | orth_p;
                while (pinners) {
                    const int psq = pinners.pop();
                    if (squares_between(my_ksq, psq).check(sq)) {
                        pr.pin = PinData{true, static_cast<int8_t>(psq), static_cast<int8_t>(my_ksq)};
                        found_abs = true;
                        break;
                    }
                }
            }

            // Relative pin check (enemy slider directly attacks `sq`, and directly behind `sq` on the same ray is a strictly higher-value friendly piece)
            if (!found_abs) {
                const int my_val = see_piece_values_cp[pr.type];
                int best_target_val = -1;
                PinData best_rel{};
                for (int8_t asq : pr.attackers) {
                    const Piece ap = board.at(Square(asq));
                    const int apt = pt_idx(ap.type());
                    if (apt != 2 && apt != 3 && apt != 4) continue; // slider only

                    Bitboard occ_no_me = occ;
                    occ_no_me.clear(sq);
                    const Bitboard ray_before = piece_attacks(ap.type(), opp_c, asq, occ);
                    const Bitboard ray_after  = piece_attacks(ap.type(), opp_c, asq, occ_no_me);
                    Bitboard behind = (ray_after & ~ray_before) & board.us(own_c);
                    while (behind) {
                        const int tsq = behind.pop();
                        const int tpt = pt_idx(board.at(Square(tsq)).type());
                        if (tpt < 0 || tpt == 5) continue; // king is already abs pin
                        if (squares_between(asq, tsq).check(sq)) {
                            const int tval = see_piece_values_cp[tpt];
                            if (tval > my_val && tval > best_target_val) {
                                best_target_val = tval;
                                best_rel = PinData{false, asq, static_cast<int8_t>(tsq)};
                            }
                        }
                    }
                }
                if (best_target_val > 0) {
                    pr.pin = best_rel;
                }
            }
        }

        // Exposure SEE: max SEE gain the opponent can achieve by capturing this piece right now
        if (pr.type != 5 && !pr.attackers.empty()) {
            int max_loss = 0;
            for (int8_t asq : pr.attackers) {
                const int apt = pt_idx(board.at(Square(asq)).type());
                // Skip opponent piece if it's absolutely pinned off the capture ray
                if (ctx.abs_pins[1 - c].check(asq)) {
                    if (!are_collinear(ctx.ksq[1 - c], asq, sq)) continue;
                }
                const bool promo = (apt == 0 && (sq_rank0(sq) == 0 || sq_rank0(sq) == 7));
                const int see = compute_see_move(
                    board, opp_c, asq, sq, apt, pr.type, promo ? 4 : -1, false, see_piece_values_cp, ctx.abs_pins
                );
                if (see > max_loss) {
                    max_loss = see;
                }
            }
            pr.exposure_see_cp = max_loss;
        }
    }

    // Assign sole_defender_of and overloaded
    for (PieceReport& pr : report.pieces) {
        pr.sole_defender_of = sole_def_map[pr.sq];
        int attacked_sole_cnt = 0;
        for (int8_t tsq : pr.sole_defender_of) {
            const int tidx = ctx.sq_to_piece_idx[tsq];
            if (tidx >= 0 && !report.pieces[tidx].attackers.empty()) {
                ++attacked_sole_cnt;
            }
        }
        pr.overloaded = (attacked_sole_cnt >= 2);
    }

    // Best capture SEE per piece (using each side's legal moves)
    for (int c = 0; c < 2; ++c) {
        const Color mover = idx_to_color(c);
        for (const Move& mv : ctx.legal_moves[c]) {
            if (mv.typeOf() == Move::CASTLING) continue;
            const int from_sq = mv.from().index();
            const int to_sq = mv.to().index();
            const bool is_ep = (mv.typeOf() == Move::ENPASSANT);
            const Piece cap = board.at(Square(to_sq));
            if (!is_ep && cap == Piece::NONE) continue;

            const int cap_pt = is_ep ? 0 : pt_idx(cap.type());
            const int moved_pt = pt_idx(board.at(Square(from_sq)).type());
            const int promo_pt = (mv.typeOf() == Move::PROMOTION) ? pt_idx(mv.promotionType()) : -1;
            const int see = compute_see_move(
                board, mover, from_sq, to_sq, moved_pt, cap_pt, promo_pt, is_ep, see_piece_values_cp, ctx.abs_pins
            );
            const int pidx = ctx.sq_to_piece_idx[from_sq];
            if (pidx >= 0 && see > report.pieces[pidx].best_capture_see_cp) {
                report.pieces[pidx].best_capture_see_cp = see;
            }
        }
    }

    // ------------------------------------------------------------------------
    // 3. Side-level non-HCE factual metadata, flight squares, safe checks & mate-in-1
    // ------------------------------------------------------------------------
    for (int c = 0; c < 2; ++c) {
        SideReport& sr = report.sides[c];
        const Color col = idx_to_color(c);
        const Color opp = ~col;
        const int atk_c = 1 - c;

        const Bitboard own_bishops_bp = board.pieces(PieceType::BISHOP, col);
        sr.bishop_pair =
            ((own_bishops_bp.getBits() & kLightSquares) != 0ULL) &&
            ((own_bishops_bp.getBits() & kDarkSquares) != 0ULL);
        sr.castle_k = board.castlingRights().has(col, Board::CastlingRights::Side::KING_SIDE);
        sr.castle_q = board.castlingRights().has(col, Board::CastlingRights::Side::QUEEN_SIDE);

        const uint64_t back_rank = (c == 0) ? kRank1 : kRank8;
        const Bitboard all_minors = board.pieces(PieceType::KNIGHT, col) | board.pieces(PieceType::BISHOP, col);
        sr.minors_off_back_rank = (all_minors & ~Bitboard(back_rank)).count();

        const int my_ksq = ctx.ksq[c];
        const bool king_on_castled_sq =
            (c == 0) ? (my_ksq == 6 || my_ksq == 7 || my_ksq == 1 || my_ksq == 2)
                     : (my_ksq == 62 || my_ksq == 63 || my_ksq == 57 || my_ksq == 58);
        sr.castled = king_on_castled_sq && !sr.castle_k && !sr.castle_q;
        sr.king_sq = static_cast<int8_t>(my_ksq);
        sr.safe_mobility_total = side_safe_total[c];
        sr.king_shelter_pips = compute_shelter_pips(board, c);

        // Flight squares for king (all non-friendly-occupied adjacent squares not attacked by opponent,
        // removing the king itself from occupancy so X-ray slider checks along the check ray are caught).
        const Bitboard occ_without_king = board.occ() ^ Bitboard::fromSquare(my_ksq);
        Bitboard kflight = chess::attacks::king(Square(my_ksq)) & ~board.us(col);
        while (kflight) {
            const int fsq = kflight.pop();
            if (!(all_attackers_to(board, fsq, occ_without_king) & board.us(opp))) {
                sr.king_flight_squares.push_back(static_cast<int8_t>(fsq));
            }
        }

        // Pawn islands count
        uint8_t pfiles = 0;
        Bitboard own_pawns = board.pieces(PieceType::PAWN, col);
        while (own_pawns) {
            pfiles |= static_cast<uint8_t>(1u << sq_file0(own_pawns.pop()));
        }
        int islands = 0;
        bool in_island = false;
        for (int f = 0; f < 8; ++f) {
            const bool has_p = (pfiles & (1u << f)) != 0;
            if (has_p && !in_island) {
                ++islands;
                in_island = true;
            } else if (!has_p) {
                in_island = false;
            }
        }
        sr.pawn_islands = islands;

        // Connected rooks: >= 2 rooks on same rank or file with empty squares between
        {
            const Bitboard own_rooks = board.pieces(PieceType::ROOK, col);
            std::vector<int> rook_sqs;
            Bitboard rbb = own_rooks;
            while (rbb) {
                rook_sqs.push_back(rbb.pop());
            }
            bool connected = false;
            for (size_t i = 0; i < rook_sqs.size() && !connected; ++i) {
                for (size_t j = i + 1; j < rook_sqs.size(); ++j) {
                    const int a = rook_sqs[i];
                    const int b = rook_sqs[j];
                    if ((sq_rank0(a) == sq_rank0(b) || sq_file0(a) == sq_file0(b)) &&
                        (squares_between(a, b) & board.occ()) == Bitboard(0ULL)) {
                        connected = true;
                        break;
                    }
                }
            }
            sr.rooks_connected = connected;
        }

        // Fixed (rammed/blocked) pawns & candidate passed pawns (100% static, check-independent)
        {
            const Bitboard my_pawns_bb = board.pieces(PieceType::PAWN, col);
            const Bitboard opp_pawns_bb = board.pieces(PieceType::PAWN, opp);
            const uint64_t my_pawns_bits = my_pawns_bb.getBits();
            const uint64_t opp_pawns_bits = opp_pawns_bb.getBits();
            const Square ep_sq = board.enpassantSq();
            const bool is_stm_col = (col == board.sideToMove());

            // Fixed pawns (strictly structural pawn-vs-pawn fixation):
            // Scan front-to-back per file so a rear doubled pawn is only fixed when the front own pawn is fixed.
            // A pawn with an active diagonal capture lever (including en passant when to move) is not fixed.
            uint64_t fixed_bits = 0ULL;
            for (int step = 0; step < 6; ++step) {
                const int r0 = (c == 0) ? (6 - step) : (1 + step);
                for (int f0 = 0; f0 < 8; ++f0) {
                    const int psq = r0 * 8 + f0;
                    if ((my_pawns_bits & (1ULL << psq)) == 0ULL) continue;
                    const int ahead = (c == 0) ? (psq + 8) : (psq - 8);
                    const Piece front_piece = board.at(Square(ahead));
                    if (front_piece == Piece::NONE || front_piece.type() != PieceType::PAWN) continue;

                    const Bitboard pawn_att = chess::attacks::pawn(col, Square(psq));
                    const bool has_diag_capture =
                        ((pawn_att & board.us(opp)) != Bitboard(0ULL)) ||
                        (is_stm_col && ep_sq != Square::NO_SQ && pawn_att.check(ep_sq.index()));
                    if (has_diag_capture) continue;

                    const bool rammed_by_enemy_pawn = (front_piece.color() == opp);
                    const bool blocked_by_fixed_own_pawn =
                        (front_piece.color() == col) && ((fixed_bits & (1ULL << ahead)) != 0ULL);
                    if (rammed_by_enemy_pawn || blocked_by_fixed_own_pawn) {
                        fixed_bits |= (1ULL << psq);
                    }
                }
            }
            bb_to_sq_vec(Bitboard(fixed_bits), sr.fixed_pawns);

            Bitboard pbb = my_pawns_bb;
            while (pbb) {
                const int psq = pbb.pop();

                // Candidate passed pawn: frontmost own pawn on file, not already passed,
                // zero opposing pawns ahead on same file, >= 1 enemy sentry ahead on adjacent files,
                // and for every sentry rank S, own adjacent-file helpers on ranks 2..(S - 2)
                // (which can defend the lever square at S - 1) >= sentries on ranks <= S.
                const uint64_t ahead_same_file = file_ahead_mask(psq, c);
                const bool is_frontmost = (ahead_same_file & my_pawns_bits) == 0ULL;
                const bool no_opp_same_file = (ahead_same_file & opp_pawns_bits) == 0ULL;
                const uint64_t sentries_bits = outpost_enemy_pawn_mask(psq, c) & opp_pawns_bits;
                if (is_frontmost && no_opp_same_file && sentries_bits != 0ULL) {
                    int sentry_rank_counts[9] = {0};
                    Bitboard sbb(sentries_bits);
                    while (sbb) {
                        const int ssq = sbb.pop();
                        const int r1 = rel_rank1(ssq, c);
                        if (r1 >= 2 && r1 <= 7) {
                            sentry_rank_counts[r1] += 1;
                        }
                    }

                    const uint64_t adj_own_pawns = adjacent_files_mask(sq_file0(psq)) & my_pawns_bits;
                    int helper_rank_counts[9] = {0};
                    Bitboard hbb(adj_own_pawns);
                    while (hbb) {
                        const int hsq = hbb.pop();
                        const int r1 = rel_rank1(hsq, c);
                        if (r1 >= 2 && r1 <= 7) {
                            helper_rank_counts[r1] += 1;
                        }
                    }

                    bool qualifies = true;
                    int cumulative_sentries = 0;
                    for (int s_r1 = 2; s_r1 <= 7; ++s_r1) {
                        if (sentry_rank_counts[s_r1] == 0) continue;
                        cumulative_sentries += sentry_rank_counts[s_r1];
                        int eligible_helpers = 0;
                        for (int h_r1 = 2; h_r1 <= s_r1 - 2; ++h_r1) {
                            eligible_helpers += helper_rank_counts[h_r1];
                        }
                        if (eligible_helpers < cumulative_sentries) {
                            qualifies = false;
                            break;
                        }
                    }

                    if (qualifies) {
                        sr.candidate_passed_pawns.push_back(static_cast<int8_t>(psq));
                    }
                }
            }
        }

        // Raw color-complex geometry (0=light, 1=dark) — zero quality labels
        {
            const uint64_t my_bishops_bits = board.pieces(PieceType::BISHOP, col).getBits();
            const uint64_t my_pawns_bits = board.pieces(PieceType::PAWN, col).getBits();
            const uint64_t opp_pawns_bits = board.pieces(PieceType::PAWN, opp).getBits();
            uint64_t my_fixed_bits = 0ULL;
            for (int8_t fsq : sr.fixed_pawns) {
                my_fixed_bits |= (1ULL << fsq);
            }

            const uint64_t masks[2] = {kLightSquares, kDarkSquares};
            const int sign = (c == 0) ? 1 : -1;
            for (int ci = 0; ci < 2; ++ci) {
                ColorComplexReport& cc = sr.color_complex[ci];
                const uint64_t cmask = masks[ci];
                bb_to_sq_vec(Bitboard(my_bishops_bits & cmask), cc.bishops);
                bb_to_sq_vec(Bitboard(my_pawns_bits & cmask), cc.pawns);
                bb_to_sq_vec(Bitboard(my_fixed_bits & cmask), cc.fixed_pawns);
                bb_to_sq_vec(Bitboard(opp_pawns_bits & cmask), cc.enemy_pawns);
                cc.holes.clear();
                cc.control_net = 0;
                cc.center_control_net = 0;
                for (int sq = 0; sq < 64; ++sq) {
                    if ((cmask & (1ULL << sq)) == 0ULL) continue;
                    const SquareReport& sqr = report.squares[sq];
                    const bool is_hole = (c == 0) ? sqr.flags.hole_for_w : sqr.flags.hole_for_b;
                    if (is_hole) {
                        cc.holes.push_back(static_cast<int8_t>(sq));
                    }
                    cc.control_net += sign * sqr.control;
                    if (sqr.flags.center) {
                        cc.center_control_net += sign * sqr.control;
                    }
                }
            }
        }

        // Enemy safe checks and enemy mate-in-1 against `c`'s king
        if (!(c == stm_idx && report.in_check)) {
            const Color atk_col = idx_to_color(atk_c);
            Board base_for_atk = board;
            if (atk_c != stm_idx) {
                base_for_atk.makeNullMove();
            }
            for (const Move& mv : ctx.legal_moves[atk_c]) {
                Board after = base_for_atk;
                after.makeMove(mv);
                if (!after.inCheck()) continue;

                const std::string uci = chess::uci::moveToUci(mv);
                Movelist replies;
                chess::movegen::legalmoves(replies, after);
                if (replies.empty()) {
                    sr.king_enemy_mate_in_1.push_back(uci);
                }

                // Safe check (SEE >= 0)
                if (mv.typeOf() == Move::CASTLING) {
                    const bool kingside = mv.to().index() > mv.from().index();
                    const int rook_from = mv.to().index();
                    const int rook_to = Square::castling_rook_square(kingside, atk_col).index();
                    const int see = compute_see_move(
                        board, atk_col, rook_from, rook_to, 3, -1, -1, false, see_piece_values_cp, ctx.abs_pins
                    );
                    if (see >= 0) {
                        sr.king_enemy_safe_checks.push_back(uci);
                    }
                } else {
                    const int from_sq = mv.from().index();
                    const int to_sq = mv.to().index();
                    const bool is_ep = (mv.typeOf() == Move::ENPASSANT);
                    const int cap_pt = is_ep ? 0 : (board.at(Square(to_sq)) != Piece::NONE ? pt_idx(board.at(Square(to_sq)).type()) : -1);
                    const int moved_pt = pt_idx(board.at(Square(from_sq)).type());
                    const int promo_pt = (mv.typeOf() == Move::PROMOTION) ? pt_idx(mv.promotionType()) : -1;
                    const int see = compute_see_move(
                        board, atk_col, from_sq, to_sq, moved_pt, cap_pt, promo_pt, is_ep, see_piece_values_cp, ctx.abs_pins
                    );
                    if (see >= 0) {
                        sr.king_enemy_safe_checks.push_back(uci);
                    }
                }
            }
            std::sort(sr.king_enemy_safe_checks.begin(), sr.king_enemy_safe_checks.end());
            std::sort(sr.king_enemy_mate_in_1.begin(), sr.king_enemy_mate_in_1.end());
        }
    }

    // ------------------------------------------------------------------------
    // 3b. Per-bishop raw pawn-color context (objective, zero quality labels)
    // ------------------------------------------------------------------------
    for (PieceReport& pr : report.pieces) {
        if (pr.type != 2) continue; // bishops only
        const bool is_light = (kLightSquares & (1ULL << pr.sq)) != 0ULL;
        const int ci = is_light ? 0 : 1;
        const int c = pr.color;
        const int opp_c = 1 - c;
        const ColorComplexReport& own_cc = report.sides[c].color_complex[ci];
        const ColorComplexReport& opp_cc = report.sides[opp_c].color_complex[ci];

        BishopContext bctx;
        bctx.is_light = is_light;
        bctx.unopposed = opp_cc.bishops.empty();
        bctx.same_color_own_pawns = own_cc.pawns;
        bctx.same_color_fixed_pawns = own_cc.fixed_pawns;
        bctx.enemy_same_color_pawns = own_cc.enemy_pawns;

        const int f0 = sq_file0(pr.sq);
        const int r0 = sq_rank0(pr.sq);
        if (f0 == r0) {
            bctx.on_long_diagonal = "a1-h8";
        } else if (f0 + r0 == 7) {
            bctx.on_long_diagonal = "h1-a8";
        } else {
            bctx.on_long_diagonal = nullptr;
        }
        pr.bishop_context = std::move(bctx);
    }

    // ------------------------------------------------------------------------
    // 3c. Category A 0-ply ray tactics: masked slider batteries & skewers
    // ------------------------------------------------------------------------
    {
        auto skewer_tier = [](int pt) noexcept -> int {
            switch (pt) {
                case 5: return 4; // King
                case 4: return 3; // Queen
                case 3: return 2; // Rook
                case 2:           // Bishop
                case 1: return 1; // Knight
                default: return 0;
            }
        };

        const Bitboard occ = board.occ();
        for (int c = 0; c < 2; ++c) {
            const Color col = idx_to_color(c);
            const Color opp = ~col;

            // Eligible enemy targets for masked batteries: K, Q, R, or undefended N/B
            uint64_t battery_targets_bits =
                (board.pieces(PieceType::KING, opp) |
                 board.pieces(PieceType::QUEEN, opp) |
                 board.pieces(PieceType::ROOK, opp)).getBits();
            for (const PieceReport& tp : report.pieces) {
                if (tp.color == (1 - c) && (tp.type == 1 || tp.type == 2) && tp.is_loose) {
                    battery_targets_bits |= (1ULL << tp.sq);
                }
            }
            const Bitboard battery_targets(battery_targets_bits);

            const Bitboard sliders =
                board.pieces(PieceType::BISHOP, col) |
                board.pieces(PieceType::ROOK, col) |
                board.pieces(PieceType::QUEEN, col);

            Bitboard sbb = sliders;
            while (sbb) {
                const int s_sq = sbb.pop();
                const Piece sp = board.at(Square(s_sq));
                const PieceType spt = sp.type();

                // 1) Masked slider batteries: exactly 1 friendly blocker between slider and target
                //    where the blocker does not itself directly attack the target AND has at least
                //    one legal move that actually vacates the slider-to-target ray.
                Bitboard empty_targets = piece_attacks(spt, col, s_sq, Bitboard(0ULL)) & battery_targets;
                while (empty_targets) {
                    const int t_sq = empty_targets.pop();
                    const Bitboard between_bb = squares_between(s_sq, t_sq);
                    const Bitboard between_occ = between_bb & occ;
                    if (between_occ.count() != 1) continue;
                    const int b_sq = between_occ.lsb();
                    if (!board.us(col).check(b_sq)) continue;

                    const Piece bp = board.at(Square(b_sq));
                    if (piece_attacks(bp.type(), col, b_sq, occ).check(t_sq)) continue;

                    bool blocker_can_vacate = false;
                    for (const Move& mv : ctx.legal_moves[c]) {
                        if (mv.from().index() != b_sq) continue;
                        const int dest = effective_dest_sq(mv, col);
                        if (!between_bb.check(dest) && dest != t_sq) {
                            blocker_can_vacate = true;
                            break;
                        }
                    }
                    if (!blocker_can_vacate) continue;

                    const Piece tp = board.at(Square(t_sq));
                    report.tactics.masked_batteries.push_back(MaskedBattery{
                        static_cast<int8_t>(c),
                        static_cast<int8_t>(s_sq),
                        static_cast<int8_t>(b_sq),
                        static_cast<int8_t>(t_sq),
                        tp.type() == PieceType::KING,
                    });
                }

                // 2) Skewers: slider (not pinned off-ray) threatens an enemy R/Q/K front piece
                //    with an enemy N..Q directly behind it along the same ray (front > behind, or
                //    equal tier when the attacking slider is strictly cheaper than the front piece).
                const int s_tier = skewer_tier(pt_idx(spt));
                const Bitboard ray_before = piece_attacks(spt, col, s_sq, occ);
                Bitboard front_bb = ray_before & board.us(opp);
                while (front_bb) {
                    const int f_sq = front_bb.pop();
                    if (ctx.abs_pins[c].check(s_sq) && !are_collinear(ctx.ksq[c], s_sq, f_sq)) {
                        continue;
                    }
                    const int f_pt = pt_idx(board.at(Square(f_sq)).type());
                    const int f_tier = skewer_tier(f_pt);
                    if (f_tier <= 1) continue; // front must be R, Q, or K

                    const int f_pidx = ctx.sq_to_piece_idx[f_sq];
                    const bool front_threatened =
                        (f_pt == 5) ||
                        (s_tier < f_tier) ||
                        (f_pidx >= 0 && report.pieces[f_pidx].exposure_see_cp > 0);
                    if (!front_threatened) continue;

                    Bitboard occ_no_front = occ;
                    occ_no_front.clear(f_sq);
                    const Bitboard ray_after = piece_attacks(spt, col, s_sq, occ_no_front);
                    Bitboard behind_bb = (ray_after & ~ray_before) & board.us(opp);
                    while (behind_bb) {
                        const int behind_sq = behind_bb.pop();
                        if (!squares_between(s_sq, behind_sq).check(f_sq)) continue;
                        const int b_pt = pt_idx(board.at(Square(behind_sq)).type());
                        if (b_pt < 1 || b_pt > 4) continue; // N, B, R, Q behind
                        const int b_tier = skewer_tier(b_pt);
                        if (f_tier > b_tier || (f_tier == b_tier && s_tier < f_tier)) {
                            report.tactics.skewers.push_back(Skewer{
                                static_cast<int8_t>(c),
                                static_cast<int8_t>(s_sq),
                                static_cast<int8_t>(f_sq),
                                static_cast<int8_t>(behind_sq),
                            });
                        }
                    }
                }
            }
        }

        std::sort(
            report.tactics.masked_batteries.begin(),
            report.tactics.masked_batteries.end(),
            [](const MaskedBattery& a, const MaskedBattery& b) {
                if (a.side != b.side) return a.side < b.side;
                if (a.slider != b.slider) return a.slider < b.slider;
                if (a.blocker != b.blocker) return a.blocker < b.blocker;
                return a.target < b.target;
            }
        );
        std::sort(
            report.tactics.skewers.begin(),
            report.tactics.skewers.end(),
            [](const Skewer& a, const Skewer& b) {
                if (a.side != b.side) return a.side < b.side;
                if (a.attacker != b.attacker) return a.attacker < b.attacker;
                if (a.front != b.front) return a.front < b.front;
                return a.behind < b.behind;
            }
        );
    }

    // ------------------------------------------------------------------------
    // 4. Legal-Move Ledger (`moves[]`, flag bit0)
    // ------------------------------------------------------------------------
    if (include_moves) {
        report.moves.reserve(ctx.legal_moves[stm_idx].size());

        std::vector<SquarePair> broken_def;
        std::vector<SquarePair> new_att;
        std::vector<SquarePair> new_def;
        std::vector<UncoveredLine> uncovered;
        std::vector<int8_t> newly_hang;

        for (const Move& mv : ctx.legal_moves[stm_idx]) {
            MoveLedgerEntry entry;
            entry.uci = chess::uci::moveToUci(mv);
            entry.san = chess::uci::moveToSan(board, mv);

            const int from_sq = mv.from().index();
            const int to_sq = effective_dest_sq(mv, stm);
            entry.piece = static_cast<int8_t>(pt_idx(board.at(Square(from_sq)).type()));

            const bool is_ep = (mv.typeOf() == Move::ENPASSANT);
            if (is_ep) {
                entry.capture = 0;
            } else if (mv.typeOf() != Move::CASTLING) {
                const Piece cap = board.at(Square(to_sq));
                if (cap != Piece::NONE) entry.capture = static_cast<int8_t>(pt_idx(cap.type()));
            }
            if (mv.typeOf() == Move::PROMOTION) {
                entry.promotion = static_cast<int8_t>(pt_idx(mv.promotionType()));
            }

            if (mv.typeOf() == Move::CASTLING) {
                entry.dest_see_cp = 0;
            } else {
                entry.dest_see_cp = compute_see_move(
                    board, stm, from_sq, to_sq, entry.piece, entry.capture, entry.promotion, is_ep, see_piece_values_cp, ctx.abs_pins
                );
            }

            Board after = board;
            after.makeMove(mv);
            entry.check = after.inCheck();
            Movelist replies;
            chess::movegen::legalmoves(replies, after);
            if (replies.empty()) {
                entry.mate = entry.check;
                entry.stalemate = !entry.check;
            }

            compute_move_tactical_diff(board, after, mv, stm, broken_def, new_att, new_def, uncovered, newly_hang);
            entry.hangs = newly_hang;
            for (const auto& pair : broken_def) {
                if (std::find(entry.breaks_defense_of.begin(), entry.breaks_defense_of.end(), pair.to) == entry.breaks_defense_of.end()) {
                    entry.breaks_defense_of.push_back(pair.to);
                }
            }
            std::sort(entry.breaks_defense_of.begin(), entry.breaks_defense_of.end());
            for (const auto& line : uncovered) {
                if (std::find(entry.uncovers.begin(), entry.uncovers.end(), line.to) == entry.uncovers.end()) {
                    entry.uncovers.push_back(line.to);
                }
            }
            std::sort(entry.uncovers.begin(), entry.uncovers.end());

            report.moves.push_back(std::move(entry));
        }

        std::sort(report.moves.begin(), report.moves.end(),
                  [](const MoveLedgerEntry& a, const MoveLedgerEntry& b) { return a.uci < b.uci; });
    }

    return ctx;
}

} // namespace telemetry
