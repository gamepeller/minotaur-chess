import type { PositionTelemetry, SideColor, SquareTelemetry } from '@minotaur-chess/telemetry';
import type {
  BalanceMetric,
  CenterDiamondMetrics,
  CenterSquare,
  CenterSquareControl,
  MacroMetrics,
  MutualTacticalTensionMetrics,
  SideDevelopmentMetrics,
  SideExposureMetrics,
  SidePawnSkeletonMetrics,
} from './types.js';

/** Minimum piece SEE exposure (cp) on BOTH sides to trigger Mutual Tactical Tension. */
export const SEVERE_EXPOSURE_THRESHOLD_CP = 200;

const CENTER_SQUARES: readonly [CenterSquare, CenterSquare, CenterSquare, CenterSquare] = [
  'd4',
  'e4',
  'd5',
  'e5',
];

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

function buildBalance(w: number, b: number): BalanceMetric {
  const total = w + b;
  return {
    w,
    b,
    delta: normalizeZero(w - b),
    whiteShare: total === 0 ? 0.5 : w / total,
  };
}

function buildCenterDiamond(
  squareBySq: ReadonlyMap<string, SquareTelemetry>,
): CenterDiamondMetrics {
  let netControl = 0;
  const controlledSquares = { w: 0, b: 0 };
  const pawnPresence = { w: 0, b: 0 };

  const entries = CENTER_SQUARES.map((sq): CenterSquareControl => {
    const sqData = squareBySq.get(sq);
    const control = normalizeZero(sqData?.control ?? 0);
    const attackersW = sqData?.attackers.w.length ?? 0;
    const attackersB = sqData?.attackers.b.length ?? 0;
    const occupant = sqData?.piece ?? null;
    const pawnOccupant: SideColor | null = occupant === 'wP' ? 'w' : occupant === 'bP' ? 'b' : null;

    netControl += control;
    if (control > 0) controlledSquares.w += 1;
    else if (control < 0) controlledSquares.b += 1;

    if (pawnOccupant === 'w') pawnPresence.w += 1;
    else if (pawnOccupant === 'b') pawnPresence.b += 1;

    return {
      sq,
      control,
      attackersW,
      attackersB,
      occupant,
      pawnOccupant,
    };
  });

  const normalizedNet = normalizeZero(netControl);
  const advantageSide: SideColor | null = normalizedNet > 0 ? 'w' : normalizedNet < 0 ? 'b' : null;

  return {
    squares: entries as [
      CenterSquareControl,
      CenterSquareControl,
      CenterSquareControl,
      CenterSquareControl,
    ],
    netControl: normalizedNet,
    controlledSquares,
    pawnPresence,
    advantageSide,
  };
}

function buildDevelopment(telemetry: PositionTelemetry, side: SideColor): SideDevelopmentMetrics {
  const s = telemetry.sides[side];
  return {
    minorsOffBackRank: s.development.minors_off_back_rank,
    castled: s.development.castled,
    rooksConnected: s.development.rooks_connected,
    canCastleKingside: s.castling.k,
    canCastleQueenside: s.castling.q,
  };
}

function buildPawnSkeleton(telemetry: PositionTelemetry, side: SideColor): SidePawnSkeletonMetrics {
  const s = telemetry.sides[side];
  const total = s.color_complex.light.pawns.length + s.color_complex.dark.pawns.length;
  return {
    total,
    islands: s.pawns.islands,
    isolatedCount: s.pawns.isolated.length,
    doubledCount: s.pawns.doubled.length,
    backwardCount: s.pawns.backward.length,
    passedCount: s.pawns.passed.length,
    fixedCount: s.pawns.fixed.length,
    candidatePassedCount: s.pawns.candidate_passed.length,
  };
}

function buildTension(telemetry: PositionTelemetry): MutualTacticalTensionMetrics {
  const sides: Record<SideColor, SideExposureMetrics> = {
    w: {
      maxExposureSeeCp: 0,
      exposedPieceSquares: [],
      severeExposedPieceSquares: [],
      hangingCount: 0,
    },
    b: {
      maxExposureSeeCp: 0,
      exposedPieceSquares: [],
      severeExposedPieceSquares: [],
      hangingCount: 0,
    },
  };

  for (const piece of telemetry.pieces) {
    const bucket = sides[piece.color];
    const exp = piece.tactics.exposure_see_cp;
    if (exp > bucket.maxExposureSeeCp) {
      bucket.maxExposureSeeCp = exp;
    }
    if (exp > 0) {
      bucket.exposedPieceSquares.push(piece.sq);
    }
    if (exp >= SEVERE_EXPOSURE_THRESHOLD_CP) {
      bucket.severeExposedPieceSquares.push(piece.sq);
    }
    if (piece.tactics.is_hanging) {
      bucket.hangingCount += 1;
    }
  }

  return {
    bothSidesSevereExposure:
      sides.w.maxExposureSeeCp >= SEVERE_EXPOSURE_THRESHOLD_CP &&
      sides.b.maxExposureSeeCp >= SEVERE_EXPOSURE_THRESHOLD_CP,
    thresholdCp: SEVERE_EXPOSURE_THRESHOLD_CP,
    w: sides.w,
    b: sides.b,
  };
}

/**
 * Computes macro strategic army metrics directly over `PositionTelemetry` `v0.4.0`:
 * Center Diamond (`d4/e4/d5/e5`), development & connected rooks, space & safe-mobility balances,
 * pawn skeleton counts, king shelter pips, and Mutual Tactical Tension (`>= 200 cp` both sides).
 */
export function computeMacroMetrics(telemetry: PositionTelemetry): MacroMetrics {
  const squareBySq = new Map<string, SquareTelemetry>(telemetry.squares.map((sq) => [sq.sq, sq]));

  return {
    center: buildCenterDiamond(squareBySq),
    development: {
      w: buildDevelopment(telemetry, 'w'),
      b: buildDevelopment(telemetry, 'b'),
    },
    space: buildBalance(telemetry.sides.w.space, telemetry.sides.b.space),
    safeMobility: buildBalance(
      telemetry.sides.w.safe_mobility_total,
      telemetry.sides.b.safe_mobility_total,
    ),
    pawns: {
      w: buildPawnSkeleton(telemetry, 'w'),
      b: buildPawnSkeleton(telemetry, 'b'),
    },
    kingShelter: {
      w: telemetry.sides.w.king.shelter_pips,
      b: telemetry.sides.b.king.shelter_pips,
    },
    tension: buildTension(telemetry),
  };
}
