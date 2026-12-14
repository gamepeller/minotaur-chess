// PROVENANCE: ORCHESTRATOR
// Internal report structs and top-level orchestration entrypoints for the 1-ply telemetry core.

#ifndef CHESS_TELEMETRY_CORE_H
#define CHESS_TELEMETRY_CORE_H

#include "telemetry_terms.h"

#include <array>
#include <cstdint>
#include <optional>
#include <string>
#include <string_view>
#include <vector>

namespace telemetry {

inline constexpr const char* kSchemaVersion = "0.4.0";
inline constexpr const char* kEngineCore    = "minotaur_telemetry";
inline constexpr const char* kEngineHce     = "arasan@v22.3.0-port";
inline constexpr const char* kEngineBuild   = "0.4.0";

struct TermEntry {
    TermId  id;
    int     cp = 0;
    int     mg_cp = 0;
    int     eg_cp = 0;
    int8_t  ref = -1;   // 0..63 or -1 (null)
    int8_t  ref2 = -1;  // 0..63 or -1 (null)
    int8_t  side = -1;  // 0=w, 1=b (used by square-scope terms)
};

struct PinData {
    bool   is_abs = true; // true = "abs", false = "rel"
    int8_t pinner = -1;
    int8_t target = -1;
};

struct BishopContext {
    bool is_light = false; // true = "light", false = "dark"
    bool unopposed = false;
    std::vector<int8_t> same_color_own_pawns;
    std::vector<int8_t> same_color_fixed_pawns;
    std::vector<int8_t> enemy_same_color_pawns;
    const char* on_long_diagonal = nullptr; // "a1-h8", "h1-a8", or nullptr
};

struct PieceReport {
    int8_t sq = 0;       // 0..63
    int8_t color = 0;    // 0=w, 1=b
    int8_t type = 0;     // 0=P, 1=N, 2=B, 3=R, 4=Q, 5=K

    int base_material_cp = 0;
    int true_effective_value_cp = 0;
    std::vector<TermEntry> terms;

    std::optional<PinData> pin;
    std::vector<int8_t> attackers;
    std::vector<int8_t> defenders;
    std::vector<int8_t> xray_attackers;
    std::vector<int8_t> xray_defenders;
    std::vector<int8_t> attacks;
    std::vector<int8_t> sole_defender_of;
    bool overloaded = false;
    bool is_hanging = false;
    bool is_loose = false;
    int  safe_move_count = 0;
    int  legal_move_count = 0;
    int  exposure_see_cp = 0;
    int  best_capture_see_cp = 0;
    std::optional<BishopContext> bishop_context;
};

struct SquareFlags {
    bool pawn_attacked_by_w = false;
    bool pawn_attacked_by_b = false;
    bool hole_for_w = false;
    bool hole_for_b = false;
    bool outpost_for_w = false;
    bool outpost_for_b = false;
    bool king_zone_w = false;
    bool king_zone_b = false;
    bool space_w = false;
    bool space_b = false;
    bool center = false;
    bool extended_center = false;
};

struct SquareReport {
    int8_t sq = 0;
    int8_t piece_color = -1; // -1=empty, 0=w, 1=b
    int8_t piece_type = -1;  // -1=empty, 0..5=P..K
    std::vector<int8_t> attackers_w;
    std::vector<int8_t> attackers_b;
    std::vector<int8_t> xray_w;
    std::vector<int8_t> xray_b;
    int control = 0;
    int8_t lva_w = -1; // -1 or 0..5
    int8_t lva_b = -1;
    SquareFlags flags;
    std::vector<TermEntry> terms;
};

struct KingDangerAttacker {
    int8_t attacker = -1;
    int    units = 0;
    int    base_cp = 0;
};

struct ColorComplexReport {
    std::vector<int8_t> bishops;
    std::vector<int8_t> pawns;
    std::vector<int8_t> fixed_pawns;
    std::vector<int8_t> enemy_pawns;
    std::vector<int8_t> holes;
    int control_net = 0;        // owner-relative sum of net control over the 32 squares of this color
    int center_control_net = 0; // owner-relative sum over the 2 central squares of this color
};

struct MaskedBattery {
    int8_t side = 0; // 0=w, 1=b
    int8_t slider = -1;
    int8_t blocker = -1;
    int8_t target = -1;
    bool   targets_king = false;
};

struct Skewer {
    int8_t side = 0; // 0=w, 1=b
    int8_t attacker = -1;
    int8_t front = -1;
    int8_t behind = -1;
};

struct TacticsOverviewReport {
    std::vector<MaskedBattery> masked_batteries;
    std::vector<Skewer> skewers;
};

struct RuleOfSquare {
    int8_t from = 0;
    int8_t to = 0;
    bool   enemy_king_in_square = false;
};

struct PassedPawnEndgameInfo {
    int8_t side = 0; // 0=w, 1=b
    int8_t sq = 0;
    int8_t promo_sq = 0;
    int    steps_to_queen = 0;
    bool   blocked = false;
    bool   promo_controlled_by_enemy = false;
    RuleOfSquare rule_of_square;
    std::vector<int8_t> key_squares;
};

struct EndgameGeometryReport {
    std::vector<PassedPawnEndgameInfo> passed_pawns;
    const char* opposition = "none"; // "none", "direct_w", "direct_b", "diagonal_w", "diagonal_b", "distant_w", "distant_b"
};

struct SideReport {
    int  material_cp = 0;
    bool bishop_pair = false;
    bool castle_k = false;
    bool castle_q = false;
    int  minors_off_back_rank = 0;
    bool castled = false;
    bool rooks_connected = false;

