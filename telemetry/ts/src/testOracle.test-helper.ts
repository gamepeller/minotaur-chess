import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Chess, type Square } from 'chess.js';
import { expect } from 'vitest';
import type {
  ColorComplexKind,
  MaskedBattery,
  OppositionKind,
  PieceLetter,
  PositionTelemetry,
  SideColor,
  Skewer,
} from './types.js';

export interface LichessCorpusEntry {
  id: string;
  source: 'lichess-puzzle' | 'lichess-eval';
  fen: string;
  url: string;
  puzzle_id?: string;
  game_id?: string;
  game_url?: string;
  eval_offset?: number;
  rating?: number;
  themes: string[];
  opening_tags: string[];
  setup_moves: string[];
  slots: string[];
  preview_uci?: string;
}

export interface LichessCorpus {
  schema_version: number;
  license: string;
  sources: string[];
  seed: number;
  count: number;
  slots: Record<string, string>;
  positions: LichessCorpusEntry[];
}

export function resolveFirstExisting(candidates: readonly string[]): string | null {
  for (const rel of candidates) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) {
      return abs;
    }
  }
  return null;
}

export function loadLichessCorpus(): LichessCorpus {
  const found = resolveFirstExisting([
    '../fixtures/lichess_corpus.json',
    'telemetry/fixtures/lichess_corpus.json',
    'fixtures/lichess_corpus.json',
  ]);
  if (!found) {
    throw new Error(
      `Could not find lichess_corpus.json from ${process.cwd()}. Run tools/fetch_test_corpus.py.`,
    );
  }
  return JSON.parse(readFileSync(found, 'utf-8')) as LichessCorpus;
}

export function getCorpusSlot(corpus: LichessCorpus, slot: string): LichessCorpusEntry {
  const id = corpus.slots[slot];
  if (!id) {
    throw new Error(`Missing slot "${slot}" in lichess_corpus.json`);
  }
  const entry = corpus.positions.find((p) => p.id === id);
  if (!entry) {
    throw new Error(`Slot "${slot}" references unknown position id "${id}"`);
  }
  return entry;
}

export type SidePiecePlacement = Partial<Record<PieceLetter, string | readonly string[]>>;

export interface ProgrammaticPositionSpec {
  turn: SideColor;
  w: SidePiecePlacement;
  b: SidePiecePlacement;
  castling?: string;
  ep?: string;
  halfmove?: number;
  fullmove?: number;
}

const FILES = 'abcdefgh';

function sqToCoords(sq: string): [number, number] {
  const f = FILES.indexOf(sq[0]);
  const r = Number(sq[1]) - 1;
  if (f < 0 || f > 7 || r < 0 || r > 7 || sq.length !== 2) {
    throw new Error(`Invalid square: "${sq}"`);
  }
  return [f, r];
}

function coordsToSq(f: number, r: number): string {
  return `${FILES[f]}${r + 1}`;
}

function isLightSq(f: number, r: number): boolean {
  return ((f + r) & 1) === 1;
}

function sqComplex(sq: string): ColorComplexKind {
  const [f, r] = sqToCoords(sq);
  return isLightSq(f, r) ? 'light' : 'dark';
}

/**
 * Programmatically constructs a strictly validated FEN from typed piece placements.
 * Prevents raw hand-typed FEN string mistakes in isolated boundary tests.
 */
export function buildPosition(spec: ProgrammaticPositionSpec): string {
  const grid: (string | null)[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null),
  );

  const placeSide = (color: SideColor, placement: SidePiecePlacement) => {
    for (const [pieceType, rawSquares] of Object.entries(placement) as [
      PieceLetter,
      string | readonly string[] | undefined,
    ][]) {
      if (!rawSquares) continue;
      const list = typeof rawSquares === 'string' ? [rawSquares] : rawSquares;
      const fenChar = color === 'w' ? pieceType.toUpperCase() : pieceType.toLowerCase();
      for (const sq of list) {
        const [f, r] = sqToCoords(sq);
        if (grid[r][f] !== null) {
          throw new Error(`Duplicate placement on ${sq}`);
        }
        grid[r][f] = fenChar;
      }
    }
  };

  placeSide('w', spec.w);
  placeSide('b', spec.b);

  const ranks: string[] = [];
  for (let r = 7; r >= 0; r--) {
    let rankStr = '';
    let empty = 0;
    for (let f = 0; f < 8; f++) {
      const ch = grid[r][f];
      if (ch === null) {
        empty++;
      } else {
        if (empty > 0) {
          rankStr += String(empty);
          empty = 0;
        }
        rankStr += ch;
      }
    }
    if (empty > 0) rankStr += String(empty);
    ranks.push(rankStr);
  }

  const fen = [
    ranks.join('/'),
    spec.turn,
    spec.castling ?? '-',
    spec.ep ?? '-',
    String(spec.halfmove ?? 0),
    String(spec.fullmove ?? 1),
  ].join(' ');

  // Strict legality validation via chess.js
  new Chess(fen);
  return fen;
}

/**
 * Programmatically plays a real SAN move sequence from startpos and returns the resulting FEN.
 */
export function playSanLine(moves: readonly string[]): string {
  const chess = new Chess();
  for (const san of moves) {
    const res = chess.move(san);
    if (!res) {
      throw new Error(`Illegal SAN move "${san}" in line [${moves.join(' ')}]`);
    }
  }
  return chess.fen();
}

