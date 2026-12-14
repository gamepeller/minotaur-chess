export type BoardOrientation = 'white' | 'black';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export type FileLetter = (typeof FILES)[number];
export type RankDigit = (typeof RANKS)[number];
export type SquareName = `${FileLetter}${RankDigit}`;

/**
 * Canonical 64-square array indexed `rank * 8 + file` (`0 = a1`, `7 = h1`, `56 = a8`, `63 = h8`).
 * Matches standard little-endian rank-file bitboard & `Float32Array(64)` indexing.
 */
export const ALL_SQUARES: readonly SquareName[] = Array.from({ length: 64 }, (_, idx) => {
  const file = idx & 7;
  const rank = idx >> 3;
  return `${FILES[file]}${RANKS[rank]}` as SquareName;
});

const SQUARE_TO_INDEX = new Map<string, number>(ALL_SQUARES.map((sq, idx) => [sq, idx]));

export function isValidSquare(sq: string): sq is SquareName {
  return SQUARE_TO_INDEX.has(sq);
}

/** Converts algebraic square (`a1..h8`) to canonical index `0..63` (`rank * 8 + file`), or `-1`. */
export function squareToIndex(sq: string): number {
  return SQUARE_TO_INDEX.get(sq) ?? -1;
}

/** Converts canonical index `0..63` (`rank * 8 + file`) to algebraic square (`a1..h8`). */
export function indexToSquare(index: number): SquareName {
  if (index < 0 || index >= 64) {
    throw new RangeError(`Square index out of range: ${index}`);
  }
  return ALL_SQUARES[index];
}

export function squareToFileRank(sq: string): { file: number; rank: number } | null {
  const idx = SQUARE_TO_INDEX.get(sq);
  if (idx === undefined) return null;
  return { file: idx & 7, rank: idx >> 3 };
}

export function fileRankToSquare(file: number, rank: number): SquareName | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return ALL_SQUARES[(rank << 3) | file];
}

/** Standard chess square color: `a1` (`file=0, rank=0`) is dark; `h1`/`a8` are light. */
export function isLightSquareIndex(index: number): boolean {
  const file = index & 7;
  const rank = index >> 3;
  return ((file + rank) & 1) === 1;
}

export function isLightSquare(sq: string): boolean {
  const idx = SQUARE_TO_INDEX.get(sq);
  return idx !== undefined && isLightSquareIndex(idx);
}

/**
 * Maps a square (`a1..h8`) to visual grid coordinates `(col, row)` in `0..7`
 * where `(0, 0)` is the top-left square rendered on screen.
 */
export function squareToVisualGrid(
  sq: string,
  orientation: BoardOrientation,
): { col: number; row: number } | null {
  const idx = SQUARE_TO_INDEX.get(sq);
  if (idx === undefined) return null;
  const file = idx & 7;
  const rank = idx >> 3;
  return orientation === 'white' ? { col: file, row: 7 - rank } : { col: 7 - file, row: rank };
}

/**
 * Maps visual grid coordinates `(col, row)` in `0..7` (top-left origin) back to a square index `0..63`.
 */
export function visualGridToIndex(col: number, row: number, orientation: BoardOrientation): number {
  if (col < 0 || col > 7 || row < 0 || row > 7) return -1;
  const file = orientation === 'white' ? col : 7 - col;
  const rank = orientation === 'white' ? 7 - row : row;
  return (rank << 3) | file;
}

/**
 * Maps visual grid coordinates `(col, row)` in `0..7` (top-left origin) back to `SquareName`.
 */
export function visualGridToSquare(
  col: number,
  row: number,
  orientation: BoardOrientation,
): SquareName | null {
  const idx = visualGridToIndex(col, row, orientation);
  return idx >= 0 ? ALL_SQUARES[idx] : null;
}

/**
 * Returns the visual square order (`length = 64`) in CSS Grid reading order (top-left to bottom-right).
 */
export function getVisualSquareOrder(orientation: BoardOrientation): readonly SquareName[] {
  const out: SquareName[] = new Array(64);
  let k = 0;
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      out[k++] = ALL_SQUARES[visualGridToIndex(col, row, orientation)];
    }
  }
  return out;
}

/**
 * Maps a square to its center point in board-wide SVG coordinate space (`0..boardUnits`, default `800`).
 */
export function squareToBoardCenter(
  sq: string,
  orientation: BoardOrientation,
  boardUnits = 800,
): { x: number; y: number } | null {
  const grid = squareToVisualGrid(sq, orientation);
  if (!grid) return null;
  const cell = boardUnits / 8;
  return {
    x: (grid.col + 0.5) * cell,
    y: (grid.row + 0.5) * cell,
  };
}

/**
 * Maps a square index `0..63` to its center point in board-wide SVG coordinate space (`0..boardUnits`).
 */
export function indexToBoardCenter(
  index: number,
  orientation: BoardOrientation,
  boardUnits = 800,
): { x: number; y: number } {
  const file = index & 7;
  const rank = index >> 3;
  const col = orientation === 'white' ? file : 7 - file;
  const row = orientation === 'white' ? 7 - rank : rank;
  const cell = boardUnits / 8;
  return {
    x: (col + 0.5) * cell,
    y: (row + 0.5) * cell,
  };
}

/**
 * O(1) bounding-rect pointer hit-testing: converts viewport `(clientX, clientY)` against a board rect
 * into the hovered `SquareName`, or `null` when outside the board bounds.
 */
export function clientPointToSquare(
  clientX: number,
  clientY: number,
  rect: Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>,
  orientation: BoardOrientation,
): SquareName | null {
  if (rect.width <= 0 || rect.height <= 0) return null;
  const rx = clientX - rect.left;
  const ry = clientY - rect.top;
  if (rx < 0 || ry < 0 || rx >= rect.width || ry >= rect.height) {
    return null;
  }
  const col = Math.min(7, Math.max(0, Math.floor((rx / rect.width) * 8)));
  const row = Math.min(7, Math.max(0, Math.floor((ry / rect.height) * 8)));
  return visualGridToSquare(col, row, orientation);
}
