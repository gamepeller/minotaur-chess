export type PieceColor = 'w' | 'b';
export type PieceType = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
export type PieceCode =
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

export const ALL_PIECE_CODES: readonly PieceCode[] = [
  'wP',
  'wN',
  'wB',
  'wR',
  'wQ',
  'wK',
  'bP',
  'bN',
  'bB',
  'bR',
  'bQ',
  'bK',
] as const;

const FEN_CHAR_TO_PIECE: Readonly<Record<string, PieceCode>> = {
  P: 'wP',
  N: 'wN',
  B: 'wB',
  R: 'wR',
  Q: 'wQ',
  K: 'wK',
  p: 'bP',
  n: 'bN',
  b: 'bB',
  r: 'bR',
  q: 'bQ',
  k: 'bK',
};

const FILES = 'abcdefgh';

export function pieceCodeToParts(code: PieceCode): { color: PieceColor; type: PieceType } {
  return {
    color: code[0] as PieceColor,
    type: code[1] as PieceType,
  };
}

export function partsToPieceCode(color: PieceColor, type: PieceType): PieceCode {
  return `${color}${type}` as PieceCode;
}

/**
 * Resilient ~20-line FEN field-0 placement parser.
 * Supports full 6-field FENs, 4-field EPDs, bare placement strings, and partial / kingless
 * synthetic probe boards (used by `<PassSwatch>` and unit tests) without throwing.
 */
export function parseFenPlacement(fenOrPlacement: string): Map<string, PieceCode> {
  const pieces = new Map<string, PieceCode>();
  const placement = fenOrPlacement.trim().split(/\s+/)[0] ?? '';
  if (!placement) return pieces;

  const ranks = placement.split('/');
  for (let r = 0; r < ranks.length && r < 8; r += 1) {
    const rankNum = 8 - r;
    const rankStr = ranks[r];
    let fileIdx = 0;
    for (let i = 0; i < rankStr.length && fileIdx < 8; i += 1) {
      const ch = rankStr[i];
      if (ch >= '1' && ch <= '8') {
        fileIdx += Number(ch);
      } else {
        const code = FEN_CHAR_TO_PIECE[ch];
        if (code) {
          pieces.set(`${FILES[fileIdx]}${rankNum}`, code);
          fileIdx += 1;
        }
      }
    }
  }
  return pieces;
}
