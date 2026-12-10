import { Chess, type PieceSymbol } from 'chess.js';
import {
  MAIA_ELO_LEVELS,
  type MaiaEloLevel,
  type MaiaMovePrediction,
} from '@minotaur-chess/hud';

export { MAIA_ELO_LEVELS, type MaiaEloLevel, type MaiaMovePrediction };

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const PROMOTION_PIECES = ['q', 'r', 'b', 'n'] as const;

function squareIndexToAlgebraic(squareIndex: number): string {
  const rank = Math.floor(squareIndex / 8);
  const file = squareIndex % 8;
  return `${FILES[file]}${rank + 1}`;
}

/**
 * Generates the exact 1,880-move canonical UCI vocabulary matching CSSLab/maia2
 * `get_all_possible_moves()`:
 * - For each origin square (rank 0..7, file 0..7):
 *   - All queen ray targets scanned in reverse square order (63 down to 0),
 *     matching python-chess `scan_reversed(board.legal_moves)`.
 *   - All knight targets scanned in reverse square order (63 down to 0).
 * - Followed by all 88 White rank-7-to-rank-8 pawn promotion moves (`q, r, b, n`).
 */
export function generateMaiaAllMoves(): string[] {
  const allMoves: string[] = [];

  for (let rank = 0; rank < 8; rank += 1) {
    for (let file = 0; file < 8; file += 1) {
      const fromSq = rank * 8 + file;
      const fromAlg = squareIndexToAlgebraic(fromSq);

      // Queen-like moves in descending target square index order (63 -> 0).
      for (let toSq = 63; toSq >= 0; toSq -= 1) {
        if (toSq === fromSq) continue;
        const toRank = Math.floor(toSq / 8);
        const toFile = toSq % 8;
        const dr = Math.abs(toRank - rank);
        const df = Math.abs(toFile - file);
        if (dr === 0 || df === 0 || dr === df) {
          allMoves.push(`${fromAlg}${squareIndexToAlgebraic(toSq)}`);
        }
      }

      // Knight moves in descending target square index order (63 -> 0).
      for (let toSq = 63; toSq >= 0; toSq -= 1) {
        const toRank = Math.floor(toSq / 8);
        const toFile = toSq % 8;
        const dr = Math.abs(toRank - rank);
        const df = Math.abs(toFile - file);
        if ((dr === 2 && df === 1) || (dr === 1 && df === 2)) {
          allMoves.push(`${fromAlg}${squareIndexToAlgebraic(toSq)}`);
        }
      }
    }
  }

  // White pawn promotions from rank 7 to rank 8 (`generate_pawn_promotions()`).
  for (let fileIdx = 0; fileIdx < 8; fileIdx += 1) {
    const file = FILES[fileIdx];
    for (const promo of PROMOTION_PIECES) {
      allMoves.push(`${file}7${file}8${promo}`);
    }
    if (fileIdx > 0) {
      const leftFile = FILES[fileIdx - 1];
      for (const promo of PROMOTION_PIECES) {
        allMoves.push(`${file}7${leftFile}8${promo}`);
      }
    }
    if (fileIdx < 7) {
      const rightFile = FILES[fileIdx + 1];
      for (const promo of PROMOTION_PIECES) {
        allMoves.push(`${file}7${rightFile}8${promo}`);
      }
    }
  }

  return allMoves;
}

export const MAIA_ALL_MOVES: readonly string[] = generateMaiaAllMoves();

export const MAIA_MOVE_TO_INDEX: ReadonlyMap<string, number> = new Map(
  MAIA_ALL_MOVES.map((move, idx) => [move, idx]),
);

/**
 * Maps a numeric Elo rating into Maia-2's 11 discrete rating categories (0..10),
 * matching `create_elo_dict()` and `map_to_category()` in CSSLab/maia2:
 *   <1100     -> 0
 *   1100-1199 -> 1
 *   1200-1299 -> 2
 *   ...
 *   1900-1999 -> 9
 *   >=2000    -> 10
 */
export function mapEloToMaiaCategory(elo: number): number {
  if (elo < 1100) return 0;
  if (elo >= 2000) return 10;
  return Math.floor((elo - 1100) / 100) + 1;
}

export function mirrorSquare(square: string): string {
  const file = square[0];
  const rank = 9 - Number(square[1]);
  return `${file}${rank}`;
}

export function mirrorUciMove(moveUci: string): string {
  const from = mirrorSquare(moveUci.slice(0, 2));
  const to = mirrorSquare(moveUci.slice(2, 4));
  const promo = moveUci.length > 4 ? moveUci.slice(4) : '';
  return `${from}${to}${promo}`;
}

function swapPieceCase(pieceChar: string): string {
  if (pieceChar >= 'A' && pieceChar <= 'Z') return pieceChar.toLowerCase();
  if (pieceChar >= 'a' && pieceChar <= 'z') return pieceChar.toUpperCase();
  return pieceChar;
}

/**
 * Vertically mirrors a FEN position (flips ranks 1<->8, swaps piece colors, swaps side to move,
 * swaps castling rights, and mirrors en passant square), matching `python-chess` `board.mirror()`.
 */
