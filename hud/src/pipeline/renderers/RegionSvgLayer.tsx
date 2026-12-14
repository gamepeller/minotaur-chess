import { memo, useId } from 'react';
import {
  type BoardOrientation,
  indexToBoardCenter,
  indexToSquare,
  squareToVisualGrid,
} from '../../board/boardGeometry';
import type { AnimationKind, RegionPolygonItem } from '../ir';

export interface RegionSvgLayerProps {
  orientation: BoardOrientation;
  regions: readonly RegionPolygonItem[];
}

function animClass(anim: AnimationKind): string {
  switch (anim) {
    case 'pulse':
      return 'minotaur-hud-anim-pulse';
    case 'marching-ants':
      return 'minotaur-hud-anim-marching-ants';
    case 'fade-in':
      return 'minotaur-hud-anim-fade-in';
    default:
      return '';
  }
}

interface VisualCell {
  col: number;
  row: number;
  key: string;
}

/**
 * Builds crisp rounded per-square outer-boundary SVG segments for an orthogonal connected-component island.
 * Adjacent cells within the same island seamlessly merge (no interior double borders).
 */
function buildOrthoIslandBoundaryPath(
  cells: readonly number[],
  orientation: BoardOrientation,
  inset: number,
  cornerRadius: number,
): string {
  const visualCells: VisualCell[] = [];
  const occupied = new Set<string>();
  for (const idx of cells) {
    const g = squareToVisualGrid(indexToSquare(idx), orientation);
    if (!g) continue;
    const key = `${g.col},${g.row}`;
    occupied.add(key);
    visualCells.push({ col: g.col, row: g.row, key });
  }

  const paths: string[] = [];
  const r = Math.min(cornerRadius, 24);

  for (const { col, row } of visualCells) {
    const hasTop = occupied.has(`${col},${row - 1}`);
    const hasRight = occupied.has(`${col + 1},${row}`);
    const hasBottom = occupied.has(`${col},${row + 1}`);
    const hasLeft = occupied.has(`${col - 1},${row}`);

    const x0 = col * 100;
    const y0 = row * 100;
    const xL = x0 + inset;
    const xR = x0 + 100 - inset;
    const yT = y0 + inset;
    const yB = y0 + 100 - inset;

    // Top exposed edge
    if (!hasTop) {
      const sx = hasLeft ? x0 : xL + r;
      const ex = hasRight ? x0 + 100 : xR - r;
      paths.push(`M ${sx} ${yT} L ${ex} ${yT}`);
    }
    // Bottom exposed edge
    if (!hasBottom) {
      const sx = hasLeft ? x0 : xL + r;
      const ex = hasRight ? x0 + 100 : xR - r;
      paths.push(`M ${sx} ${yB} L ${ex} ${yB}`);
    }
    // Left exposed edge
    if (!hasLeft) {
      const sy = hasTop ? y0 : yT + r;
      const ey = hasBottom ? y0 + 100 : yB - r;
      paths.push(`M ${xL} ${sy} L ${xL} ${ey}`);
    }
    // Right exposed edge
    if (!hasRight) {
      const sy = hasTop ? y0 : yT + r;
      const ey = hasBottom ? y0 + 100 : yB - r;
      paths.push(`M ${xR} ${sy} L ${xR} ${ey}`);
    }

    // Outer convex corners
    if (!hasTop && !hasLeft) {
      paths.push(`M ${xL} ${yT + r} Q ${xL} ${yT} ${xL + r} ${yT}`);
    }
    if (!hasTop && !hasRight) {
      paths.push(`M ${xR - r} ${yT} Q ${xR} ${yT} ${xR} ${yT + r}`);
    }
    if (!hasBottom && !hasRight) {
      paths.push(`M ${xR} ${yB - r} Q ${xR} ${yB} ${xR - r} ${yB}`);
    }
    if (!hasBottom && !hasLeft) {
      paths.push(`M ${xL + r} ${yB} Q ${xL} ${yB} ${xL} ${yB - r}`);
    }

    // Concave inner corner bridges (close inset × inset notches on L/T-shaped islands)
    if (inset > 0) {
      if (hasTop && hasRight && !occupied.has(`${col + 1},${row - 1}`)) {
        paths.push(`M ${xR} ${y0} L ${xR} ${yT} L ${x0 + 100} ${yT}`);
      }
      if (hasTop && hasLeft && !occupied.has(`${col - 1},${row - 1}`)) {
        paths.push(`M ${xL} ${y0} L ${xL} ${yT} L ${x0} ${yT}`);
      }
      if (hasBottom && hasRight && !occupied.has(`${col + 1},${row + 1}`)) {
        paths.push(`M ${xR} ${y0 + 100} L ${xR} ${yB} L ${x0 + 100} ${yB}`);
      }
      if (hasBottom && hasLeft && !occupied.has(`${col - 1},${row + 1}`)) {
        paths.push(`M ${xL} ${y0 + 100} L ${xL} ${yB} L ${x0} ${yB}`);
      }
    }
  }

  return paths.join(' ');
}

