// Contract types matching telemetry/contracts/telemetry.schema.json,
// telemetry/contracts/preview.schema.json, telemetry/contracts/terms.json,
// and telemetry/engine/ C++ WASM output (minotaur_telemetry.wasm).

export const TELEMETRY_SCHEMA_VERSION = '0.4.0' as const;

export const DEFAULT_STARTPOS_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1' as const;

export const TELEMETRY_FLAG_INCLUDE_MOVES = 1 << 0;
export const TELEMETRY_FLAG_RAW_MGEG = 1 << 1;
export const TELEMETRY_FLAGS_DEFAULT = TELEMETRY_FLAG_INCLUDE_MOVES;

export type SideColor = 'w' | 'b';
export type PieceLetter = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
export type ColoredPiece =
  | 'wP'
  | 'wN'
  | 'wB'
  | 'wR'
  | 'wQ'
  | 'wK'
  | 'bP'
  | 'bN'
  | 'bB'
  | 'bR'
  | 'bQ'
  | 'bK';
export type TermScope = 'piece' | 'square' | 'side';
export type TermProvenance = 'arasan_v22_3' | 'custom_1ply';
export const STABILITY_LEVELS = ['stable', 'experimental', 'untagged'] as const;
export type StabilityLevel = (typeof STABILITY_LEVELS)[number];

const STABILITY_LEVEL_SET = new Set<string>(STABILITY_LEVELS);

export function isStabilityLevel(value: unknown): value is StabilityLevel {
  return typeof value === 'string' && STABILITY_LEVEL_SET.has(value);
}

export type GameStatus = 'ongoing' | 'checkmate' | 'stalemate' | 'insufficient' | 'fifty_move';
export type TelemetryErrorCode = 'invalid_fen' | 'invalid_uci' | 'internal_error';

export const ENDGAME_DRAW_REASONS = [
  'stalemate',
  'insufficient_material',
  'fifty_move',
  'knn_vs_k',
  'wrong_bishop_rook_pawn',
  'no_mating_material_minor_only',
  'pawnless_kr_minor_vs_kr',
  'pawnless_kq_minor_vs_kq',
  'pawnless_kr_vs_minor',
  'pawnless_kq_vs_krr_krb_krn',
  'pawnless_krr_vs_krb_krn',
  'pawnless_kbb_vs_minor_or_rook',
  'pawnless_kbn_vs_minor_or_rook',
  'pawnless_knn_vs_piece',
  'pawnless_kqr_vs_kq_minor',
  'opposite_colored_bishops',
] as const;

export type EndgameDrawReason = (typeof ENDGAME_DRAW_REASONS)[number];

const ENDGAME_DRAW_REASON_SET = new Set<string>(ENDGAME_DRAW_REASONS);

export function isEndgameDrawReason(value: unknown): value is EndgameDrawReason {
  return typeof value === 'string' && ENDGAME_DRAW_REASON_SET.has(value);
}

export interface TelemetryTermDescriptor {
  id: string;
  scope: TermScope;
  in_tev: boolean;
  provenance: TermProvenance;
  label_template?: string;
  stability?: StabilityLevel;
}

export interface TelemetryTerm {
  id: string;
  cp: number;
  in_tev: boolean;
  ref: string | null;
  ref2: string | null;
  mg_cp?: number;
  eg_cp?: number;
}

export interface SquareTerm extends TelemetryTerm {
  side: SideColor;
}

export interface PinInfo {
  kind: 'abs' | 'rel';
  pinner: string;
  target: string;
}

export type ColorComplexKind = 'light' | 'dark';
export type LongDiagonalKind = 'a1-h8' | 'h1-a8';
export type OppositionKind =
  | 'none'
  | 'direct_w'
  | 'direct_b'
  | 'diagonal_w'
  | 'diagonal_b'
  | 'distant_w'
  | 'distant_b';

export interface BishopContext {
  complex: ColorComplexKind;
  unopposed: boolean;
  same_color_own_pawns: string[];
  same_color_fixed_pawns: string[];
  enemy_same_color_pawns: string[];
  on_long_diagonal: LongDiagonalKind | null;
}

export interface ColorComplexSide {
  bishops: string[];
  pawns: string[];
  fixed_pawns: string[];
  enemy_pawns: string[];
  holes: string[];
  control_net: number;
  center_control_net: number;
}

export interface MaskedBattery {
  side: SideColor;
  slider: string;
  blocker: string;
  target: string;
  targets_king: boolean;
}

export interface Skewer {
  side: SideColor;
  attacker: string;
  front: string;
  behind: string;
}

export interface TacticsOverview {
  masked_batteries: MaskedBattery[];
  skewers: Skewer[];
}

export interface RuleOfSquare {
  from: string;
  to: string;
  enemy_king_in_square: boolean;
}

export interface PassedPawnEndgameInfo {
  side: SideColor;
  sq: string;
  promo_sq: string;
  steps_to_queen: number;
  blocked: boolean;
  promo_controlled_by_enemy: boolean;
  rule_of_square: RuleOfSquare;
  key_squares: string[];
}

