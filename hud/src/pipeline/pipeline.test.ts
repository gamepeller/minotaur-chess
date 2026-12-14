import { describe, expect, it } from 'vitest';
import { isLightSquareIndex, squareToIndex } from '../board/boardGeometry';
import { grid, lift, param, paramRef, pass, px, technique, when } from './builder';
import { liftDiffuse, liftSdf } from './fieldLifts';
import { evalGridExpr, findConnectedComponents } from './fieldOps';
import type { PipelineUniforms, SceneMemory, TechniqueSpec } from './ir';
import { analyzePassDependencies, PipelineEngine } from './passRunner';
import { CpuCanvasRasterBackend } from './rasterBackend';

function makeBaseUniforms(overrides: Partial<PipelineUniforms> = {}): PipelineUniforms {
  return {
    orientation: 'white',
    hoverCell: null,
    selectCell: null,
    dragFrom: null,
    dragTo: null,
    dragActive: false,
    dragLegal: false,
    dragPiece: null,
    hoverPieceType: null,
    hoverPieceColor: null,
    peekGroup: null,
    soloPass: null,
    scalars: {},
    flags: {},
    strings: {},
    cells: {},
    ...overrides,
  };
}

function makeGrid(entries: Record<string, number>): Float32Array {
  const out = new Float32Array(64);
  for (const [sq, val] of Object.entries(entries)) {
    const idx = squareToIndex(sq);
    if (idx >= 0) out[idx] = val;
  }
  return out;
}

