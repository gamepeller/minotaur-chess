import type { OppositionKind, PositionTelemetry, SideColor } from '@minotaur-chess/telemetry';
import type {
  AnalyzedPassedPawn,
  EndgameGeometrySummary,
  EndgameOppositionSummary,
  EndgameRaceSummary,
} from './types.js';

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

function summarizeOpposition(raw: OppositionKind): EndgameOppositionSummary {
  switch (raw) {
    case 'direct_w':
      return { raw, active: true, type: 'direct', holder: 'w' };
    case 'direct_b':
      return { raw, active: true, type: 'direct', holder: 'b' };
    case 'diagonal_w':
      return { raw, active: true, type: 'diagonal', holder: 'w' };
    case 'diagonal_b':
      return { raw, active: true, type: 'diagonal', holder: 'b' };
    case 'distant_w':
      return { raw, active: true, type: 'distant', holder: 'w' };
    case 'distant_b':
      return { raw, active: true, type: 'distant', holder: 'b' };
    case 'none':
      return { raw, active: false, type: 'none', holder: null };
  }
}

/**
 * Synthesizes endgame race tempo deltas (`clockDelta`), unstoppable passed pawns, king opposition,
 * and deduplicated pawn-endgame key squares directly over `telemetry.endgame` `v0.4.0`.
 */
export function analyzeEndgameGeometry(telemetry: PositionTelemetry): EndgameGeometrySummary {
  const nonKpPieces: Record<SideColor, number> = { w: 0, b: 0 };
  for (const piece of telemetry.pieces) {
    if (piece.type !== 'K' && piece.type !== 'P') {
      nonKpPieces[piece.color] += 1;
    }
  }

  const passedPawns: AnalyzedPassedPawn[] = [];
  const unstoppablePassers: { w: AnalyzedPassedPawn[]; b: AnalyzedPassedPawn[] } = {
    w: [],
    b: [],
  };
  const keySquareSets: Record<SideColor, Set<string>> = {
    w: new Set<string>(),
    b: new Set<string>(),
  };

  let whiteMinSteps: number | null = null;
  let blackMinSteps: number | null = null;

  const occupiedSquares = new Set<string>();
  for (const sq of telemetry.squares) {
    if (sq.piece !== null) occupiedSquares.add(sq.sq);
  }

  for (const pp of telemetry.endgame.passed_pawns) {
    const opp: SideColor = pp.side === 'w' ? 'b' : 'w';
    const enemyKingOutsideSquare = !pp.rule_of_square.enemy_king_in_square;
    const enemyHasDefendingPieces = nonKpPieces[opp] > 0;
    const file = pp.sq[0];
    const startRank = Number(pp.sq[1]);
    const promoRank = pp.side === 'w' ? 8 : 1;
    const step = pp.side === 'w' ? 1 : -1;
    let runwayObstructed = pp.blocked;
    if (!runwayObstructed && file && Number.isInteger(startRank)) {
      for (
        let rank = startRank + step;
        pp.side === 'w' ? rank <= promoRank : rank >= promoRank;
        rank += step
      ) {
        if (occupiedSquares.has(`${file}${rank}`)) {
          runwayObstructed = true;
          break;
        }
      }
    }
    const isUnstoppable =
      enemyKingOutsideSquare &&
      !runwayObstructed &&
      !pp.promo_controlled_by_enemy &&
      !enemyHasDefendingPieces;

    const analyzed: AnalyzedPassedPawn = {
      side: pp.side,
      sq: pp.sq,
      promoSq: pp.promo_sq,
      stepsToQueen: pp.steps_to_queen,
      blocked: pp.blocked,
      promoControlledByEnemy: pp.promo_controlled_by_enemy,
      ruleOfSquare: {
        from: pp.rule_of_square.from,
        to: pp.rule_of_square.to,
        enemyKingInSquare: pp.rule_of_square.enemy_king_in_square,
      },
      keySquares: [...pp.key_squares],
      enemyKingOutsideSquare,
      enemyHasDefendingPieces,
      isUnstoppable,
    };

    passedPawns.push(analyzed);
    if (isUnstoppable) {
      unstoppablePassers[pp.side].push(analyzed);
    }
    for (const ksq of pp.key_squares) {
      keySquareSets[pp.side].add(ksq);
    }

    if (pp.side === 'w') {
      if (whiteMinSteps === null || pp.steps_to_queen < whiteMinSteps) {
        whiteMinSteps = pp.steps_to_queen;
      }
    } else {
      if (blackMinSteps === null || pp.steps_to_queen < blackMinSteps) {
        blackMinSteps = pp.steps_to_queen;
      }
    }
  }

  const isMutualRace = whiteMinSteps !== null && blackMinSteps !== null;
  const clockDelta =
    whiteMinSteps !== null && blackMinSteps !== null
      ? normalizeZero(blackMinSteps - whiteMinSteps)
      : null;
  // On equal step counts, the side to move queens one half-move (a full tempo) first.
  const leader: SideColor | null =
    clockDelta === null
      ? null
      : clockDelta > 0
        ? 'w'
        : clockDelta < 0
          ? 'b'
          : telemetry.side_to_move;

  const race: EndgameRaceSummary = {
    whiteMinSteps,
    blackMinSteps,
    clockDelta,
    leader,
    isMutualRace,
  };

  return {
    passedPawns,
    unstoppablePassers,
    race,
    opposition: summarizeOpposition(telemetry.endgame.opposition),
    keySquares: {
      w: [...keySquareSets.w],
      b: [...keySquareSets.b],
    },
  };
}
