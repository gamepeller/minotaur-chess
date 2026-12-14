import type {
  ColorComplexKind,
  PieceTelemetry,
  PositionTelemetry,
  SideColor,
  SquareTelemetry,
} from '@minotaur-chess/telemetry';
import type {
  BishopConfiguration,
  BishopQualityProfile,
  BishopQualityTier,
  ColorComplexAnalysis,
  ColorComplexDominance,
  ColorComplexDominanceSeverity,
  SingleComplexProfile,
} from './types.js';

const FILES = 'abcdefgh';

function normalizeZero(n: number): number {
  return n === 0 ? 0 : n;
}

function sqToCoords(sq: string): [number, number] {
  return [sq.charCodeAt(0) - 97, Number(sq[1]) - 1];
}

function coordsToSq(file: number, rank: number): string {
  return `${FILES[file]}${rank + 1}`;
}

/**
 * Finds 4-diagonal connected components of size >= 2 among squares on the same color complex.
 */
function findDiagonalClusters(squares: readonly string[]): string[][] {
  if (squares.length < 2) return [];
  const remaining = new Set(squares);
  const visited = new Set<string>();
  const clusters: string[][] = [];

  for (const start of [...remaining].sort()) {
    if (visited.has(start)) continue;
    const component: string[] = [];
    const queue: string[] = [start];
    visited.add(start);

    while (queue.length > 0) {
      const cur = queue.shift();
      if (!cur) continue;
      component.push(cur);
      const [f, r] = sqToCoords(cur);
      for (const df of [-1, 1] as const) {
        for (const dr of [-1, 1] as const) {
          const nf = f + df;
          const nr = r + dr;
          if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
          const nextSq = coordsToSq(nf, nr);
          if (remaining.has(nextSq) && !visited.has(nextSq)) {
            visited.add(nextSq);
            queue.push(nextSq);
          }
        }
      }
    }

    if (component.length >= 2) {
      component.sort();
      clusters.push(component);
    }
  }

  return clusters;
}

function classifyBishop(piece: PieceTelemetry, sideInCheck: boolean): BishopQualityProfile | null {
  const bc = piece.bishop_context;
  if (piece.type !== 'B' || bc === null) return null;

  const ownP = bc.same_color_own_pawns.length;
  const fixedP = bc.same_color_fixed_pawns.length;
  const enemyP = bc.enemy_same_color_pawns.length;
  const safeMobility = piece.tactics.safe_move_count;
  const legalMobility = piece.tactics.legal_move_count;
  // Under check or an absolute pin, legal/safe move counts reflect temporary tactical
  // restriction rather than static pawn-structure obstruction.
  const mobilityReliable = !sideInCheck && piece.tactics.pin?.kind !== 'abs';

  let hceBadBishopCp = 0;
  let isTrapped = false;
  for (const term of piece.value.terms) {
    if (term.id === 'bad_bishop') hceBadBishopCp += term.cp;
    if (term.id === 'trapped_bishop') isTrapped = true;
  }

  let quality: BishopQualityTier;
  if (
    fixedP >= 3 ||
    (fixedP >= 2 && mobilityReliable && safeMobility <= 3) ||
    (hceBadBishopCp <= -15 && (!mobilityReliable || safeMobility <= 3)) ||
    (ownP >= 4 && fixedP >= 1 && mobilityReliable && safeMobility <= 2)
  ) {
    quality = 'bad';
  } else if (
    fixedP >= 2 ||
    hceBadBishopCp <= -10 ||
    (mobilityReliable && ownP >= 4 && safeMobility <= 3 && legalMobility > 0) ||
    (mobilityReliable && legalMobility > 0 && safeMobility <= 1 && ownP >= 2)
  ) {
    quality = 'restricted';
  } else if (
    !isTrapped &&
    bc.unopposed &&
    safeMobility >= 6 &&
    fixedP <= 1 &&
    (ownP <= 2 || bc.on_long_diagonal !== null || enemyP >= 2)
  ) {
    quality = 'dominant';
  } else if (
    !isTrapped &&
    safeMobility >= 5 &&
    fixedP === 0 &&
    (ownP <= 2 || enemyP >= 2 || bc.unopposed || bc.on_long_diagonal !== null)
  ) {
    quality = 'good';
  } else {
    quality = 'neutral';
  }

  const reasons: string[] = [];
  if (isTrapped) {
    reasons.push('Trapped bishop');
  }
  if (bc.unopposed) {
    reasons.push(`Unopposed on ${bc.complex} squares`);
  }
  if (bc.on_long_diagonal !== null) {
    reasons.push(`Controls ${bc.on_long_diagonal} long diagonal`);
  }
  if (fixedP >= 2) {
    reasons.push(`Blocked by ${fixedP} fixed own pawns (${bc.same_color_fixed_pawns.join(', ')})`);
  } else if (fixedP === 1 && (quality === 'bad' || quality === 'restricted')) {
    reasons.push(`Impeded by fixed own pawn (${bc.same_color_fixed_pawns[0]})`);
  }
  if (ownP >= 4 && (quality === 'bad' || quality === 'restricted')) {
    reasons.push(`${ownP} own pawns on ${bc.complex} squares`);
  }
  if (hceBadBishopCp <= -10) {
    reasons.push(`HCE bad-bishop penalty (${hceBadBishopCp} cp)`);
  }
  if (safeMobility >= 6) {
    reasons.push(`Sweeping scope (${safeMobility} safe squares)`);
  } else if (safeMobility >= 5 && quality === 'good') {
    reasons.push(`Active scope (${safeMobility} safe squares)`);
  } else if (
    legalMobility > 0 &&
    safeMobility <= 2 &&
    (quality === 'bad' || quality === 'restricted')
  ) {
    reasons.push(
      `Cramped scope (${safeMobility} safe ${safeMobility === 1 ? 'square' : 'squares'})`,
    );
  }
  if (enemyP >= 2 && (quality === 'dominant' || quality === 'good')) {
    reasons.push(`Targets ${enemyP} enemy pawns on ${bc.complex} squares`);
  }

  return {
    sq: piece.sq,
    side: piece.color,
    complex: bc.complex,
    unopposed: bc.unopposed,
    ownPawnsOnColor: [...bc.same_color_own_pawns],
    ownFixedPawnsOnColor: [...bc.same_color_fixed_pawns],
    enemyPawnsOnColor: [...bc.enemy_same_color_pawns],
    onLongDiagonal: bc.on_long_diagonal,
    safeMobility,
    legalMobility,
    hceBadBishopCp: normalizeZero(hceBadBishopCp),
    quality,
    reasons,
  };
}

