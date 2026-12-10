import type {
  EndgameDrawReason,
  MoveLedgerEntry,
  PieceLetter,
  PieceTelemetry,
  SideColor,
  SquareTelemetry,
  MovePreview,
  TelemetryTerm,
  PositionTelemetry,
} from '@minotaur-chess/telemetry';
import type { HudOverlayLine } from './HudOverlay';

/**
 * Frontend-owned visual bucket taxonomy (ADR-0005 D3).
 * C++ WASM emits pure semantic HCE terms; the HUD owns all visual grouping,
 * icon quantization, labels, and tactical badge synthesis for zero-recompile iteration.
 */
export type HudBucket = 'padlocks' | 'swords' | 'shields' | 'wash';

export type BoardOrientation = 'white' | 'black';

export interface HudLayerSettings {
  enabled: boolean;
  ambientTokens: boolean;
  tileWash: boolean;
  tileHighlights: boolean;
  hoverSightlines: boolean;
  dragDiff: boolean;
}

export const DEFAULT_HUD_LAYER_SETTINGS: HudLayerSettings = {
  enabled: true,
  ambientTokens: true,
  tileWash: true,
  tileHighlights: true,
  hoverSightlines: true,
  dragDiff: true,
};

/**
 * Frontend-owned label templates for all 39 pure semantic HCE terms.
 */
export const HUD_TERM_LABELS: Record<string, string> = {
  pst: 'Piece-square placement',
  safe_mobility: 'Safe mobility',
  restricted_mobility: 'Restricted mobility',
  outpost: 'Outpost',
  outpost_supported: 'Pawn-defended outpost',
  rook_open_file: 'Rook on open file',
  rook_7th: 'Rook on 7th rank',
  connected_rooks_7th: 'Connected rooks on 7th (with {ref})',
  rook_behind_passer: 'Rook behind passed pawn on {ref}',
  trapped_bishop: 'Trapped bishop',
  trapped_rook: 'Trapped rook',
  bad_bishop: 'Bad bishop (blocked by own pawns)',
  queen_out_early: 'Premature queen development',
  pin_abs: 'Pinned to {ref2} by {ref}',
  passed_pawn: 'Passed pawn',
  connected_passer: 'Connected passed pawn',
  blocked_pawn: 'Blocked pawn',
  isolated_pawn: 'Isolated pawn',
  doubled_pawn: 'Doubled pawn',
  backward_pawn: 'Backward pawn',
  pawn_space: 'Advanced pawn space',
  threat_by_lesser: 'Threatened by {ref}',
  pawn_push_threat: 'Pawn-push threat from {ref}',
  endgame_king_threat: 'Endgame king threat from {ref}',
  king_endgame_activity: 'Endgame king activity',
  king_pawn_proximity: 'Endgame king-pawn proximity',
  king_passer_proximity: 'Endgame king-passer proximity',
  center_pawn_control: 'Central pawn control',
  bishop_pair: 'Bishop pair',
  bishop_pawn_placement: "Pawns on enemy bishop's color",
  king_shelter: 'King pawn shelter',
  king_defenders: 'Pieces defending king zone',
  outside_passer: 'Outside passed pawn',
  minor_for_pawns: 'Minor piece vs. pawns',
  exchange_imbalance: 'Exchange imbalance (R vs. minor)',
  rook_vs_two_minors: 'Rook vs. two minors',
  queen_vs_rooks: 'Queen vs. two rooks',
  queen_vs_three_minors: 'Queen vs. three minors',
  simplification_bonus: 'Simplification advantage (trade pieces, keep pawns)',
};

/**
 * Frontend-owned default visual bucket assignment for all 39 pure HCE terms.
 * Edit entries here (or in HUD_TERM_BUCKET_OVERRIDES) to regroup HUD visuals on the fly.
 */
export const HUD_TERM_BUCKETS: Record<string, HudBucket> = {
  pst: 'wash',
  safe_mobility: 'shields',
  restricted_mobility: 'padlocks',
  outpost: 'shields',
  outpost_supported: 'shields',
  rook_open_file: 'shields',
  rook_7th: 'shields',
  connected_rooks_7th: 'shields',
  rook_behind_passer: 'shields',
  trapped_bishop: 'padlocks',
  trapped_rook: 'padlocks',
  bad_bishop: 'padlocks',
  queen_out_early: 'padlocks',
  pin_abs: 'padlocks',
  passed_pawn: 'wash',
  connected_passer: 'shields',
  blocked_pawn: 'padlocks',
  isolated_pawn: 'wash',
  doubled_pawn: 'wash',
  backward_pawn: 'padlocks',
  pawn_space: 'wash',
  threat_by_lesser: 'swords',
  pawn_push_threat: 'swords',
  endgame_king_threat: 'swords',
  king_endgame_activity: 'wash',
  king_pawn_proximity: 'wash',
  king_passer_proximity: 'wash',
  center_pawn_control: 'wash',
  bishop_pair: 'shields',
  bishop_pawn_placement: 'wash',
  king_shelter: 'shields',
  king_defenders: 'shields',
  outside_passer: 'wash',
  minor_for_pawns: 'wash',
  exchange_imbalance: 'wash',
  rook_vs_two_minors: 'wash',
  queen_vs_rooks: 'wash',
  queen_vs_three_minors: 'wash',
  simplification_bonus: 'wash',
};

/**
 * Optional per-term bucket overrides for rapid A/B HUD experiments.
 */
export const HUD_TERM_BUCKET_OVERRIDES: Partial<Record<string, HudBucket>> = {};

export function resolveTermBucket(term: Pick<TelemetryTerm, 'id'>): HudBucket {
  return HUD_TERM_BUCKET_OVERRIDES[term.id] ?? HUD_TERM_BUCKETS[term.id] ?? 'wash';
}

export function formatTermLabel(term: Pick<TelemetryTerm, 'id' | 'ref' | 'ref2'>): string {
  const template = HUD_TERM_LABELS[term.id] ?? term.id.replace(/_/g, ' ');
  return template
    .replace('{ref}', term.ref ?? '?')
    .replace('{ref2}', term.ref2 ?? '?');
}

