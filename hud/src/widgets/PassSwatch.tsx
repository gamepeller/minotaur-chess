import { memo, useMemo } from 'react';
import { squareToIndex } from '../board/boardGeometry';
import type {
  EdgeRecord,
  EntityRecord,
  ParamValues,
  SceneMemory,
  TechniqueSpec,
} from '../pipeline/ir';
import { PipelineEngine } from '../pipeline/passRunner';
import { FieldCanvasLayer } from '../pipeline/renderers/FieldCanvasLayer';
import { FloorSvgLayer } from '../pipeline/renderers/FloorSvgLayer';
import { RegionSvgLayer } from '../pipeline/renderers/RegionSvgLayer';
import { type TokenIconRegistry, TokenOverlayLayer } from '../pipeline/renderers/TokenOverlayLayer';
import { VectorSvgLayer } from '../pipeline/renderers/VectorSvgLayer';

export interface PassSwatchProps {
  technique: TechniqueSpec;
  passId?: string;
  paramOverrides?: ParamValues;
  tokenIcons?: TokenIconRegistry;
  lightSquare?: string;
  darkSquare?: string;
  className?: string;
}

const DEFAULT_PROBE_ENTITIES: readonly EntityRecord[] = [
  { id: 'wB-d4', cell: 'd4', sprite: 'wB', type: 'B', color: 'w', attrs: { quality: 'good' } },
  { id: 'wP-e5', cell: 'e5', sprite: 'wP', type: 'P', color: 'w' },
  { id: 'bN-e4', cell: 'e4', sprite: 'bN', type: 'N', color: 'b' },
];

function buildProbeScene(technique: TechniqueSpec): SceneMemory {
  const probe = technique.swatchProbe;
  const cells: Record<string, Float32Array> = {};

  if (probe?.cellValues) {
    for (const [bufName, sqMap] of Object.entries(probe.cellValues)) {
      const arr = new Float32Array(64);
      for (const [sq, val] of Object.entries(sqMap)) {
        const idx = squareToIndex(sq);
        if (idx >= 0) arr[idx] = val;
      }
      cells[bufName] = arr;
    }
  }

  const edges: Record<string, readonly EdgeRecord[]> = probe?.edges ?? {};
  const entities: Record<string, readonly EntityRecord[]> = {
    'board.pieces': probe?.entities ?? DEFAULT_PROBE_ENTITIES,
  };

  return {
    uniforms: {
      orientation: 'white',
      hoverCell: probe?.cells?.['hover.cell'] ?? 'd4',
      selectCell: null,
      dragFrom: probe?.cells?.['drag.from'] ?? 'd4',
      dragTo: probe?.cells?.['drag.to'] ?? 'e5',
      dragActive: Boolean(probe?.flags?.['drag.active']),
      dragLegal: Boolean(probe?.flags?.['drag.legal']),
      dragPiece: 'wN',
      hoverPieceType: 'B',
      hoverPieceColor: 'w',
      peekGroup: null,
      soloPass: null,
      scalars: {},
      flags: probe?.flags ?? {},
      strings: probe?.strings ?? {},
      cells: probe?.cells ?? {},
    },
    cells,
    edges,
    entities,
  };
}

/**
 * Live zero-drift shader swatch primitive.
 * Executes the exact `TechniqueSpec` / `PassSpec` through `PipelineEngine` against a
 * synthetic probe buffer and crops onto the central 2×2 window (`d5/e5/d4/e4`) —
 * guaranteeing every legend and Shader Lab swatch stays 100% visually identical to the live board!
 */
export const PassSwatch = memo(function PassSwatch({
  technique,
  passId,
  paramOverrides,
  tokenIcons,
  lightSquare = '#D8DCE0',
  darkSquare = '#9DA4AE',
  className = 'h-5 w-5',
}: PassSwatchProps) {
  const frame = useMemo(() => {
    const engine = new PipelineEngine();
    const scene = buildProbeScene(technique);
    const targetId = passId ?? technique.swatchProbe?.passId ?? technique.id;
    return engine.run([technique], scene, {
      masterEnabled: true,
      enabledTechniques: { [technique.id]: true },
      paramOverrides: paramOverrides ? { [technique.id]: paramOverrides } : undefined,
      soloTarget: targetId,
      rasterResolution: 64,
    });
  }, [technique, passId, paramOverrides]);

  return (
    <span
      aria-hidden="true"
      className={`relative inline-block shrink-0 overflow-hidden rounded-[3px] ring-1 ring-black/45 ${className}`}
    >
      {/* 2×2 checkerboard backing matching the central d5/e5/d4/e4 probe window */}
      <span className="absolute inset-0 grid grid-cols-2 grid-rows-2">
        <span style={{ backgroundColor: lightSquare }} />
        <span style={{ backgroundColor: darkSquare }} />
        <span style={{ backgroundColor: darkSquare }} />
        <span style={{ backgroundColor: lightSquare }} />
      </span>

      {/* Zoom the central 2×2 squares (cols 3..4, rows 3..4 of the 8×8 board) to fill the swatch */}
      <span
        className="pointer-events-none absolute block"
        style={{
          width: '400%',
          height: '400%',
          left: '-150%',
          top: '-150%',
        }}
      >
        {frame.raster && <FieldCanvasLayer raster={frame.raster} />}
        {frame.regions.length > 0 && <RegionSvgLayer orientation="white" regions={frame.regions} />}
        {frame.floorSprites.length > 0 && (
          <FloorSvgLayer orientation="white" sprites={frame.floorSprites} />
        )}
        {frame.tokens.length > 0 && (
          <TokenOverlayLayer orientation="white" tokens={frame.tokens} iconRegistry={tokenIcons} />
        )}
        {frame.edges.length > 0 && <VectorSvgLayer orientation="white" edges={frame.edges} />}
      </span>
    </span>
  );
});
