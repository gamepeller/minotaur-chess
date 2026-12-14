import type {
  EndgameDrawReason,
  FactDomain,
  FactHorizon,
  FactId,
  FactMeta,
  FactRole,
  FactSalience,
} from './types.js';

export const FACT_DOMAINS: readonly FactDomain[] = [
  'material',
  'activity',
  'structure',
  'passed_pawns',
  'space',
  'king_safety',
  'threats',
] as const;

export const FACT_HORIZONS: readonly FactHorizon[] = ['static', 'dynamic'] as const;

export const FACT_ROLES: readonly FactRole[] = [
  'alarm',
  'constraint',
  'threat',
  'positional',
  'terrain',
  'balance',
] as const;

export const FACT_SALIENCES: readonly FactSalience[] = [
  'critical',
  'high',
  'medium',
  'low',
] as const;

/**
 * Flat 70-entry semantic catalog for single-position 0/1-ply facts:
 * - 39 pure Arasan HCE terms (`labelTemplate` verified 1:1 against `telemetry/contracts/terms.json`)
 * - 3 lossless eval-rollup facts (`material_balance`, `king_danger`, `tactical_see_balance`)
 * - 28 non-eval 0/1-ply tactical, king-safety, square-terrain, color-complex, and endgame facts
 */
export const FACT_CATALOG: Readonly<Record<FactId, FactMeta>> = {
  // ---------------------------------------------------------------------------
  // A. 39 Pure HCE Terms (`source: 'hce'`)
  // ---------------------------------------------------------------------------

  // material (6)
  minor_for_pawns: {
    id: 'minor_for_pawns',
    source: 'hce',
    domain: 'material',
    horizon: 'static',
    role: 'balance',
    scope: 'side',
    labelTemplate: 'Minor piece vs. pawns',
  },
  exchange_imbalance: {
    id: 'exchange_imbalance',
    source: 'hce',
    domain: 'material',
    horizon: 'static',
    role: 'balance',
    scope: 'side',
    labelTemplate: 'Exchange imbalance (R vs. minor)',
  },
  rook_vs_two_minors: {
    id: 'rook_vs_two_minors',
    source: 'hce',
    domain: 'material',
    horizon: 'static',
    role: 'balance',
    scope: 'side',
    labelTemplate: 'Rook vs. two minors',
  },
  queen_vs_rooks: {
    id: 'queen_vs_rooks',
    source: 'hce',
    domain: 'material',
    horizon: 'static',
    role: 'balance',
    scope: 'side',
    labelTemplate: 'Queen vs. two rooks',
  },
  queen_vs_three_minors: {
    id: 'queen_vs_three_minors',
    source: 'hce',
    domain: 'material',
    horizon: 'static',
    role: 'balance',
    scope: 'side',
    labelTemplate: 'Queen vs. three minors',
  },
  simplification_bonus: {
    id: 'simplification_bonus',
    source: 'hce',
    domain: 'material',
    horizon: 'static',
    role: 'balance',
    scope: 'side',
    labelTemplate: 'Simplification advantage (trade pieces, keep pawns)',
  },

  // activity (15)
  pst: {
    id: 'pst',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Piece-square placement',
  },
  safe_mobility: {
    id: 'safe_mobility',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Safe mobility',
  },
  restricted_mobility: {
    id: 'restricted_mobility',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Restricted mobility',
  },
  outpost: {
    id: 'outpost',
    source: 'hce',
    domain: 'activity',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Outpost',
  },
  outpost_supported: {
    id: 'outpost_supported',
    source: 'hce',
    domain: 'activity',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Pawn-defended outpost',
  },
  rook_open_file: {
    id: 'rook_open_file',
    source: 'hce',
    domain: 'activity',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Rook on open file',
  },
  rook_7th: {
    id: 'rook_7th',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Rook on 7th rank',
  },
  connected_rooks_7th: {
    id: 'connected_rooks_7th',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Connected rooks on 7th (with {ref})',
  },
  trapped_bishop: {
    id: 'trapped_bishop',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Trapped bishop',
  },
  trapped_rook: {
    id: 'trapped_rook',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Trapped rook',
  },
  bad_bishop: {
    id: 'bad_bishop',
    source: 'hce',
    domain: 'activity',
    horizon: 'static',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Bad bishop (blocked by own pawns)',
  },
  queen_out_early: {
    id: 'queen_out_early',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Premature queen development',
  },
  king_endgame_activity: {
    id: 'king_endgame_activity',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Endgame king activity',
  },
  king_pawn_proximity: {
    id: 'king_pawn_proximity',
    source: 'hce',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Endgame king-pawn proximity',
  },
  bishop_pair: {
    id: 'bishop_pair',
    source: 'hce',
    domain: 'activity',
    horizon: 'static',
    role: 'balance',
    scope: 'side',
    labelTemplate: 'Bishop pair',
  },

  // structure (5)
  blocked_pawn: {
    id: 'blocked_pawn',
    source: 'hce',
    domain: 'structure',
    horizon: 'static',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Blocked pawn',
  },
  isolated_pawn: {
    id: 'isolated_pawn',
    source: 'hce',
    domain: 'structure',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Isolated pawn',
  },
  doubled_pawn: {
    id: 'doubled_pawn',
    source: 'hce',
    domain: 'structure',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Doubled pawn',
  },
  backward_pawn: {
    id: 'backward_pawn',
    source: 'hce',
    domain: 'structure',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Backward pawn',
  },
  bishop_pawn_placement: {
    id: 'bishop_pawn_placement',
    source: 'hce',
    domain: 'structure',
    horizon: 'static',
    role: 'positional',
    scope: 'side',
    labelTemplate: "Pawns on enemy bishop's color",
  },

  // passed_pawns (5)
  passed_pawn: {
    id: 'passed_pawn',
    source: 'hce',
    domain: 'passed_pawns',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Passed pawn',
  },
  connected_passer: {
    id: 'connected_passer',
    source: 'hce',
    domain: 'passed_pawns',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Connected passed pawn',
  },
  outside_passer: {
    id: 'outside_passer',
    source: 'hce',
    domain: 'passed_pawns',
    horizon: 'static',
    role: 'positional',
    scope: 'side',
    labelTemplate: 'Outside passed pawn',
  },
  rook_behind_passer: {
    id: 'rook_behind_passer',
    source: 'hce',
    domain: 'passed_pawns',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Rook behind passed pawn on {ref}',
  },
  king_passer_proximity: {
    id: 'king_passer_proximity',
    source: 'hce',
    domain: 'passed_pawns',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Endgame king-passer proximity',
  },

  // space (2)
  pawn_space: {
    id: 'pawn_space',
    source: 'hce',
    domain: 'space',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Advanced pawn space',
  },
  center_pawn_control: {
    id: 'center_pawn_control',
    source: 'hce',
    domain: 'space',
    horizon: 'static',
    role: 'positional',
    scope: 'square',
    labelTemplate: 'Central pawn control',
  },

  // king_safety (2)
  king_shelter: {
    id: 'king_shelter',
    source: 'hce',
    domain: 'king_safety',
    horizon: 'static',
    role: 'positional',
    scope: 'side',
    labelTemplate: 'King pawn shelter',
  },
  king_defenders: {
    id: 'king_defenders',
    source: 'hce',
    domain: 'king_safety',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'side',
    labelTemplate: 'Pieces defending king zone',
  },

  // threats (4)
  pin_abs: {
    id: 'pin_abs',
    source: 'hce',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Pinned to {ref2} by {ref}',
  },
  threat_by_lesser: {
    id: 'threat_by_lesser',
    source: 'hce',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Threatened by {ref}',
  },
  pawn_push_threat: {
    id: 'pawn_push_threat',
    source: 'hce',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Pawn-push threat from {ref}',
  },
  endgame_king_threat: {
    id: 'endgame_king_threat',
    source: 'hce',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Endgame king threat from {ref}',
  },

  // ---------------------------------------------------------------------------
  // B. 3 Eval-Rollup Facts (`source: 'rollup'`)
  // ---------------------------------------------------------------------------
  material_balance: {
    id: 'material_balance',
    source: 'rollup',
    domain: 'material',
    horizon: 'static',
    role: 'balance',
    scope: 'position',
    labelTemplate: 'Material balance',
  },
  king_danger: {
    id: 'king_danger',
    source: 'rollup',
    domain: 'king_safety',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'King zone under attack',
  },
  tactical_see_balance: {
    id: 'tactical_see_balance',
    source: 'rollup',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'position',
    labelTemplate: '1-ply tactical SEE adjustment',
  },

  // ---------------------------------------------------------------------------
  // C. 28 Non-Eval 0/1-Ply Facts (`inEval: false`)
  // ---------------------------------------------------------------------------
  mate_in_1: {
    id: 'mate_in_1',
    source: 'king',
    domain: 'king_safety',
    horizon: 'dynamic',
    role: 'alarm',
    scope: 'piece',
    labelTemplate: 'Enemy mate in 1 ({refs})',
  },
  safe_checks: {
    id: 'safe_checks',
    source: 'king',
    domain: 'king_safety',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Enemy safe checks ({refs})',
  },
  king_zone_pressure: {
    id: 'king_zone_pressure',
    source: 'king',
    domain: 'king_safety',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Pressuring king zone on {ref}',
  },
  hanging: {
    id: 'hanging',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'alarm',
    scope: 'piece',
    labelTemplate: 'Hanging piece (attacked by {refs})',
  },
  losing_see: {
    id: 'losing_see',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Losing capture exposure (attacked by {refs})',
  },
  loose_piece: {
    id: 'loose_piece',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Undefended (loose) piece',
  },
  pin_rel: {
    id: 'pin_rel',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Relatively pinned to {ref2} by {ref}',
  },
  overloaded: {
    id: 'overloaded',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Overloaded defender ({refs})',
  },
  sole_defender: {
    id: 'sole_defender',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Sole defender of {ref}',
  },
  xray_threat: {
    id: 'xray_threat',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'X-ray pressure from {ref}',
  },
  best_capture_see: {
    id: 'best_capture_see',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Winning capture threat',
  },
  supported_outpost: {
    id: 'supported_outpost',
    source: 'terrain',
    domain: 'structure',
    horizon: 'static',
    role: 'terrain',
    scope: 'square',
    labelTemplate: 'Supported outpost square',
  },
  weak_hole: {
    id: 'weak_hole',
    source: 'terrain',
    domain: 'structure',
    horizon: 'static',
    role: 'terrain',
    scope: 'square',
    labelTemplate: 'Weak hole square',
  },

  // Bishop & color complex (7)
  dominant_bishop: {
    id: 'dominant_bishop',
    source: 'color_complex',
    domain: 'activity',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Dominant {ref}-squared bishop',
  },
  good_bishop: {
    id: 'good_bishop',
    source: 'color_complex',
    domain: 'activity',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Good {ref}-squared bishop',
  },
  restricted_bishop: {
    id: 'restricted_bishop',
    source: 'color_complex',
    domain: 'activity',
    horizon: 'static',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Restricted {ref}-squared bishop',
  },
  bad_bishop_structural: {
    id: 'bad_bishop_structural',
    source: 'color_complex',
    domain: 'activity',
    horizon: 'static',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Structurally bad {ref}-squared bishop',
  },
  unopposed_bishop: {
    id: 'unopposed_bishop',
    source: 'color_complex',
    domain: 'activity',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Unopposed {ref}-squared bishop',
  },
  color_complex_weakness: {
    id: 'color_complex_weakness',
    source: 'color_complex',
    domain: 'structure',
    horizon: 'static',
    role: 'positional',
    scope: 'side',
    labelTemplate: 'Weak {ref}-square complex',
  },
  color_complex_dominance: {
    id: 'color_complex_dominance',
    source: 'color_complex',
    domain: 'structure',
    horizon: 'static',
    role: 'positional',
    scope: 'side',
    labelTemplate: 'Dominates {ref}-square complex',
  },

  // Category A tactics & structure (6)
  masked_battery: {
    id: 'masked_battery',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Masked battery via {ref} targeting {ref2}',
  },
  skewer: {
    id: 'skewer',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Skewers {ref} through to {ref2}',
  },
  zero_flight_king: {
    id: 'zero_flight_king',
    source: 'king',
    domain: 'king_safety',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Zero king flight squares',
  },
  trapped_rim_knight: {
    id: 'trapped_rim_knight',
    source: 'tactics',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'constraint',
    scope: 'piece',
    labelTemplate: 'Trapped rim knight (no safe moves)',
  },
  candidate_passed_pawn: {
    id: 'candidate_passed_pawn',
    source: 'terrain',
    domain: 'passed_pawns',
    horizon: 'static',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Candidate passed pawn',
  },
  mutual_tactical_tension: {
    id: 'mutual_tactical_tension',
    source: 'tactics',
    domain: 'threats',
    horizon: 'dynamic',
    role: 'alarm',
    scope: 'position',
    labelTemplate: 'Mutual tactical tension ({refs})',
  },

  // Endgame geometry (2)
  passed_pawn_outside_square: {
    id: 'passed_pawn_outside_square',
    source: 'endgame',
    domain: 'passed_pawns',
    horizon: 'dynamic',
    role: 'threat',
    scope: 'piece',
    labelTemplate: 'Unstoppable passed pawn toward {ref}',
  },
  king_opposition: {
    id: 'king_opposition',
    source: 'endgame',
    domain: 'activity',
    horizon: 'dynamic',
    role: 'positional',
    scope: 'piece',
    labelTemplate: 'Holds {ref} king opposition',
  },
};