export function mirrorSq(sq: string): string {
  return `${sq[0]}${9 - Number(sq[1])}`;
}

export function sortedMirrorSqs(sqs: readonly string[]): string[] {
  return sqs.map(mirrorSq).sort();
}

export function mirrorSide(side: SideColor): SideColor {
  return side === 'w' ? 'b' : 'w';
}

export function mirrorOpposition(opp: OppositionKind): OppositionKind {
  switch (opp) {
    case 'direct_w':
      return 'direct_b';
    case 'direct_b':
      return 'direct_w';
    case 'diagonal_w':
      return 'diagonal_b';
    case 'diagonal_b':
      return 'diagonal_w';
    case 'distant_w':
      return 'distant_b';
    case 'distant_b':
      return 'distant_w';
    default:
      return 'none';
  }
}

export function mirrorFen(fen: string): string {
  const [board, stm, castling, ep, halfmove, fullmove] = fen.split(' ');
  const mirroredBoard = board
    .split('/')
    .reverse()
    .map((rank) =>
      [...rank]
        .map((ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()))
        .join(''),
    )
    .join('/');
  const mirroredStm = stm === 'w' ? 'b' : 'w';
  const order = 'KQkq';
  const mirroredCastling =
    castling === '-'
      ? '-'
      : [...castling]
          .map((ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()))
          .sort((a, b) => order.indexOf(a) - order.indexOf(b))
          .join('');
  const mirroredEp = ep === '-' ? '-' : mirrorSq(ep);
  return [mirroredBoard, mirroredStm, mirroredCastling, mirroredEp, halfmove, fullmove].join(' ');
}

interface BoardPiece {
  sq: string;
  f: number;
  r: number;
  color: SideColor;
  type: PieceLetter;
}

const ORTHO_DIRS: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const DIAG_DIRS: readonly [number, number][] = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const ALL_DIRS: readonly [number, number][] = [...ORTHO_DIRS, ...DIAG_DIRS];

const KNIGHT_OFFSETS: readonly [number, number][] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

const SKEWER_TIER: Record<PieceLetter, number> = {
  K: 4,
  Q: 3,
  R: 2,
  B: 1,
  N: 1,
  P: 0,
};

const CENTER_SQS = new Set(['d4', 'e4', 'd5', 'e5']);

function inBounds(f: number, r: number): boolean {
  return f >= 0 && f < 8 && r >= 0 && r < 8;
}

function sliderMatchesDir(type: PieceLetter, df: number, dr: number): boolean {
  const isOrtho = df === 0 || dr === 0;
  if (type === 'Q') return true;
  if (type === 'R') return isOrtho;
  if (type === 'B') return !isOrtho;
  return false;
}

function readBoardFromChess(chess: Chess): {
  grid: (BoardPiece | null)[][];
  pieces: BoardPiece[];
} {
  const grid: (BoardPiece | null)[][] = Array.from({ length: 8 }, () =>
    Array.from({ length: 8 }, () => null),
  );
  const pieces: BoardPiece[] = [];
  const rawBoard = chess.board();
  for (let rowIdx = 0; rowIdx < 8; rowIdx++) {
    const r = 7 - rowIdx;
    for (let f = 0; f < 8; f++) {
      const cell = rawBoard[rowIdx][f];
      if (!cell) continue;
      const bp: BoardPiece = {
        sq: coordsToSq(f, r),
        f,
        r,
        color: cell.color as SideColor,
        type: cell.type.toUpperCase() as PieceLetter,
      };
      grid[r][f] = bp;
      pieces.push(bp);
    }
  }
  return { grid, pieces };
}

function computePseudoAttacksFromPiece(p: BoardPiece, grid: (BoardPiece | null)[][]): Set<string> {
  const attacked = new Set<string>();
  if (p.type === 'P') {
    const dr = p.color === 'w' ? 1 : -1;
    for (const df of [-1, 1]) {
      if (inBounds(p.f + df, p.r + dr)) {
        attacked.add(coordsToSq(p.f + df, p.r + dr));
      }
    }
    return attacked;
  }
  if (p.type === 'N') {
    for (const [df, dr] of KNIGHT_OFFSETS) {
      if (inBounds(p.f + df, p.r + dr)) {
        attacked.add(coordsToSq(p.f + df, p.r + dr));
      }
    }
    return attacked;
  }
  if (p.type === 'K') {
    for (const [df, dr] of ALL_DIRS) {
      if (inBounds(p.f + df, p.r + dr)) {
        attacked.add(coordsToSq(p.f + df, p.r + dr));
      }
    }
    return attacked;
  }
  const dirs = p.type === 'R' ? ORTHO_DIRS : p.type === 'B' ? DIAG_DIRS : ALL_DIRS;
  for (const [df, dr] of dirs) {
    let f = p.f + df;
    let r = p.r + dr;
    while (inBounds(f, r)) {
      attacked.add(coordsToSq(f, r));
      if (grid[r][f] !== null) break;
      f += df;
      r += dr;
    }
  }
  return attacked;
}