    int pawn_islands = 0;
    std::vector<int8_t> isolated_pawns;
    std::vector<int8_t> doubled_pawns;
    std::vector<int8_t> backward_pawns;
    std::vector<int8_t> passed_pawns;
    std::vector<int8_t> fixed_pawns;
    std::vector<int8_t> candidate_passed_pawns;
    // [0] = light squares, [1] = dark squares
    std::array<ColorComplexReport, 2> color_complex;

    int8_t king_sq = 0;
    int    king_danger_cp = 0;
    std::vector<KingDangerAttacker> king_danger_attackers;
    int    king_danger_base_sum_cp = 0;
    double king_danger_multiplier = 1.0;
    int    king_attack_units = 0;
    int    king_shelter_pips = 0;
    std::vector<int8_t> king_flight_squares;
    std::vector<std::string> king_enemy_safe_checks;
    std::vector<std::string> king_enemy_mate_in_1;

    int space = 0;
    int safe_mobility_total = 0;
    std::vector<TermEntry> terms;
};

struct MoveLedgerEntry {
    std::string uci;
    std::string san;
    int8_t piece = 0;     // 0..5
    int8_t capture = -1;  // -1 or 0..4
    int8_t promotion = -1;// -1 or 1..4
    bool check = false;
    bool mate = false;
    bool stalemate = false;
    int  dest_see_cp = 0;
    std::vector<int8_t> hangs;
    std::vector<int8_t> breaks_defense_of;
    std::vector<int8_t> uncovers;
};

struct SummaryReport {
    double      phase_mg_ratio = 1.0;
    int         material_cp = 0;
    int         positional_total_cp = 0;
    int         king_safety_cp = 0;
    int         max_see_cp = 0;
    int         second_max_threat_cp = 0;
    int         tactical_see_adjustment_cp = 0;
    double      endgame_draw_scale = 1.0;
    const char* endgame_draw_reason = nullptr; // static reason literal or nullptr
    int         total_1ply_cp = 0;
};

struct AnalysisReport {
    bool ok = true;
    std::string error_code;
    std::string error_message;

    std::string fen;
    int8_t side_to_move = 0; // 0=w, 1=b
    std::string status = "ongoing";
    bool in_check = false;

    std::vector<PieceReport> pieces;
    std::array<SquareReport, 64> squares;
    std::array<SideReport, 2> sides;
    TacticsOverviewReport tactics;
    EndgameGeometryReport endgame;
    std::vector<MoveLedgerEntry> moves;
    SummaryReport summary;
};

struct SquarePair {
    int8_t from = -1;
    int8_t to = -1;
};

struct UncoveredLine {
    int8_t slider = -1;
    int8_t to = -1;
    int8_t via = -1;
};

struct PreviewReport {
    bool ok = true;
    std::string error_code;
    std::string error_message;

    std::string fen_before;
    std::string uci;
    std::string fen_after;
    bool has_fen_after = false;
    bool legal = false;

    int dest_see_cp = 0;
    std::vector<int8_t> dest_attackers;
    std::vector<int8_t> dest_defenders;
    std::vector<SquarePair> broken_defenses;
    std::vector<SquarePair> new_attacks;
    std::vector<SquarePair> new_defenses;
    std::vector<UncoveredLine> uncovered_lines;
    std::vector<int8_t> newly_hanging;

    int piece_mob_before = 0;
    int piece_mob_after = 0;
    int side_mob_before = 0;
    int side_mob_after = 0;

    int delta_total_1ply_cp = 0;
    int delta_positional_total_cp = 0;
    int delta_tactical_see_adjustment_cp = 0;
};

// Symmetric phase24-tapered Arasan piece values in centipawns (P, N, B, R, Q, K=0),
// used by SEE and relative-pin comparisons so equal captures always evaluate to 0 cp.
std::array<int, 6> compute_see_piece_values_cp(int phase24) noexcept;

AnalysisReport analyze_position(std::string_view fen, uint32_t flags);
PreviewReport  preview_move(std::string_view fen, std::string_view uci);

} // namespace telemetry

#endif // CHESS_TELEMETRY_CORE_H