/**
 * Builds crisp diagonal spine bridges connecting diagonally adjacent cells in a `diag` component.
 */
function buildDiagBridgeLines(
  cells: readonly number[],
  orientation: BoardOrientation,
): Array<{ x1: number; y1: number; x2: number; y2: number }> {
  const cellSet = new Set(cells);
  const lines: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  for (const idx of cells) {
    const f = idx & 7;
    const r = idx >> 3;
    // Only check +1 rank diagonals so each pair is emitted exactly once.
    for (const df of [-1, 1] as const) {
      const nf = f + df;
      const nr = r + 1;
      if (nf < 0 || nf > 7 || nr > 7) continue;
      const other = (nr << 3) | nf;
      if (!cellSet.has(other)) continue;
      const a = indexToBoardCenter(idx, orientation, 800);
      const b = indexToBoardCenter(other, orientation, 800);
      lines.push({ x1: a.x, y1: a.y, x2: b.x, y2: b.y });
    }
  }

  return lines;
}

/**
 * Z1_REGION renderer: single board-wide SVG (`0 0 800 800`) presenting connected-component
 * islands (ortho & diag), bounding rectangles, and crisp Retina SVG `<pattern>` hatches/dots.
 */
export const RegionSvgLayer = memo(function RegionSvgLayer({
  orientation,
  regions,
}: RegionSvgLayerProps) {
  const idPrefix = useId();
  if (regions.length === 0) return null;

  return (
    <svg
      viewBox="0 0 800 800"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      <defs>
        {regions.map((region, idx) => {
          if (!region.pattern) return null;
          const patId = `${idPrefix}-pat-${idx}`;
          const { kind, color, pitch, width, opacity } = region.pattern;
          const p = Math.max(6, pitch);

          if (kind === 'dots') {
            return (
              <pattern key={patId} id={patId} width={p} height={p} patternUnits="userSpaceOnUse">
                <circle
                  cx={p / 2}
                  cy={p / 2}
                  r={Math.max(1.2, width * 0.7)}
                  fill={color}
                  fillOpacity={opacity}
                />
              </pattern>
            );
          }

          const rotate = kind === 'hatch-45' ? -45 : 45;
          return (
            <pattern
              key={patId}
              id={patId}
              width={p}
              height={p}
              patternUnits="userSpaceOnUse"
              patternTransform={kind === 'crosshatch' ? undefined : `rotate(${rotate})`}
            >
              {kind === 'crosshatch' ? (
                <path
                  d={`M 0 0 L ${p} ${p} M ${p} 0 L 0 ${p}`}
                  stroke={color}
                  strokeWidth={width}
                  strokeOpacity={opacity}
                />
              ) : (
                <line
                  x1={0}
                  y1={0}
                  x2={0}
                  y2={p}
                  stroke={color}
                  strokeWidth={width}
                  strokeOpacity={opacity}
                />
              )}
            </pattern>
          );
        })}
      </defs>

      {regions.map((region, idx) => {
        const patFill = region.pattern ? `url(#${idPrefix}-pat-${idx})` : undefined;
        const dashStr = region.dasharray ? region.dasharray.join(' ') : undefined;
        const cls = animClass(region.animation);

        if (region.kind === 'rect' && region.rectBounds) {
          const { minCol, minRow, maxCol, maxRow } = region.rectBounds;
          const x = minCol * 100 + region.inset;
          const y = minRow * 100 + region.inset;
          const w = (maxCol - minCol + 1) * 100 - region.inset * 2;
          const h = (maxRow - minRow + 1) * 100 - region.inset * 2;
          return (
            <g key={region.id} className={cls}>
              {region.fill && (
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={region.cornerRadius}
                  fill={region.fill}
                  fillOpacity={region.fillOpacity}
                />
              )}
              {patFill && (
                <rect x={x} y={y} width={w} height={h} rx={region.cornerRadius} fill={patFill} />
              )}
              {region.stroke && region.strokeWidth > 0 && (
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={region.cornerRadius}
                  fill="none"
                  stroke={region.stroke}
                  strokeWidth={region.strokeWidth}
                  strokeDasharray={dashStr}
                />
              )}
            </g>
          );
        }

        // Cell-level fills & pattern hatches
        const cellRects = region.cells.map((cellIdx) => {
          const g = squareToVisualGrid(indexToSquare(cellIdx), orientation);
          if (!g) return null;
          return { key: `${region.id}:${cellIdx}`, x: g.col * 100, y: g.row * 100 };
        });

        const isDiagIsland = region.kind === 'island' && region.connectivity === 'diag';
        const orthoPath =
          region.kind === 'island' && region.connectivity === 'ortho'
            ? buildOrthoIslandBoundaryPath(
                region.cells,
                orientation,
                region.inset,
                region.cornerRadius,
              )
            : null;
        const diagBridges = isDiagIsland ? buildDiagBridgeLines(region.cells, orientation) : [];

        return (
          <g key={region.id} className={cls}>
            {/* Solid or patterned cell fills */}
            {(region.fill || patFill) &&
              cellRects.map((rect) =>
                rect ? (
                  <g key={rect.key}>
                    {region.fill && (
                      <rect
                        x={rect.x}
                        y={rect.y}
                        width={100}
                        height={100}
                        fill={region.fill}
                        fillOpacity={region.fillOpacity}
                      />
                    )}
                    {patFill && (
                      <rect x={rect.x} y={rect.y} width={100} height={100} fill={patFill} />
                    )}
                  </g>
                ) : null,
              )}

            {/* Ortho island perimeter glow + stroke */}
            {orthoPath && region.innerGlow && (
              <path
                d={orthoPath}
                fill="none"
                stroke={region.innerGlow.color}
                strokeWidth={region.innerGlow.width}
                strokeOpacity={region.innerGlow.opacity}
                strokeLinecap="round"
              />
            )}
            {orthoPath && region.stroke && region.strokeWidth > 0 && (
              <path
                d={orthoPath}
                fill="none"
                stroke={region.stroke}
                strokeWidth={region.strokeWidth}
                strokeDasharray={dashStr}
                strokeLinecap="butt"
              />
            )}

            {/* Diag island: crisp dashed square outlines + diagonal spine bridges */}
            {isDiagIsland && region.stroke && region.strokeWidth > 0 && (
              <>
                {diagBridges.map((line, i) => (
                  <line
                    key={`${region.id}:diag:${i}`}
                    x1={line.x1}
                    y1={line.y1}
                    x2={line.x2}
                    y2={line.y2}
                    stroke={region.stroke}
                    strokeWidth={Math.max(2, region.strokeWidth * 0.9)}
                    strokeOpacity={0.7}
                    strokeDasharray={dashStr}
                    strokeLinecap="round"
                  />
                ))}
                {cellRects.map((rect) =>
                  rect ? (
                    <rect
                      key={`${rect.key}:outline`}
                      x={rect.x + region.inset}
                      y={rect.y + region.inset}
                      width={100 - region.inset * 2}
                      height={100 - region.inset * 2}
                      rx={region.cornerRadius}
                      fill="none"
                      stroke={region.stroke}
                      strokeWidth={region.strokeWidth}
                      strokeDasharray={dashStr}
                    />
                  ) : null,
                )}
              </>
            )}

            {/* Individual cell borders if requested for 'cells' kind */}
            {region.kind === 'cells' &&
              region.stroke &&
              region.strokeWidth > 0 &&
              cellRects.map((rect) =>
                rect ? (
                  <rect
                    key={`${rect.key}:cellstroke`}
                    x={rect.x + region.inset}
                    y={rect.y + region.inset}
                    width={100 - region.inset * 2}
                    height={100 - region.inset * 2}
                    rx={region.cornerRadius}
                    fill="none"
                    stroke={region.stroke}
                    strokeWidth={region.strokeWidth}
                    strokeDasharray={dashStr}
                  />
                ) : null,
              )}
          </g>
        );
      })}
    </svg>
  );
});