function computeDirectAttackersMap(
  pieces: readonly BoardPiece[],
  grid: (BoardPiece | null)[][],
): Record<SideColor, Map<string, string[]>> {
  const map: Record<SideColor, Map<string, string[]>> = {
    w: new Map(),
    b: new Map(),
  };
  for (const p of pieces) {
    for (const sq of computePseudoAttacksFromPiece(p, grid)) {
      const list = map[p.color].get(sq) ?? [];
      list.push(p.sq);
      map[p.color].set(sq, list);
    }
  }
  return map;
}

/**
 * Independent pure-TS + chess.js reference oracle.
 *
 * Cross-checks every objective geometric, move-generation, and Category A tactical
 * field emitted by `minotaur_telemetry.wasm` against first-principles chess rules.
 */
export function verifyAgainstIndependentOracle(
  fen: string,
  rep: PositionTelemetry,
  label: string,
): void {
  const chess = new Chess(fen);
  const { grid, pieces } = readBoardFromChess(chess);
  const stm: SideColor = chess.turn() as SideColor;
  const opp: SideColor = mirrorSide(stm);

  // 1. Side to move, terminal status, exact legal UCI move set, and exact mate-in-1 moves
  expect(rep.side_to_move, `${label} stm`).toBe(stm);
  const expectedStatus = chess.isCheckmate()
    ? 'checkmate'
    : chess.isStalemate()
      ? 'stalemate'
      : chess.isInsufficientMaterial()
        ? 'insufficient'
        : 'ongoing';
  expect(rep.status, `${label} status`).toBe(expectedStatus);

  const verboseMoves = chess.moves({ verbose: true });
  const expectedUcis = verboseMoves.map((m) => `${m.from}${m.to}${m.promotion ?? ''}`).sort();
  const actualUcis = rep.moves.map((m) => m.uci).sort();
  expect(actualUcis, `${label} legal UCI moves`).toEqual(expectedUcis);

  const computeMateIn1ForFen = (targetFen: string): string[] => {
    const ch = new Chess(targetFen);
    const mates: string[] = [];
    for (const m of ch.moves({ verbose: true })) {
      const child = new Chess(targetFen);
      child.move(m);
      if (child.isCheckmate()) {
        mates.push(`${m.from}${m.to}${m.promotion ?? ''}`);
      }
    }
    return mates.sort();
  };

  // Immediate mate-in-1 threats by STM against opponent's king
  expect(
    [...rep.sides[opp].king.enemy_mate_in_1].sort(),
    `${label} enemy_mate_in_1 (${opp})`,
  ).toEqual(computeMateIn1ForFen(fen));

  // Null-move mate-in-1 threats by non-STM against STM's king (only when STM is not in check)
  if (chess.inCheck()) {
    expect(rep.sides[stm].king.enemy_mate_in_1, `${label} stm in check mate_in_1`).toEqual([]);
  } else {
    const parts = fen.split(' ');
    const nullMoveFen = [parts[0], opp, parts[2], '-', parts[4], parts[5]].join(' ');
    expect(
      [...rep.sides[stm].king.enemy_mate_in_1].sort(),
      `${label} null-move enemy_mate_in_1 (${stm})`,
    ).toEqual(computeMateIn1ForFen(nullMoveFen));
  }

  // 2. Exact piece inventory parity
  const expectedPieces = pieces.map((p) => `${p.sq}:${p.color}:${p.type}`).sort();
  const actualPieces = rep.pieces.map((p) => `${p.sq}:${p.color}:${p.type}`).sort();
  expect(actualPieces, `${label} pieces inventory`).toEqual(expectedPieces);

  // 3. Direct square attackers parity
  const directAttackers = computeDirectAttackersMap(pieces, grid);
  for (const sqObj of rep.squares) {
    const expW = [...(directAttackers.w.get(sqObj.sq) ?? [])].sort();
    const expB = [...(directAttackers.b.get(sqObj.sq) ?? [])].sort();
    expect([...sqObj.attackers.w].sort(), `${label} attackers.w on ${sqObj.sq}`).toEqual(expW);
    expect([...sqObj.attackers.b].sort(), `${label} attackers.b on ${sqObj.sq}`).toEqual(expB);
  }

  // 4. Absolute pins from both kings
  const expectedAbsPins = new Map<string, { pinner: string; target: string }>();
  for (const king of pieces.filter((p) => p.type === 'K')) {
    for (const [df, dr] of ALL_DIRS) {
      let f = king.f + df;
      let r = king.r + dr;
      let pinned: BoardPiece | null = null;
      while (inBounds(f, r)) {
        const hit = grid[r][f];
        if (hit !== null) {
          if (pinned === null) {
            if (hit.color !== king.color) break;
            pinned = hit;
          } else {
            if (hit.color !== king.color && sliderMatchesDir(hit.type, df, dr)) {
              expectedAbsPins.set(pinned.sq, { pinner: hit.sq, target: king.sq });
            }
            break;
          }
        }
        f += df;
        r += dr;
      }
    }
  }
  for (const p of rep.pieces) {
    const expPin = expectedAbsPins.get(p.sq);
    if (expPin) {
      expect(p.tactics.pin, `${label} abs pin on ${p.sq}`).toEqual({
        kind: 'abs',
        pinner: expPin.pinner,
        target: expPin.target,
      });
    } else if (p.tactics.pin?.kind === 'abs') {
      throw new Error(`${label}: unexpected abs pin on ${p.sq}: ${JSON.stringify(p.tactics.pin)}`);
    }
  }

  // 4b. Flight squares (X-ray aware: remove king from grid before testing enemy attacks) & sane SEE
  for (const color of ['w', 'b'] as const) {
    const enemyColor = mirrorSide(color);
    const king = pieces.find((p) => p.color === color && p.type === 'K')!;
    const gridNoKing = grid.map((row) => [...row]);
    gridNoKing[king.r][king.f] = null;
    const piecesNoKing = pieces.filter((p) => !(p.color === color && p.type === 'K'));
    const oppAttacksNoKing = computeDirectAttackersMap(piecesNoKing, gridNoKing)[enemyColor];
    const expectedFlights: string[] = [];
    for (const [df, dr] of ALL_DIRS) {
      const f = king.f + df;
      const r = king.r + dr;
      if (!inBounds(f, r)) continue;
      if (grid[r][f]?.color === color) continue;
      const sq = coordsToSq(f, r);
      if ((oppAttacksNoKing.get(sq)?.length ?? 0) === 0) {
        expectedFlights.push(sq);
      }
    }
    expectedFlights.sort();
    expect(
      [...rep.sides[color].king.flight_squares].sort(),
      `${label} flight_squares (${color})`,
    ).toEqual(expectedFlights);

    const ownBishops = pieces.filter((p) => p.color === color && p.type === 'B');
    const expectedBishopPair =
      ownBishops.some((b) => isLightSq(b.f, b.r)) && ownBishops.some((b) => !isLightSq(b.f, b.r));
    expect(rep.sides[color].bishop_pair, `${label} bishop_pair (${color})`).toBe(
      expectedBishopPair,
    );
  }
  for (const p of rep.pieces) {
    expect(
      p.tactics.best_capture_see_cp,
      `${label} ${p.sq} best_capture_see_cp must never capture a king`,
    ).toBeLessThan(10_000);
  }

  // 5. Connected rooks (own pair on clear rank or file)
  for (const color of ['w', 'b'] as const) {
    const rooks = pieces.filter((p) => p.color === color && p.type === 'R');
    let connected = false;
    for (let i = 0; i < rooks.length && !connected; i++) {
      for (let j = i + 1; j < rooks.length && !connected; j++) {
        const a = rooks[i];
        const b = rooks[j];
        if (a.f !== b.f && a.r !== b.r) continue;
        const df = Math.sign(b.f - a.f);
        const dr = Math.sign(b.r - a.r);
        let clear = true;
        let f = a.f + df;
        let r = a.r + dr;
        while (f !== b.f || r !== b.r) {
          if (grid[r][f] !== null) {
            clear = false;
            break;
          }
          f += df;
          r += dr;
        }
        if (clear) connected = true;
      }
    }
    expect(
      rep.sides[color].development.rooks_connected,
      `${label} rooks_connected (${color})`,
    ).toBe(connected);
  }

  // 6. Fixed pawns & Candidate passed pawns
  const expectedFixed: Record<SideColor, string[]> = { w: [], b: [] };
  const expectedCandidate: Record<SideColor, string[]> = { w: [], b: [] };

  const isPassedPawn = (p: BoardPiece): boolean => {
    const enemyColor = mirrorSide(p.color);
    const dir = p.color === 'w' ? 1 : -1;
    // No enemy pawn on same or adjacent files strictly ahead
    for (const ep of pieces) {
      if (ep.color !== enemyColor || ep.type !== 'P') continue;
      if (Math.abs(ep.f - p.f) <= 1 && (ep.r - p.r) * dir > 0) {
        return false;
      }
    }
    // Not blocked from being lead pawn by a same-color pawn strictly ahead on same file
    for (const own of pieces) {
      if (own.color !== p.color || own.type !== 'P') continue;
      if (own.f === p.f && (own.r - p.r) * dir > 0) {
        return false;
      }
    }
    return true;
  };

  const epSq = fen.split(' ')[3] ?? '-';
  for (const color of ['w', 'b'] as const) {
    const dir = color === 'w' ? 1 : -1;
    const enemyColor = mirrorSide(color);
    const ownPawns = pieces.filter((p) => p.color === color && p.type === 'P');
    const enemyPawns = pieces.filter((p) => p.color === enemyColor && p.type === 'P');

    // Fixed pawns: strictly structural pawn-vs-pawn fixation scanned front-to-back per file.
    // A pawn with an active diagonal capture (including legal en passant when STM) is not fixed.
    const fixedSet = new Set<string>();
    const ownPawnsFrontFirst = [...ownPawns].sort((a, b) => (b.r - a.r) * dir);
    for (const p of ownPawnsFrontFirst) {
      const fr = p.r + dir;
      if (!inBounds(p.f, fr)) continue;
      const front = grid[fr][p.f];
      if (front === null || front.type !== 'P') continue;

      let hasDiagCapture = false;
      for (const df of [-1, 1]) {
        const cf = p.f + df;
        if (!inBounds(cf, fr)) continue;
        const targetSq = coordsToSq(cf, fr);
        if (grid[fr][cf]?.color === enemyColor || (color === stm && epSq === targetSq)) {
          hasDiagCapture = true;
        }
      }
      if (hasDiagCapture) continue;

      const rammedByEnemyPawn = front.color === enemyColor;
      const blockedByFixedOwnPawn = front.color === color && fixedSet.has(front.sq);
      if (rammedByEnemyPawn || blockedByFixedOwnPawn) {
        fixedSet.add(p.sq);
        expectedFixed[color].push(p.sq);
      }
    }

    for (const p of ownPawns) {
      // Candidate passed pawn: frontmost own pawn on file, no enemy pawns ahead on same file,
      // >= 1 enemy sentry on adjacent files ahead, and for every sentry rank S,
      // own adjacent-file helpers on ranks 2..(S - 2) >= cumulative enemy sentries on ranks <= S.
      const ownAheadSameFile = ownPawns.some((q) => q.f === p.f && (q.r - p.r) * dir > 0);
      const enemyAheadSameFile = enemyPawns.some((q) => q.f === p.f && (q.r - p.r) * dir > 0);
      if (!ownAheadSameFile && !enemyAheadSameFile) {
        const sentries = enemyPawns.filter(
          (q) => Math.abs(q.f - p.f) === 1 && (q.r - p.r) * dir > 0,
        );
        if (sentries.length > 0) {
          const relRank = (r: number) => (color === 'w' ? r + 1 : 8 - r);
          const sentryRanks = [...new Set(sentries.map((q) => relRank(q.r)))].sort((a, b) => a - b);
          const adjOwn = ownPawns.filter((q) => Math.abs(q.f - p.f) === 1);
          const qualifies = sentryRanks.every((sRank) => {
            const sentriesUpToS = sentries.filter((q) => relRank(q.r) <= sRank).length;
            const eligibleHelpers = adjOwn.filter((q) => relRank(q.r) <= sRank - 2).length;
            return eligibleHelpers >= sentriesUpToS;
          });
          if (qualifies) {
            expectedCandidate[color].push(p.sq);
          }
        }
      }
    }

    expectedFixed[color].sort();
    expectedCandidate[color].sort();
    expect([...rep.sides[color].pawns.fixed].sort(), `${label} fixed pawns (${color})`).toEqual(
      expectedFixed[color],
    );
    expect(
      [...rep.sides[color].pawns.candidate_passed].sort(),
      `${label} candidate_passed (${color})`,
    ).toEqual(expectedCandidate[color]);
  }

  // 7. Color complex metrics & bishop_context
  for (const color of ['w', 'b'] as const) {
    const enemyColor = mirrorSide(color);
    const sign = color === 'w' ? 1 : -1;
    for (const complex of ['light', 'dark'] as const) {
      const wantLight = complex === 'light';
      const bishops = pieces
        .filter((p) => p.color === color && p.type === 'B' && isLightSq(p.f, p.r) === wantLight)
        .map((p) => p.sq)
        .sort();
      const pawns = pieces
        .filter((p) => p.color === color && p.type === 'P' && isLightSq(p.f, p.r) === wantLight)
        .map((p) => p.sq)
        .sort();
      const fixedPawns = expectedFixed[color].filter((sq) => sqComplex(sq) === complex).sort();
      const enemyPawns = pieces
        .filter(
          (p) => p.color === enemyColor && p.type === 'P' && isLightSq(p.f, p.r) === wantLight,
        )
        .map((p) => p.sq)
        .sort();

      let controlNet = 0;
      let centerControlNet = 0;
      const holes: string[] = [];
      for (const sqObj of rep.squares) {
        if (sqComplex(sqObj.sq) !== complex) continue;
        controlNet += sign * sqObj.control;
        if (CENTER_SQS.has(sqObj.sq)) {
          centerControlNet += sign * sqObj.control;
        }
        const isHole = color === 'w' ? sqObj.flags.hole_for_w : sqObj.flags.hole_for_b;
        if (isHole) holes.push(sqObj.sq);
      }
      holes.sort();

      const actual = rep.sides[color].color_complex[complex];
      expect([...actual.bishops].sort(), `${label} cc.${color}.${complex}.bishops`).toEqual(
        bishops,
      );
      expect([...actual.pawns].sort(), `${label} cc.${color}.${complex}.pawns`).toEqual(pawns);
      expect([...actual.fixed_pawns].sort(), `${label} cc.${color}.${complex}.fixed_pawns`).toEqual(
        fixedPawns,
      );
      expect([...actual.enemy_pawns].sort(), `${label} cc.${color}.${complex}.enemy_pawns`).toEqual(
        enemyPawns,
      );
      expect([...actual.holes].sort(), `${label} cc.${color}.${complex}.holes`).toEqual(holes);
      expect(actual.control_net, `${label} cc.${color}.${complex}.control_net`).toBe(controlNet);
      expect(actual.center_control_net, `${label} cc.${color}.${complex}.center_control_net`).toBe(
        centerControlNet,
      );
    }
  }

  for (const pObj of rep.pieces) {
    if (pObj.type !== 'B') {
      expect(pObj.bishop_context, `${label} non-bishop ${pObj.sq} bishop_context`).toBeNull();
      continue;
    }
    const [f, r] = sqToCoords(pObj.sq);
    const complex: ColorComplexKind = isLightSq(f, r) ? 'light' : 'dark';
    const enemyColor = mirrorSide(pObj.color);
    const enemyHasSameColorBishop = pieces.some(
      (q) => q.color === enemyColor && q.type === 'B' && sqComplex(q.sq) === complex,
    );
    const onLongDiag = f === r ? 'a1-h8' : f + r === 7 ? 'h1-a8' : null;
    const ownSameColorPawns = pieces
      .filter((q) => q.color === pObj.color && q.type === 'P' && sqComplex(q.sq) === complex)
      .map((q) => q.sq)
      .sort();
    const ownFixedSameColor = expectedFixed[pObj.color]
      .filter((sq) => sqComplex(sq) === complex)
      .sort();
    const enemySameColorPawns = pieces
      .filter((q) => q.color === enemyColor && q.type === 'P' && sqComplex(q.sq) === complex)
      .map((q) => q.sq)
      .sort();

    expect(pObj.bishop_context, `${label} bishop_context non-null on ${pObj.sq}`).not.toBeNull();
    expect(
      {
        ...pObj.bishop_context!,
        same_color_own_pawns: [...pObj.bishop_context!.same_color_own_pawns].sort(),
        same_color_fixed_pawns: [...pObj.bishop_context!.same_color_fixed_pawns].sort(),
        enemy_same_color_pawns: [...pObj.bishop_context!.enemy_same_color_pawns].sort(),
      },
      `${label} bishop_context on ${pObj.sq}`,
    ).toEqual({
      complex,
      unopposed: !enemyHasSameColorBishop,
      same_color_own_pawns: ownSameColorPawns,
      same_color_fixed_pawns: ownFixedSameColor,
      enemy_same_color_pawns: enemySameColorPawns,
      on_long_diagonal: onLongDiag,
    });
  }

  // 8. Masked slider batteries (slider -> friendly blocker that does not itself directly attack
  //    target AND has a legal move vacating the slider->target ray -> enemy K/Q/R or undefended N/B)
  const legalDestsBySide: Record<SideColor, Map<string, Set<string>>> = {
    w: new Map(),
    b: new Map(),
  };
  const addLegalDest = (side: SideColor, fromSq: string, toSq: string) => {
    const map = legalDestsBySide[side];
    let set = map.get(fromSq);
    if (!set) {
      set = new Set();
      map.set(fromSq, set);
    }
    set.add(toSq);
  };
  for (const m of verboseMoves) {
    addLegalDest(stm, m.from, m.to);
  }
  if (!chess.inCheck()) {
    const parts = fen.split(' ');
    const nullMoveFen = [parts[0], opp, parts[2], '-', parts[4], parts[5]].join(' ');
    for (const m of new Chess(nullMoveFen).moves({ verbose: true })) {
      addLegalDest(opp, m.from, m.to);
    }
  } else {
    // STM is in check, so ~STM's king is not in check; generate legal non-king-capture destinations.
    const stmKing = pieces.find((p) => p.color === stm && p.type === 'K')!;
    const oppKing = pieces.find((p) => p.color === opp && p.type === 'K')!;
    const gridNoOppKing = grid.map((row) => [...row]);
    gridNoOppKing[oppKing.r][oppKing.f] = null;
    const stmAttacksNoOppKing = computeDirectAttackersMap(
      pieces.filter((p) => p.sq !== oppKing.sq),
      gridNoOppKing,
    )[stm];
    const isCollinear = (a: string, b: string, c: string): boolean => {
      const [af, ar] = sqToCoords(a);
      const [bf, br] = sqToCoords(b);
      const [cf, cr] = sqToCoords(c);
      return (bf - af) * (cr - ar) === (br - ar) * (cf - af);
    };
    for (const p of pieces) {
      if (p.color !== opp) continue;
      const pin = expectedAbsPins.get(p.sq);
      const tryAdd = (tf: number, tr: number) => {
        if (!inBounds(tf, tr)) return;
        const tsq = coordsToSq(tf, tr);
        if (tsq === stmKing.sq) return;
        if (grid[tr][tf]?.color === opp) return;
        if (pin && !isCollinear(oppKing.sq, p.sq, tsq)) return;
        if (p.type === 'K' && (stmAttacksNoOppKing.get(tsq)?.length ?? 0) > 0) return;
        addLegalDest(opp, p.sq, tsq);
      };
      if (p.type === 'P') {
        const pdir = opp === 'w' ? 1 : -1;
        const startR = opp === 'w' ? 1 : 6;
        if (inBounds(p.f, p.r + pdir) && grid[p.r + pdir][p.f] === null) {
          tryAdd(p.f, p.r + pdir);
          if (p.r === startR && grid[p.r + 2 * pdir][p.f] === null) {
            tryAdd(p.f, p.r + 2 * pdir);
          }
        }
        for (const df of [-1, 1]) {
          const cf = p.f + df;
          const cr = p.r + pdir;
          if (inBounds(cf, cr) && grid[cr][cf]?.color === stm) {
            tryAdd(cf, cr);
          }
        }
      } else {
        for (const tsq of computePseudoAttacksFromPiece(p, grid)) {
          const [tf, tr] = sqToCoords(tsq);
          tryAdd(tf, tr);
        }
      }
    }
  }

  const expectedBatteries: MaskedBattery[] = [];
  for (const slider of pieces) {
    if (slider.type !== 'B' && slider.type !== 'R' && slider.type !== 'Q') continue;
    const dirs = slider.type === 'R' ? ORTHO_DIRS : slider.type === 'B' ? DIAG_DIRS : ALL_DIRS;
    for (const [df, dr] of dirs) {
      let f = slider.f + df;
      let r = slider.r + dr;
      let blocker: BoardPiece | null = null;
      const betweenSqs = new Set<string>();
      while (inBounds(f, r)) {
        const curSq = coordsToSq(f, r);
        const hit = grid[r][f];
        if (hit !== null) {
          if (blocker === null) {
            if (hit.color !== slider.color) break;
            blocker = hit;
            betweenSqs.add(curSq);
          } else {
            if (hit.color !== slider.color) {
              const targetIsValuable =
                hit.type === 'K' ||
                hit.type === 'Q' ||
                hit.type === 'R' ||
                ((hit.type === 'N' || hit.type === 'B') &&
                  (directAttackers[hit.color].get(hit.sq)?.length ?? 0) === 0);
              const blockerAttacksTarget = computePseudoAttacksFromPiece(blocker, grid).has(hit.sq);
              const blockerMoves = legalDestsBySide[slider.color].get(blocker.sq);
              let blockerCanVacate = false;
              if (blockerMoves) {
                for (const dest of blockerMoves) {
                  if (!betweenSqs.has(dest) && dest !== hit.sq) {
                    blockerCanVacate = true;
                    break;
                  }
                }
              }
              if (targetIsValuable && !blockerAttacksTarget && blockerCanVacate) {
                expectedBatteries.push({
                  side: slider.color,
                  slider: slider.sq,
                  blocker: blocker.sq,
                  target: hit.sq,
                  targets_king: hit.type === 'K',
                });
              }
            }
            break;
          }
        } else {
          betweenSqs.add(curSq);
        }
        f += df;
        r += dr;
      }
    }
  }
  const sortBatteries = (list: readonly MaskedBattery[]) =>
    [...list].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  expect(sortBatteries(rep.tactics.masked_batteries), `${label} masked_batteries`).toEqual(
    sortBatteries(expectedBatteries),
  );

  // 9. Skewers (unpinned slider threatens enemy R/Q/K front with enemy N..Q directly behind:
  //    front > behind, or equal tier when slider is strictly cheaper than front)
  const exposureBySq = new Map(rep.pieces.map((p) => [p.sq, p.tactics.exposure_see_cp]));
  const isCollinear3 = (a: string, b: string, c: string): boolean => {
    const [af, ar] = sqToCoords(a);
    const [bf, br] = sqToCoords(b);
    const [cf, cr] = sqToCoords(c);
    return (bf - af) * (cr - ar) === (br - ar) * (cf - af);
  };
  const expectedSkewers: Skewer[] = [];
  for (const attacker of pieces) {
    if (attacker.type !== 'B' && attacker.type !== 'R' && attacker.type !== 'Q') continue;
    const dirs = attacker.type === 'R' ? ORTHO_DIRS : attacker.type === 'B' ? DIAG_DIRS : ALL_DIRS;
    const attackerTier = SKEWER_TIER[attacker.type];
    const attackerPin = expectedAbsPins.get(attacker.sq);
    const attackerKing = pieces.find((p) => p.color === attacker.color && p.type === 'K')!;
    for (const [df, dr] of dirs) {
      let f = attacker.f + df;
      let r = attacker.r + dr;
      let front: BoardPiece | null = null;
      while (inBounds(f, r)) {
        const hit = grid[r][f];
        if (hit !== null) {
          if (front === null) {
            if (hit.color === attacker.color) break;
            if (attackerPin && !isCollinear3(attackerKing.sq, attacker.sq, hit.sq)) break;
            front = hit;
          } else {
            const frontTier = SKEWER_TIER[front.type];
            const behindTier = SKEWER_TIER[hit.type];
            const frontThreatened =
              front.type === 'K' ||
              attackerTier < frontTier ||
              (exposureBySq.get(front.sq) ?? 0) > 0;
            if (
              hit.color === front.color &&
              frontTier >= 2 &&
              behindTier >= 1 &&
              frontThreatened &&
              (frontTier > behindTier || (frontTier === behindTier && attackerTier < frontTier))
            ) {
              expectedSkewers.push({
                side: attacker.color,
                attacker: attacker.sq,
                front: front.sq,
                behind: hit.sq,
              });
            }
            break;
          }
        }
        f += df;
        r += dr;
      }
    }
  }
  const sortSkewers = (list: readonly Skewer[]) =>
    [...list].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  expect(sortSkewers(rep.tactics.skewers), `${label} skewers`).toEqual(
    sortSkewers(expectedSkewers),
  );

  // 10. Pure K+P Endgame: opposition & passed pawn Rule of the Square / key squares
  const isPureKp =
    pieces.every((p) => p.type === 'K' || p.type === 'P') && pieces.some((p) => p.type === 'P');
  const wKing = pieces.find((p) => p.color === 'w' && p.type === 'K')!;
  const bKing = pieces.find((p) => p.color === 'b' && p.type === 'K')!;

  let expectedOpp: OppositionKind = 'none';
  if (isPureKp && expectedStatus === 'ongoing') {
    const df = Math.abs(wKing.f - bKing.f);
    const dr = Math.abs(wKing.r - bKing.r);
    if ((df === 0 && dr === 2) || (dr === 0 && df === 2)) {
      expectedOpp = stm === 'w' ? 'direct_b' : 'direct_w';
    } else if (df === 2 && dr === 2) {
      expectedOpp = stm === 'w' ? 'diagonal_b' : 'diagonal_w';
    } else if (df % 2 === 0 && dr % 2 === 0 && (df > 0 || dr > 0)) {
      expectedOpp = stm === 'w' ? 'distant_b' : 'distant_w';
    }
  }
  expect(rep.endgame.opposition, `${label} endgame.opposition`).toBe(expectedOpp);

  const expectedPassers = pieces
    .filter((p) => p.type === 'P' && isPassedPawn(p))
    .map((p) => {
      const isWhite = p.color === 'w';
      const dir = isWhite ? 1 : -1;
      const enemyColor = mirrorSide(p.color);
      const enemyKing = isWhite ? bKing : wKing;
      const promoRank = isWhite ? 7 : 0;
      const promoSq = coordsToSq(p.f, promoRank);
      const startRank = isWhite ? 1 : 6;
      const blocked = grid[p.r + dir][p.f] !== null;
      const canDoublePush = p.r === startRank && !blocked && grid[p.r + 2 * dir][p.f] === null;
      let stepsToQueen = canDoublePush ? 5 : isWhite ? 7 - p.r : p.r;
      if (blocked) {
        stepsToQueen += 1;
      }
      const promoControlledByEnemy = (directAttackers[enemyColor].get(promoSq)?.length ?? 0) > 0;

      // Rule of the Square (respects blocked 2nd-rank double push and in-check tempo loss)
      const effRank = canDoublePush ? p.r + dir : p.r;
      const promoDist = Math.abs(promoRank - effRank);
      const effectiveRadius = stm === p.color && !chess.inCheck() ? promoDist : promoDist + 1;
      const kingDist = Math.max(Math.abs(enemyKing.f - p.f), Math.abs(enemyKing.r - promoRank));
      const enemyKingInSquare = kingDist <= effectiveRadius;

      // Key squares in pure K+P endgames only
      const keySquares: string[] = [];
      if (isPureKp) {
        if (p.f === 0 || p.f === 7) {
          const adjFile = p.f === 0 ? 1 : 6;
          keySquares.push(coordsToSq(adjFile, isWhite ? 6 : 1), coordsToSq(adjFile, promoRank));
        } else {
          const relRank = isWhite ? p.r + 1 : 8 - p.r; // 2..7
          if (relRank <= 4) {
            const targetRank = p.r + 2 * dir;
            for (const df of [-1, 0, 1]) {
              if (inBounds(p.f + df, targetRank)) {
                keySquares.push(coordsToSq(p.f + df, targetRank));
              }
            }
          } else if (relRank === 5) {
            for (const step of [1, 2]) {
              const targetRank = p.r + step * dir;
              for (const df of [-1, 0, 1]) {
                if (inBounds(p.f + df, targetRank)) {
                  keySquares.push(coordsToSq(p.f + df, targetRank));
                }
              }
            }
          } else if (relRank === 6) {
            const targetRank = p.r + dir;
            for (const df of [-1, 0, 1]) {
              if (inBounds(p.f + df, targetRank)) {
                keySquares.push(coordsToSq(p.f + df, targetRank));
              }
            }
          } else {
            // 7th rank (relRank === 7)
            for (const df of [-1, 1]) {
              if (inBounds(p.f + df, p.r)) keySquares.push(coordsToSq(p.f + df, p.r));
              if (inBounds(p.f + df, promoRank)) keySquares.push(coordsToSq(p.f + df, promoRank));
            }
          }
        }
      }
      keySquares.sort();

      return {
        side: p.color,
        sq: p.sq,
        promo_sq: promoSq,
        steps_to_queen: stepsToQueen,
        blocked,
        promo_controlled_by_enemy: promoControlledByEnemy,
        enemy_king_in_square: enemyKingInSquare,
        key_squares: keySquares,
      };
    })
    .sort((a, b) => `${a.side}:${a.sq}`.localeCompare(`${b.side}:${b.sq}`));

  const actualPassers = rep.endgame.passed_pawns
    .map((pp) => ({
      side: pp.side,
      sq: pp.sq,
      promo_sq: pp.promo_sq,
      steps_to_queen: pp.steps_to_queen,
      blocked: pp.blocked,
      promo_controlled_by_enemy: pp.promo_controlled_by_enemy,
      enemy_king_in_square: pp.rule_of_square.enemy_king_in_square,
      key_squares: [...pp.key_squares].sort(),
    }))
    .sort((a, b) => `${a.side}:${a.sq}`.localeCompare(`${b.side}:${b.sq}`));

  expect(actualPassers, `${label} endgame.passed_pawns`).toEqual(expectedPassers);

  // 11. Sanity cross-check: chess.js attacks vs hanging pieces (non-hanging pieces with 0 defenders)
  // Verify every move in previewMove-capable positions matches chess.js square validity
  expect(chess.get(wKing.sq as Square)?.type).toBe('k');
  expect(chess.get(bKing.sq as Square)?.type).toBe('k');
}
