import {
  STENCIL_CENTER_4,
  STENCIL_DARK_SQUARES,
  STENCIL_LIGHT_SQUARES,
  squareToIndex,
} from '@minotaur-chess/hud';

export { STENCIL_CENTER_4, STENCIL_DARK_SQUARES, STENCIL_LIGHT_SQUARES };

const SINGLE_SQUARE_MASKS = new Map<string, Float32Array>();

/**
 * Returns a cached 64-square binary Float32Array spotlight mask for a single algebraic square.
 */
export function getSingleSquareMask(sq: string): Float32Array | null {
  const cached = SINGLE_SQUARE_MASKS.get(sq);
  if (cached) return cached;
  const idx = squareToIndex(sq);
  if (idx < 0) return null;
  const mask = new Float32Array(64);
  mask[idx] = 1;
  SINGLE_SQUARE_MASKS.set(sq, mask);
  return mask;
}

/**
 * Builds a 64-square binary Float32Array spotlight mask from any list of algebraic squares.
 * Returns `null` when no valid squares are provided.
 */
export function buildSquareMask(
  squares: readonly string[] | null | undefined,
): Float32Array | null {
  if (!squares || squares.length === 0) return null;
  if (squares.length === 1) {
    return getSingleSquareMask(squares[0]);
  }
  const mask = new Float32Array(64);
  let count = 0;
  for (const sq of squares) {
    const idx = squareToIndex(sq);
    if (idx >= 0) {
      mask[idx] = 1;
      count += 1;
    }
  }
  return count > 0 ? mask : null;
}