function deriveBishopConfiguration(
  light: SingleComplexProfile,
  dark: SingleComplexProfile,
): BishopConfiguration {
  const wHasLight = light.bishops.w.length > 0;
  const wHasDark = dark.bishops.w.length > 0;
  const bHasLight = light.bishops.b.length > 0;
  const bHasDark = dark.bishops.b.length > 0;

  const wPair = wHasLight && wHasDark;
  const bPair = bHasLight && bHasDark;
  const wCount = light.bishops.w.length + dark.bishops.w.length;
  const bCount = light.bishops.b.length + dark.bishops.b.length;

  if (wCount === 0 && bCount === 0) return 'no-bishops';
  if (wPair && bPair) return 'both-pairs';
  if ((wPair && bCount === 0) || (bPair && wCount === 0)) return 'pair-vs-none';
  if (wPair || bPair) return 'pair-vs-one';
  if (wCount === 0 || bCount === 0) return 'single-unopposed';
  if ((wHasLight && bHasLight) || (wHasDark && bHasDark)) return 'same-colored';
  return 'opposite-colored';
}

function buildComplexProfile(
  telemetry: PositionTelemetry,
  complex: ColorComplexKind,
  squareBySq: ReadonlyMap<string, SquareTelemetry>,
  totalPawns: Readonly<Record<SideColor, number>>,
): SingleComplexProfile {
  const wCC = telemetry.sides.w.color_complex[complex];
  const bCC = telemetry.sides.b.color_complex[complex];

  const weakSquares: { w: string[]; b: string[] } = { w: [], b: [] };

  for (const side of ['w', 'b'] as const) {
    if (totalPawns[side] < 2) continue;
    const opp: SideColor = side === 'w' ? 'b' : 'w';
    const ownCC = side === 'w' ? wCC : bCC;
    const oppCC = side === 'w' ? bCC : wCC;
    const oppUnopposed = oppCC.bishops.length > 0 && ownCC.bishops.length === 0;

    for (const sq of ownCC.holes) {
      const sqData = squareBySq.get(sq);
      if (!sqData) continue;

      const sideControl = side === 'w' ? sqData.control : -sqData.control;
      const oppAttackers = sqData.attackers[opp].length;
      const rank = Number(sq[1]);
      const inOwnHalf = side === 'w' ? rank === 3 || rank === 4 : rank === 5 || rank === 6;
      const inKingZone = side === 'w' ? sqData.flags.king_zone_w : sqData.flags.king_zone_b;
      const oppHole = side === 'w' ? sqData.flags.hole_for_b : sqData.flags.hole_for_w;

      if (
        sideControl < 0 ||
        (inOwnHalf && oppAttackers > 0 && sideControl <= 0) ||
        (inKingZone && (oppAttackers > 0 || oppUnopposed)) ||
        (oppUnopposed && inOwnHalf && !oppHole)
      ) {
        weakSquares[side].push(sq);
      }
    }
  }

  const weakDiagonalClusters = {
    w: findDiagonalClusters(weakSquares.w),
    b: findDiagonalClusters(weakSquares.b),
  };

  const isWeak = {
    w:
      weakSquares.w.length >= 4 ||
      (weakDiagonalClusters.w.length >= 1 && weakSquares.w.length >= 3),
    b:
      weakSquares.b.length >= 4 ||
      (weakDiagonalClusters.b.length >= 1 && weakSquares.b.length >= 3),
  };

  const controlNet = normalizeZero(wCC.control_net);
  const centerControlNet = normalizeZero(wCC.center_control_net);

  // Symmetric White-relative dominance scoring (negates cleanly on rank mirror + light/dark swap)
  let score = 0;
  const wReasons: string[] = [];
  const bReasons: string[] = [];

  if (wCC.bishops.length > 0 && bCC.bishops.length === 0) {
    score += 2;
    wReasons.push(`Unopposed ${complex}-squared bishop (${wCC.bishops.join(', ')})`);
  } else if (bCC.bishops.length > 0 && wCC.bishops.length === 0) {
    score -= 2;
    bReasons.push(`Unopposed ${complex}-squared bishop (${bCC.bishops.join(', ')})`);
  }

  if (controlNet >= 8) {
    score += 2;
    wReasons.push(`Commanding ${complex}-square control (+${controlNet})`);
  } else if (controlNet >= 4) {
    score += 1;
    wReasons.push(`Strong ${complex}-square control (+${controlNet})`);
  } else if (controlNet <= -8) {
    score -= 2;
    bReasons.push(`Commanding ${complex}-square control (+${-controlNet})`);
  } else if (controlNet <= -4) {
    score -= 1;
    bReasons.push(`Strong ${complex}-square control (+${-controlNet})`);
  }

  if (centerControlNet >= 2) {
    score += 1;
    wReasons.push(`Controls central ${complex} squares (+${centerControlNet})`);
  } else if (centerControlNet <= -2) {
    score -= 1;
    bReasons.push(`Controls central ${complex} squares (+${-centerControlNet})`);
  }

  const weakSwing = weakSquares.b.length - weakSquares.w.length;
  if (weakSwing >= 4) {
    score += 2;
    wReasons.push(`Opponent has ${weakSquares.b.length} weak ${complex} squares`);
  } else if (weakSwing >= 2) {
    score += 1;
    wReasons.push(`Opponent has ${weakSquares.b.length} weak ${complex} squares`);
  } else if (weakSwing <= -4) {
    score -= 2;
    bReasons.push(`Opponent has ${weakSquares.w.length} weak ${complex} squares`);
  } else if (weakSwing <= -2) {
    score -= 1;
    bReasons.push(`Opponent has ${weakSquares.w.length} weak ${complex} squares`);
  }

  const clusterSwing = weakDiagonalClusters.b.length - weakDiagonalClusters.w.length;
  if (clusterSwing > 0) {
    score += 1;
    wReasons.push(`Exploitable diagonal weak-square cluster on ${complex} squares`);
  } else if (clusterSwing < 0) {
    score -= 1;
    bReasons.push(`Exploitable diagonal weak-square cluster on ${complex} squares`);
  }

  const absScore = Math.abs(score);
  const severity: ColorComplexDominanceSeverity = absScore >= 5 ? 2 : absScore >= 3 ? 1 : 0;
  const domSide: SideColor | null = severity === 0 ? null : score > 0 ? 'w' : 'b';

  const dominance: ColorComplexDominance = {
    side: domSide,
    severity,
    score: normalizeZero(score),
    reasons: domSide === 'w' ? wReasons : domSide === 'b' ? bReasons : [],
  };

  return {
    complex,
    bishops: { w: [...wCC.bishops], b: [...bCC.bishops] },
    pawns: { w: [...wCC.pawns], b: [...bCC.pawns] },
    fixedPawns: { w: [...wCC.fixed_pawns], b: [...bCC.fixed_pawns] },
    holes: { w: [...wCC.holes], b: [...bCC.holes] },
    weakSquares,
    weakDiagonalClusters,
    isWeak,
    controlNet,
    centerControlNet,
    dominance,
  };
}

