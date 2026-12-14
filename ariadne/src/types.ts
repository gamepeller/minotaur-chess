import type {
  ColorComplexKind,
  ColoredPiece,
  EndgameDrawReason,
  LongDiagonalKind,
  MovePreview,
  OppositionKind,
  PieceLetter,
  PositionTelemetry,
  SideColor,
} from '@minotaur-chess/telemetry';

export type {
  ColorComplexKind,
  ColoredPiece,
  EndgameDrawReason,
  LongDiagonalKind,
  MovePreview,
  OppositionKind,
  PieceLetter,
  PositionTelemetry,
  SideColor,
};

export type FactDomain =
  | 'material'
  | 'activity'
  | 'structure'
  | 'passed_pawns'
  | 'space'
  | 'king_safety'
  | 'threats';

export type FactHorizon = 'static' | 'dynamic';

export type FactRole = 'alarm' | 'constraint' | 'threat' | 'positional' | 'terrain' | 'balance';

export type FactScope = 'piece' | 'square' | 'side' | 'position';

export type FactPolarity = 'asset' | 'liability' | 'neutral';

export type FactSource =
  | 'hce'
  | 'rollup'
  | 'tactics'
  | 'king'
  | 'terrain'
  | 'color_complex'
  | 'endgame';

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
  | 'weak_hole'
  // Bishop & color complex (7)
  | 'dominant_bishop'
  | 'good_bishop'
  | 'restricted_bishop'
  | 'bad_bishop_structural'
  | 'unopposed_bishop'
  | 'color_complex_weakness'
  | 'color_complex_dominance'
  // Category A tactics & structure (6)
  | 'masked_battery'
  | 'skewer'
  | 'zero_flight_king'
  | 'trapped_rim_knight'
  | 'candidate_passed_pawn'
  | 'mutual_tactical_tension'
  // Endgame geometry (2)
  | 'passed_pawn_outside_square'
  | 'king_opposition';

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
  /** Optional tactical qualifier set on `masked_battery` facts aimed at the enemy king. */
  targetsKing?: boolean;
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

// ---------------------------------------------------------------------------
// Relocated Piece & Square Semantic Summaries (`summaries.ts`)
// ---------------------------------------------------------------------------

export type PieceUrgencyTier = FactSalience | 'none';

export interface PieceSignalSummary {
  sq: string;
  side: SideColor;
  piece: PieceLetter;
  /** Count (0..3) of salient Ariadne `constraint` liability facts on this piece. */
  constraintCount: number;
  /** Count (0..3) of salient Ariadne incoming `threat`/`alarm` facts (excluding `king_danger` rollup). */
  threatCount: number;
  /** Count (0..3) of salient Ariadne `positional` asset facts (excluding baseline `pst`). */
  assetCount: number;
  /** Highest salience tier across all facts on this piece (`'none'` if no facts). */
  urgencyTier: PieceUrgencyTier;
  /** True iff non-king and `true_effective_value_cp - base_material_cp >= PIECE_BOOST_TEV_DELTA_CP`. */
  isBoosted: boolean;
  /** True iff the piece has a tactical strike exposure (`losing_see` or `xray_threat`). */
  hasTacticalStrike: boolean;
  /** `true_effective_value_cp - base_material_cp` (`0` for kings). */
  tevDeltaCp: number;
  isHanging: boolean;
  isExposed: boolean;
  isLoose: boolean;
  isPinnedAbs: boolean;
  isPinnedRel: boolean;
  isOverloaded: boolean;
  hasMateIn1Threat: boolean;
  isZeroFlightKing: boolean;
  isTrappedRimKnight: boolean;
}

export type PrimarySquareTerrain =
  | 'outpost-w'
  | 'outpost-b'
  | 'hole-w'
  | 'hole-b'
  | 'hole-both'
  | 'none';

export type SquareTerrainTag =
  | 'center'
  | 'extended_center'
  | 'supported_outpost_w'
  | 'outpost_w'
  | 'supported_outpost_b'
  | 'outpost_b'
  | 'hole_w'
  | 'hole_b'
  | 'space_w'
  | 'space_b'
  | 'king_zone_w'
  | 'king_zone_b';

