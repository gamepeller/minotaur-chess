// PROVENANCE: CONTRACT_ABI
// C ABI and yyjson serializer for minotaur_telemetry.wasm (schema v0.4.0).

#include "telemetry_api.h"
#include "telemetry_core.h"
#include "telemetry_terms.h"

#include "yyjson.h"

#include <cstdlib>
#include <string>
#include <string_view>

namespace {

constexpr const char* kSquareNames[64] = {
    "a1", "b1", "c1", "d1", "e1", "f1", "g1", "h1",
    "a2", "b2", "c2", "d2", "e2", "f2", "g2", "h2",
    "a3", "b3", "c3", "d3", "e3", "f3", "g3", "h3",
    "a4", "b4", "c4", "d4", "e4", "f4", "g4", "h4",
    "a5", "b5", "c5", "d5", "e5", "f5", "g5", "h5",
    "a6", "b6", "c6", "d6", "e6", "f6", "g6", "h6",
    "a7", "b7", "c7", "d7", "e7", "f7", "g7", "h7",
    "a8", "b8", "c8", "d8", "e8", "f8", "g8", "h8",
};

constexpr const char* kPieceLetters[6] = {"P", "N", "B", "R", "Q", "K"};

constexpr const char* kColoredPieces[2][6] = {
    {"wP", "wN", "wB", "wR", "wQ", "wK"},
    {"bP", "bN", "bB", "bR", "bQ", "bK"},
};

inline const char* sq_str(int8_t sq) noexcept {
    return (sq >= 0 && sq < 64) ? kSquareNames[sq] : nullptr;
}

void add_sq_array(yyjson_mut_doc* doc, yyjson_mut_val* parent, const char* key, const std::vector<int8_t>& sqs) {
    yyjson_mut_val* arr = yyjson_mut_obj_add_arr(doc, parent, key);
    for (int8_t s : sqs) {
        yyjson_mut_arr_add_str(doc, arr, kSquareNames[s]);
    }
}

void add_str_array(yyjson_mut_doc* doc, yyjson_mut_val* parent, const char* key, const std::vector<std::string>& items) {
    yyjson_mut_val* arr = yyjson_mut_obj_add_arr(doc, parent, key);
    for (const std::string& s : items) {
        yyjson_mut_arr_add_strcpy(doc, arr, s.c_str());
    }
}

void add_term_object(
    yyjson_mut_doc* doc,
    yyjson_mut_val* arr,
    const telemetry::TermEntry& t,
    bool include_side,
    bool include_raw_mgeg
) {
    const telemetry::TermMeta& meta = telemetry::term_meta(t.id);
    yyjson_mut_val* obj = yyjson_mut_arr_add_obj(doc, arr);
    yyjson_mut_obj_add_str(doc, obj, "id", meta.name);
    yyjson_mut_obj_add_int(doc, obj, "cp", t.cp);
    yyjson_mut_obj_add_bool(doc, obj, "in_tev", meta.in_tev);
    if (include_side) {
        yyjson_mut_obj_add_str(doc, obj, "side", t.side == 0 ? "w" : "b");
    }
    if (t.ref >= 0 && t.ref < 64) {
        yyjson_mut_obj_add_str(doc, obj, "ref", kSquareNames[t.ref]);
    } else {
        yyjson_mut_obj_add_null(doc, obj, "ref");
    }
    if (t.ref2 >= 0 && t.ref2 < 64) {
        yyjson_mut_obj_add_str(doc, obj, "ref2", kSquareNames[t.ref2]);
    } else {
        yyjson_mut_obj_add_null(doc, obj, "ref2");
    }
    if (include_raw_mgeg) {
        yyjson_mut_obj_add_int(doc, obj, "mg_cp", t.mg_cp);
        yyjson_mut_obj_add_int(doc, obj, "eg_cp", t.eg_cp);
    }
}

char* serialize_error(const char* code, const char* message) {
    yyjson_mut_doc* doc = yyjson_mut_doc_new(nullptr);
    if (!doc) return nullptr;
    yyjson_mut_val* root = yyjson_mut_obj(doc);
    yyjson_mut_doc_set_root(doc, root);
    yyjson_mut_obj_add_str(doc, root, "schema_version", telemetry::kSchemaVersion);
    yyjson_mut_val* err = yyjson_mut_obj_add_obj(doc, root, "error");
    yyjson_mut_obj_add_strcpy(doc, err, "code", code);
    yyjson_mut_obj_add_strcpy(doc, err, "message", message);
    char* out = yyjson_mut_write(doc, YYJSON_WRITE_NOFLAG, nullptr);
    yyjson_mut_doc_free(doc);
    return out;
}

void serialize_side(
    yyjson_mut_doc* doc,
    yyjson_mut_val* sides_obj,
    const char* key,
    const telemetry::SideReport& sr,
    bool include_raw_mgeg
) {
    yyjson_mut_val* s = yyjson_mut_obj_add_obj(doc, sides_obj, key);
    yyjson_mut_obj_add_int(doc, s, "material_cp", sr.material_cp);
    yyjson_mut_obj_add_bool(doc, s, "bishop_pair", sr.bishop_pair);

    yyjson_mut_val* castling = yyjson_mut_obj_add_obj(doc, s, "castling");
    yyjson_mut_obj_add_bool(doc, castling, "k", sr.castle_k);
    yyjson_mut_obj_add_bool(doc, castling, "q", sr.castle_q);

    yyjson_mut_val* dev = yyjson_mut_obj_add_obj(doc, s, "development");
    yyjson_mut_obj_add_int(doc, dev, "minors_off_back_rank", sr.minors_off_back_rank);
    yyjson_mut_obj_add_bool(doc, dev, "castled", sr.castled);
    yyjson_mut_obj_add_bool(doc, dev, "rooks_connected", sr.rooks_connected);

    yyjson_mut_val* pawns = yyjson_mut_obj_add_obj(doc, s, "pawns");
    yyjson_mut_obj_add_int(doc, pawns, "islands", sr.pawn_islands);
    add_sq_array(doc, pawns, "isolated", sr.isolated_pawns);
    add_sq_array(doc, pawns, "doubled", sr.doubled_pawns);
    add_sq_array(doc, pawns, "backward", sr.backward_pawns);
    add_sq_array(doc, pawns, "passed", sr.passed_pawns);
    add_sq_array(doc, pawns, "fixed", sr.fixed_pawns);
    add_sq_array(doc, pawns, "candidate_passed", sr.candidate_passed_pawns);

    yyjson_mut_val* cc_obj = yyjson_mut_obj_add_obj(doc, s, "color_complex");
    const char* cc_keys[2] = {"light", "dark"};
    for (int ci = 0; ci < 2; ++ci) {
        const auto& cc = sr.color_complex[ci];
        yyjson_mut_val* cco = yyjson_mut_obj_add_obj(doc, cc_obj, cc_keys[ci]);
        add_sq_array(doc, cco, "bishops", cc.bishops);
        add_sq_array(doc, cco, "pawns", cc.pawns);
        add_sq_array(doc, cco, "fixed_pawns", cc.fixed_pawns);
        add_sq_array(doc, cco, "enemy_pawns", cc.enemy_pawns);
        add_sq_array(doc, cco, "holes", cc.holes);
        yyjson_mut_obj_add_int(doc, cco, "control_net", cc.control_net);
        yyjson_mut_obj_add_int(doc, cco, "center_control_net", cc.center_control_net);
    }

    yyjson_mut_val* king = yyjson_mut_obj_add_obj(doc, s, "king");
    yyjson_mut_obj_add_str(doc, king, "sq", kSquareNames[sr.king_sq]);
    yyjson_mut_obj_add_int(doc, king, "danger_cp", sr.king_danger_cp);

    yyjson_mut_val* atk_arr = yyjson_mut_obj_add_arr(doc, king, "danger_attackers");
    for (const auto& a : sr.king_danger_attackers) {
        yyjson_mut_val* ao = yyjson_mut_arr_add_obj(doc, atk_arr);
        yyjson_mut_obj_add_str(doc, ao, "attacker", kSquareNames[a.attacker]);
        yyjson_mut_obj_add_int(doc, ao, "units", a.units);
        yyjson_mut_obj_add_int(doc, ao, "base_cp", a.base_cp);
    }

    yyjson_mut_obj_add_int(doc, king, "danger_base_sum_cp", sr.king_danger_base_sum_cp);
    yyjson_mut_obj_add_real(doc, king, "danger_multiplier", sr.king_danger_multiplier);
    yyjson_mut_obj_add_int(doc, king, "attack_units", sr.king_attack_units);
    yyjson_mut_obj_add_int(doc, king, "shelter_pips", sr.king_shelter_pips);
    add_sq_array(doc, king, "flight_squares", sr.king_flight_squares);
    add_str_array(doc, king, "enemy_safe_checks", sr.king_enemy_safe_checks);
    add_str_array(doc, king, "enemy_mate_in_1", sr.king_enemy_mate_in_1);

    yyjson_mut_obj_add_int(doc, s, "space", sr.space);
    yyjson_mut_obj_add_int(doc, s, "safe_mobility_total", sr.safe_mobility_total);

    yyjson_mut_val* terms_arr = yyjson_mut_obj_add_arr(doc, s, "terms");
    for (const auto& t : sr.terms) {
        add_term_object(doc, terms_arr, t, false, include_raw_mgeg);
    }
}

void add_pair_array(
    yyjson_mut_doc* doc,
    yyjson_mut_val* parent,
    const char* key,
    const std::vector<telemetry::SquarePair>& pairs
) {
    yyjson_mut_val* arr = yyjson_mut_obj_add_arr(doc, parent, key);
    for (const auto& p : pairs) {
        yyjson_mut_val* obj = yyjson_mut_arr_add_obj(doc, arr);
        yyjson_mut_obj_add_str(doc, obj, "from", kSquareNames[p.from]);
        yyjson_mut_obj_add_str(doc, obj, "to", kSquareNames[p.to]);
    }
}

const std::string& cached_term_ids_json() {
    static const std::string kJson = []() {
        yyjson_mut_doc* doc = yyjson_mut_doc_new(nullptr);
        yyjson_mut_val* arr = yyjson_mut_arr(doc);
        yyjson_mut_doc_set_root(doc, arr);
        for (const auto& meta : telemetry::kTermRegistry) {
            yyjson_mut_val* obj = yyjson_mut_arr_add_obj(doc, arr);
            yyjson_mut_obj_add_str(doc, obj, "id", meta.name);
            yyjson_mut_obj_add_str(doc, obj, "scope", telemetry::scope_name(meta.scope));
            yyjson_mut_obj_add_bool(doc, obj, "in_tev", meta.in_tev);
            yyjson_mut_obj_add_str(doc, obj, "provenance", telemetry::provenance_name(meta.provenance));
        }
        char* raw = yyjson_mut_write(doc, YYJSON_WRITE_NOFLAG, nullptr);
        std::string result = raw ? std::string(raw) : "[]";
        std::free(raw);
        yyjson_mut_doc_free(doc);
        return result;
    }();
    return kJson;
}

} // namespace

