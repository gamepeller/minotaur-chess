// PROVENANCE: CUSTOM_1PLY_TELEMETRY
// Searchless 1-ply extensions: king-danger pile-up attribution, fork-rule SEE
// adjustment, and stronger-side-aware multiplicative endgame draw scaling.

#include "telemetry_extensions.h"
#include "board_geom.h"

#include <algorithm>
#include <array>
#include <cstdlib>
#include <functional>
#include <vector>

namespace telemetry {

namespace {

using namespace telemetry::geom;
using chess::Bitboard;
using chess::Board;
using chess::Color;
using chess::PieceType;

// Wrong-color bishop + rook pawn(s) vs bare king (inspired by Arasan Scoring::KBPDraw)
bool is_wrong_bishop_rook_pawn_draw(const Board& board, int c) noexcept {
    const Color col = idx_to_color(c);
    const Color opp = ~col;
    if (board.us(opp).count() != 1) return false; // defender must be bare king

    const int my_b = board.pieces(PieceType::BISHOP, col).count();
    const int my_other = board.pieces(PieceType::KNIGHT, col).count() +
                         board.pieces(PieceType::ROOK, col).count() +
                         board.pieces(PieceType::QUEEN, col).count();
    const Bitboard my_pawns = board.pieces(PieceType::PAWN, col);
    if (my_b != 1 || my_other != 0 || !my_pawns) return false;

    const bool only_a = (my_pawns.getBits() & ~file_mask(0)) == 0ULL;
    const bool only_h = (my_pawns.getBits() & ~file_mask(7)) == 0ULL;
    if (!only_a && !only_h) return false;

    const int pfile0   = only_a ? 0 : 7;
    const int promo_sq = make_sq(pfile0, 8, c);
    const bool promo_light  = (kLightSquares & (1ULL << promo_sq)) != 0ULL;
    const bool bishop_light = (board.pieces(PieceType::BISHOP, col).getBits() & kLightSquares) != 0ULL;
    if (promo_light == bishop_light) return false;

    const int okp = board.kingSq(opp).index();
    const int kp  = board.kingSq(col).index();
    const int front_pawn = (c == 0) ? my_pawns.msb() : my_pawns.lsb();

    if (chebyshev_dist(okp, promo_sq) <= 1) return true;
    if (std::abs(sq_file0(okp) - pfile0) <= 1 &&
        rel_rank1(okp, c) > rel_rank1(front_pawn, c) &&
        rel_rank1(okp, c) > rel_rank1(kp, c)) {
        return true;
    }
    return false;
}

} // namespace

void populate_king_danger_decomp(const HceEvalOutput& hce_out, AnalysisReport& report) {
    for (int def_c = 0; def_c < 2; ++def_c) {
        SideReport& def_sr = report.sides[def_c];
        const HceSideKingDangerInput& kd = hce_out.king_danger[def_c];

        def_sr.king_attack_units = kd.total_units;
        def_sr.king_danger_cp    = kd.total_danger_cp;
        def_sr.king_danger_attackers.clear();

        if (!kd.active || kd.attackers.empty()) {
            def_sr.king_danger_base_sum_cp = 0;
            def_sr.king_danger_multiplier  = 1.0;
            continue;
        }

        int base_sum = 0;
        for (const auto& ra : kd.attackers) {
            const int solo_units = arasan_solo_attacker_units(ra.units, ra.near_hits, kd.ring_sz);
            int base_cp = arasan_king_attack_curve_cp(solo_units, kd.mat_scale);
            if (kd.total_danger_cp < 0 && base_cp == 0) {
                base_cp = -1; // avoid divide-by-zero when sigmoid just starts climbing
            }
            def_sr.king_danger_attackers.push_back(KingDangerAttacker{ra.sq, ra.units, base_cp});
            base_sum += base_cp;
        }

        def_sr.king_danger_base_sum_cp = base_sum;
        if (base_sum < 0 && kd.total_danger_cp < 0) {
            def_sr.king_danger_multiplier = round2(
                std::max(1.0, static_cast<double>(kd.total_danger_cp) / static_cast<double>(base_sum))
            );
        } else {
            def_sr.king_danger_multiplier = 1.0;
        }
    }
}

TacticalSeeAdjustment compute_tactical_see_adjustment(
    const AnalysisReport& report,
    int stm_idx
) noexcept {
    TacticalSeeAdjustment out;
    std::vector<int> stm_exposures;
    stm_exposures.reserve(16);

    for (const PieceReport& pr : report.pieces) {
        if (pr.color == stm_idx) {
            if (pr.best_capture_see_cp > out.max_see_cp) {
                out.max_see_cp = pr.best_capture_see_cp;
            }
            if (pr.exposure_see_cp > 0) {
                stm_exposures.push_back(pr.exposure_see_cp);
            }
        }
    }

    std::sort(stm_exposures.begin(), stm_exposures.end(), std::greater<int>());
    out.second_max_threat_cp = (stm_exposures.size() >= 2) ? stm_exposures[1] : 0;
    const int stm_sign = (stm_idx == 0) ? 1 : -1;
    out.tactical_see_adjustment_cp = stm_sign * (out.max_see_cp - out.second_max_threat_cp);
    return out;
}

DrawScaleResult compute_endgame_draw_scale(
    const Board& board,
    const std::string& status,
    int raw_total_cp
) noexcept {
    // Never scale checkmate
    if (status == "checkmate") {
        return {1.0, nullptr};
    }
    if (status == "stalemate") {
        return {0.0, "stalemate"};
    }
    if (status == "insufficient" || board.isInsufficientMaterial()) {
        return {0.0, "insufficient_material"};
    }
    if (status == "fifty_move") {
        return {0.0, "fifty_move"};
    }

    std::array<int, 2> p{}, n{}, b{}, r{}, q{}, minors{}, majors{}, mat_lvl{};
    for (int c = 0; c < 2; ++c) {
        const Color col = idx_to_color(c);
        p[c] = board.pieces(PieceType::PAWN, col).count();
        n[c] = board.pieces(PieceType::KNIGHT, col).count();
        b[c] = board.pieces(PieceType::BISHOP, col).count();
        r[c] = board.pieces(PieceType::ROOK, col).count();
        q[c] = board.pieces(PieceType::QUEEN, col).count();
        minors[c]  = n[c] + b[c];
        majors[c]  = r[c] + q[c];
        mat_lvl[c] = 3 * minors[c] + 5 * r[c] + 9 * q[c];
    }

    // 1. KNN vs K (pawnless)
    if (p[0] == 0 && p[1] == 0 && majors[0] == 0 && majors[1] == 0) {
        if ((n[0] == 2 && b[0] == 0 && minors[1] == 0) ||
            (n[1] == 2 && b[1] == 0 && minors[0] == 0)) {
            return {0.0, "knn_vs_k"};
        }
    }

    // Identify stronger side `s` (eval-driven, falling back to non-pawn material on exact 0 cp)
    int s = -1;
    if (raw_total_cp > 0) s = 0;
    else if (raw_total_cp < 0) s = 1;
    else if (mat_lvl[0] > mat_lvl[1]) s = 0;
    else if (mat_lvl[1] > mat_lvl[0]) s = 1;

    // 2. Wrong-color bishop + rook pawn(s) vs bare king (only when bishop side is stronger / equal)
    if (s >= 0) {
        if (is_wrong_bishop_rook_pawn_draw(board, s)) {
            return {0.0, "wrong_bishop_rook_pawn"};
        }
    } else {
        if (is_wrong_bishop_rook_pawn_draw(board, 0) || is_wrong_bishop_rook_pawn_draw(board, 1)) {
            return {0.0, "wrong_bishop_rook_pawn"};
        }
    }

    // 3. Stronger side ahead in eval has only K+N, K+B, or bare K (zero pawns -> cannot force win)
    if (raw_total_cp != 0 && s >= 0 && p[s] == 0 && majors[s] == 0 && minors[s] <= 1) {
        return {0.0, "no_mating_material_minor_only"};
    }

    // 4. Drawn material imbalances where the stronger side has 0 pawns
    if (s >= 0 && p[s] == 0) {
        const int w = 1 - s;

        // KR + minor vs KR (stronger side has no pawns)
        if (q[s] == 0 && q[w] == 0 && r[s] == 1 && r[w] == 1 && minors[s] == 1 && minors[w] == 0) {
            return {0.25, "pawnless_kr_minor_vs_kr"};
        }
        // KQ + minor vs KQ (stronger side has no pawns)
        if (r[s] == 0 && r[w] == 0 && q[s] == 1 && q[w] == 1 && minors[s] == 1 && minors[w] == 0) {
            return {0.25, "pawnless_kq_minor_vs_kq"};
        }

        // Completely pawnless theoretical/fortress drawish imbalances (replaces Arasan adjustMaterialScoreNoPawns)
        if (p[w] == 0) {
            // KR vs KB or KN
            if (q[0] == 0 && q[1] == 0 && r[s] == 1 && r[w] == 0 && minors[s] == 0 && minors[w] == 1) {
                return {0.20, "pawnless_kr_vs_minor"};
            }
            // KQ vs KRR / KRB / KRN / KBBN / KBNN (whichever side evaluates ahead)
            const auto is_q_vs_fortress = [&](int q_side, int opp_side) -> bool {
                if (q[q_side] != 1 || r[q_side] != 0 || minors[q_side] != 0 || q[opp_side] != 0) return false;
                if (r[opp_side] == 2 && minors[opp_side] == 0) return true;
                if (r[opp_side] == 1 && minors[opp_side] == 1) return true;
                if (r[opp_side] == 0 && minors[opp_side] == 3 && n[opp_side] >= 1 && b[opp_side] >= 1) return true;
                return false;
            };
            if (is_q_vs_fortress(s, w) || is_q_vs_fortress(w, s)) {
                return {0.20, "pawnless_kq_vs_krr_krb_krn"};
            }
            // KRR vs KRB / KRN / KRBN
            if (q[0] == 0 && q[1] == 0) {
                if ((r[s] == 2 && minors[s] == 0 && r[w] == 1 && minors[w] == 1) ||
                    (r[w] == 2 && minors[w] == 0 && r[s] == 1 && n[s] == 1 && b[s] == 1)) {
                    return {0.20, "pawnless_krr_vs_krb_krn"};
                }
            }
            // KBB vs KB / KR (draw) or KBB vs KN (~50% drawish)
            if (q[0] == 0 && q[1] == 0 && r[s] == 0 && b[s] == 2 && n[s] == 0) {
                if ((r[w] == 0 && b[w] == 1 && n[w] == 0) || (r[w] == 1 && minors[w] == 0)) {
                    return {0.20, "pawnless_kbb_vs_minor_or_rook"};
                }
                if (r[w] == 0 && b[w] == 0 && n[w] == 1) {
                    return {0.50, "pawnless_kbb_vs_minor_or_rook"};
                }
            }
            // KBN vs KN / KB / KR
            if (q[0] == 0 && q[1] == 0 && r[s] == 0 && b[s] == 1 && n[s] == 1) {
                if ((r[w] == 0 && minors[w] == 1) || (r[w] == 1 && minors[w] == 0)) {
                    return {0.25, "pawnless_kbn_vs_minor_or_rook"};
                }
            }
            // KNN vs KN / KB / KR
            if (q[0] == 0 && q[1] == 0 && r[s] == 0 && b[s] == 0 && n[s] == 2) {
                if ((r[w] == 0 && minors[w] == 1) || (r[w] == 1 && minors[w] == 0)) {
                    return {0.15, "pawnless_knn_vs_piece"};
                }
            }
            // KQR vs KQB / KQN
            if (q[s] == 1 && r[s] == 1 && minors[s] == 0 && q[w] == 1 && r[w] == 0 && minors[w] == 1) {
                return {0.20, "pawnless_kqr_vs_kq_minor"};
            }
        }
    }

    // 5. Opposite-colored bishops endgame (pure B+pawns vs B+pawns)
    if (majors[0] == 0 && majors[1] == 0 && n[0] == 0 && n[1] == 0 && b[0] == 1 && b[1] == 1 && (p[0] + p[1]) > 0) {
        const bool w_light = (board.pieces(PieceType::BISHOP, Color::WHITE).getBits() & kLightSquares) != 0ULL;
        const bool b_light = (board.pieces(PieceType::BISHOP, Color::BLACK).getBits() & kLightSquares) != 0ULL;
        if (w_light != b_light) {
            return {0.50, "opposite_colored_bishops"};
        }
    }

    return {1.0, nullptr};
}

void populate_endgame_geometry(
    const Board& board,
    int stm_idx,
    AnalysisReport& report
) {
    report.endgame.passed_pawns.clear();
    report.endgame.opposition = "none";

    const int non_kp_pieces =
        board.pieces(PieceType::KNIGHT).count() +
        board.pieces(PieceType::BISHOP).count() +
        board.pieces(PieceType::ROOK).count() +
        board.pieces(PieceType::QUEEN).count();
    const bool is_pure_pawn_endgame =
        (non_kp_pieces == 0) && (board.pieces(PieceType::PAWN).count() > 0);

    const int wk = board.kingSq(Color::WHITE).index();
    const int bk = board.kingSq(Color::BLACK).index();

    // 1. King opposition (ongoing pure king + pawn endgames only)
    if (is_pure_pawn_endgame && std::string_view(report.status) == "ongoing") {
        const int df = std::abs(sq_file0(wk) - sq_file0(bk));
        const int dr = std::abs(sq_rank0(wk) - sq_rank0(bk));
        const bool white_holds = (stm_idx == 1); // side NOT to move holds opposition
        if ((df == 0 && dr == 2) || (dr == 0 && df == 2)) {
            report.endgame.opposition = white_holds ? "direct_w" : "direct_b";
        } else if (df == 2 && dr == 2) {
            report.endgame.opposition = white_holds ? "diagonal_w" : "diagonal_b";
        } else if ((df % 2 == 0) && (dr % 2 == 0) && (df > 0 || dr > 0)) {
            report.endgame.opposition = white_holds ? "distant_w" : "distant_b";
        }
    }

    // 2. Passed pawn clocks, Rule of the Square, and pawn-endgame key squares
    for (int c = 0; c < 2; ++c) {
        const int opp_ksq = (c == 0) ? bk : wk;
        for (int8_t psq : report.sides[c].passed_pawns) {
            const int f0 = sq_file0(psq);
            const int r1 = rel_rank1(psq, c); // 2..7
            const int promo_sq = make_sq(f0, 8, c);
            const int ahead_sq = make_sq(f0, r1 + 1, c);
            const bool blocked = board.occ().check(ahead_sq);

            const SquareReport& promo_sr = report.squares[promo_sq];
            const bool promo_ctrl = (c == 0)
                ? !promo_sr.attackers_b.empty()
                : !promo_sr.attackers_w.empty();

            // Pawn moves to queen (accounting for initial double-push if both squares clear)
            const bool can_double_push =
                (r1 == 2) && !blocked && !board.occ().check(make_sq(f0, 4, c));
            int steps = can_double_push ? 5 : (8 - r1);
            if (blocked) {
                steps += 1;
            }

            // Exact textbook Rule of the Square (respects blocked 2nd-rank double-push and in-check tempo loss)
            const int eff_r1 = can_double_push ? 3 : r1;
            const int dist = 8 - eff_r1; // 1..6
            const int box_span = (stm_idx == c && !report.in_check) ? dist : (dist + 1);
            const bool ek_in_sq = chebyshev_dist(opp_ksq, promo_sq) <= box_span;

            const int ek_f = sq_file0(opp_ksq);
            int other_f = f0;
            if (ek_f < f0) {
                other_f = std::max(0, f0 - box_span);
            } else if (ek_f > f0) {
                other_f = std::min(7, f0 + box_span);
            } else {
                other_f = (f0 < 4) ? std::min(7, f0 + box_span) : std::max(0, f0 - box_span);
            }
            const int promo_r0 = (c == 0) ? 7 : 0;
            const int other_r0 = (c == 0) ? std::max(0, 7 - box_span) : std::min(7, box_span);
            const int min_f = std::min(f0, other_f);
            const int max_f = std::max(f0, other_f);
            const int min_r = std::min(promo_r0, other_r0);
            const int max_r = std::max(promo_r0, other_r0);

            PassedPawnEndgameInfo info;
            info.side = static_cast<int8_t>(c);
            info.sq = psq;
            info.promo_sq = static_cast<int8_t>(promo_sq);
            info.steps_to_queen = steps;
            info.blocked = blocked;
            info.promo_controlled_by_enemy = promo_ctrl;
            info.rule_of_square = RuleOfSquare{
                static_cast<int8_t>(min_r * 8 + min_f),
                static_cast<int8_t>(max_r * 8 + max_f),
                ek_in_sq,
            };

            // Key squares (pure K+P endgames only)
            if (is_pure_pawn_endgame) {
                auto push_key = [&](int kf, int kr1) {
                    if (kf >= 0 && kf < 8 && kr1 >= 1 && kr1 <= 8) {
                        info.key_squares.push_back(static_cast<int8_t>(make_sq(kf, kr1, c)));
                    }
                };
                if (f0 == 0 || f0 == 7) {
                    const int adj_f = (f0 == 0) ? 1 : 6;
                    push_key(adj_f, 7);
                    push_key(adj_f, 8);
                } else if (r1 <= 4) {
                    for (int kf = f0 - 1; kf <= f0 + 1; ++kf) push_key(kf, r1 + 2);
                } else if (r1 == 5) {
                    for (int kf = f0 - 1; kf <= f0 + 1; ++kf) {
                        push_key(kf, 6);
                        push_key(kf, 7);
                    }
                } else if (r1 == 6) {
                    for (int kf = f0 - 1; kf <= f0 + 1; ++kf) push_key(kf, 7);
                } else {
                    push_key(f0 - 1, 7);
                    push_key(f0 + 1, 7);
                    push_key(f0 - 1, 8);
                    push_key(f0 + 1, 8);
                }
                std::sort(info.key_squares.begin(), info.key_squares.end());
            }

            report.endgame.passed_pawns.push_back(std::move(info));
        }
    }

    std::sort(
        report.endgame.passed_pawns.begin(),
        report.endgame.passed_pawns.end(),
        [](const PassedPawnEndgameInfo& a, const PassedPawnEndgameInfo& b) {
            if (a.side != b.side) return a.side < b.side;
            return a.sq < b.sq;
        }
    );
}

} // namespace telemetry
