import { describe, expect, it } from 'vitest';
import {
  ALL_SQUARES,
  clientPointToSquare,
  getVisualSquareOrder,
  indexToSquare,
  isLightSquare,
  squareToBoardCenter,
  squareToIndex,
  squareToVisualGrid,
  visualGridToSquare,
} from './boardGeometry';
import { ALL_PIECE_CODES, parseFenPlacement } from './fenPlacement';
import { getPieceDataUri, getPieceSvgMarkup, PIECE_SET_LIST } from './pieceSets';

describe('hud native board geometry, FEN field-0 parser & permissive piece sets', () => {
  it('maps all 64 squares bijectively across index, visual grid, and O(1) hit-testing in both orientations', () => {
    expect(ALL_SQUARES).toHaveLength(64);
    expect(ALL_SQUARES[0]).toBe('a1');
    expect(ALL_SQUARES[7]).toBe('h1');
    expect(ALL_SQUARES[56]).toBe('a8');
    expect(ALL_SQUARES[63]).toBe('h8');

    expect(isLightSquare('a1')).toBe(false);
    expect(isLightSquare('h1')).toBe(true);
    expect(isLightSquare('a8')).toBe(true);
    expect(isLightSquare('h8')).toBe(false);

    const rect = { left: 100, top: 50, width: 400, height: 400 };
    for (const orientation of ['white', 'black'] as const) {
      const order = getVisualSquareOrder(orientation);
      expect(order).toHaveLength(64);
      expect(new Set(order).size).toBe(64);

      for (let i = 0; i < 64; i += 1) {
        const sq = indexToSquare(i);
        expect(squareToIndex(sq)).toBe(i);
        const grid = squareToVisualGrid(sq, orientation);
        expect(grid).not.toBeNull();
        expect(visualGridToSquare(grid!.col, grid!.row, orientation)).toBe(sq);

        // Hit-test exact square center
        const cx = rect.left + (grid!.col + 0.5) * (rect.width / 8);
        const cy = rect.top + (grid!.row + 0.5) * (rect.height / 8);
        expect(clientPointToSquare(cx, cy, rect, orientation)).toBe(sq);

        // SVG center matches col/row * 100 + 50
        const svgPt = squareToBoardCenter(sq, orientation, 800);
        expect(svgPt).toEqual({ x: (grid!.col + 0.5) * 100, y: (grid!.row + 0.5) * 100 });
      }

      // Out-of-bounds pointer returns null cleanly
      expect(clientPointToSquare(rect.left - 1, rect.top + 10, rect, orientation)).toBeNull();
      expect(
        clientPointToSquare(rect.left + rect.width + 1, rect.top + 10, rect, orientation),
      ).toBeNull();
      expect(clientPointToSquare(rect.left + 10, rect.top - 1, rect, orientation)).toBeNull();
      expect(
        clientPointToSquare(rect.left + 10, rect.top + rect.height + 1, rect, orientation),
      ).toBeNull();
    }
  });

  it('parses standard startpos AND kingless synthetic probe placements without throwing', () => {
    const startpos = parseFenPlacement('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    expect(startpos.size).toBe(32);
    expect(startpos.get('e1')).toBe('wK');
    expect(startpos.get('e8')).toBe('bK');
    expect(startpos.get('a2')).toBe('wP');
    expect(startpos.get('h7')).toBe('bP');
    expect(startpos.has('e4')).toBe(false);

    // Kingless partial 2-piece probe placement (used by swatches/tests)
    const probe = parseFenPlacement('8/8/8/4p3/3B4/8/8/8');
    expect(probe.size).toBe(2);
    expect(probe.get('d4')).toBe('wB');
    expect(probe.get('e5')).toBe('bP');

    // Empty / malformed gracefully yields empty map
    expect(parseFenPlacement('').size).toBe(0);
  });

  it('provides complete valid SVG data URIs for all 12 piece codes across every built-in permissive piece set', () => {
    expect(PIECE_SET_LIST.map((p) => p.id)).toEqual(['chessnut', 'spatial']);
    for (const setMeta of PIECE_SET_LIST) {
      for (const code of ALL_PIECE_CODES) {
        const markup = getPieceSvgMarkup(setMeta.id, code);
        expect(markup.startsWith('<svg ')).toBe(true);
        expect(markup.endsWith('</svg>')).toBe(true);
        expect(markup).toContain('viewBox=');
        const uri = getPieceDataUri(setMeta.id, code);
        expect(uri.startsWith('data:image/svg+xml;utf8,')).toBe(true);
      }
    }
  });
});
