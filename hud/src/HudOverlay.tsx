export interface HudOverlayLine {
  id: string;
  from: string;
  to: string;
  color: string;
  kind?: 'line' | 'arrow';
  dashed?: boolean;
  opacity?: number;
  strokeWidth?: number;
}

export interface HudOverlayProps {
  boardOrientation: 'white' | 'black';
  lines: HudOverlayLine[];
}

const VIEWBOX_SIZE = 800;
const SQUARE_SIZE = VIEWBOX_SIZE / 8;

function squareToCenter(square: string, orientation: 'white' | 'black') {
  const fileIndex = square.charCodeAt(0) - 'a'.charCodeAt(0);
  const rankIndex = Number(square[1]) - 1;
  const col = orientation === 'white' ? fileIndex : 7 - fileIndex;
  const row = orientation === 'white' ? 7 - rankIndex : rankIndex;
  return {
    x: col * SQUARE_SIZE + SQUARE_SIZE / 2,
    y: row * SQUARE_SIZE + SQUARE_SIZE / 2,
  };
}

function buildArrowGeometry(
  start: { x: number; y: number },
  end: { x: number; y: number },
  shaftWidth: number,
) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return null;

  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  const startOffset = Math.min(18, len * 0.22);
  const tipOffset = 4;
  const headLength = Math.min(36, len * 0.42);
  const headHalfWidth = Math.max(shaftWidth * 1.45, 20);
  const shaftHalfWidth = shaftWidth / 2;

  const sx = start.x + ux * startOffset;
  const sy = start.y + uy * startOffset;
  const tipX = end.x - ux * tipOffset;
  const tipY = end.y - uy * tipOffset;
  const baseX = tipX - ux * headLength;
  const baseY = tipY - uy * headLength;

  // Single closed polygon for seamless shaft + arrowhead with crisp outline halo.
  const points = [
    `${sx + px * shaftHalfWidth},${sy + py * shaftHalfWidth}`,
    `${baseX + px * shaftHalfWidth},${baseY + py * shaftHalfWidth}`,
    `${baseX + px * headHalfWidth},${baseY + py * headHalfWidth}`,
    `${tipX},${tipY}`,
    `${baseX - px * headHalfWidth},${baseY - py * headHalfWidth}`,
    `${baseX - px * shaftHalfWidth},${baseY - py * shaftHalfWidth}`,
    `${sx - px * shaftHalfWidth},${sy - py * shaftHalfWidth}`,
  ].join(' ');

  return { points };
}

/**
 * Custom SVG layer mounted directly over the 8x8 board for 1-ply HUD visuals
 * (drag-preview sightlines, Maia candidate move arrows, defense tethers).
 */
export function HudOverlay({ boardOrientation, lines }: HudOverlayProps) {
  if (lines.length === 0) {
    return null;
  }

  return (
    <svg
      viewBox={`0 0 ${VIEWBOX_SIZE} ${VIEWBOX_SIZE}`}
      className="pointer-events-none absolute inset-0 z-15 h-full w-full"
      aria-hidden="true"
    >
      {lines.map((line) => {
        const start = squareToCenter(line.from, boardOrientation);
        const end = squareToCenter(line.to, boardOrientation);

        if (line.kind === 'arrow') {
          const geom = buildArrowGeometry(start, end, line.strokeWidth ?? 14);
          if (!geom) return null;
          const opacity = line.opacity ?? 0.9;
          return (
            <g key={line.id} opacity={opacity}>
              <circle
                cx={start.x}
                cy={start.y}
                r={11}
                fill={line.color}
                stroke="#0a0a0a"
                strokeOpacity={0.55}
                strokeWidth={3}
              />
              <polygon
                points={geom.points}
                fill={line.color}
                stroke="#0a0a0a"
                strokeOpacity={0.55}
                strokeWidth={3.5}
                strokeLinejoin="round"
              />
            </g>
          );
        }

        return (
          <line
            key={line.id}
            x1={start.x}
            y1={start.y}
            x2={end.x}
            y2={end.y}
            stroke={line.color}
            strokeOpacity={line.opacity ?? 0.85}
            strokeWidth={line.strokeWidth ?? 8}
            strokeDasharray={line.dashed ? '18 12' : undefined}
            strokeLinecap="round"
          />
        );
      })}
    </svg>
  );
}