export const ENDGAME_DRAW_REASON_LABELS: Record<EndgameDrawReason, string> = {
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

export function formatSignedCp(cp: number): string {
  if (cp > 0) return `+${cp}`;
  return String(cp);
}

export function formatPawnsFromCp(cp: number): string {
  const pawns = cp / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}

const PIECE_SORT_ORDER: Record<PieceLetter, number> = {
  P: 1,
  N: 2,
  B: 3,
  R: 4,
  Q: 5,
  K: 6,
};

export const PIECE_GLYPHS: Record<SideColor, Record<PieceLetter, string>> = {
  w: { P: '♙', N: '♘', B: '♗', R: '♖', Q: '♕', K: '♔' },
  b: { P: '♟', N: '♞', B: '♝', R: '♜', Q: '♛', K: '♚' },
};

export const PIECE_NAMES: Record<PieceLetter, string> = {
  P: 'Pawn',
  N: 'Knight',
  B: 'Bishop',
  R: 'Rook',
  Q: 'Queen',
  K: 'King',
};

export type ControlPolarity = 'friendly' | 'enemy' | 'neutral';
export type ControlStrength = 0 | 1 | 2;
export type ControlWashMode = 'none' | 'both' | 'friendly' | 'enemy';
export type SolidOutlineKind = 'none' | 'mate' | 'hanging';
export type DashedOutlineKind = 'none' | 'pin-abs' | 'pin-rel' | 'overloaded' | 'exposed';

/** Soft inner glow channel: strictly static square structure (never piece tactics). */
export type InnerGlowKind = 'none' | 'outpost-friendly' | 'outpost-enemy' | 'hole';

/**
 * Sharp 4-way radial marks channel (rounded-edge square ring).
 * Intentionally decoupled from InnerGlowKind and structured as an extensible union.
 */
export type RadialMarkKind = 'none' | 'boost' | 'strike';

/** Minimum positive TEV delta (cp above base material) to trigger the `boost` radial mark. */
export const RADIAL_BOOST_TEV_THRESHOLD_CP = 35;

/**
 * Transient solo-preview filter emitted while hovering a layer toggle or specific
 * swatch entry in the right-hand telemetry inspector. Overrides resting disabled states
 * and hides every non-matching board overlay.
 */
export type HudSoloFilter =
  | { kind: 'layer'; layer: 'tokens' | 'wash' | 'highlights' }
  | { kind: 'control'; polarity: 'friendly' | 'enemy' }
  | { kind: 'structure'; group: 'king-danger' | 'runway' }
  | { kind: 'outline'; group: 'urgent' | 'pin' | 'exposed' | 'all' }
  | { kind: 'glow'; group: 'outpost' | 'hole' }
  | { kind: 'radial-mark'; mark: Exclude<RadialMarkKind, 'none'> };

export interface SquareRenderState {
  showControlWash: boolean;
  showKingDangerIsland: boolean;
  showPassedPawnRunway: boolean;
  solidOutline: SolidOutlineKind;
  dashedOutline: DashedOutlineKind;
  innerGlow: InnerGlowKind;
  radialMark: RadialMarkKind;
  showMateWash: boolean;
  showDragHangWash: boolean;
  showTokens: boolean;
  showDragIndicators: boolean;
}

export interface IslandEdgeMask {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

export interface IslandConcaveCornerMask {
  topLeft: boolean;
  topRight: boolean;
  bottomRight: boolean;
  bottomLeft: boolean;
}

export interface IslandGeometry {
  edges: IslandEdgeMask;
  concaveCorners: IslandConcaveCornerMask;
}

export interface KingDangerIslandModel {
  polarity: 'friendly' | 'enemy';
  severity: 1 | 2;
  geometry: IslandGeometry;
}

export interface PassedPawnRunwayIslandModel {
  polarity: 'friendly' | 'enemy';
  geometry: IslandGeometry;
}

export interface SquareAmbientModel {
  sq: string;
  /** Single-concept tile wash: Friendly vs. Enemy net square control (outline-free SDF field). */
  controlPolarity: ControlPolarity;
  controlStrength: ControlStrength;
  /** Multi-square threatened king-zone outer island perimeter. */
  kingDangerIsland: KingDangerIslandModel | null;
  /** Multi-square passed pawn promotion runway outer island perimeter. */
  passedPawnRunwayIsland: PassedPawnRunwayIslandModel | null;
  /** Composable tile outlines (solid primary + inner-nested segmented/dotted overlay). */
  solidOutline: SolidOutlineKind;
  dashedOutline: DashedOutlineKind;
  /** Soft inner glow channel: static square structure (supported outposts & weak holes). */
  innerGlow: InnerGlowKind;
  /** Sharp 4-way radial mark channel: independent piece & tactical signals. */
  radialMark: RadialMarkKind;
  padlocks: number; // 0..3
  swords: number; // 0..3
  shields: number; // 0..3
  isHanging: boolean;
  isLoose: boolean;
  isPinnedAbs: boolean;
  isPinnedRel: boolean;
  isOverloaded: boolean;
  kingShelterPips: number | null; // 0..3 on king squares
  kingDangerCp: number;
  kingMateIn1: boolean;
}

export interface PieceTacticalNote {
  id: string;
  bucket: HudBucket;
  label: string;
  detail: string | null;
}

export interface CombatTallyEntry {
  sq: string;
  color: SideColor;
  type: PieceLetter;
  glyph: string;
  xray: boolean;
}

export interface CombatTally {
  white: CombatTallyEntry[];
  black: CombatTallyEntry[];
}

function quantizeCp(magnitudeCp: number, step1 = 25, step2 = 60, step3 = 105): number {
  if (magnitudeCp >= step3) return 3;
  if (magnitudeCp >= step2) return 2;
  if (magnitudeCp >= step1) return 1;
  return 0;
}

function squareCoords(sq: string): { file: number; rank: number } | null {
  if (sq.length !== 2) return null;
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return { file, rank };
}

function coordsToSquare(file: number, rank: number): string | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return String.fromCharCode(97 + file) + String.fromCharCode(49 + rank);
}

/**
 * Maps an algebraic square to visual 0..7 grid coordinates (col: left->right, row: top->bottom)
 * respecting board orientation, for aligning continuous board-wide textures per square.
 */
export function squareToVisualGrid(
  sq: string,
  orientation: BoardOrientation = 'white',
): { col: number; row: number } | null {
  const coords = squareCoords(sq);
  if (!coords) return null;
  if (orientation === 'white') {
    return { col: coords.file, row: 7 - coords.rank };
  }
  return { col: 7 - coords.file, row: coords.rank };
}

/**
 * Computes visual-space outer perimeter edges and concave corner joins for a square
 * belonging to a contiguous multi-square island, respecting board orientation.
 * Only exposed exterior boundaries are marked so adjacent squares inside the same
 * island merge cleanly without internal grid borders.
 */
export function computeIslandGeometry(
  sq: string,
  memberSet: ReadonlySet<string>,
  orientation: BoardOrientation = 'white',
): IslandGeometry | null {
  if (!memberSet.has(sq)) return null;
  const coords = squareCoords(sq);
  if (!coords) return null;

  const { file, rank } = coords;
  const dTop = orientation === 'white' ? 1 : -1;
  const dRight = orientation === 'white' ? 1 : -1;

  const hasNeighbor = (df: number, dr: number): boolean => {
    const neighbor = coordsToSquare(file + df, rank + dr);
    return neighbor !== null && memberSet.has(neighbor);
  };

  const hasTop = hasNeighbor(0, dTop);
  const hasBottom = hasNeighbor(0, -dTop);
  const hasRight = hasNeighbor(dRight, 0);
  const hasLeft = hasNeighbor(-dRight, 0);

  const edges: IslandEdgeMask = {
    top: !hasTop,
    right: !hasRight,
    bottom: !hasBottom,
    left: !hasLeft,
  };

  // Concave corner exists where two orthogonal neighbors ARE in the island
  // but the diagonal neighbor between them is NOT in the island.
  const concaveCorners: IslandConcaveCornerMask = {
    topLeft: hasTop && hasLeft && !hasNeighbor(-dRight, dTop),
    topRight: hasTop && hasRight && !hasNeighbor(dRight, dTop),
    bottomRight: hasBottom && hasRight && !hasNeighbor(dRight, -dTop),
    bottomLeft: hasBottom && hasLeft && !hasNeighbor(-dRight, -dTop),
  };

  return { edges, concaveCorners };
}

/**
 * Resolves single-concept Friendly vs. Enemy net square control polarity and strength.
 */
export function deriveSquareControl(
  sq: Pick<SquareTelemetry, 'control'>,
  orientation: BoardOrientation = 'white',
): { polarity: ControlPolarity; strength: ControlStrength } {
  const friendlyControl = orientation === 'white' ? sq.control : -sq.control;
  if (friendlyControl === 0) {
    return { polarity: 'neutral', strength: 0 };
  }
  const polarity: ControlPolarity = friendlyControl > 0 ? 'friendly' : 'enemy';
  const strength: ControlStrength = Math.abs(friendlyControl) >= 2 ? 2 : 1;
  return { polarity, strength };
}

function sideToPolarity(side: SideColor, orientation: BoardOrientation): 'friendly' | 'enemy' {
  const friendlySide: SideColor = orientation === 'white' ? 'w' : 'b';
  return side === friendlySide ? 'friendly' : 'enemy';
}

/**
 * Derives the soft inner glow channel purely from static square structural flags.
 * Per Option 1 (ADR-0005), supported outposts require own-pawn support.
 */
export function deriveInnerGlow(
  sqData: Pick<SquareTelemetry, 'flags'>,
  orientation: BoardOrientation = 'white',
): InnerGlowKind {
  const supportedOutpostW = sqData.flags.outpost_for_w && sqData.flags.pawn_attacked_by_w;
  const supportedOutpostB = sqData.flags.outpost_for_b && sqData.flags.pawn_attacked_by_b;
  if (supportedOutpostW && !supportedOutpostB) {
    return sideToPolarity('w', orientation) === 'friendly' ? 'outpost-friendly' : 'outpost-enemy';
  }
  if (supportedOutpostB && !supportedOutpostW) {
    return sideToPolarity('b', orientation) === 'friendly' ? 'outpost-friendly' : 'outpost-enemy';
  }
  if (sqData.flags.hole_for_w !== sqData.flags.hole_for_b) {
    return 'hole';
  }
  return 'none';
}

/**
 * Derives the sharp 4-way radial mark channel purely from piece/tactical signals,
 * completely independent of square structural inner glows.
 */
export function deriveRadialMark(piece: PieceTelemetry | undefined): RadialMarkKind {
  if (!piece) return 'none';

  const isExposedSee = !piece.tactics.is_hanging && piece.tactics.exposure_see_cp > 0;
  const hasXrayThreat = piece.tactics.xray_attackers.length > 0;
  if (isExposedSee || hasXrayThreat) {
    return 'strike';
  }

  if (piece.type !== 'K') {
    const tevDelta = piece.value.true_effective_value_cp - piece.value.base_material_cp;
    if (tevDelta >= RADIAL_BOOST_TEV_THRESHOLD_CP) {
      return 'boost';
    }
  }

  return 'none';
}

export function isSameSoloFilter(a: HudSoloFilter | null, b: HudSoloFilter | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'layer':
      return b.kind === 'layer' && a.layer === b.layer;
    case 'control':
      return b.kind === 'control' && a.polarity === b.polarity;
    case 'structure':
      return b.kind === 'structure' && a.group === b.group;
    case 'outline':
      return b.kind === 'outline' && a.group === b.group;
    case 'glow':
      return b.kind === 'glow' && a.group === b.group;
    case 'radial-mark':
      return b.kind === 'radial-mark' && a.mark === b.mark;
  }
}

