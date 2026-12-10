import { Chess } from 'chess.js';

export type FenValidationResult =
  | { ok: true; fen: string; sanitizedNotes: string[] }
  | { ok: false; error: string };

export interface FenSanitizationResult {
  fen: string;
  notes: string[];
}

/**
 * Normalizes user-pasted FEN or 4-field EPD strings into a canonical 6-field FEN candidate.
 * - Trims leading/trailing whitespace and collapses internal whitespace.
 * - Appends default halfmove/fullmove clocks ("0 1") when a 4-field EPD is provided,
 *   or default fullmove ("1") when 5 fields are provided.
 */
export function normalizeFenInput(raw: string): string {
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 4) {
    return `${parts.join(' ')} 0 1`;
  }
  if (parts.length === 5) {
    return `${parts.join(' ')} 1`;
  }
  return parts.join(' ');
}

/**
 * Parses a FEN piece-placement field into an 8x8 grid indexed as `grid[rankIdx][fileIdx]`,
 * where `rankIdx = 0` is rank 8 and `rankIdx = 7` is rank 1; `fileIdx = 0` is file 'a'.
 * Returns `null` if the placement field is structurally malformed.
 */
function parseBoardGrid(placement: string): (string | null)[][] | null {
  const ranks = placement.split('/');
  if (ranks.length !== 8) return null;

  const grid: (string | null)[][] = [];
  for (const rankStr of ranks) {
    const row: (string | null)[] = [];
    for (let i = 0; i < rankStr.length; i += 1) {
      const ch = rankStr[i];
      if (ch >= '1' && ch <= '8') {
        const emptyCount = Number(ch);
        for (let k = 0; k < emptyCount; k += 1) {
          row.push(null);
        }
      } else if (/^[prnbqkPRNBQK]$/.test(ch)) {
        row.push(ch);
      } else {
        return null;
      }
    }
    if (row.length !== 8) return null;
    grid.push(row);
  }
  return grid;
}

function getPieceAt(
  grid: (string | null)[][],
  fileIdx: number,
  rankNum: number,
): string | null {
  const rankIdx = 8 - rankNum;
  if (rankIdx < 0 || rankIdx > 7 || fileIdx < 0 || fileIdx > 7) return null;
  return grid[rankIdx][fileIdx];
}

/**
 * Sanitizes physically impossible castling flags and impossible en passant targets
 * against the actual piece placement before passing a FEN to chess.js.
 *
 * External feeds (notably Chess.com's puzzle API) frequently emit default `KQkq`
 * castling flags even when kings or corner rooks have already moved. Leaving those
 * flags intact causes chess.js v1.4.0 to generate illegal castling moves and crash
 * with an out-of-bounds BigInt Zobrist hash TypeError when a king sits on b8/a8.
 */
export function sanitizeFenFields(normalizedFen: string): FenSanitizationResult {
  const parts = normalizedFen.trim().split(/\s+/).filter(Boolean);
  if (parts.length !== 6) {
    return { fen: normalizedFen, notes: [] };
  }

  const [placement, turn, castling, ep, halfmove, fullmove] = parts;
  if (turn !== 'w' && turn !== 'b') {
    return { fen: normalizedFen, notes: [] };
  }

  const grid = parseBoardGrid(placement);
  if (!grid) {
    return { fen: normalizedFen, notes: [] };
  }

  const notes: string[] = [];

  // 1. Strip any standard castling right whose king or corner rook is not on its home square.
  //    Leave non-standard/malformed castling tokens untouched so chess.js rejects syntax errors.
  let nextCastling = castling;
  if (castling !== '-' && /^[KQkq]+$/.test(castling)) {
    const whiteKingOnE1 = getPieceAt(grid, 4, 1) === 'K';
    const blackKingOnE8 = getPieceAt(grid, 4, 8) === 'k';

    let validFlags = '';
    if (castling.includes('K') && whiteKingOnE1 && getPieceAt(grid, 7, 1) === 'R') {
      validFlags += 'K';
    }
    if (castling.includes('Q') && whiteKingOnE1 && getPieceAt(grid, 0, 1) === 'R') {
      validFlags += 'Q';
    }
    if (castling.includes('k') && blackKingOnE8 && getPieceAt(grid, 7, 8) === 'r') {
      validFlags += 'k';
    }
    if (castling.includes('q') && blackKingOnE8 && getPieceAt(grid, 0, 8) === 'r') {
      validFlags += 'q';
    }

    nextCastling = validFlags || '-';
    if (nextCastling !== castling) {
      notes.push(`Stripped impossible castling rights (${castling} → ${nextCastling})`);
    }
  }

  // 2. Clear physically impossible en passant target squares (wrong rank for side to move,
  //    occupied target/origin square, or missing pushed opponent pawn).
  let nextEp = ep;
  if (ep !== '-' && /^[a-h][36]$/.test(ep)) {
    const fileIdx = ep.charCodeAt(0) - 'a'.charCodeAt(0);
    const epRank = Number(ep[1]);
    let epPossible = false;

    if (turn === 'w' && epRank === 6) {
      // Black just double-pushed from rank 7 to rank 5 across rank 6.
      epPossible =
        getPieceAt(grid, fileIdx, 7) === null &&
        getPieceAt(grid, fileIdx, 6) === null &&
        getPieceAt(grid, fileIdx, 5) === 'p';
    } else if (turn === 'b' && epRank === 3) {
      // White just double-pushed from rank 2 to rank 4 across rank 3.
      epPossible =
        getPieceAt(grid, fileIdx, 2) === null &&
        getPieceAt(grid, fileIdx, 3) === null &&
        getPieceAt(grid, fileIdx, 4) === 'P';
    }

    if (!epPossible) {
      nextEp = '-';
      notes.push(`Cleared impossible en passant square (${ep} → -)`);
    }
  }

  if (nextCastling === castling && nextEp === ep) {
    return { fen: normalizedFen, notes: [] };
  }

  return {
    fen: `${placement} ${turn} ${nextCastling} ${nextEp} ${halfmove} ${fullmove}`,
    notes,
  };
}

/**
 * Normalizes, sanitizes impossible castling/en-passant flags, and strictly validates
 * a FEN string via chess.js (including a dry-run legal move generation check).
 */
export function parseAndValidateFen(raw: string): FenValidationResult {
  const normalized = normalizeFenInput(raw);
  if (!normalized) {
    return { ok: false, error: 'Enter a FEN string.' };
  }

  const sanitized = sanitizeFenFields(normalized);
  try {
    const chess = new Chess(sanitized.fen);
    // Dry-run move generation guarantees the position cannot crash chess.js on load or play.
    chess.moves();
    return {
      ok: true,
      fen: chess.fen(),
      sanitizedNotes: sanitized.notes,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid FEN string.';
    return { ok: false, error: msg };
  }
}