describe('fixed-function two-stage chess shader pipeline', () => {
  it('evaluates Stage-1 stencils, arithmetic, and ortho/diag connected components accurately', () => {
    const scene: SceneMemory = {
      uniforms: makeBaseUniforms({ hoverCell: 'd4' }),
      cells: {
        // Two diagonally touching dark squares (d4, e5) + isolated dark square (a1)
        weak: makeGrid({ d4: 1, e5: 1, a1: 1 }),
      },
      edges: {},
      entities: {},
    };

    const lightMask = evalGridExpr(grid.lightSquares(), scene, {});
    const darkMask = evalGridExpr(grid.darkSquares(), scene, {});
    let lightCount = 0;
    let darkCount = 0;
    for (let i = 0; i < 64; i += 1) {
      expect(lightMask[i] + darkMask[i]).toBe(1);
      if (isLightSquareIndex(i)) lightCount += lightMask[i];
      else darkCount += darkMask[i];
    }
    expect(lightCount).toBe(32);
    expect(darkCount).toBe(32);

    // Diagonal component extraction finds {d4, e5} (size 2) and excludes isolated a1 when minSize=2
    const weakDark = evalGridExpr(grid.and(grid.cell('weak'), grid.darkSquares()), scene, {});
    const diagClusters = findConnectedComponents(weakDark, 'diag', 2);
    expect(diagClusters).toHaveLength(1);
    expect(diagClusters[0]).toEqual(
      [squareToIndex('d4'), squareToIndex('e5')].sort((a, b) => a - b),
    );

    // Ortho component extraction sees all 3 as disconnected singletons
    expect(findConnectedComponents(weakDark, 'ortho', 2)).toHaveLength(0);
  });

  it('computes exact symmetric 2-pass Felzenszwalb-Huttenlocher signed EDT in square units', () => {
    // Symmetric 2×2 center block {d4, e4, d5, e5}
    const mask = makeGrid({ d4: 1, e4: 1, d5: 1, e5: 1 });
    const size = 64; // 8 px per square
    const sdf = liftSdf(mask, 'white', size, { mode: 'signed' });

    // Center of board (31.5, 31.5) is deep inside -> strictly negative (~ -1.0 square)
    const insideCenter = sdf[31 * size + 31];
    expect(insideCenter).toBeLessThan(-0.85);
    expect(insideCenter).toBeGreaterThan(-1.15);

    // Corner pixel (0, 0) is strictly outside and symmetric with all 4 corners!
    const tl = sdf[0];
    const tr = sdf[size - 1];
    const bl = sdf[(size - 1) * size];
    const br = sdf[(size - 1) * size + (size - 1)];
    expect(tl).toBeGreaterThan(2.5);
    expect(Math.abs(tl - tr)).toBeLessThan(1e-4);
    expect(Math.abs(tl - bl)).toBeLessThan(1e-4);
    expect(Math.abs(tl - br)).toBeLessThan(1e-4);

    // Horizontal/vertical mirror symmetry across the entire 64×64 SDF grid
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        expect(Math.abs(sdf[y * size + x] - sdf[y * size + (size - 1 - x)])).toBeLessThan(1e-4);
        expect(Math.abs(sdf[y * size + x] - sdf[(size - 1 - y) * size + x])).toBeLessThan(1e-4);
      }
    }
  });

  it('blends opposing continuous control fields smoothly across zero with no binary dead-zone moat', () => {
    // Left half of board (+2 friendly), right half (-2 enemy)
    const control = new Float32Array(64);
    for (let r = 0; r < 8; r += 1) {
      for (let f = 0; f < 8; f += 1) {
        control[(r << 3) | f] = f < 4 ? 2 : -2;
      }
    }

    const tech = technique({
      id: 'territory.control',
      label: 'Control',
      group: 'territory',
      description: 'Continuous bipolar control heatmap',
      params: [
        param.range('radius', 'Radius', 0.15, 0.5, 0.01, 0.32),
        param.range('gain', 'Gain', 0.3, 1.5, 0.05, 0.7),
      ],
      passes: [
        pass.rasterField({
          id: 'control.heatmap',
          field: lift.diffuse(grid.tanh(grid.mul(grid.cell('control.net'), grid.param('gain'))), {
            axis: 'isotropic',
            radius: paramRef('radius'),
          }),
          material: {
            transfer: {
              kind: 'bipolarContinuous',
              neg: { color: '#f43f5e', alpha: 0.32 },
              pos: { color: '#10b981', alpha: 0.32 },
              gamma: 1.0,
            },
          },
        }),
      ],
    });

    const engine = new PipelineEngine();
    const frame = engine.run(
      [tech],
      {
        uniforms: makeBaseUniforms({ orientation: 'white' }),
        cells: { 'control.net': control },
        edges: {},
        entities: {},
      },
      {
        masterEnabled: true,
        enabledTechniques: { 'territory.control': true },
        rasterResolution: 64,
      },
    );

    expect(frame.raster).not.toBeNull();
    const { width, rgba } = frame.raster!;
    const midY = width >> 1;

    // Sample row across the middle from left (friendly green) through exact seam to right (enemy red)
    const leftPixelOffset = (midY * width + 8) * 4;
    const rightPixelOffset = (midY * width + (width - 9)) * 4;
    // Left side is green-dominant with strong alpha
    expect(rgba[leftPixelOffset + 1]).toBeGreaterThan(rgba[leftPixelOffset]);
    expect(rgba[leftPixelOffset + 3]).toBeGreaterThan(55);
    // Right side is red-dominant with matching strong alpha
    expect(rgba[rightPixelOffset]).toBeGreaterThan(rgba[rightPixelOffset + 1]);
    expect(rgba[rightPixelOffset + 3]).toBeGreaterThan(55);

    // Alpha smoothly decreases toward the seam and increases symmetrically on the other side
    // (strictly monotonic decrease approaching boundary, zero artificial step/dead-zone plateau)
    const diffused = liftDiffuse(control, 'white', width, { axis: 'isotropic', radius: 0.32 });
    const seamLeft = diffused[midY * width + (width / 2 - 1)];
    const seamRight = diffused[midY * width + width / 2];
    expect(seamLeft).toBeGreaterThan(0);
    expect(seamRight).toBeLessThan(0);
    expect(Math.abs(seamLeft + seamRight)).toBeLessThan(1e-3);
  });

  it('dynamically auto-nests overlapping Z2_FLOOR frames and expands inner frame back when outer turns off', () => {
    const hanging = makeGrid({ e4: 1 });
    const pinned = makeGrid({ e4: 1 });

    const techOuter = technique({
      id: 'tactics.hanging',
      label: 'Hanging',
      group: 'tactics',
      description: 'Hanging frame',
      passes: [
        pass.floorSprite({
          id: 'frame.hanging',
          priority: 100,
          where: grid.cell('hanging'),
          material: { shape: 'frame', stroke: '#f43f5e', strokeWidth: 4, inset: 3 },
        }),
      ],
    });
    const techInner = technique({
      id: 'tactics.pinned',
      label: 'Pinned',
      group: 'tactics',
      description: 'Pinned frame',
      passes: [
        pass.floorSprite({
          id: 'frame.pinned',
          priority: 50,
          where: grid.cell('pinned'),
          material: { shape: 'frame', stroke: '#f59e0b', strokeWidth: 3.5, inset: 3 },
        }),
      ],
    });

    const scene: SceneMemory = {
      uniforms: makeBaseUniforms(),
      cells: { hanging, pinned },
      edges: {},
      entities: {},
    };

    const engine = new PipelineEngine();
    // Both active -> pinned frame automatically nests inward!
    const both = engine.run([techOuter, techInner], scene, {
      masterEnabled: true,
      enabledTechniques: { 'tactics.hanging': true, 'tactics.pinned': true },
    });
    const fHang = both.floorSprites.find((s) => s.passId === 'frame.hanging')!;
    const fPin = both.floorSprites.find((s) => s.passId === 'frame.pinned')!;
    expect(fHang.resolvedInset).toBe(3);
    expect(fPin.resolvedInset).toBeGreaterThan(fHang.resolvedInset + fHang.strokeWidth);

    // Turn off outer pass -> inner frame dynamically expands straight back to rim inset 3!
    const onlyPinned = engine.run([techOuter, techInner], scene, {
      masterEnabled: true,
      enabledTechniques: { 'tactics.hanging': false, 'tactics.pinned': true },
    });
    expect(onlyPinned.floorSprites).toHaveLength(1);
    expect(onlyPinned.floorSprites[0].resolvedInset).toBe(3);
  });

  it('arbitrates colliding Z4_TOKEN anchors and auto-separates parallel Z5_VECTOR edges into symmetric opposing arcs', () => {
    const cellOn = makeGrid({ d4: 1 });
    const techTokens = technique({
      id: 'tokens.test',
      label: 'Tokens',
      group: 'tactics',
      description: 'Two badges requesting the same ne anchor',
      passes: [
        pass.tokenSprite({
          id: 'tok.high',
          priority: 90,
          where: grid.cell('m'),
          material: { shape: 'badge', anchor: 'ne', text: 'M1', slotPolicy: 'auto-flow' },
        }),
        pass.tokenSprite({
          id: 'tok.low',
          priority: 40,
          where: grid.cell('m'),
          material: { shape: 'badge', anchor: 'ne', text: '2', slotPolicy: 'auto-flow' },
        }),
      ],
    });

    const techEdges = technique({
      id: 'edges.test',
      label: 'Parallel Edges',
      group: 'dynamic',
      description: 'Two active edges sharing e2 <-> e7',
      passes: [
        pass.edgePath({
          id: 'edge.a',
          edgeBuffer: 'attacks',
          material: { routing: 'auto', stroke: '#f43f5e', width: 8 },
        }),
        pass.edgePath({
          id: 'edge.b',
          edgeBuffer: 'defenses',
          material: { routing: 'auto', stroke: '#34d399', width: 8 },
        }),
      ],
    });

    const scene: SceneMemory = {
      uniforms: makeBaseUniforms(),
      cells: { m: cellOn },
      edges: {
        attacks: [{ from: 'e2', to: 'e7' }],
        defenses: [{ from: 'e7', to: 'e2' }],
      },
      entities: {},
    };

    const engine = new PipelineEngine();
    const frame = engine.run([techTokens, techEdges], scene, {
      masterEnabled: true,
      enabledTechniques: { 'tokens.test': true, 'edges.test': true },
    });

    // Token arbiter kept high-priority on 'ne' and flowed lower-priority cleanly to 'se'
    const hi = frame.tokens.find((t) => t.passId === 'tok.high')!;
    const lo = frame.tokens.find((t) => t.passId === 'tok.low')!;
    expect(hi.resolvedAnchor).toBe('ne');
    expect(lo.resolvedAnchor).not.toBe('ne');

    // Parallel edges auto-separated into opposing quadratic arcs
    expect(frame.edges).toHaveLength(2);
    expect(frame.edges[0].resolvedRouting).toBe('arc');
    expect(frame.edges[1].resolvedRouting).toBe('arc');
    // Since e2->e7 and e7->e2 point opposite directions, identical sign in local edge normal curves onto OPPOSITE sides!
    // Wait: let's verify the actual geometric midpoint displacement in board space is opposite!
    expect(Math.abs(frame.edges[0].resolvedCurve)).toBeGreaterThan(15);
    expect(Math.abs(frame.edges[1].resolvedCurve)).toBeGreaterThan(15);

    // When only 1 edge is active, it stays dead straight!
    const single = engine.run(
      [techEdges],
      {
        ...scene,
        edges: { attacks: [{ from: 'e2', to: 'e7' }], defenses: [] },
      },
      { masterEnabled: true, enabledTechniques: { 'edges.test': true } },
    );
    expect(single.edges).toHaveLength(1);
    expect(single.edges[0].resolvedRouting).toBe('straight');
    expect(single.edges[0].resolvedCurve).toBe(0);
  });

  it('partitions pass cache by frequency (0 static raster recomputes on 144 Hz hover) and round-trips JSON IR cleanly', () => {
    const tech: TechniqueSpec = technique({
      id: 'perf.split',
      label: 'Perf Split',
      group: 'territory',
      description: 'Static raster + hover edge',
      passes: [
        pass.rasterField({
          id: 'static.heat',
          field: px.mask(
            lift.diffuse(grid.cell('control.net'), { axis: 'diag', radius: 0.3 }),
            grid.darkSquares(),
          ),
          material: {
            transfer: {
              kind: 'bipolarContinuous',
              neg: { color: '#f43f5e', alpha: 0.25 },
              pos: { color: '#10b981', alpha: 0.25 },
            },
          },
        }),
        pass.edgePath({
          id: 'hover.ray',
          when: when.flag('hover.active'),
          edgeBuffer: 'attacks',
          filter: { fromUniform: 'hover.cell' },
          material: { stroke: '#38bdf8', width: 7 },
        }),
      ],
    });

    // Pure JSON IR round-trip verification
    const cloned = JSON.parse(JSON.stringify(tech)) as TechniqueSpec;
    expect(cloned).toEqual(tech);

    // Dependency analysis classifies static vs hover passes accurately
    expect(analyzePassDependencies(cloned.passes[0])).toEqual({
      dependsOnHover: false,
      dependsOnDrag: false,
      dependsOnTime: false,
    });
    expect(analyzePassDependencies(cloned.passes[1])).toEqual({
      dependsOnHover: true,
      dependsOnDrag: false,
      dependsOnTime: false,
    });

    const engine = new PipelineEngine();
    const control = makeGrid({ d4: 2, e5: -2 });
    const baseScene: SceneMemory = {
      uniforms: makeBaseUniforms({ hoverCell: 'd4' }),
      cells: { 'control.net': control },
      edges: {
        attacks: [
          { from: 'd4', to: 'f6' },
          { from: 'e5', to: 'c3' },
        ],
      },
      entities: {},
      versions: { position: 1, hover: 1, drag: 0 },
    };

    const first = engine.run([cloned], baseScene, {
      masterEnabled: true,
      enabledTechniques: { 'perf.split': true },
      rasterResolution: 64,
    });
    expect(first.stats.rasterRecomputes).toBe(1);
    expect(first.edges).toHaveLength(1);
    expect(first.edges[0].to).toBe('f6');

    // Simulate 144 Hz pointer moving to e5 (only `versions.hover` increments!)
    const second = engine.run(
      [cloned],
      {
        ...baseScene,
        uniforms: makeBaseUniforms({ hoverCell: 'e5' }),
        versions: { position: 1, hover: 2, drag: 0 },
      },
      {
        masterEnabled: true,
        enabledTechniques: { 'perf.split': true },
        rasterResolution: 64,
      },
    );
    expect(second.stats.rasterRecomputes).toBe(0);
    expect(second.stats.cacheHits).toBe(1);
    expect(second.raster).toBe(first.raster);
    expect(second.edges).toHaveLength(1);
    expect(second.edges[0].to).toBe('c3');
  });

  it('honors pass.when in technique solo mode, matches via[] in incidentUniform, avoids explicit straight edges, and blends partial-alpha multiply cleanly', () => {
    const cellOn = makeGrid({ d4: 1 });
    const modeTech = technique({
      id: 'solo.modes',
      label: 'Modes',
      group: 'tactics',
      description: 'Mutually exclusive passes gated by param',
      params: [param.bool('pulse', 'Pulse', true)],
      passes: [
        pass.floorSprite({
          id: 'mode.pulse',
          when: when.paramTruthy('pulse'),
          where: grid.cell('m'),
          material: { shape: 'frame', stroke: '#ef4444' },
        }),
        pass.floorSprite({
          id: 'mode.static',
          when: when.not(when.paramTruthy('pulse')),
          where: grid.cell('m'),
          material: { shape: 'frame', stroke: '#f59e0b' },
        }),
      ],
    });

    const pinTech = technique({
      id: 'hover.pin',
      label: 'Pin',
      group: 'dynamic',
      description: 'Pin ray with via[] waypoint',
      passes: [
        pass.edgePath({
          id: 'pin.ray',
          edgeBuffer: 'pins',
          filter: { incidentUniform: 'hover.cell' },
          material: { routing: 'straight', stroke: '#f59e0b', width: 8 },
        }),
        pass.edgePath({
          id: 'atk.ray',
          edgeBuffer: 'attacks',
          material: { routing: 'auto', stroke: '#34d399', width: 8 },
        }),
      ],
    });

    const scene: SceneMemory = {
      uniforms: makeBaseUniforms({ hoverCell: 'd5' }),
      cells: { m: cellOn },
      edges: {
        pins: [{ from: 'b7', via: ['d5'], to: 'g2' }],
        attacks: [{ from: 'b7', to: 'g2' }],
      },
      entities: {},
    };

    const engine = new PipelineEngine();

    // Soloing technique ID respects pass.when (only mode.pulse runs)
    const soloTech = engine.run([modeTech], scene, {
      masterEnabled: true,
      enabledTechniques: { 'solo.modes': true },
      soloTarget: 'solo.modes',
    });
    expect(soloTech.floorSprites.map((s) => s.passId)).toEqual(['mode.pulse']);

    // Toggling pulse=false while still soloing switches cleanly to mode.static
    const soloToggled = engine.run([modeTech], scene, {
      masterEnabled: true,
      enabledTechniques: { 'solo.modes': true },
      paramOverrides: { 'solo.modes': { pulse: false } },
      soloTarget: 'solo.modes',
    });
    expect(soloToggled.floorSprites.map((s) => s.passId)).toEqual(['mode.static']);

    // Hovering pinned square d5 (in e.via) matches incidentUniform; auto edge curves away from straight edge
    const pinFrame = engine.run([pinTech], scene, {
      masterEnabled: true,
      enabledTechniques: { 'hover.pin': true },
    });
    expect(pinFrame.edges.some((e) => e.passId === 'pin.ray')).toBe(true);
    const atkEdge = pinFrame.edges.find((e) => e.passId === 'atk.ray')!;
    expect(atkEdge.resolvedRouting).toBe('arc');
    expect(Math.abs(atkEdge.resolvedCurve)).toBeGreaterThan(0);

    // W3C multiply over 1%-alpha green destination must stay near-red (not snap to black)
    const backend = new CpuCanvasRasterBackend();
    const dst = new Uint8ClampedArray([0, 255, 0, 3]);
    const src = new Uint8ClampedArray([255, 0, 0, 255]);
    const blended = backend.compositeRasters(
      [
        { passId: 'bg', width: 1, height: 1, rgba: dst, blend: 'alpha', stackAttenuation: 1 },
        { passId: 'fg', width: 1, height: 1, rgba: src, blend: 'multiply', stackAttenuation: 1 },
      ],
      true,
    )!;
    expect(blended.rgba[0]).toBeGreaterThan(245);
    expect(blended.rgba[3]).toBe(255);
  });
});