/**
 * Resolves which control polarities should appear in the board-wide SDF wash texture,
 * honoring resting settings and active hover solo-preview filters.
 */
export function resolveControlWashMode(
  settings: HudLayerSettings,
  soloFilter: HudSoloFilter | null,
): ControlWashMode {
  if (soloFilter !== null) {
    if (soloFilter.kind === 'layer' && soloFilter.layer === 'wash') {
      return 'both';
    }
    if (soloFilter.kind === 'control') {
      return soloFilter.polarity;
    }
    return 'none';
  }
  return settings.enabled && settings.tileWash ? 'both' : 'none';
}

const EMPTY_RENDER_STATE: SquareRenderState = {
  showControlWash: false,
  showKingDangerIsland: false,
  showPassedPawnRunway: false,
  solidOutline: 'none',
  dashedOutline: 'none',
  innerGlow: 'none',
  radialMark: 'none',
  showMateWash: false,
  showDragHangWash: false,
  showTokens: false,
  showDragIndicators: false,
};

/**
 * Single source of truth resolving which HUD layers render on a square.
 * When `soloFilter` is active (user hovering an inspector toggle or visual key item),
 * it overrides disabled resting toggles and master `enabled === false` while suppressing
 * every non-matching overlay.
 */
export function resolveSquareRenderState(
  ambient: SquareAmbientModel | undefined,
  settings: HudLayerSettings,
  soloFilter: HudSoloFilter | null,
  isNewlyHangingInDrag = false,
): SquareRenderState {
  if (!ambient) {
    return EMPTY_RENDER_STATE;
  }

  if (soloFilter !== null) {
    switch (soloFilter.kind) {
      case 'layer':
        if (soloFilter.layer === 'tokens') {
          return { ...EMPTY_RENDER_STATE, showTokens: true };
        }
        if (soloFilter.layer === 'wash') {
          return {
            ...EMPTY_RENDER_STATE,
            showControlWash: ambient.controlPolarity !== 'neutral',
          };
        }
        return {
          ...EMPTY_RENDER_STATE,
          showKingDangerIsland: ambient.kingDangerIsland !== null,
          showPassedPawnRunway: ambient.passedPawnRunwayIsland !== null,
          solidOutline: ambient.solidOutline,
          dashedOutline: ambient.dashedOutline,
          innerGlow: ambient.innerGlow,
          radialMark: ambient.radialMark,
          showMateWash: ambient.solidOutline === 'mate',
        };

      case 'control':
        return {
          ...EMPTY_RENDER_STATE,
          showControlWash: ambient.controlPolarity === soloFilter.polarity,
        };

      case 'structure':
        if (soloFilter.group === 'king-danger') {
          return {
            ...EMPTY_RENDER_STATE,
            showKingDangerIsland: ambient.kingDangerIsland !== null,
          };
        }
        return {
          ...EMPTY_RENDER_STATE,
          showPassedPawnRunway: ambient.passedPawnRunwayIsland !== null,
        };

      case 'outline': {
        if (soloFilter.group === 'urgent') {
          return {
            ...EMPTY_RENDER_STATE,
            solidOutline: ambient.solidOutline,
            showMateWash: ambient.solidOutline === 'mate',
          };
        }
        if (soloFilter.group === 'pin') {
          const isPinOrOverload =
            ambient.dashedOutline === 'pin-abs' ||
            ambient.dashedOutline === 'pin-rel' ||
            ambient.dashedOutline === 'overloaded';
          return {
            ...EMPTY_RENDER_STATE,
            dashedOutline: isPinOrOverload ? ambient.dashedOutline : 'none',
          };
        }
        if (soloFilter.group === 'exposed') {
          return {
            ...EMPTY_RENDER_STATE,
            dashedOutline: ambient.dashedOutline === 'exposed' ? 'exposed' : 'none',
          };
        }
        return {
          ...EMPTY_RENDER_STATE,
          solidOutline: ambient.solidOutline,
          dashedOutline: ambient.dashedOutline,
          showMateWash: ambient.solidOutline === 'mate',
        };
      }

      case 'glow': {
        if (soloFilter.group === 'outpost') {
          const isOutpost =
            ambient.innerGlow === 'outpost-friendly' || ambient.innerGlow === 'outpost-enemy';
          return {
            ...EMPTY_RENDER_STATE,
            innerGlow: isOutpost ? ambient.innerGlow : 'none',
          };
        }
        return {
          ...EMPTY_RENDER_STATE,
          innerGlow: ambient.innerGlow === 'hole' ? 'hole' : 'none',
        };
      }

      case 'radial-mark':
        return {
          ...EMPTY_RENDER_STATE,
          radialMark: ambient.radialMark === soloFilter.mark ? soloFilter.mark : 'none',
        };
    }
  }

  if (!settings.enabled) {
    return EMPTY_RENDER_STATE;
  }

  const dragHighlightActive = isNewlyHangingInDrag && settings.dragDiff;
  const solidOutline: SolidOutlineKind =
    settings.tileHighlights && ambient.solidOutline === 'mate'
      ? 'mate'
      : dragHighlightActive
        ? 'hanging'
        : settings.tileHighlights
          ? ambient.solidOutline
          : 'none';
  const dashedOutline: DashedOutlineKind = settings.tileHighlights
    ? ambient.dashedOutline
    : 'none';
  const innerGlow: InnerGlowKind = settings.tileHighlights ? ambient.innerGlow : 'none';
  const radialMark: RadialMarkKind = dragHighlightActive
    ? 'strike'
    : settings.tileHighlights
      ? ambient.radialMark
      : 'none';

  return {
    showControlWash: settings.tileWash && ambient.controlPolarity !== 'neutral',
    showKingDangerIsland: settings.tileHighlights && ambient.kingDangerIsland !== null,
    showPassedPawnRunway: settings.tileHighlights && ambient.passedPawnRunwayIsland !== null,
    solidOutline,
    dashedOutline,
    innerGlow,
    radialMark,
    showMateWash: solidOutline === 'mate',
    showDragHangWash: dragHighlightActive && solidOutline !== 'mate',
    showTokens: settings.ambientTokens,
    showDragIndicators: settings.dragDiff,
  };
}