export interface EndgameGeometry {
  passed_pawns: PassedPawnEndgameInfo[];
  opposition: OppositionKind;
}

export interface PieceValue {
  base_material_cp: number;
  true_effective_value_cp: number;
  terms: TelemetryTerm[];
}

export interface PieceTactics {
  pin: PinInfo | null;
  attackers: string[];
  defenders: string[];
  xray_attackers: string[];
  xray_defenders: string[];
  attacks: string[];
  sole_defender_of: string[];
  overloaded: boolean;
  is_hanging: boolean;
  is_loose: boolean;
  safe_move_count: number;
  legal_move_count: number;
  exposure_see_cp: number;
  best_capture_see_cp: number;
}

export interface PieceTelemetry {
  sq: string;
  color: SideColor;
  type: PieceLetter;
  value: PieceValue;
  tactics: PieceTactics;
  bishop_context: BishopContext | null;
}

export interface SquareFlags {
  pawn_attacked_by_w: boolean;
  pawn_attacked_by_b: boolean;
  hole_for_w: boolean;
  hole_for_b: boolean;
  outpost_for_w: boolean;
  outpost_for_b: boolean;
  king_zone_w: boolean;
  king_zone_b: boolean;
  space_w: boolean;
  space_b: boolean;
  center: boolean;
  extended_center: boolean;
}

export interface SquareTelemetry {
  sq: string;
  piece: ColoredPiece | null;
  attackers: { w: string[]; b: string[] };
  xray: { w: string[]; b: string[] };
  control: number;
  lva: { w: PieceLetter | null; b: PieceLetter | null };
  flags: SquareFlags;
  terms: SquareTerm[];
}

export interface KingDangerAttacker {
  attacker: string;
  units: number;
  base_cp: number;
}

export interface KingTelemetry {
  sq: string;
  danger_cp: number;
  danger_attackers: KingDangerAttacker[];
  danger_base_sum_cp: number;
  danger_multiplier: number;
  attack_units: number;
  shelter_pips: number;
  flight_squares: string[];
  enemy_safe_checks: string[];
  enemy_mate_in_1: string[];
}

export interface SideTelemetry {
  material_cp: number;
  bishop_pair: boolean;
  castling: { k: boolean; q: boolean };
  development: {
    minors_off_back_rank: number;
    castled: boolean;
    rooks_connected: boolean;
  };
  pawns: {
    islands: number;
    isolated: string[];
    doubled: string[];
    backward: string[];
    passed: string[];
    fixed: string[];
    candidate_passed: string[];
  };
  color_complex: {
    light: ColorComplexSide;
    dark: ColorComplexSide;
  };
  king: KingTelemetry;
  space: number;
  safe_mobility_total: number;
  terms: TelemetryTerm[];
}

export interface MoveLedgerEntry {
  uci: string;
  san: string;
  piece: PieceLetter;
  capture: 'P' | 'N' | 'B' | 'R' | 'Q' | null;
  promotion: 'N' | 'B' | 'R' | 'Q' | null;
  check: boolean;
  mate: boolean;
  stalemate: boolean;
  dest_see_cp: number;
  hangs: string[];
  breaks_defense_of: string[];
  uncovers: string[];
}

export interface TelemetrySummary {
  phase_mg_ratio: number;
  material_cp: number;
  positional_total_cp: number;
  king_safety_cp: number;
  max_see_cp: number;
  second_max_threat_cp: number;
  tactical_see_adjustment_cp: number;
  endgame_draw_scale: number;
  endgame_draw_reason: EndgameDrawReason | null;
  total_1ply_cp: number;
}

export interface TelemetryEngineMeta {
  core: string;
  hce: string;
  build: string;
}

export interface TelemetryError {
  schema_version: typeof TELEMETRY_SCHEMA_VERSION;
  error: {
    code: TelemetryErrorCode;
    message: string;
  };
}

export interface PositionTelemetry {
  schema_version: typeof TELEMETRY_SCHEMA_VERSION;
  engine: TelemetryEngineMeta;
  fen: string;
  side_to_move: SideColor;
  status: GameStatus;
  in_check: boolean;
  pieces: PieceTelemetry[];
  squares: SquareTelemetry[];
  sides: {
    w: SideTelemetry;
    b: SideTelemetry;
  };
  tactics: TacticsOverview;
  endgame: EndgameGeometry;
  moves: MoveLedgerEntry[];
  summary: TelemetrySummary;
}

export type TelemetryResult = PositionTelemetry | TelemetryError;

export interface SquarePair {
  from: string;
  to: string;
}

export interface UncoveredLine {
  slider: string;
  to: string;
  via: string;
}

export interface MovePreview {
  schema_version: typeof TELEMETRY_SCHEMA_VERSION;
  kind: 'preview';
  fen_before: string;
  uci: string;
  fen_after: string | null;
  legal: boolean;
  dest_see_cp: number;
  dest_tally: {
    attackers: string[];
    defenders: string[];
  };
  broken_defenses: SquarePair[];
  new_attacks: SquarePair[];
  new_defenses: SquarePair[];
  uncovered_lines: UncoveredLine[];
  newly_hanging: string[];
  safe_mobility: {
    piece_before: number;
    piece_after: number;
    side_before: number;
    side_after: number;
  };
  summary_delta: {
    total_1ply_cp: number;
    positional_total_cp: number;
    tactical_see_adjustment_cp: number;
  };
}

