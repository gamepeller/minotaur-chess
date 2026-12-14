import type {
  PieceLetter,
  PieceTelemetry,
  PositionTelemetry,
  SideColor,
  SquareTelemetry,
} from '@minotaur-chess/telemetry';
import type {
  ActiveKingDangerZones,
  CombatTally,
  CombatTallyEntry,
  KingDangerSeverity,
  KingDangerZone,
  PassedPawnRunway,
  PassedPawnRunways,
} from './types.js';

const PIECE_SORT_ORDER: Readonly<Record<PieceLetter, number>> = {
  P: 1,
  N: 2,
  B: 3,
  R: 4,
  Q: 5,
  K: 6,
};

function compareCombatEntries(a: CombatTallyEntry, b: CombatTallyEntry): number {
  if (a.xray !== b.xray) return a.xray ? 1 : -1;
  const orderDiff = PIECE_SORT_ORDER[a.type] - PIECE_SORT_ORDER[b.type];
  if (orderDiff !== 0) return orderDiff;
  return a.sq.localeCompare(b.sq);
}

/**
 * Joins `square.attackers.{w,b}` and `square.xray.{w,b}` against `telemetry.pieces`
 * into sorted, glyph-free combat tallies (direct attackers before X-ray, `P < N < B < R < Q < K`).
 */
export function getSquareCombatTally(
  telemetry: PositionTelemetry,
  square: SquareTelemetry | string,
  pieceBySq?: ReadonlyMap<string, PieceTelemetry>,
): CombatTally {
  const sqObj =
    typeof square === 'string' ? telemetry.squares.find((item) => item.sq === square) : square;

  if (!sqObj) {
    return { w: [], b: [] };
  }

  const lookup =
    pieceBySq ?? new Map<string, PieceTelemetry>(telemetry.pieces.map((p) => [p.sq, p]));

  const buildSide = (side: SideColor): CombatTallyEntry[] => {
    const entries: CombatTallyEntry[] = [];
    const seen = new Set<string>();

    for (const sq of sqObj.attackers[side]) {
      const piece = lookup.get(sq);
      if (!piece || seen.has(sq)) continue;
      seen.add(sq);
      entries.push({ sq, color: piece.color, type: piece.type, xray: false });
    }

    for (const sq of sqObj.xray[side]) {
      const piece = lookup.get(sq);
      if (!piece || seen.has(sq)) continue;
      seen.add(sq);
      entries.push({ sq, color: piece.color, type: piece.type, xray: true });
    }

    entries.sort(compareCombatEntries);
    return entries;
  };

  return {
    w: buildSide('w'),
    b: buildSide('b'),
  };
}

/**
 * Computes forward promotion runways for every passed pawn in `sides.{w,b}.pawns.passed`,
 * plus deduplicated per-side union square lists (`w`, `b`).
 */
export function getPassedPawnRunways(telemetry: PositionTelemetry): PassedPawnRunways {
  const runways: PassedPawnRunway[] = [];
  const unionW = new Set<string>();
  const unionB = new Set<string>();

  for (const side of ['w', 'b'] as const) {
    const step = side === 'w' ? 1 : -1;
    const targetRank = side === 'w' ? 8 : 1;
    const unionSet = side === 'w' ? unionW : unionB;

    for (const pawnSq of telemetry.sides[side].pawns.passed) {
      const file = pawnSq[0];
      const startRank = Number(pawnSq[1]);
      if (!file || !Number.isInteger(startRank) || startRank < 1 || startRank > 8) continue;

      const squares: string[] = [];
      for (
        let rank = startRank;
        side === 'w' ? rank <= targetRank : rank >= targetRank;
        rank += step
      ) {
        const sq = `${file}${rank}`;
        squares.push(sq);
        unionSet.add(sq);
      }

      runways.push({
        side,
        pawnSq,
        promotionSq: `${file}${targetRank}`,
        squares,
      });
    }
  }

  return {
    runways,
    w: [...unionW],
    b: [...unionB],
  };
}

/**
 * Summarizes each side's king zone geometry and active attack severity (`0` inactive, `1` active, `2` critical).
 */
export function getActiveKingDangerZones(telemetry: PositionTelemetry): ActiveKingDangerZones {
  const zoneSquares: Record<SideColor, string[]> = { w: [], b: [] };

  for (const square of telemetry.squares) {
    if (square.flags.king_zone_w) zoneSquares.w.push(square.sq);
    if (square.flags.king_zone_b) zoneSquares.b.push(square.sq);
  }

  const buildZone = (side: SideColor): KingDangerZone => {
    const king = telemetry.sides[side].king;
    const active =
      king.danger_cp <= -25 || king.danger_attackers.length > 0 || king.enemy_mate_in_1.length > 0;
    const severity: KingDangerSeverity = !active
      ? 0
      : king.danger_cp <= -90 || king.enemy_mate_in_1.length > 0
        ? 2
        : 1;

    return {
      side,
      kingSq: king.sq,
      active,
      severity,
      dangerCp: king.danger_cp,
      attackUnits: king.attack_units,
      attackerSquares: king.danger_attackers.map((entry) => entry.attacker),
      squares: zoneSquares[side],
    };
  };

  return {
    w: buildZone('w'),
    b: buildZone('b'),
  };
}

const KNIGHT_DELTAS: readonly (readonly [number, number])[] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

/**
 * Exact 8×8 BFS minimum knight-hop distance table indexed `A1 = 0 .. H8 = 63`
 * (`0` on `startSq`, `1..6` elsewhere; all zeros on invalid square input).
 */
export function computeKnightHopGrid(startSq: string): Float32Array {
  if (startSq.length !== 2) return new Float32Array(64);
  const f0 = startSq.charCodeAt(0) - 97;
  const r0 = startSq.charCodeAt(1) - 49;
  if (f0 < 0 || f0 > 7 || r0 < 0 || r0 > 7) return new Float32Array(64);

  const dist = new Float32Array(64);
  dist.fill(-1);
  const startIdx = (r0 << 3) | f0;
  dist[startIdx] = 0;

  const queue: number[] = [startIdx];
  let head = 0;
  while (head < queue.length) {
    const cur = queue[head++];
    const f = cur & 7;
    const r = cur >> 3;
    const nextD = dist[cur] + 1;
    for (const [df, dr] of KNIGHT_DELTAS) {
      const nf = f + df;
      const nr = r + dr;
      if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
      const nxt = (nr << 3) | nf;
      if (dist[nxt] < 0) {
        dist[nxt] = nextD;
        queue.push(nxt);
      }
    }
  }
  return dist;
}