export function buildPieceIndex(telemetry: PositionTelemetry | null): Map<string, PieceTelemetry> {
  const map = new Map<string, PieceTelemetry>();
  if (!telemetry) return map;
  for (const piece of telemetry.pieces) {
    map.set(piece.sq, piece);
  }
  return map;
}

export function buildSquareIndex(telemetry: PositionTelemetry | null): Map<string, SquareTelemetry> {
  const map = new Map<string, SquareTelemetry>();
  if (!telemetry) return map;
  for (const sq of telemetry.squares) {
    map.set(sq.sq, sq);
  }
  return map;
}

/**
 * Indexes all legal moves by `from` square -> (`to` square -> MoveLedgerEntry).
 * For promotions, keeps the queen promotion entry as the default drag target preview.
 */
export function buildMovesByFromSquare(
  telemetry: PositionTelemetry | null,
): Map<string, Map<string, MoveLedgerEntry>> {
  const byFrom = new Map<string, Map<string, MoveLedgerEntry>>();
  if (!telemetry) return byFrom;
  for (const mv of telemetry.moves) {
    const from = mv.uci.slice(0, 2);
    const to = mv.uci.slice(2, 4);
    let destMap = byFrom.get(from);
    if (!destMap) {
      destMap = new Map<string, MoveLedgerEntry>();
      byFrom.set(from, destMap);
    }
    const existing = destMap.get(to);
    if (!existing || mv.promotion === 'Q') {
      destMap.set(to, mv);
    }
  }
  return byFrom;
}