export interface SquareTerrainSummary {
  sq: string;
  center: boolean;
  extendedCenter: boolean;
  outpostFor: { w: boolean; b: boolean };
  supportedOutpostFor: { w: boolean; b: boolean };
  holeFor: { w: boolean; b: boolean };
  spaceFor: { w: boolean; b: boolean };
  kingZoneFor: { w: boolean; b: boolean };
  primaryTerrain: PrimarySquareTerrain;
  /** Ordered canonical terrain tags for inspectors and visual binders. */
  tags: SquareTerrainTag[];
  /** Human-readable plain-English labels corresponding 1:1 with `tags`. */
  labels: string[];
}

// ---------------------------------------------------------------------------
// Bishop Quality & Color-Complex Synthesis (`colorComplex.ts`)
// ---------------------------------------------------------------------------

export type BishopQualityTier = 'dominant' | 'good' | 'neutral' | 'restricted' | 'bad';

export type ColorComplexDominanceSeverity = 0 | 1 | 2;

export type BishopConfiguration =
  | 'both-pairs'
  | 'pair-vs-one'
  | 'pair-vs-none'
  | 'same-colored'
  | 'opposite-colored'
  | 'single-unopposed'
  | 'no-bishops';

export interface BishopQualityProfile {
  sq: string;
  side: SideColor;
  complex: ColorComplexKind;
  unopposed: boolean;
  ownPawnsOnColor: string[];
  ownFixedPawnsOnColor: string[];
  enemyPawnsOnColor: string[];
  onLongDiagonal: LongDiagonalKind | null;
  safeMobility: number;
  legalMobility: number;
  /** Lossless sum of HCE `bad_bishop` term centipawns on this piece (`<= 0`). */
  hceBadBishopCp: number;
  quality: BishopQualityTier;
  reasons: string[];
}

export interface ColorComplexDominance {
  side: SideColor | null;
  severity: ColorComplexDominanceSeverity;
  /** White-relative discrete dominance score (strictly negated on rank-mirror + light/dark swap). */
  score: number;
  reasons: string[];
}

export interface SingleComplexProfile {
  complex: ColorComplexKind;
  bishops: { w: string[]; b: string[] };
  pawns: { w: string[]; b: string[] };
  fixedPawns: { w: string[]; b: string[] };
  holes: { w: string[]; b: string[] };
  /** Structurally exploitable weak squares on this complex per side. */
  weakSquares: { w: string[]; b: string[] };
  /** 4-diagonal connected components (size >= 2) of `weakSquares` per side. */
  weakDiagonalClusters: { w: string[][]; b: string[][] };
  /** True iff the side has a structural color-complex weakness on this complex. */
  isWeak: { w: boolean; b: boolean };
  /** White-relative net square control across all 32 squares of this complex. */
  controlNet: number;
  /** White-relative net square control across the 2 central squares of this complex. */
  centerControlNet: number;
  dominance: ColorComplexDominance;
}

export interface ColorComplexAnalysis {
  light: SingleComplexProfile;
  dark: SingleComplexProfile;
  bishops: BishopQualityProfile[];
  bishopConfiguration: BishopConfiguration;
}

// ---------------------------------------------------------------------------
// Macro Strategic Metrics & Mutual Tactical Tension (`macroMetrics.ts`)
// ---------------------------------------------------------------------------

export type CenterSquare = 'd4' | 'e4' | 'd5' | 'e5';

export interface CenterSquareControl {
  sq: CenterSquare;
  /** White-relative net control on this central square. */
  control: number;
  attackersW: number;
  attackersB: number;
  occupant: ColoredPiece | null;
  pawnOccupant: SideColor | null;
}

export interface CenterDiamondMetrics {
  squares: [CenterSquareControl, CenterSquareControl, CenterSquareControl, CenterSquareControl];
  /** White-relative sum of `control` across d4, e4, d5, e5. */
  netControl: number;
  /** Count of central squares strictly controlled by each side. */
  controlledSquares: { w: number; b: number };
  /** Count of central squares occupied by each side's pawns. */
  pawnPresence: { w: number; b: number };
  advantageSide: SideColor | null;
}

