export type BoardOrientation = 'white' | 'black';

export interface SquareCoords {
  file: number;
  rank: number;
}

export interface VisualGridCoords {
  col: number;
  row: number;
}

export interface IslandEdgeMask {
  top: boolean;
  right: boolean;
  bottom: boolean;
  left: boolean;
}

export interface IslandConcaveCornerMask {
  topLeft: boolean;
  topRight: boolean;
  bottomRight: boolean;
  bottomLeft: boolean;
}

export interface IslandGeometry {
  edges: IslandEdgeMask;
  concaveCorners: IslandConcaveCornerMask;
}

export function parseSquareCoords(sq: string): SquareCoords | null {
  if (sq.length !== 2) return null;
  const file = sq.charCodeAt(0) - 97;
  const rank = sq.charCodeAt(1) - 49;
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return { file, rank };
}

export function coordsToSquare(file: number, rank: number): string | null {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return String.fromCharCode(97 + file) + String.fromCharCode(49 + rank);
}

/**
 * Maps an algebraic square to visual 0..7 grid coordinates (col: left->right, row: top->bottom)
 * respecting board orientation, for aligning continuous board-wide textures per square.
 */
export function squareToVisualGrid(
  sq: string,
  orientation: BoardOrientation = 'white',
): VisualGridCoords | null {
  const coords = parseSquareCoords(sq);
  if (!coords) return null;
  if (orientation === 'white') {
    return { col: coords.file, row: 7 - coords.rank };
  }
  return { col: 7 - coords.file, row: coords.rank };
}

/**
 * Computes visual-space outer perimeter edges and concave corner joins for a square
 * belonging to a contiguous multi-square island, respecting board orientation.
 * Only exposed exterior boundaries are marked so adjacent squares inside the same
 * island merge cleanly without internal grid borders.
 */
export function computeIslandGeometry(
  sq: string,
  memberSet: ReadonlySet<string>,
  orientation: BoardOrientation = 'white',
): IslandGeometry | null {
  if (!memberSet.has(sq)) return null;
  const coords = parseSquareCoords(sq);
  if (!coords) return null;

  const { file, rank } = coords;
  const dTop = orientation === 'white' ? 1 : -1;
  const dRight = orientation === 'white' ? 1 : -1;

  const hasNeighbor = (df: number, dr: number): boolean => {
    const neighbor = coordsToSquare(file + df, rank + dr);
    return neighbor !== null && memberSet.has(neighbor);
  };

  const hasTop = hasNeighbor(0, dTop);
  const hasBottom = hasNeighbor(0, -dTop);
  const hasRight = hasNeighbor(dRight, 0);
  const hasLeft = hasNeighbor(-dRight, 0);

  const edges: IslandEdgeMask = {
    top: !hasTop,
    right: !hasRight,
    bottom: !hasBottom,
    left: !hasLeft,
  };

  // Concave corner exists where two orthogonal neighbors ARE in the island
  // but the diagonal neighbor between them is NOT in the island.
  const concaveCorners: IslandConcaveCornerMask = {
    topLeft: hasTop && hasLeft && !hasNeighbor(-dRight, dTop),
    topRight: hasTop && hasRight && !hasNeighbor(dRight, dTop),
    bottomRight: hasBottom && hasRight && !hasNeighbor(dRight, -dTop),
    bottomLeft: hasBottom && hasLeft && !hasNeighbor(-dRight, -dTop),
  };

  return { edges, concaveCorners };
}

/**
 * Builds an SVG path (in 0..100 square coordinates) tracing ONLY the exposed
 * outer perimeter edges of a multi-square island, with subtle rounded outer
 * corners and seamless concave inner-corner joins.
 */
export function buildIslandPerimeterPath(
  geometry: IslandGeometry,
  inset = 1.6,
  cornerRadius = 8,
): string {
  const { edges, concaveCorners } = geometry;
  const max = 100 - inset;
  const rStart = inset + cornerRadius;
  const rEnd = max - cornerRadius;
  const segments: string[] = [];

  if (edges.top) {
    const x1 = edges.left ? rStart : 0;
    const x2 = edges.right ? rEnd : 100;
    segments.push(`M ${x1} ${inset} L ${x2} ${inset}`);
  }
  if (edges.bottom) {
    const x1 = edges.left ? rStart : 0;
    const x2 = edges.right ? rEnd : 100;
    segments.push(`M ${x1} ${max} L ${x2} ${max}`);
  }
  if (edges.left) {
    const y1 = edges.top ? rStart : 0;
    const y2 = edges.bottom ? rEnd : 100;
    segments.push(`M ${inset} ${y1} L ${inset} ${y2}`);
  }
  if (edges.right) {
    const y1 = edges.top ? rStart : 0;
    const y2 = edges.bottom ? rEnd : 100;
    segments.push(`M ${max} ${y1} L ${max} ${y2}`);
  }

  // Smooth convex outer corners where two exposed edges meet
  if (edges.top && edges.left) {
    segments.push(`M ${inset} ${rStart} Q ${inset} ${inset} ${rStart} ${inset}`);
  }
  if (edges.top && edges.right) {
    segments.push(`M ${rEnd} ${inset} Q ${max} ${inset} ${max} ${rStart}`);
  }
  if (edges.bottom && edges.right) {
    segments.push(`M ${max} ${rEnd} Q ${max} ${max} ${rEnd} ${max}`);
  }
  if (edges.bottom && edges.left) {
    segments.push(`M ${rStart} ${max} Q ${inset} ${max} ${inset} ${rEnd}`);
  }

  // Seamless concave inner-corner joins so L-shaped / T-shaped islands stay closed
  if (concaveCorners.topLeft) {
    segments.push(`M 0 ${inset} L ${inset} ${inset} L ${inset} 0`);
  }
  if (concaveCorners.topRight) {
    segments.push(`M ${max} 0 L ${max} ${inset} L 100 ${inset}`);
  }
  if (concaveCorners.bottomRight) {
    segments.push(`M 100 ${max} L ${max} ${max} L ${max} 100`);
  }
  if (concaveCorners.bottomLeft) {
    segments.push(`M ${inset} 100 L ${inset} ${max} L 0 ${max}`);
  }

  return segments.join(' ');
}