export type MovePreviewResult = MovePreview | TelemetryError;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

export function isTelemetryError(value: unknown): value is TelemetryError {
  if (!isRecord(value)) return false;
  if (value.schema_version !== TELEMETRY_SCHEMA_VERSION) return false;
  if (!isRecord(value.error)) return false;
  return (
    (value.error.code === 'invalid_fen' ||
      value.error.code === 'invalid_uci' ||
      value.error.code === 'internal_error') &&
    typeof value.error.message === 'string' &&
    value.error.message.length > 0
  );
}

export function isPositionTelemetry(value: unknown): value is PositionTelemetry {
  if (!isRecord(value)) return false;
  if (value.schema_version !== TELEMETRY_SCHEMA_VERSION) return false;
  if (!isRecord(value.engine)) return false;
  if (
    typeof value.engine.core !== 'string' ||
    typeof value.engine.hce !== 'string' ||
    typeof value.engine.build !== 'string'
  ) {
    return false;
  }
  if (typeof value.fen !== 'string' || value.fen.length === 0) return false;
  if (value.side_to_move !== 'w' && value.side_to_move !== 'b') return false;
  if (
    value.status !== 'ongoing' &&
    value.status !== 'checkmate' &&
    value.status !== 'stalemate' &&
    value.status !== 'insufficient' &&
    value.status !== 'fifty_move'
  ) {
    return false;
  }
  if (typeof value.in_check !== 'boolean') return false;
  if (!Array.isArray(value.pieces)) return false;
  if (!Array.isArray(value.squares) || value.squares.length !== 64) return false;
  if (!Array.isArray(value.moves)) return false;
  if (!isRecord(value.sides) || !isRecord(value.sides.w) || !isRecord(value.sides.b)) {
    return false;
  }
  if (
    !isRecord(value.tactics) ||
    !Array.isArray(value.tactics.masked_batteries) ||
    !Array.isArray(value.tactics.skewers)
  ) {
    return false;
  }
  if (
    !isRecord(value.endgame) ||
    !Array.isArray(value.endgame.passed_pawns) ||
    (value.endgame.opposition !== 'none' &&
      value.endgame.opposition !== 'direct_w' &&
      value.endgame.opposition !== 'direct_b' &&
      value.endgame.opposition !== 'diagonal_w' &&
      value.endgame.opposition !== 'diagonal_b' &&
      value.endgame.opposition !== 'distant_w' &&
      value.endgame.opposition !== 'distant_b')
  ) {
    return false;
  }
  if (!isRecord(value.summary)) return false;
  const s = value.summary;
  return (
    typeof s.phase_mg_ratio === 'number' &&
    typeof s.material_cp === 'number' &&
    typeof s.positional_total_cp === 'number' &&
    typeof s.king_safety_cp === 'number' &&
    typeof s.max_see_cp === 'number' &&
    typeof s.second_max_threat_cp === 'number' &&
    typeof s.tactical_see_adjustment_cp === 'number' &&
    typeof s.endgame_draw_scale === 'number' &&
    (s.endgame_draw_reason === null || isEndgameDrawReason(s.endgame_draw_reason)) &&
    typeof s.total_1ply_cp === 'number'
  );
}

export function isMovePreview(value: unknown): value is MovePreview {
  if (!isRecord(value)) return false;
  if (value.schema_version !== TELEMETRY_SCHEMA_VERSION) return false;
  if (value.kind !== 'preview') return false;
  if (typeof value.fen_before !== 'string' || typeof value.uci !== 'string') return false;
  if (value.fen_after !== null && typeof value.fen_after !== 'string') return false;
  if (typeof value.legal !== 'boolean' || typeof value.dest_see_cp !== 'number') return false;
  if (!isRecord(value.dest_tally)) return false;
  if (!Array.isArray(value.dest_tally.attackers) || !Array.isArray(value.dest_tally.defenders)) {
    return false;
  }
  if (
    !Array.isArray(value.broken_defenses) ||
    !Array.isArray(value.new_attacks) ||
    !Array.isArray(value.new_defenses) ||
    !Array.isArray(value.uncovered_lines) ||
    !Array.isArray(value.newly_hanging)
  ) {
    return false;
  }
  if (!isRecord(value.safe_mobility) || !isRecord(value.summary_delta)) return false;
  return (
    typeof value.safe_mobility.piece_before === 'number' &&
    typeof value.safe_mobility.piece_after === 'number' &&
    typeof value.safe_mobility.side_before === 'number' &&
    typeof value.safe_mobility.side_after === 'number' &&
    typeof value.summary_delta.total_1ply_cp === 'number' &&
    typeof value.summary_delta.positional_total_cp === 'number' &&
    typeof value.summary_delta.tactical_see_adjustment_cp === 'number'
  );
}