export function mirrorFen(fen: string): string {
  const parts = fen.trim().split(/\s+/);
  const placement = parts[0] ?? '';
  const turn = parts[1] === 'b' ? 'w' : 'b';
  const castling = parts[2] ?? '-';
  const ep = parts[3] ?? '-';
  const halfmove = parts[4] ?? '0';
  const fullmove = parts[5] ?? '1';

  const mirroredRanks = placement
    .split('/')
    .reverse()
    .map((rankStr) =>
      rankStr
        .split('')
        .map((ch) => swapPieceCase(ch))
        .join(''),
    )
    .join('/');

  let mirroredCastling = '-';
  if (castling !== '-') {
    let next = '';
    if (castling.includes('k')) next += 'K';
    if (castling.includes('q')) next += 'Q';
    if (castling.includes('K')) next += 'k';
    if (castling.includes('Q')) next += 'q';
    mirroredCastling = next || '-';
  }

  const mirroredEp = ep !== '-' && ep.length === 2 ? mirrorSquare(ep) : '-';

  return `${mirroredRanks} ${turn} ${mirroredCastling} ${mirroredEp} ${halfmove} ${fullmove}`;
}

const PIECE_CHANNEL_MAP: Record<string, number> = {
  P: 0,
  N: 1,
  B: 2,
  R: 3,
  Q: 4,
  K: 5,
  p: 6,
  n: 7,
  b: 8,
  r: 9,
  q: 10,
  k: 11,
};

/**
 * Encodes a FEN position into Maia-2's `[1, 18, 8, 8]` Float32 tensor.
 * If Black is to move, the board is mirrored first so the active player is always White,
 * matching `preprocessing()` and `board_to_tensor()` in CSSLab/maia2.
 */
export function encodeMaiaBoardTensor(fen: string): {
  data: Float32Array;
  dims: [1, 18, 8, 8];
  mirrored: boolean;
} {
  const turnToken = fen.trim().split(/\s+/)[1];
  const mirrored = turnToken === 'b';
  const normalizedFen = mirrored ? mirrorFen(fen) : fen.trim();
  const [placement, turn, castling = '-', ep = '-'] = normalizedFen.split(/\s+/);

  const data = new Float32Array(18 * 8 * 8);
  const rankStrings = placement.split('/');

  // FEN rank strings start at rank 8 (row = 7) down to rank 1 (row = 0).
  // Matches python-chess divmod(square, 8) where row 0 = rank 1, row 7 = rank 8.
  for (let fenRowIdx = 0; fenRowIdx < 8; fenRowIdx += 1) {
    const rankStr = rankStrings[fenRowIdx] ?? '';
    const row = 7 - fenRowIdx;
    let col = 0;
    for (let i = 0; i < rankStr.length; i += 1) {
      const ch = rankStr[i];
      if (ch >= '1' && ch <= '8') {
        col += Number(ch);
      } else {
        const channel = PIECE_CHANNEL_MAP[ch];
        if (channel !== undefined && col < 8) {
          data[channel * 64 + row * 8 + col] = 1.0;
        }
        col += 1;
      }
    }
  }

  // Channel 12: Turn plane (White = 1.0). After mirroring, turn is always White.
  if (turn === 'w') {
    data.fill(1.0, 12 * 64, 13 * 64);
  }

  // Channels 13..16: Castling rights (WK, WQ, BK, BQ).
  if (castling.includes('K')) data.fill(1.0, 13 * 64, 14 * 64);
  if (castling.includes('Q')) data.fill(1.0, 14 * 64, 15 * 64);
  if (castling.includes('k')) data.fill(1.0, 15 * 64, 16 * 64);
  if (castling.includes('q')) data.fill(1.0, 16 * 64, 17 * 64);

  // Channel 17: En passant target square.
  if (ep !== '-' && ep.length === 2) {
    const epCol = ep.charCodeAt(0) - 'a'.charCodeAt(0);
    const epRow = Number(ep[1]) - 1;
    if (epCol >= 0 && epCol < 8 && epRow >= 0 && epRow < 8) {
      data[17 * 64 + epRow * 8 + epCol] = 1.0;
    }
  }

  return { data, dims: [1, 18, 8, 8], mirrored };
}

/**
 * Masks raw Maia-2 policy logits strictly to legal moves for `fen`, applies numerically stable
 * softmax, sorts descending by probability, and returns the top K predictions with SAN labels.
 */
export function decodeMaiaTopMoves(
  fen: string,
  logits: ArrayLike<number>,
  topK = 5,
): MaiaMovePrediction[] {
  const chess = new Chess(fen);
  const legalMoves = chess.moves({ verbose: true });
  if (legalMoves.length === 0) {
    return [];
  }

  const isBlack = chess.turn() === 'b';
  const scored: Array<{
    uci: string;
    san: string;
    from: string;
    to: string;
    promotion?: PieceSymbol;
    logit: number;
  }> = [];

  for (const move of legalMoves) {
    const promo = move.promotion;
    const rawUci = `${move.from}${move.to}${promo ?? ''}`;
    const lookupUci = isBlack ? mirrorUciMove(rawUci) : rawUci;
    const idx = MAIA_MOVE_TO_INDEX.get(lookupUci);
    if (idx === undefined || idx >= logits.length) {
      continue;
    }
    const logit = Number(logits[idx]);
    if (!Number.isFinite(logit)) {
      continue;
    }
    scored.push({
      uci: rawUci,
      san: move.san,
      from: move.from,
      to: move.to,
      promotion: promo,
      logit,
    });
  }

  if (scored.length === 0) {
    return [];
  }

  let maxLogit = -Infinity;
  for (const item of scored) {
    if (item.logit > maxLogit) maxLogit = item.logit;
  }

  let expSum = 0;
  const exps = scored.map((item) => {
    const e = Math.exp(item.logit - maxLogit);
    expSum += e;
    return e;
  });

  const withProb: MaiaMovePrediction[] = scored.map((item, i) => ({
    uci: item.uci,
    san: item.san,
    from: item.from,
    to: item.to,
    promotion: item.promotion,
    probability: expSum > 0 ? exps[i] / expSum : 1 / scored.length,
  }));

  withProb.sort((a, b) => b.probability - a.probability);
  return withProb.slice(0, topK);
}