export interface SideDevelopmentMetrics {
  minorsOffBackRank: number;
  castled: boolean;
  rooksConnected: boolean;
  canCastleKingside: boolean;
  canCastleQueenside: boolean;
}

export interface SidePawnSkeletonMetrics {
  total: number;
  islands: number;
  isolatedCount: number;
  doubledCount: number;
  backwardCount: number;
  passedCount: number;
  fixedCount: number;
  candidatePassedCount: number;
}

export interface SideExposureMetrics {
  maxExposureSeeCp: number;
  exposedPieceSquares: string[];
  severeExposedPieceSquares: string[];
  hangingCount: number;
}

export interface MutualTacticalTensionMetrics {
  /** True iff both sides have at least one piece with `exposure_see_cp >= thresholdCp`. */
  bothSidesSevereExposure: boolean;
  thresholdCp: number;
  w: SideExposureMetrics;
  b: SideExposureMetrics;
}

export interface BalanceMetric {
  w: number;
  b: number;
  /** White-relative difference `w - b`. */
  delta: number;
  /** White share in `[0, 1]` (`0.5` when both sides are `0`). */
  whiteShare: number;
}

export interface MacroMetrics {
  center: CenterDiamondMetrics;
  development: { w: SideDevelopmentMetrics; b: SideDevelopmentMetrics };
  space: BalanceMetric;
  safeMobility: BalanceMetric;
  pawns: { w: SidePawnSkeletonMetrics; b: SidePawnSkeletonMetrics };
  kingShelter: { w: number; b: number };
  tension: MutualTacticalTensionMetrics;
}

// ---------------------------------------------------------------------------
// Endgame Geometry Synthesis (`endgameGeometry.ts`)
// ---------------------------------------------------------------------------

export type OppositionType = 'none' | 'direct' | 'diagonal' | 'distant';

export interface AnalyzedPassedPawn {
  side: SideColor;
  sq: string;
  promoSq: string;
  stepsToQueen: number;
  blocked: boolean;
  promoControlledByEnemy: boolean;
  ruleOfSquare: {
    from: string;
    to: string;
    enemyKingInSquare: boolean;
  };
  keySquares: string[];
  /** True iff the opposing king is outside the Rule of the Square. */
  enemyKingOutsideSquare: boolean;
  /** True iff the opposing side still has non-king, non-pawn defending pieces (`N`/`B`/`R`/`Q`). */
  enemyHasDefendingPieces: boolean;
  /**
   * True iff the opposing king is outside the Rule of the Square, the opponent has no
   * non-king/non-pawn pieces to intercept, the pawn is unblocked, and the promotion square
   * is not enemy-controlled.
   */
  isUnstoppable: boolean;
}

export interface EndgameOppositionSummary {
  raw: OppositionKind;
  active: boolean;
  type: OppositionType;
  holder: SideColor | null;
}

export interface EndgameRaceSummary {
  /** Minimum `stepsToQueen` among White's passed pawns (`null` if none). */
  whiteMinSteps: number | null;
  /** Minimum `stepsToQueen` among Black's passed pawns (`null` if none). */
  blackMinSteps: number | null;
  /**
   * Relative promotion clock delta when both sides have passed pawns:
   * `blackMinSteps - whiteMinSteps` (positive = White promotes sooner, negative = Black promotes sooner).
   */
  clockDelta: number | null;
  /** Side strictly ahead in a mutual pawn race (`null` if tied or not a mutual race). */
  leader: SideColor | null;
  /** True iff both sides have at least one passed pawn. */
  isMutualRace: boolean;
}

export interface EndgameGeometrySummary {
  passedPawns: AnalyzedPassedPawn[];
  unstoppablePassers: { w: AnalyzedPassedPawn[]; b: AnalyzedPassedPawn[] };
  race: EndgameRaceSummary;
  opposition: EndgameOppositionSummary;
  /** Deduplicated union of pure pawn-endgame key squares per side. */
  keySquares: { w: string[]; b: string[] };
}