/**
 * Synthesizes non-HCE tactical receipt entries from lossless structured fields
 * (`piece.tactics` and `sides[opp].king.danger_attackers`). Replaces the 7 display-only
 * `in_tev: false` terms removed from C++ in v0.3.0 (ADR-0005 D3).
 */
export function buildPieceTacticalNotes(
  telemetry: PositionTelemetry,
  piece: PieceTelemetry,
  pieceBySq?: Map<string, PieceTelemetry>,
): PieceTacticalNote[] {
  const lookup = pieceBySq ?? buildPieceIndex(telemetry);
  const notes: PieceTacticalNote[] = [];

  if (piece.tactics.is_hanging && piece.tactics.exposure_see_cp > 0) {
    const atkList = piece.tactics.attackers.join(', ');
    notes.push({
      id: 'hanging',
      bucket: 'swords',
      label: atkList ? `Hanging (attacked by ${atkList})` : 'Hanging',
      detail: `−${piece.tactics.exposure_see_cp} cp SEE`,
    });
  } else if (piece.tactics.exposure_see_cp > 0) {
    notes.push({
      id: 'see_exposure',
      bucket: 'swords',
      label: 'Losing capture threat',
      detail: `−${piece.tactics.exposure_see_cp} cp SEE`,
    });
  }

  if (piece.tactics.pin) {
    const { kind, pinner, target } = piece.tactics.pin;
    if (kind === 'rel') {
      notes.push({
        id: 'pin_rel',
        bucket: 'padlocks',
        label: `Relatively pinned to ${target} by ${pinner}`,
        detail: null,
      });
    } else if (!piece.value.terms.some((t) => t.id === 'pin_abs')) {
      // e.g. pinned pawn, queen, or same-axis slider (not scored by Arasan pinOnDiag/pinOnRankOrFile)
      notes.push({
        id: 'pin_abs_tactical',
        bucket: 'padlocks',
        label: `Absolutely pinned to ${target} by ${pinner}`,
        detail: null,
      });
    }
  }

  for (const targetSq of piece.tactics.sole_defender_of) {
    const targetPiece = lookup.get(targetSq);
    if (targetPiece && targetPiece.tactics.attackers.length > 0) {
      notes.push({
        id: `sole_defender_duty-${targetSq}`,
        bucket: 'padlocks',
        label: `Sole defender of ${targetSq}`,
        detail: null,
      });
    }
  }

  if (piece.tactics.overloaded) {
    notes.push({
      id: 'overloaded',
      bucket: 'padlocks',
      label: 'Overloaded defender',
      detail: null,
    });
  }

  for (const xraySq of piece.tactics.xray_attackers) {
    notes.push({
      id: `xray_attack-${xraySq}`,
      bucket: 'swords',
      label: `X-ray attack from ${xraySq}`,
      detail: null,
    });
  }

  const enemySide = piece.color === 'w' ? telemetry.sides.b : telemetry.sides.w;
  const kingPressure = enemySide.king.danger_attackers.find((a) => a.attacker === piece.sq);
  if (kingPressure) {
    notes.push({
      id: 'king_ring_attack',
      bucket: 'swords',
      label: `Pressuring enemy king zone (${enemySide.king.sq})`,
      detail: `${formatSignedCp(-kingPressure.base_cp)} cp base`,
    });
  }

  return notes;
}

