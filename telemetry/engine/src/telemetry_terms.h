// PROVENANCE: CONTRACT_ABI
// Closed semantic HCE term registry matching telemetry/contracts/terms.json 1:1.
// Zero UI visual buckets or display-only synthetic terms live here (ADR-0005 D3).

#ifndef CHESS_TELEMETRY_TERMS_H
#define CHESS_TELEMETRY_TERMS_H

#include <array>
#include <cstddef>
#include <cstdint>

namespace telemetry {

enum class TermScope : uint8_t {
    Piece  = 0,
    Square = 1,
    Side   = 2,
};

inline constexpr const char* scope_name(TermScope s) noexcept {
    switch (s) {
        case TermScope::Piece:  return "piece";
        case TermScope::Square: return "square";
        case TermScope::Side:   return "side";
    }
    return "piece";
}

enum class TermProvenance : uint8_t {
    ArasanV223 = 0,
    Custom1Ply = 1,
};

inline constexpr const char* provenance_name(TermProvenance p) noexcept {
    switch (p) {
        case TermProvenance::ArasanV223: return "arasan_v22_3";
        case TermProvenance::Custom1Ply: return "custom_1ply";
    }
    return "arasan_v22_3";
}

// Closed semantic HCE term registry (39 pure HCE terms, all in_tev = true).
// Keep order and properties synchronized with telemetry/contracts/terms.json.
enum class TermId : uint8_t {
    // Piece-scope terms (27)
    Pst = 0,
    SafeMobility,
    RestrictedMobility,
    Outpost,
    OutpostSupported,
    RookOpenFile,
    Rook7th,
    ConnectedRooks7th,
    RookBehindPasser,
    TrappedBishop,
    TrappedRook,
    BadBishop,
    QueenOutEarly,
    PinAbs,
    PassedPawn,
    ConnectedPasser,
    BlockedPawn,
    IsolatedPawn,
    DoubledPawn,
    BackwardPawn,
    PawnSpace,
    ThreatByLesser,
    PawnPushThreat,
    EndgameKingThreat,
    KingEndgameActivity,
    KingPawnProximity,
    KingPasserProximity,

    // Square-scope terms (1)
    CenterPawnControl,

    // Side-scope terms (11)
    BishopPair,
    BishopPawnPlacement,
    KingShelter,
    KingDefenders,
    OutsidePasser,
    MinorForPawns,
    ExchangeImbalance,
    RookVsTwoMinors,
    QueenVsRooks,
    QueenVsThreeMinors,
    SimplificationBonus,

    COUNT
};

struct TermMeta {
    TermId         id;
    const char*    name;
    TermScope      scope;
    bool           in_tev;
    TermProvenance provenance;
};

inline constexpr std::array<TermMeta, static_cast<size_t>(TermId::COUNT)> kTermRegistry = {{
    // Piece-scope (27)
    {TermId::Pst,                 "pst",                   TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::SafeMobility,        "safe_mobility",         TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::RestrictedMobility,  "restricted_mobility",   TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::Outpost,             "outpost",               TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::OutpostSupported,    "outpost_supported",     TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::RookOpenFile,        "rook_open_file",        TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::Rook7th,             "rook_7th",              TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::ConnectedRooks7th,   "connected_rooks_7th",   TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::RookBehindPasser,    "rook_behind_passer",    TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::TrappedBishop,       "trapped_bishop",        TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::TrappedRook,         "trapped_rook",          TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::BadBishop,           "bad_bishop",            TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::QueenOutEarly,       "queen_out_early",       TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::PinAbs,              "pin_abs",               TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::PassedPawn,          "passed_pawn",           TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::ConnectedPasser,     "connected_passer",      TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::BlockedPawn,         "blocked_pawn",          TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::IsolatedPawn,        "isolated_pawn",         TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::DoubledPawn,         "doubled_pawn",          TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::BackwardPawn,        "backward_pawn",         TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::PawnSpace,           "pawn_space",            TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::ThreatByLesser,      "threat_by_lesser",      TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::PawnPushThreat,      "pawn_push_threat",      TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::EndgameKingThreat,   "endgame_king_threat",   TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::KingEndgameActivity, "king_endgame_activity", TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::KingPawnProximity,   "king_pawn_proximity",   TermScope::Piece,  true, TermProvenance::ArasanV223},
    {TermId::KingPasserProximity, "king_passer_proximity", TermScope::Piece,  true, TermProvenance::ArasanV223},

    // Square-scope (1)
    {TermId::CenterPawnControl,   "center_pawn_control",   TermScope::Square, true, TermProvenance::ArasanV223},

    // Side-scope (11)
    {TermId::BishopPair,          "bishop_pair",           TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::BishopPawnPlacement, "bishop_pawn_placement", TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::KingShelter,         "king_shelter",          TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::KingDefenders,       "king_defenders",        TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::OutsidePasser,       "outside_passer",        TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::MinorForPawns,       "minor_for_pawns",       TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::ExchangeImbalance,   "exchange_imbalance",    TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::RookVsTwoMinors,     "rook_vs_two_minors",    TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::QueenVsRooks,        "queen_vs_rooks",        TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::QueenVsThreeMinors,  "queen_vs_three_minors", TermScope::Side,   true, TermProvenance::ArasanV223},
    {TermId::SimplificationBonus, "simplification_bonus",  TermScope::Side,   true, TermProvenance::ArasanV223},
}};

inline constexpr const TermMeta& term_meta(TermId id) noexcept {
    return kTermRegistry[static_cast<size_t>(id)];
}

} // namespace telemetry

#endif // CHESS_TELEMETRY_TERMS_H