/**
 * Synthesizes bishop quality tiers, light/dark color-complex dominance, weak-square diagonal
 * clusters, and bishop configuration directly from `telemetry/` `v0.4.0` raw color-complex and
 * bishop-context fields (zero board-color parity or pawn-fixation re-implementation).
 */
export function analyzeColorComplexes(telemetry: PositionTelemetry): ColorComplexAnalysis {
  const squareBySq = new Map<string, SquareTelemetry>(telemetry.squares.map((sq) => [sq.sq, sq]));

  const totalPawns: Record<SideColor, number> = {
    w:
      telemetry.sides.w.color_complex.light.pawns.length +
      telemetry.sides.w.color_complex.dark.pawns.length,
    b:
      telemetry.sides.b.color_complex.light.pawns.length +
      telemetry.sides.b.color_complex.dark.pawns.length,
  };

  const light = buildComplexProfile(telemetry, 'light', squareBySq, totalPawns);
  const dark = buildComplexProfile(telemetry, 'dark', squareBySq, totalPawns);

  const bishops: BishopQualityProfile[] = [];
  for (const piece of telemetry.pieces) {
    const sideInCheck = telemetry.in_check && piece.color === telemetry.side_to_move;
    const profile = classifyBishop(piece, sideInCheck);
    if (profile !== null) {
      bishops.push(profile);
    }
  }

  return {
    light,
    dark,
    bishops,
    bishopConfiguration: deriveBishopConfiguration(light, dark),
  };
}