export function isFactId(id: string): id is FactId {
  return Object.hasOwn(FACT_CATALOG, id);
}

export function getFactMeta(id: FactId): FactMeta {
  return FACT_CATALOG[id];
}

export function lookupFactMeta(id: string): FactMeta | undefined {
  return isFactId(id) ? FACT_CATALOG[id] : undefined;
}

export function formatFactLabel(id: FactId | string, refs: readonly string[] = []): string {
  const template = lookupFactMeta(id)?.labelTemplate ?? id.replace(/_/g, ' ');
  return template
    .replace('{ref}', refs[0] ?? '?')
    .replace('{ref2}', refs[1] ?? '?')
    .replace('{refs}', refs.length > 0 ? refs.join(', ') : '?');
}

export const ENDGAME_DRAW_REASON_LABELS: Readonly<Record<EndgameDrawReason, string>> = {
  stalemate: 'Stalemate',
  insufficient_material: 'Insufficient material',
  fifty_move: '50-move draw',
  knn_vs_k: 'KNN vs. K draw',
  wrong_bishop_rook_pawn: 'Wrong-color bishop & rook pawn',
  no_mating_material_minor_only: 'No mating material (lone minor)',
  pawnless_kr_minor_vs_kr: 'Pawnless R+minor vs. R',
  pawnless_kq_minor_vs_kq: 'Pawnless Q+minor vs. Q',
  pawnless_kr_vs_minor: 'Pawnless R vs. minor',
  pawnless_kq_vs_krr_krb_krn: 'Pawnless Q vs. fortress',
  pawnless_krr_vs_krb_krn: 'Pawnless RR vs. R+minor(s)',
  pawnless_kbb_vs_minor_or_rook: 'Pawnless BB vs. minor/R',
  pawnless_kbn_vs_minor_or_rook: 'Pawnless BN vs. minor/R',
  pawnless_knn_vs_piece: 'Pawnless NN vs. piece',
  pawnless_kqr_vs_kq_minor: 'Pawnless QR vs. Q+minor',
  opposite_colored_bishops: 'Opposite-colored bishops',
};

export function formatEndgameDrawReason(reason: EndgameDrawReason | null): string | null {
  if (!reason) return null;
  return ENDGAME_DRAW_REASON_LABELS[reason] ?? reason.replace(/_/g, ' ');
}
