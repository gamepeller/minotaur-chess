import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { CompositedEdgePath, CompositedFloorSprite } from '../pipeline/ir';
import { FloorSvgLayer } from '../pipeline/renderers/FloorSvgLayer';
import { VectorSvgLayer } from '../pipeline/renderers/VectorSvgLayer';
import { DEFAULT_BOARD_COLORS } from './boardColors';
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
import { ChessBoardStage } from './ChessBoardStage';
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

  it('never applies board-relative percentage padding to 12.5% piece wrappers and fills pieces near 100% of square', () => {
    const html = renderToStaticMarkup(
      createElement(ChessBoardStage, {
        position: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        orientation: 'white',
        boardColors: DEFAULT_BOARD_COLORS,
      }),
    );
    // Percentage padding (`p-[...%]`) on a 12.5% child scales against the full board width and shrinks pieces!
    expect(html).not.toMatch(/data-piece-square="[^"]+"[^>]*class="[^"]*p-\[\d/);
    expect(html).toContain('h-[98%] w-[98%]');
  });

  it('keeps radial boost/strike floor marks strictly bounded inside their 100x100 square cell', () => {
    for (const glyph of ['chevron', 'bolt', 'diamond'] as const) {
      const sprite: CompositedFloorSprite = {
        id: `test:${glyph}`,
        passId: 'radial.test',
        priority: 40,
        cellIndex: squareToIndex('d4'),
        shape: 'radial',
        inset: 0,
        resolvedInset: 0,
        radius: 0,
        strokeWidth: 2,
        linecap: 'round',
        backingOpacity: 0,
        opacity: 1,
        cornerLength: 0,
        glowSpread: 0,
        glyph,
        stroke: '#34d399',
        fill: '#34d399',
        glyphStroke: '#064e3b',
        animation: 'none',
      };
      const svg = renderToStaticMarkup(
        createElement(FloorSvgLayer, { orientation: 'white', sprites: [sprite] }),
      );
      // Extract all path/polygon coordinates inside the local 100x100 square <g>
      const dMatches = [...svg.matchAll(/(?:d|points)="([^"]+)"/g)].map((m) => m[1]);
      expect(dMatches.length).toBeGreaterThanOrEqual(8);
      for (const expr of dMatches) {
        // Strip SVG arc flags (`A rx ry rot large sweep x y`) and verify every coordinate stays in [5..95]
        const tokens = expr.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
        for (const n of tokens) {
          // Allow 0/1 arc sweep flags, otherwise every coordinate/radius must be strictly within [5..95]
          if (n === 0 || n === 1) continue;
          expect(n).toBeGreaterThanOrEqual(5);
          expect(n).toBeLessThanOrEqual(95);
        }
      }
    }
  });

  it('renders live draftUserArrow previews and dims matching committed arrows when toggling off', () => {
    const previewHtml = renderToStaticMarkup(
      createElement(VectorSvgLayer, {
        orientation: 'white',
        edges: [],
        userArrows: [],
        draftUserArrow: { from: 'e2', to: 'e4', color: '#f59e0b', preview: true },
      }),
    );
    expect(previewHtml).toContain('data-user-arrow-preview="e2-e4"');

    const toggleOffHtml = renderToStaticMarkup(
      createElement(VectorSvgLayer, {
        orientation: 'white',
        edges: [],
        userArrows: [{ from: 'e2', to: 'e4', color: '#f59e0b' }],
        draftUserArrow: { from: 'e2', to: 'e4', color: '#f59e0b', preview: true },
      }),
    );
    expect(toggleOffHtml).toContain('data-user-arrow="e2-e4"');
    expect(toggleOffHtml).toContain('opacity="0.35"');
    expect(toggleOffHtml).not.toContain('data-user-arrow-preview');
  });

  it('outlines vector terminators (arrow, dot, diamond, bar, and tail dot) with matching halo silhouettes across all routing modes', () => {
    const baseEdge: Omit<
      CompositedEdgePath,
      'id' | 'head' | 'tail' | 'resolvedRouting' | 'resolvedCurve' | 'via'
    > = {
      passId: 'test.vec',
      from: 'd4',
      to: 'f6',
      routing: 'straight',
      arcCurve: 0,
      stroke: '#34d399',
      width: 8,
      opacity: 0.88,
      linecap: 'round',
      halo: '#0a0a0c',
      haloWidth: 13,
      animation: 'none',
    };

    const edges: CompositedEdgePath[] = [
      {
        ...baseEdge,
        id: 'e-arrow',
        head: 'arrow',
        tail: 'dot',
        resolvedRouting: 'straight',
        resolvedCurve: 0,
      },
      {
        ...baseEdge,
        id: 'e-dot',
        head: 'dot',
        tail: 'none',
        resolvedRouting: 'arc',
        resolvedCurve: 26,
      },
      {
        ...baseEdge,
        id: 'e-diamond',
        head: 'diamond',
        tail: 'none',
        resolvedRouting: 'elbow',
        resolvedCurve: 0,
      },
      {
        ...baseEdge,
        id: 'e-bar-via',
        via: ['e5'],
        head: 'bar',
        tail: 'none',
        resolvedRouting: 'straight',
        resolvedCurve: 0,
      },
    ];

    const svg = renderToStaticMarkup(
      createElement(VectorSvgLayer, { orientation: 'white', edges }),
    );
    expect(svg).toContain('data-vector-cap-halo="arrow"');
    expect(svg).toContain('data-vector-cap-halo="tail-dot"');
    expect(svg).toContain('data-vector-cap-halo="dot"');
    expect(svg).toContain('data-vector-cap-halo="diamond"');
    expect(svg).toContain('data-vector-cap-halo="bar"');
  });
});