extern "C" {

CHESS_TELEMETRY_API const char* telemetry_version(void) {
    return telemetry::kSchemaVersion;
}

CHESS_TELEMETRY_API const char* telemetry_term_ids(void) {
    return cached_term_ids_json().c_str();
}

CHESS_TELEMETRY_API char* telemetry_alloc(size_t size) {
    return static_cast<char*>(std::malloc(size > 0 ? size : 1));
}

CHESS_TELEMETRY_API char* telemetry_analyze(const char* fen, uint32_t flags) {
    if (fen == nullptr) {
        return serialize_error("invalid_fen", "FEN pointer is NULL");
    }

    const telemetry::AnalysisReport rep = telemetry::analyze_position(std::string_view(fen), flags);
    if (!rep.ok) {
        return serialize_error(rep.error_code.c_str(), rep.error_message.c_str());
    }

    const bool include_raw_mgeg = (flags & TELEMETRY_FLAG_RAW_MGEG) != 0;

    yyjson_mut_doc* doc = yyjson_mut_doc_new(nullptr);
    if (!doc) return nullptr;
    yyjson_mut_val* root = yyjson_mut_obj(doc);
    yyjson_mut_doc_set_root(doc, root);

    yyjson_mut_obj_add_str(doc, root, "schema_version", telemetry::kSchemaVersion);

    yyjson_mut_val* eng = yyjson_mut_obj_add_obj(doc, root, "engine");
    yyjson_mut_obj_add_str(doc, eng, "core", telemetry::kEngineCore);
    yyjson_mut_obj_add_str(doc, eng, "hce", telemetry::kEngineHce);
    yyjson_mut_obj_add_str(doc, eng, "build", telemetry::kEngineBuild);

    yyjson_mut_obj_add_strcpy(doc, root, "fen", rep.fen.c_str());
    yyjson_mut_obj_add_str(doc, root, "side_to_move", rep.side_to_move == 0 ? "w" : "b");
    yyjson_mut_obj_add_strcpy(doc, root, "status", rep.status.c_str());
    yyjson_mut_obj_add_bool(doc, root, "in_check", rep.in_check);

    // pieces[]
    yyjson_mut_val* pieces_arr = yyjson_mut_obj_add_arr(doc, root, "pieces");
    for (const auto& p : rep.pieces) {
        yyjson_mut_val* po = yyjson_mut_arr_add_obj(doc, pieces_arr);
        yyjson_mut_obj_add_str(doc, po, "sq", kSquareNames[p.sq]);
        yyjson_mut_obj_add_str(doc, po, "color", p.color == 0 ? "w" : "b");
        yyjson_mut_obj_add_str(doc, po, "type", kPieceLetters[p.type]);

        yyjson_mut_val* val = yyjson_mut_obj_add_obj(doc, po, "value");
        yyjson_mut_obj_add_int(doc, val, "base_material_cp", p.base_material_cp);
        yyjson_mut_obj_add_int(doc, val, "true_effective_value_cp", p.true_effective_value_cp);
        yyjson_mut_val* terms_arr = yyjson_mut_obj_add_arr(doc, val, "terms");
        for (const auto& t : p.terms) {
            add_term_object(doc, terms_arr, t, false, include_raw_mgeg);
        }

        yyjson_mut_val* tac = yyjson_mut_obj_add_obj(doc, po, "tactics");
        if (p.pin.has_value()) {
            yyjson_mut_val* pin = yyjson_mut_obj_add_obj(doc, tac, "pin");
            yyjson_mut_obj_add_str(doc, pin, "kind", p.pin->is_abs ? "abs" : "rel");
            yyjson_mut_obj_add_str(doc, pin, "pinner", kSquareNames[p.pin->pinner]);
            yyjson_mut_obj_add_str(doc, pin, "target", kSquareNames[p.pin->target]);
        } else {
            yyjson_mut_obj_add_null(doc, tac, "pin");
        }
        add_sq_array(doc, tac, "attackers", p.attackers);
        add_sq_array(doc, tac, "defenders", p.defenders);
        add_sq_array(doc, tac, "xray_attackers", p.xray_attackers);
        add_sq_array(doc, tac, "xray_defenders", p.xray_defenders);
        add_sq_array(doc, tac, "attacks", p.attacks);
        add_sq_array(doc, tac, "sole_defender_of", p.sole_defender_of);
        yyjson_mut_obj_add_bool(doc, tac, "overloaded", p.overloaded);
        yyjson_mut_obj_add_bool(doc, tac, "is_hanging", p.is_hanging);
        yyjson_mut_obj_add_bool(doc, tac, "is_loose", p.is_loose);
        yyjson_mut_obj_add_int(doc, tac, "safe_move_count", p.safe_move_count);
        yyjson_mut_obj_add_int(doc, tac, "legal_move_count", p.legal_move_count);
        yyjson_mut_obj_add_int(doc, tac, "exposure_see_cp", p.exposure_see_cp);
        yyjson_mut_obj_add_int(doc, tac, "best_capture_see_cp", p.best_capture_see_cp);

        if (p.bishop_context.has_value()) {
            const auto& bc = *p.bishop_context;
            yyjson_mut_val* bco = yyjson_mut_obj_add_obj(doc, po, "bishop_context");
            yyjson_mut_obj_add_str(doc, bco, "complex", bc.is_light ? "light" : "dark");
            yyjson_mut_obj_add_bool(doc, bco, "unopposed", bc.unopposed);
            add_sq_array(doc, bco, "same_color_own_pawns", bc.same_color_own_pawns);
            add_sq_array(doc, bco, "same_color_fixed_pawns", bc.same_color_fixed_pawns);
            add_sq_array(doc, bco, "enemy_same_color_pawns", bc.enemy_same_color_pawns);
            if (bc.on_long_diagonal != nullptr) {
                yyjson_mut_obj_add_str(doc, bco, "on_long_diagonal", bc.on_long_diagonal);
            } else {
                yyjson_mut_obj_add_null(doc, bco, "on_long_diagonal");
            }
        } else {
            yyjson_mut_obj_add_null(doc, po, "bishop_context");
        }
    }

    // squares[64]
    yyjson_mut_val* squares_arr = yyjson_mut_obj_add_arr(doc, root, "squares");
    for (int sq = 0; sq < 64; ++sq) {
        const auto& s = rep.squares[sq];
        yyjson_mut_val* so = yyjson_mut_arr_add_obj(doc, squares_arr);
        yyjson_mut_obj_add_str(doc, so, "sq", kSquareNames[sq]);
        if (s.piece_color >= 0 && s.piece_type >= 0) {
            yyjson_mut_obj_add_str(doc, so, "piece", kColoredPieces[s.piece_color][s.piece_type]);
        } else {
            yyjson_mut_obj_add_null(doc, so, "piece");
        }

        yyjson_mut_val* att = yyjson_mut_obj_add_obj(doc, so, "attackers");
        add_sq_array(doc, att, "w", s.attackers_w);
        add_sq_array(doc, att, "b", s.attackers_b);

        yyjson_mut_val* xr = yyjson_mut_obj_add_obj(doc, so, "xray");
        add_sq_array(doc, xr, "w", s.xray_w);
        add_sq_array(doc, xr, "b", s.xray_b);

        yyjson_mut_obj_add_int(doc, so, "control", s.control);

        yyjson_mut_val* lva = yyjson_mut_obj_add_obj(doc, so, "lva");
        if (s.lva_w >= 0) yyjson_mut_obj_add_str(doc, lva, "w", kPieceLetters[s.lva_w]);
        else yyjson_mut_obj_add_null(doc, lva, "w");
        if (s.lva_b >= 0) yyjson_mut_obj_add_str(doc, lva, "b", kPieceLetters[s.lva_b]);
        else yyjson_mut_obj_add_null(doc, lva, "b");

        yyjson_mut_val* fl = yyjson_mut_obj_add_obj(doc, so, "flags");
        yyjson_mut_obj_add_bool(doc, fl, "pawn_attacked_by_w", s.flags.pawn_attacked_by_w);
        yyjson_mut_obj_add_bool(doc, fl, "pawn_attacked_by_b", s.flags.pawn_attacked_by_b);
        yyjson_mut_obj_add_bool(doc, fl, "hole_for_w", s.flags.hole_for_w);
        yyjson_mut_obj_add_bool(doc, fl, "hole_for_b", s.flags.hole_for_b);
        yyjson_mut_obj_add_bool(doc, fl, "outpost_for_w", s.flags.outpost_for_w);
        yyjson_mut_obj_add_bool(doc, fl, "outpost_for_b", s.flags.outpost_for_b);
        yyjson_mut_obj_add_bool(doc, fl, "king_zone_w", s.flags.king_zone_w);
        yyjson_mut_obj_add_bool(doc, fl, "king_zone_b", s.flags.king_zone_b);
        yyjson_mut_obj_add_bool(doc, fl, "space_w", s.flags.space_w);
        yyjson_mut_obj_add_bool(doc, fl, "space_b", s.flags.space_b);
        yyjson_mut_obj_add_bool(doc, fl, "center", s.flags.center);
        yyjson_mut_obj_add_bool(doc, fl, "extended_center", s.flags.extended_center);

        yyjson_mut_val* sterms = yyjson_mut_obj_add_arr(doc, so, "terms");
        for (const auto& t : s.terms) {
            add_term_object(doc, sterms, t, true, include_raw_mgeg);
        }
    }

    // sides{w, b}
    yyjson_mut_val* sides_obj = yyjson_mut_obj_add_obj(doc, root, "sides");
    serialize_side(doc, sides_obj, "w", rep.sides[0], include_raw_mgeg);
    serialize_side(doc, sides_obj, "b", rep.sides[1], include_raw_mgeg);

    // tactics{masked_batteries, skewers}
    yyjson_mut_val* tactics_obj = yyjson_mut_obj_add_obj(doc, root, "tactics");
    yyjson_mut_val* mb_arr = yyjson_mut_obj_add_arr(doc, tactics_obj, "masked_batteries");
    for (const auto& mb : rep.tactics.masked_batteries) {
        yyjson_mut_val* mbo = yyjson_mut_arr_add_obj(doc, mb_arr);
        yyjson_mut_obj_add_str(doc, mbo, "side", mb.side == 0 ? "w" : "b");
        yyjson_mut_obj_add_str(doc, mbo, "slider", kSquareNames[mb.slider]);
        yyjson_mut_obj_add_str(doc, mbo, "blocker", kSquareNames[mb.blocker]);
        yyjson_mut_obj_add_str(doc, mbo, "target", kSquareNames[mb.target]);
        yyjson_mut_obj_add_bool(doc, mbo, "targets_king", mb.targets_king);
    }
    yyjson_mut_val* sk_arr = yyjson_mut_obj_add_arr(doc, tactics_obj, "skewers");
    for (const auto& sk : rep.tactics.skewers) {
        yyjson_mut_val* sko = yyjson_mut_arr_add_obj(doc, sk_arr);
        yyjson_mut_obj_add_str(doc, sko, "side", sk.side == 0 ? "w" : "b");
        yyjson_mut_obj_add_str(doc, sko, "attacker", kSquareNames[sk.attacker]);
        yyjson_mut_obj_add_str(doc, sko, "front", kSquareNames[sk.front]);
        yyjson_mut_obj_add_str(doc, sko, "behind", kSquareNames[sk.behind]);
    }

    // endgame{passed_pawns, opposition}
    yyjson_mut_val* eg_obj = yyjson_mut_obj_add_obj(doc, root, "endgame");
    yyjson_mut_val* pp_arr = yyjson_mut_obj_add_arr(doc, eg_obj, "passed_pawns");
    for (const auto& pp : rep.endgame.passed_pawns) {
        yyjson_mut_val* ppo = yyjson_mut_arr_add_obj(doc, pp_arr);
        yyjson_mut_obj_add_str(doc, ppo, "side", pp.side == 0 ? "w" : "b");
        yyjson_mut_obj_add_str(doc, ppo, "sq", kSquareNames[pp.sq]);
        yyjson_mut_obj_add_str(doc, ppo, "promo_sq", kSquareNames[pp.promo_sq]);
        yyjson_mut_obj_add_int(doc, ppo, "steps_to_queen", pp.steps_to_queen);
        yyjson_mut_obj_add_bool(doc, ppo, "blocked", pp.blocked);
        yyjson_mut_obj_add_bool(doc, ppo, "promo_controlled_by_enemy", pp.promo_controlled_by_enemy);
        yyjson_mut_val* ros = yyjson_mut_obj_add_obj(doc, ppo, "rule_of_square");
        yyjson_mut_obj_add_str(doc, ros, "from", kSquareNames[pp.rule_of_square.from]);
        yyjson_mut_obj_add_str(doc, ros, "to", kSquareNames[pp.rule_of_square.to]);
        yyjson_mut_obj_add_bool(doc, ros, "enemy_king_in_square", pp.rule_of_square.enemy_king_in_square);
        add_sq_array(doc, ppo, "key_squares", pp.key_squares);
    }
    yyjson_mut_obj_add_str(doc, eg_obj, "opposition", rep.endgame.opposition);

    // moves[]
    yyjson_mut_val* moves_arr = yyjson_mut_obj_add_arr(doc, root, "moves");
    for (const auto& m : rep.moves) {
        yyjson_mut_val* mo = yyjson_mut_arr_add_obj(doc, moves_arr);
        yyjson_mut_obj_add_strcpy(doc, mo, "uci", m.uci.c_str());
        yyjson_mut_obj_add_strcpy(doc, mo, "san", m.san.c_str());
        yyjson_mut_obj_add_str(doc, mo, "piece", kPieceLetters[m.piece]);
        if (m.capture >= 0) yyjson_mut_obj_add_str(doc, mo, "capture", kPieceLetters[m.capture]);
        else yyjson_mut_obj_add_null(doc, mo, "capture");
        if (m.promotion >= 0) yyjson_mut_obj_add_str(doc, mo, "promotion", kPieceLetters[m.promotion]);
        else yyjson_mut_obj_add_null(doc, mo, "promotion");
        yyjson_mut_obj_add_bool(doc, mo, "check", m.check);
        yyjson_mut_obj_add_bool(doc, mo, "mate", m.mate);
        yyjson_mut_obj_add_bool(doc, mo, "stalemate", m.stalemate);
        yyjson_mut_obj_add_int(doc, mo, "dest_see_cp", m.dest_see_cp);
        add_sq_array(doc, mo, "hangs", m.hangs);
        add_sq_array(doc, mo, "breaks_defense_of", m.breaks_defense_of);
        add_sq_array(doc, mo, "uncovers", m.uncovers);
    }

    // summary{}
    yyjson_mut_val* sum = yyjson_mut_obj_add_obj(doc, root, "summary");
    yyjson_mut_obj_add_real(doc, sum, "phase_mg_ratio", rep.summary.phase_mg_ratio);
    yyjson_mut_obj_add_int(doc, sum, "material_cp", rep.summary.material_cp);
    yyjson_mut_obj_add_int(doc, sum, "positional_total_cp", rep.summary.positional_total_cp);
    yyjson_mut_obj_add_int(doc, sum, "king_safety_cp", rep.summary.king_safety_cp);
    yyjson_mut_obj_add_int(doc, sum, "max_see_cp", rep.summary.max_see_cp);
    yyjson_mut_obj_add_int(doc, sum, "second_max_threat_cp", rep.summary.second_max_threat_cp);
    yyjson_mut_obj_add_int(doc, sum, "tactical_see_adjustment_cp", rep.summary.tactical_see_adjustment_cp);
    yyjson_mut_obj_add_real(doc, sum, "endgame_draw_scale", rep.summary.endgame_draw_scale);
    if (rep.summary.endgame_draw_reason != nullptr) {
        yyjson_mut_obj_add_str(doc, sum, "endgame_draw_reason", rep.summary.endgame_draw_reason);
    } else {
        yyjson_mut_obj_add_null(doc, sum, "endgame_draw_reason");
    }
    yyjson_mut_obj_add_int(doc, sum, "total_1ply_cp", rep.summary.total_1ply_cp);

    char* out = yyjson_mut_write(doc, YYJSON_WRITE_NOFLAG, nullptr);
    yyjson_mut_doc_free(doc);
    return out;
}

CHESS_TELEMETRY_API char* telemetry_analyze_fen(const char* fen) {
    return telemetry_analyze(fen, TELEMETRY_FLAGS_DEFAULT);
}

CHESS_TELEMETRY_API char* telemetry_preview_move(const char* fen, const char* uci) {
    if (fen == nullptr) {
        return serialize_error("invalid_fen", "FEN pointer is NULL");
    }
    if (uci == nullptr) {
        return serialize_error("invalid_uci", "UCI pointer is NULL");
    }

    const telemetry::PreviewReport rep = telemetry::preview_move(std::string_view(fen), std::string_view(uci));
    if (!rep.ok) {
        return serialize_error(rep.error_code.c_str(), rep.error_message.c_str());
    }

    yyjson_mut_doc* doc = yyjson_mut_doc_new(nullptr);
    if (!doc) return nullptr;
    yyjson_mut_val* root = yyjson_mut_obj(doc);
    yyjson_mut_doc_set_root(doc, root);

    yyjson_mut_obj_add_str(doc, root, "schema_version", telemetry::kSchemaVersion);
    yyjson_mut_obj_add_str(doc, root, "kind", "preview");
    yyjson_mut_obj_add_strcpy(doc, root, "fen_before", rep.fen_before.c_str());
    yyjson_mut_obj_add_strcpy(doc, root, "uci", rep.uci.c_str());
    if (rep.has_fen_after) {
        yyjson_mut_obj_add_strcpy(doc, root, "fen_after", rep.fen_after.c_str());
    } else {
        yyjson_mut_obj_add_null(doc, root, "fen_after");
    }
    yyjson_mut_obj_add_bool(doc, root, "legal", rep.legal);
    yyjson_mut_obj_add_int(doc, root, "dest_see_cp", rep.dest_see_cp);

    yyjson_mut_val* tally = yyjson_mut_obj_add_obj(doc, root, "dest_tally");
    add_sq_array(doc, tally, "attackers", rep.dest_attackers);
    add_sq_array(doc, tally, "defenders", rep.dest_defenders);

    add_pair_array(doc, root, "broken_defenses", rep.broken_defenses);
    add_pair_array(doc, root, "new_attacks", rep.new_attacks);
    add_pair_array(doc, root, "new_defenses", rep.new_defenses);

    yyjson_mut_val* uncov = yyjson_mut_obj_add_arr(doc, root, "uncovered_lines");
    for (const auto& u : rep.uncovered_lines) {
        yyjson_mut_val* uo = yyjson_mut_arr_add_obj(doc, uncov);
        yyjson_mut_obj_add_str(doc, uo, "slider", kSquareNames[u.slider]);
        yyjson_mut_obj_add_str(doc, uo, "to", kSquareNames[u.to]);
        yyjson_mut_obj_add_str(doc, uo, "via", kSquareNames[u.via]);
    }

    add_sq_array(doc, root, "newly_hanging", rep.newly_hanging);

    yyjson_mut_val* sm = yyjson_mut_obj_add_obj(doc, root, "safe_mobility");
    yyjson_mut_obj_add_int(doc, sm, "piece_before", rep.piece_mob_before);
    yyjson_mut_obj_add_int(doc, sm, "piece_after", rep.piece_mob_after);
    yyjson_mut_obj_add_int(doc, sm, "side_before", rep.side_mob_before);
    yyjson_mut_obj_add_int(doc, sm, "side_after", rep.side_mob_after);

    yyjson_mut_val* delta = yyjson_mut_obj_add_obj(doc, root, "summary_delta");
    yyjson_mut_obj_add_int(doc, delta, "total_1ply_cp", rep.delta_total_1ply_cp);
    yyjson_mut_obj_add_int(doc, delta, "positional_total_cp", rep.delta_positional_total_cp);
    yyjson_mut_obj_add_int(doc, delta, "tactical_see_adjustment_cp", rep.delta_tactical_see_adjustment_cp);

    char* out = yyjson_mut_write(doc, YYJSON_WRITE_NOFLAG, nullptr);
    yyjson_mut_doc_free(doc);
    return out;
}

CHESS_TELEMETRY_API void telemetry_free(char* ptr) {
    std::free(ptr);
}

} // extern "C"