export function buildAmbientMap(
  telemetry: PositionTelemetry | null,
  orientation: BoardOrientation = 'white',
): Map<string, SquareAmbientModel> {
  const out = new Map<string, SquareAmbientModel>();
  if (!telemetry) return out;

  const pieceBySq = buildPieceIndex(telemetry);

  // Pass 1: Collect multi-square structure island membership sets (threatened king zones
  // and passed pawn promotion runways) so outer perimeter masks exclude interior edges.
  const controlBySq = new Map<string, { polarity: ControlPolarity; strength: ControlStrength }>();

  const whiteKingDangerActive =
    telemetry.sides.w.king.danger_cp <= -25 ||
    telemetry.sides.w.king.danger_attackers.length > 0 ||
    telemetry.sides.w.king.enemy_mate_in_1.length > 0;
  const blackKingDangerActive =
    telemetry.sides.b.king.danger_cp <= -25 ||
    telemetry.sides.b.king.danger_attackers.length > 0 ||
    telemetry.sides.b.king.enemy_mate_in_1.length > 0;
  const whiteKingDangerSeverity: 1 | 2 =
    telemetry.sides.w.king.danger_cp <= -90 || telemetry.sides.w.king.enemy_mate_in_1.length > 0
      ? 2
      : 1;
  const blackKingDangerSeverity: 1 | 2 =
    telemetry.sides.b.king.danger_cp <= -90 || telemetry.sides.b.king.enemy_mate_in_1.length > 0
      ? 2
      : 1;

  const whiteKingZoneSet = new Set<string>();
  const blackKingZoneSet = new Set<string>();

  const whiteRunwaySet = new Set<string>();
  for (const pawnSq of telemetry.sides.w.pawns.passed) {
    const coords = squareCoords(pawnSq);
    if (!coords) continue;
    for (let rank = coords.rank; rank <= 7; rank += 1) {
      const sqName = coordsToSquare(coords.file, rank);
      if (sqName) whiteRunwaySet.add(sqName);
    }
  }

  const blackRunwaySet = new Set<string>();
  for (const pawnSq of telemetry.sides.b.pawns.passed) {
    const coords = squareCoords(pawnSq);
    if (!coords) continue;
    for (let rank = coords.rank; rank >= 0; rank -= 1) {
      const sqName = coordsToSquare(coords.file, rank);
      if (sqName) blackRunwaySet.add(sqName);
    }
  }

  for (const sqData of telemetry.squares) {
    controlBySq.set(sqData.sq, deriveSquareControl(sqData, orientation));

    if (whiteKingDangerActive && sqData.flags.king_zone_w) {
      whiteKingZoneSet.add(sqData.sq);
    }
    if (blackKingDangerActive && sqData.flags.king_zone_b) {
      blackKingZoneSet.add(sqData.sq);
    }
  }

  // Pass 2: Build complete composable ambient model for each square.
  for (const sqData of telemetry.squares) {
    const piece = pieceBySq.get(sqData.sq);
    const ctrl = controlBySq.get(sqData.sq) ?? { polarity: 'neutral', strength: 0 };

    let kingDangerIsland: KingDangerIslandModel | null = null;
    const inWhiteDanger = whiteKingZoneSet.has(sqData.sq);
    const inBlackDanger = blackKingZoneSet.has(sqData.sq);
    if (inWhiteDanger || inBlackDanger) {
      const pickWhite =
        inWhiteDanger &&
        (!inBlackDanger || telemetry.sides.w.king.danger_cp <= telemetry.sides.b.king.danger_cp);
      const targetSide: SideColor = pickWhite ? 'w' : 'b';
      const targetSet = pickWhite ? whiteKingZoneSet : blackKingZoneSet;
      const geom = computeIslandGeometry(sqData.sq, targetSet, orientation);
      if (geom) {
        kingDangerIsland = {
          polarity: sideToPolarity(targetSide, orientation),
          severity: pickWhite ? whiteKingDangerSeverity : blackKingDangerSeverity,
          geometry: geom,
        };
      }
    }

    let passedPawnRunwayIsland: PassedPawnRunwayIslandModel | null = null;
    const inWhiteRunway = whiteRunwaySet.has(sqData.sq);
    const inBlackRunway = blackRunwaySet.has(sqData.sq);
    if (inWhiteRunway || inBlackRunway) {
      const pickWhite =
        inWhiteRunway && (!inBlackRunway || orientation === 'white');
      const targetSide: SideColor = pickWhite ? 'w' : 'b';
      const targetSet = pickWhite ? whiteRunwaySet : blackRunwaySet;
      const geom = computeIslandGeometry(sqData.sq, targetSet, orientation);
      if (geom) {
        passedPawnRunwayIsland = {
          polarity: sideToPolarity(targetSide, orientation),
          geometry: geom,
        };
      }
    }

    let padlocks = 0;
    let swords = 0;
    let shields = 0;
    let isHanging = false;
    let isLoose = false;
    let isPinnedAbs = false;
    let isPinnedRel = false;
    let isOverloaded = false;
    let exposureSeeCp = 0;
    let kingShelterPips: number | null = null;
    let kingDangerCp = 0;
    let kingMateIn1 = false;

    if (piece) {
      let padlockScore = 0;
      let swordScore = 0;
      let shieldScore = 0;

      for (const term of piece.value.terms) {
        const bucket = resolveTermBucket(term);
        if (bucket === 'padlocks' && term.cp < 0) {
          padlockScore += -term.cp;
        } else if (bucket === 'swords' && term.cp < 0) {
          swordScore += -term.cp;
        } else if (bucket === 'shields' && term.cp > 0) {
          shieldScore += term.cp;
        }
      }

      // Frontend-owned tactical signal weights for ambient icon quantization (ADR-0005 D3)
      isHanging = piece.tactics.is_hanging;
      isLoose = piece.tactics.is_loose;
      isPinnedAbs = piece.tactics.pin?.kind === 'abs';
      isPinnedRel = piece.tactics.pin?.kind === 'rel';
      isOverloaded = piece.tactics.overloaded;
      exposureSeeCp = piece.tactics.exposure_see_cp;

      if (isPinnedRel) {
        padlockScore += 30;
      } else if (isPinnedAbs && !piece.value.terms.some((t) => t.id === 'pin_abs')) {
        padlockScore += 30;
      }
      if (isOverloaded) {
        padlockScore += 35;
      }
      for (const targetSq of piece.tactics.sole_defender_of) {
        const target = pieceBySq.get(targetSq);
        if (target && target.tactics.attackers.length > 0) {
          padlockScore += 20;
        }
      }

      swordScore += exposureSeeCp;
      swordScore += piece.tactics.xray_attackers.length * 15;

      padlocks = quantizeCp(padlockScore, 25, 60, 105);
      if ((isPinnedAbs || isPinnedRel || isOverloaded) && padlocks === 0) {
        padlocks = 1;
      }

      swords = quantizeCp(swordScore, 25, 90, 280);
      if ((isHanging || exposureSeeCp > 0) && swords === 0) {
        swords = 1;
      }

      shields = quantizeCp(shieldScore, 25, 55, 95);

      if (piece.type === 'K') {
        const kingData = telemetry.sides[piece.color].king;
        kingShelterPips = kingData.shelter_pips;
        kingDangerCp = kingData.danger_cp;
        kingMateIn1 = kingData.enemy_mate_in_1.length > 0;
      }
    }

    // Composable tile outlines: solid primary (urgent) + inner-nested segmented/dotted overlay
    let solidOutline: SolidOutlineKind = 'none';
    if (kingMateIn1) {
      solidOutline = 'mate';
    } else if (isHanging) {
      solidOutline = 'hanging';
    }

    const isExposedSee = !isHanging && exposureSeeCp > 0;
    let dashedOutline: DashedOutlineKind = 'none';
    if (isPinnedAbs) {
      dashedOutline = 'pin-abs';
    } else if (isOverloaded) {
      dashedOutline = 'overloaded';
    } else if (isPinnedRel) {
      dashedOutline = 'pin-rel';
    } else if (isExposedSee) {
      dashedOutline = 'exposed';
    }

    // Decoupled channels: soft inner glow = square structure; sharp radial mark = piece/tactical signal
    const innerGlow = deriveInnerGlow(sqData, orientation);
    const radialMark = deriveRadialMark(piece);

    out.set(sqData.sq, {
      sq: sqData.sq,
      controlPolarity: ctrl.polarity,
      controlStrength: ctrl.strength,
      kingDangerIsland,
      passedPawnRunwayIsland,
      solidOutline,
      dashedOutline,
      innerGlow,
      radialMark,
      padlocks,
      swords,
      shields,
      isHanging,
      isLoose,
      isPinnedAbs,
      isPinnedRel,
      isOverloaded,
      kingShelterPips,
      kingDangerCp,
      kingMateIn1,
    });
  }

  return out;
}

