import { describe, expect, it } from 'vitest';
import { computeSdfWashRgba, type SdfFieldSample } from './sdfWash';
import { squareToVisualGrid } from './squareGeometry';

describe('sdfWash', () => {
  it('generates a two-channel SDF wash with rounded convex corners, concave fillets, and mode filtering', () => {
    // L-shaped positive island {d4, e4, d5} and isolated negative square {h7}
    const samples: SdfFieldSample[] = [
      { sq: 'd4', channel: 'positive', intensity: 1.0 },
      { sq: 'e4', channel: 'positive', intensity: 1.0 },
      { sq: 'd5', channel: 'positive', intensity: 1.0 },
      { sq: 'h7', channel: 'negative', intensity: 1.0 },
    ];

    const pps = 20;
    const tex = computeSdfWashRgba(samples, 'white', 'both', { pixelsPerSquare: pps })!;
    expect(tex).not.toBeNull();
    expect(tex.size).toBe(pps * 8);

    const pixelAt = (
      texture: { size: number; rgba: Uint8ClampedArray },
      col: number,
      row: number,
      ox: number,
      oy: number,
    ) => {
      const px = col * pps + ox;
      const py = row * pps + oy;
      const idx = (py * texture.size + px) * 4;
      return {
        r: texture.rgba[idx],
        g: texture.rgba[idx + 1],
        b: texture.rgba[idx + 2],
        a: texture.rgba[idx + 3],
      };
    };

    const d5Grid = squareToVisualGrid('d5', 'white')!;
    const e5Grid = squareToVisualGrid('e5', 'white')!;
    const d4Grid = squareToVisualGrid('d4', 'white')!;
    const h7Grid = squareToVisualGrid('h7', 'white')!;

    // Center of positive d5 is emerald with full interior alpha; outer convex top-left corner is rounded to alpha 0
    const d5Center = pixelAt(tex, d5Grid.col, d5Grid.row, 10, 10);
    const d5OuterCorner = pixelAt(tex, d5Grid.col, d5Grid.row, 0, 0);
    expect(d5Center.g).toBeGreaterThan(d5Center.r);
    expect(d5Center.a).toBeGreaterThan(35);
    expect(d5OuterCorner.a).toBe(0);

    // Shared internal border between d5 and d4 stays seamlessly filled with zero seam
    const d5BottomSeam = pixelAt(tex, d5Grid.col, d5Grid.row, 10, pps - 1);
    const d4TopSeam = pixelAt(tex, d4Grid.col, d4Grid.row, 10, 0);
    expect(d5BottomSeam.a).toBeGreaterThan(35);
    expect(d4TopSeam.a).toBeGreaterThan(35);

    // Neutral e5 sits in the concave inner pocket of {d4, e4, d5}: its bottom-left pixel gets an SDF concave fillet
    const e5ConcaveFillet = pixelAt(tex, e5Grid.col, e5Grid.row, 0, pps - 1);
    const e5FarCorner = pixelAt(tex, e5Grid.col, e5Grid.row, pps - 1, 0);
    expect(e5ConcaveFillet.g).toBeGreaterThan(e5ConcaveFillet.r);
    expect(e5ConcaveFillet.a).toBeGreaterThan(0);
    expect(e5FarCorner.a).toBe(0);

    // Negative h7 renders rose in 'both' mode, disappears in 'positive' mode, and stays in 'negative' mode
    const h7Both = pixelAt(tex, h7Grid.col, h7Grid.row, 10, 10);
    expect(h7Both.r).toBeGreaterThan(h7Both.g);
    expect(h7Both.a).toBeGreaterThan(35);

    const positiveOnly = computeSdfWashRgba(samples, 'white', 'positive', {
      pixelsPerSquare: pps,
    })!;
    expect(pixelAt(positiveOnly, h7Grid.col, h7Grid.row, 10, 10).a).toBe(0);

    const negativeOnly = computeSdfWashRgba(samples, 'white', 'negative', {
      pixelsPerSquare: pps,
    })!;
    expect(pixelAt(negativeOnly, d5Grid.col, d5Grid.row, 10, 10).a).toBe(0);
    expect(computeSdfWashRgba(samples, 'white', 'none', { pixelsPerSquare: pps })).toBeNull();
    expect(computeSdfWashRgba([], 'white', 'both', { pixelsPerSquare: pps })).toBeNull();
  });

  it('supports custom RGB palettes and black-side board orientation mirroring', () => {
    const samples: SdfFieldSample[] = [{ sq: 'a1', channel: 'positive', intensity: 1.0 }];
    const pps = 16;
    const tex = computeSdfWashRgba(samples, 'black', 'positive', {
      pixelsPerSquare: pps,
      positiveRgb: [56, 189, 248],
    })!;
    expect(tex).not.toBeNull();

    // From Black's perspective, a1 sits at top-right (col=7, row=0)
    const a1Black = squareToVisualGrid('a1', 'black')!;
    const idx = ((a1Black.row * pps + 8) * tex.size + (a1Black.col * pps + 8)) * 4;
    expect(tex.rgba[idx]).toBe(56);
    expect(tex.rgba[idx + 1]).toBe(189);
    expect(tex.rgba[idx + 2]).toBe(248);
    expect(tex.rgba[idx + 3]).toBeGreaterThan(30);
  });
});
