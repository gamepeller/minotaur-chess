import type {
  EndgameDrawReason,
  MovePreview,
  PieceLetter,
  PositionTelemetry,
  SideColor,
} from '@minotaur-chess/telemetry';

export type { EndgameDrawReason, MovePreview, PieceLetter, PositionTelemetry, SideColor };

export type FactDomain =
  | 'material'
  | 'activity'
  | 'structure'
  | 'passed_pawns'
  | 'space'
  | 'king_safety'
  | 'threats';

export type FactHorizon = 'static' | 'dynamic';

export type FactRole =
  | 'alarm'
  | 'constraint'
  | 'threat'
  | 'positional'
  | 'terrain'
  | 'balance';

export type FactScope = 'piece' | 'square' | 'side' | 'position';

export type FactPolarity = 'asset' | 'liability' | 'neutral';

export type FactSource = 'hce' | 'rollup' | 'tactics' | 'king' | 'terrain';

export type FactSalience = 'critical' | 'high' | 'medium' | 'low';

export type HceFactId =
  // material (6)
  | 'minor_for_pawns'
  | 'exchange_imbalance'
  | 'rook_vs_two_minors'
  | 'queen_vs_rooks'
  | 'queen_vs_three_minors'
  | 'simplification_bonus'
  // activity (15)
  | 'pst'
  | 'safe_mobility'
  | 'restricted_mobility'
  | 'outpost'
  | 'outpost_supported'
  | 'rook_open_file'
  | 'rook_7th'
  | 'connected_rooks_7th'
  | 'trapped_bishop'
  | 'trapped_rook'
  | 'bad_bishop'
  | 'queen_out_early'
  | 'king_endgame_activity'
  | 'king_pawn_proximity'
  | 'bishop_pair'
  // structure (5)
  | 'blocked_pawn'
  | 'isolated_pawn'
  | 'doubled_pawn'
  | 'backward_pawn'
  | 'bishop_pawn_placement'
  // passed_pawns (5)
  | 'passed_pawn'
  | 'connected_passer'
  | 'outside_passer'
  | 'rook_behind_passer'
  | 'king_passer_proximity'
  // space (2)
  | 'pawn_space'
  | 'center_pawn_control'
  // king_safety (2)
  | 'king_shelter'
  | 'king_defenders'
  // threats (4)
  | 'pin_abs'
  | 'threat_by_lesser'
  | 'pawn_push_threat'
  | 'endgame_king_threat';

export type RollupFactId = 'material_balance' | 'king_danger' | 'tactical_see_balance';

export type NonEvalFactId =
  | 'mate_in_1'
  | 'safe_checks'
  | 'king_zone_pressure'
  | 'hanging'
  | 'losing_see'
  | 'loose_piece'
  | 'pin_rel'
  | 'overloaded'
  | 'sole_defender'
  | 'xray_threat'
  | 'best_capture_see'
  | 'supported_outpost'
  | 'weak_hole';

export type FactId = HceFactId | RollupFactId | NonEvalFactId;

export type EntityRef =
  | { kind: 'piece'; sq: string; side: SideColor; piece: PieceLetter }
  | { kind: 'square'; sq: string }
  | { kind: 'side'; side: SideColor }
  | { kind: 'position' };

export interface FactMeta {
  id: FactId;
  source: FactSource;
  domain: FactDomain;
  horizon: FactHorizon;
  role: FactRole;
  scope: FactScope;
  labelTemplate: string;
}

export interface ChessFact {
  /** Deterministic unique key (handles multi-emission terms like threat_by_lesser / blocked_pawn). */
  key: string;
  id: FactId;
  source: FactSource;
  subject: EntityRef;
  /** Canonical 'w' | 'b', or null on position-scoped rollups. */
  side: SideColor | null;
  /** 'asset' | 'liability' for `side` (or 'neutral' on position-scoped / 0-cp facts). */
  polarity: FactPolarity;
  /** Real engine cp ONLY (owner-relative when side != null; White-relative on position). */
  cp: number | null;
  /** True iff part of lossless additive raw_total_cp accounting. */
  inEval: boolean;
  /** Real SEE magnitude when applicable (never blended into `cp`). */
  seeCp: number | null;
  /** Linked squares or UCI moves (e.g. [pinner, target], [passerSq], enemy_mate_in_1). */
  refs: readonly string[];
  /** Formatted plain-English label. */
  label: string;
}

export interface DomainProjection {
  /** White-relative sum of all `inEval` facts per domain (includes rollups when present). */
  byDomain: Record<FactDomain, number>;
  /** White-relative sum of `inEval` pure HCE (`source === 'hce'`) facts per domain. */
  hceByDomain: Record<FactDomain, number>;
  /** Total White-relative sum across all `inEval` facts. */
  rawTotalCp: number;
  /** Total White-relative sum across all `inEval` pure HCE (`source === 'hce'`) facts. */
  positionalTotalCp: number;
}

export interface HorizonSlice {
  facts: ChessFact[];
  /** White-relative sum of `inEval` facts in this horizon slice. */
  evalCp: number;
  /** White-relative sum of `inEval` facts per domain in this horizon slice. */
  byDomain: Record<FactDomain, number>;
  /**
   * Owner-relative sum of `inEval` facts attributed to each side in this horizon slice
   * (positive = favorable for that side; excludes position-scoped rollups where `side === null`).
   */
  bySide: Record<SideColor, number>;
}

export interface HorizonProjection {
  static: HorizonSlice;
  dynamic: HorizonSlice;
}

export interface RoleProjection {
  byRole: Record<FactRole, ChessFact[]>;
  /** Liability facts with role `'alarm'` or `'threat'`. */
  incomingThreats: ChessFact[];
  /** Asset facts with role `'threat'`. */
  outgoingThreats: ChessFact[];
  assets: ChessFact[];
  liabilities: ChessFact[];
}

export type SalienceProjection = Record<FactSalience, ChessFact[]>;

export interface FactIndex {
  byPiece: Record<string, ChessFact[]>;
  bySquare: Record<string, ChessFact[]>;
  bySide: Record<SideColor, ChessFact[]>;
  position: ChessFact[];
}

export interface CombatTallyEntry {
  sq: string;
  color: SideColor;
  type: PieceLetter;
  xray: boolean;
}

export interface CombatTally {
  w: CombatTallyEntry[];
  b: CombatTallyEntry[];
}

export interface PassedPawnRunway {
  side: SideColor;
  pawnSq: string;
  promotionSq: string;
  squares: string[];
}

export interface PassedPawnRunways {
  runways: PassedPawnRunway[];
  w: string[];
  b: string[];
}

export type KingDangerSeverity = 0 | 1 | 2;

export interface KingDangerZone {
  side: SideColor;
  kingSq: string;
  active: boolean;
  severity: KingDangerSeverity;
  dangerCp: number;
  attackUnits: number;
  attackerSquares: string[];
  squares: string[];
}

export interface ActiveKingDangerZones {
  w: KingDangerZone;
  b: KingDangerZone;
}