export function buildCombatTally(
  telemetry: PositionTelemetry,
  square: string,
  pieceBySq?: Map<string, PieceTelemetry>,
): CombatTally {
  const sqData = telemetry.squares.find((s) => s.sq === square);
  if (!sqData) return { white: [], black: [] };
  const lookup = pieceBySq ?? buildPieceIndex(telemetry);

  const mapSide = (directSqs: string[], xraySqs: string[], color: SideColor): CombatTallyEntry[] => {
    const entries: CombatTallyEntry[] = [];
    for (const s of directSqs) {
      const p = lookup.get(s);
      if (!p) continue;
      entries.push({ sq: s, color, type: p.type, glyph: PIECE_GLYPHS[color][p.type], xray: false });
    }
    for (const s of xraySqs) {
      const p = lookup.get(s);
      if (!p) continue;
      entries.push({ sq: s, color, type: p.type, glyph: PIECE_GLYPHS[color][p.type], xray: true });
    }
    entries.sort((a, b) => {
      if (a.xray !== b.xray) return a.xray ? 1 : -1;
      return PIECE_SORT_ORDER[a.type] - PIECE_SORT_ORDER[b.type];
    });
    return entries;
  };

  return {
    white: mapSide(sqData.attackers.w, sqData.xray.w, 'w'),
    black: mapSide(sqData.attackers.b, sqData.xray.b, 'b'),
  };
}

export function buildHoverLines(
  telemetry: PositionTelemetry | null,
  hoveredSquare: string | null,
  settings: HudLayerSettings,
  orientation: BoardOrientation = 'white',
): HudOverlayLine[] {
  if (!telemetry || !hoveredSquare || !settings.enabled || !settings.hoverSightlines) {
    return [];
  }

  const lines: HudOverlayLine[] = [];
  const piece = telemetry.pieces.find((p) => p.sq === hoveredSquare);
  const sqData = telemetry.squares.find((s) => s.sq === hoveredSquare);

  if (piece) {
    for (const atk of piece.tactics.attackers) {
      lines.push({
        id: `hover-atk-${atk}-${hoveredSquare}`,
        from: atk,
        to: hoveredSquare,
        color: '#f43f5e',
        kind: 'arrow',
        opacity: 0.88,
        strokeWidth: 10,
      });
    }
    for (const def of piece.tactics.defenders) {
      lines.push({
        id: `hover-def-${def}-${hoveredSquare}`,
        from: def,
        to: hoveredSquare,
        color: '#10b981',
        kind: 'line',
        opacity: 0.72,
        strokeWidth: 7,
      });
    }
    for (const xatk of piece.tactics.xray_attackers) {
      lines.push({
        id: `hover-xatk-${xatk}-${hoveredSquare}`,
        from: xatk,
        to: hoveredSquare,
        color: '#fb7185',
        kind: 'line',
        dashed: true,
        opacity: 0.55,
        strokeWidth: 6,
      });
    }
    for (const xdef of piece.tactics.xray_defenders) {
      lines.push({
        id: `hover-xdef-${xdef}-${hoveredSquare}`,
        from: xdef,
        to: hoveredSquare,
        color: '#34d399',
        kind: 'line',
        dashed: true,
        opacity: 0.5,
        strokeWidth: 5,
      });
    }
    if (piece.tactics.pin) {
      lines.push({
        id: `hover-pin-${piece.tactics.pin.pinner}-${piece.tactics.pin.target}`,
        from: piece.tactics.pin.pinner,
        to: piece.tactics.pin.target,
        color: '#f59e0b',
        kind: 'line',
        dashed: piece.tactics.pin.kind === 'rel',
        opacity: 0.88,
        strokeWidth: 9,
      });
    }
    for (const target of piece.tactics.sole_defender_of) {
      lines.push({
        id: `hover-sole-${hoveredSquare}-${target}`,
        from: hoveredSquare,
        to: target,
        color: '#fbbf24',
        kind: 'line',
        dashed: true,
        opacity: 0.85,
        strokeWidth: 7,
      });
    }
  } else if (sqData) {
    const whiteColor = orientation === 'white' ? '#34d399' : '#fb7185';
    const blackColor = orientation === 'white' ? '#fb7185' : '#34d399';
    for (const wAtk of sqData.attackers.w) {
      lines.push({
        id: `hover-sq-w-${wAtk}-${hoveredSquare}`,
        from: wAtk,
        to: hoveredSquare,
        color: whiteColor,
        kind: 'line',
        opacity: 0.65,
        strokeWidth: 6,
      });
    }
    for (const bAtk of sqData.attackers.b) {
      lines.push({
        id: `hover-sq-b-${bAtk}-${hoveredSquare}`,
        from: bAtk,
        to: hoveredSquare,
        color: blackColor,
        kind: 'line',
        opacity: 0.65,
        strokeWidth: 6,
      });
    }
  }

  return lines;
}

