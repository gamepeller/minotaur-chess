import type { PieceTelemetry, SquareTelemetry } from '@minotaur-chess/telemetry';
import { computeFactSalience, projectByRole } from './projections.js';
import type {
  ChessFact,
  FactSalience,
  PieceSignalSummary,
  PieceUrgencyTier,
  PrimarySquareTerrain,
  SquareTerrainSummary,
  SquareTerrainTag,
} from './types.js';

/** Minimum positive TEV delta (cp above base material) to flag a non-king piece as boosted. */
export const PIECE_BOOST_TEV_DELTA_CP = 35;

const SALIENCE_RANK: Readonly<Record<FactSalience, number>> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4,
};

const SQUARE_TERRAIN_TAG_LABELS: Readonly<Record<SquareTerrainTag, string>> = {
  center: 'Center',
  extended_center: 'Extended Center',
  supported_outpost_w: 'White Outpost',
  outpost_w: 'Outpost sq (W)',
  supported_outpost_b: 'Black Outpost',
  outpost_b: 'Outpost sq (B)',
  hole_w: 'Hole (White)',
  hole_b: 'Hole (Black)',
  space_w: 'White Space',
  space_b: 'Black Space',
  king_zone_w: 'White King Zone',
  king_zone_b: 'Black King Zone',
};

/**
 * Summarizes canonical per-piece Ariadne signals (role/salience badge counts, urgency tier,
 * TEV boost, tactical strike exposure, and primary tactical statuses) in pure `w`/`b` space.
 */
export function summarizePieceSignals(
  piece: PieceTelemetry,
  pieceFacts: readonly ChessFact[],
): PieceSignalSummary {
  const roles = projectByRole(pieceFacts);

  const hasStructuralBadBishop = pieceFacts.some((f) => f.id === 'bad_bishop_structural');
  const hasDominantBishop = pieceFacts.some((f) => f.id === 'dominant_bishop');

  const constraintCount = Math.min(
    3,
    roles.byRole.constraint.filter(
      (f) =>
        f.polarity === 'liability' &&
        computeFactSalience(f) !== 'low' &&
        !(f.id === 'bad_bishop' && hasStructuralBadBishop),
    ).length,
  );
  const threatCount = Math.min(
    3,
    roles.incomingThreats.filter((f) => f.id !== 'king_danger' && computeFactSalience(f) !== 'low')
      .length,
  );
  const assetCount =
    piece.type === 'K'
      ? 0
      : Math.min(
          3,
          roles.byRole.positional.filter(
            (f) =>
              f.polarity === 'asset' &&
              f.id !== 'pst' &&
              computeFactSalience(f) !== 'low' &&
              !(f.id === 'unopposed_bishop' && hasDominantBishop),
          ).length,
        );

  let urgencyTier: PieceUrgencyTier = 'none';
  let maxRank = 0;
  for (const fact of pieceFacts) {
    const tier = computeFactSalience(fact);
    const rank = SALIENCE_RANK[tier];
    if (rank > maxRank) {
      maxRank = rank;
      urgencyTier = tier;
    }
  }

  const tevDeltaCp =
    piece.type === 'K' ? 0 : piece.value.true_effective_value_cp - piece.value.base_material_cp;
  const isBoosted = piece.type !== 'K' && tevDeltaCp >= PIECE_BOOST_TEV_DELTA_CP;

  const isHanging = pieceFacts.some((f) => f.id === 'hanging');
  const hasLosingSee = pieceFacts.some((f) => f.id === 'losing_see');
  const hasXrayThreat = pieceFacts.some((f) => f.id === 'xray_threat');
  const hasTacticalStrike = hasLosingSee || hasXrayThreat;

  return {
    sq: piece.sq,
    side: piece.color,
    piece: piece.type,
    constraintCount,
    threatCount,
    assetCount,
    urgencyTier,
    isBoosted,
    hasTacticalStrike,
    tevDeltaCp,
    isHanging,
    isExposed: !isHanging && hasLosingSee,
    isLoose: pieceFacts.some((f) => f.id === 'loose_piece'),
    isPinnedAbs: pieceFacts.some((f) => f.id === 'pin_abs'),
    isPinnedRel: pieceFacts.some((f) => f.id === 'pin_rel'),
    isOverloaded: pieceFacts.some((f) => f.id === 'overloaded'),
    hasMateIn1Threat: pieceFacts.some((f) => f.id === 'mate_in_1'),
    isZeroFlightKing: pieceFacts.some((f) => f.id === 'zero_flight_king'),
    isTrappedRimKnight: pieceFacts.some((f) => f.id === 'trapped_rim_knight'),
  };
}

/**
 * Summarizes static square terrain flags in canonical `w`/`b` space (zero board orientation
 * or visual-channel coupling), providing a primary terrain classification plus ordered tags
 * and plain-English labels for inspectors and visual binders.
 */
export function summarizeSquareTerrain(square: SquareTelemetry): SquareTerrainSummary {
  const { flags } = square;
  const supportedOutpostW = flags.outpost_for_w && flags.pawn_attacked_by_w;
  const supportedOutpostB = flags.outpost_for_b && flags.pawn_attacked_by_b;

  let primaryTerrain: PrimarySquareTerrain = 'none';
  if (supportedOutpostW && !supportedOutpostB) {
    primaryTerrain = 'outpost-w';
  } else if (supportedOutpostB && !supportedOutpostW) {
    primaryTerrain = 'outpost-b';
  } else if (flags.hole_for_w && flags.hole_for_b) {
    primaryTerrain = 'hole-both';
  } else if (flags.hole_for_w) {
    primaryTerrain = 'hole-w';
  } else if (flags.hole_for_b) {
    primaryTerrain = 'hole-b';
  }

  const tags: SquareTerrainTag[] = [];
  if (flags.center) {
    tags.push('center');
  } else if (flags.extended_center) {
    tags.push('extended_center');
  }

  if (supportedOutpostW) {
    tags.push('supported_outpost_w');
  } else if (flags.outpost_for_w) {
    tags.push('outpost_w');
  }

  if (supportedOutpostB) {
    tags.push('supported_outpost_b');
  } else if (flags.outpost_for_b) {
    tags.push('outpost_b');
  }

  if (flags.hole_for_w) tags.push('hole_w');
  if (flags.hole_for_b) tags.push('hole_b');
  if (flags.space_w) tags.push('space_w');
  if (flags.space_b) tags.push('space_b');
  if (flags.king_zone_w) tags.push('king_zone_w');
  if (flags.king_zone_b) tags.push('king_zone_b');

  return {
    sq: square.sq,
    center: flags.center,
    extendedCenter: flags.extended_center,
    outpostFor: { w: flags.outpost_for_w, b: flags.outpost_for_b },
    supportedOutpostFor: { w: supportedOutpostW, b: supportedOutpostB },
    holeFor: { w: flags.hole_for_w, b: flags.hole_for_b },
    spaceFor: { w: flags.space_w, b: flags.space_b },
    kingZoneFor: { w: flags.king_zone_w, b: flags.king_zone_b },
    primaryTerrain,
    tags,
    labels: tags.map((tag) => SQUARE_TERRAIN_TAG_LABELS[tag]),
  };
}
