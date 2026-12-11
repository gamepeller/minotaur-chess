import { describe, expect, it } from 'vitest';
import {
  buildIslandPerimeterPath,
  computeIslandGeometry,
  coordsToSquare,
  parseSquareCoords,
  squareToVisualGrid,
} from './squareGeometry';

describe('squareGeometry', () => {
  it('parses algebraic squares and maps to visual grid coordinates for both orientations', () => {
    expect(parseSquareCoords('a1')).toEqual({ file: 0, rank: 0 });
    expect(parseSquareCoords('h8')).toEqual({ file: 7, rank: 7 });
    expect(parseSquareCoords('z9')).toBeNull();
    expect(coordsToSquare(4, 3)).toBe('e4');
    expect(coordsToSquare(8, 0)).toBeNull();

    expect(squareToVisualGrid('a8', 'white')).toEqual({ col: 0, row: 0 });
    expect(squareToVisualGrid('h1', 'white')).toEqual({ col: 7, row: 7 });
    expect(squareToVisualGrid('a8', 'black')).toEqual({ col: 7, row: 7 });
    expect(squareToVisualGrid('h1', 'black')).toEqual({ col: 0, row: 0 });
  });

  it('computes outer-perimeter-only island masks with concave corner joins and orientation mirroring', () => {
    expect(computeIslandGeometry('e4', new Set(['d4']), 'white')).toBeNull();

    // 1x1 isolated square has all 4 edges exposed and no concave corners
    const single = computeIslandGeometry('e4', new Set(['e4']), 'white');
    expect(single).toEqual({
      edges: { top: true, right: true, bottom: true, left: true },
      concaveCorners: { topLeft: false, topRight: false, bottomRight: false, bottomLeft: false },
    });

    // 2x2 block has zero shared interior edges
    const block = new Set(['d4', 'e4', 'd5', 'e5']);
    expect(computeIslandGeometry('d5', block, 'white')?.edges).toEqual({
      top: true,
      right: false,
      bottom: false,
      left: true,
    });
    expect(computeIslandGeometry('e4', block, 'white')?.edges).toEqual({
      top: false,
      right: true,
      bottom: true,
      left: false,
    });
    // Flipping to black rotates visual edges 180 degrees
    expect(computeIslandGeometry('d5', block, 'black')?.edges).toEqual({
      top: false,
      right: true,
      bottom: true,
      left: false,
    });

    // L-shaped island {d4, e4, d5} produces a concave top-right join on d4 (white view)
    const lShape = new Set(['d4', 'e4', 'd5']);
    const d4Geom = computeIslandGeometry('d4', lShape, 'white')!;
    expect(d4Geom.edges).toEqual({ top: false, right: false, bottom: true, left: true });
    expect(d4Geom.concaveCorners).toEqual({
      topLeft: false,
      topRight: true,
      bottomRight: false,
      bottomLeft: false,
    });
    expect(buildIslandPerimeterPath(d4Geom)).toContain('L 98.4 1.6 L 100 1.6');
  });
});