export function buildDragPreviewLines(
  dragFrom: string | null,
  hoveredSquare: string | null,
  preview: MovePreview | null,
  settings: HudLayerSettings,
): HudOverlayLine[] {
  if (!dragFrom || !hoveredSquare || dragFrom === hoveredSquare) {
    return [];
  }
  if (!settings.enabled || !settings.dragDiff) {
    return [
      {
        id: `drag-guide-${dragFrom}-${hoveredSquare}`,
        from: dragFrom,
        to: hoveredSquare,
        color: '#22c55e',
        kind: 'line',
        dashed: true,
        opacity: 0.65,
        strokeWidth: 6,
      },
    ];
  }

  const lines: HudOverlayLine[] = [];

  if (!preview || !preview.legal) {
    lines.push({
      id: `drag-guide-${dragFrom}-${hoveredSquare}`,
      from: dragFrom,
      to: hoveredSquare,
      color: '#737373',
      kind: 'line',
      dashed: true,
      opacity: 0.45,
      strokeWidth: 5,
    });
    return lines;
  }

  // Primary drag move trajectory
  lines.push({
    id: `drag-move-${dragFrom}-${hoveredSquare}`,
    from: dragFrom,
    to: hoveredSquare,
    color: preview.dest_see_cp < 0 ? '#f43f5e' : '#22c55e',
    kind: 'line',
    dashed: true,
    opacity: 0.78,
    strokeWidth: 7,
  });

  // Broken defense red dashed tethers (Into the Breach style)
  for (const bd of preview.broken_defenses) {
    lines.push({
      id: `diff-broken-${bd.from}-${bd.to}`,
      from: bd.from,
      to: bd.to,
      color: '#ef4444',
      kind: 'line',
      dashed: true,
      opacity: 0.92,
      strokeWidth: 10,
    });
  }

  // New attacks on enemy pieces (green arrows)
  for (const na of preview.new_attacks) {
    lines.push({
      id: `diff-new-atk-${na.from}-${na.to}`,
      from: na.from,
      to: na.to,
      color: '#22c55e',
      kind: 'arrow',
      opacity: 0.85,
      strokeWidth: 10,
    });
  }

  // New defenses of friendly pieces (teal dashed lines)
  for (const nd of preview.new_defenses) {
    lines.push({
      id: `diff-new-def-${nd.from}-${nd.to}`,
      from: nd.from,
      to: nd.to,
      color: '#14b8a6',
      kind: 'line',
      dashed: true,
      opacity: 0.7,
      strokeWidth: 6,
    });
  }

  // Uncovered slider lines / discovered attacks (amber arrows)
  for (const ul of preview.uncovered_lines) {
    lines.push({
      id: `diff-uncovered-${ul.slider}-${ul.to}`,
      from: ul.slider,
      to: ul.to,
      color: '#f59e0b',
      kind: 'arrow',
      opacity: 0.9,
      strokeWidth: 11,
    });
  }

  return lines;
}

export function buildCandidateUci(
  telemetry: PositionTelemetry | null,
  from: string,
  to: string,
): string {
  const piece = telemetry?.pieces.find((p) => p.sq === from);
  if (piece?.type === 'P') {
    const destRank = to[1];
    if ((piece.color === 'w' && destRank === '8') || (piece.color === 'b' && destRank === '1')) {
      return `${from}${to}q`;
    }
  }
  return `${from}${to}`;
}

export interface TelemetryPresetPosition {
  id: string;
  label: string;
  fen: string;
}

export const TELEMETRY_PRESET_POSITIONS: readonly TelemetryPresetPosition[] = [
  {
    id: 'startpos',
    label: 'Startpos',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  },
  {
    id: 'pinned',
    label: 'Pins (Abs + Rel)',
    fen: '2r1k1nr/4pp1p/pqn3p1/8/Q2bP3/3P1P2/1B3P1P/2R1KB1R w Kk - 0 18',
  },
  {
    id: 'hanging',
    label: 'Hanging Knight',
    fen: '3r3k/ppp3p1/6rp/2P5/1n1P1p2/1Q3P1q/P3R2P/4RN1K w - - 0 32',
  },
  {
    id: 'mate-in-1',
    label: 'Mate in 1 (Nh3#)',
    fen: '8/5k2/Q1b1p1r1/2B2r2/1P3n2/6P1/P4P1P/4RRK1 b - - 2 32',
  },
  {
    id: 'king-attack',
    label: 'King Attack Pile-Up',
    fen: '6rk/pp3prp/5p2/3B4/1P3P2/P3Q2q/6N1/R4NK1 b - - 0 26',
  },
  {
    id: 'quiet-middlegame',
    label: 'Quiet Positional Middlegame',
    fen: '1rq3k1/1Nnbrpb1/6pp/p1P1P3/8/6PP/PPQ2PB1/3R1RK1 w - - 0 1',
  },
  {
    id: 'material-imbalance',
    label: 'Material Imbalance (Exchange)',
    fen: '6rk/p1P2Qp1/1p3p1p/1P2q3/5NP1/P4PKP/8/8 w - - 3 43',
  },
  {
    id: 'overloaded-fork',
    label: 'Overloaded Queen & Multi-Threat',
    fen: 'k6r/P2qb1p1/Pp2p2p/8/2p5/4Q1P1/2Pr1P1P/R3R1K1 w - - 0 30',
  },
  {
    id: 'pawn-endgame',
    label: 'Pawn Endgame',
    fen: '8/8/4k1p1/7p/3KPp2/8/6PP/8 w - - 0 37',
  },
  {
    id: 'rook-endgame',
    label: 'Rook + Passed Pawn Endgame',
    fen: '8/8/5Pk1/6P1/1r6/1p4K1/5R2/8 b - - 8 73',
  },
  {
    id: 'opposite-bishops',
    label: 'Opposite-Colored Bishops (0.5x)',
    fen: '8/8/5p2/p2BbK2/1p4P1/1P5k/P7/8 w - - 0 81',
  },
  {
    id: 'pawnless-draw',
    label: 'Pawnless KRN vs KR (0.25x)',
    fen: '8/6R1/2N4p/8/8/4k3/7r/4K3 b - - 0 45',
  },
  {
    id: 'tether-preview',
    label: 'Broken Defense (Nf3xe5)',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 4',
  },
];
