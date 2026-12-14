import { memo, useId } from 'react';
import {
  type BoardOrientation,
  indexToSquare,
  squareToVisualGrid,
} from '../../board/boardGeometry';
import type { AnimationKind, CompositedFloorSprite, RadialGlyph } from '../ir';

export interface FloorSvgLayerProps {
  orientation: BoardOrientation;
  sprites: readonly CompositedFloorSprite[];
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

const RADIAL_ANGLES = [0, 90, 180, 270] as const;

function renderRadialMark(
  cx: number,
  cy: number,
  glyph: RadialGlyph,
  arcColor: string,
  fillColor: string,
  strokeColor: string,
) {
  return (
    <g transform={`translate(${cx - 50}, ${cy - 50})`}>
      {/* Four rounded corner arcs strictly within [11.5..88.5], keeping corners clear for badges */}
      <g fill="none" stroke={arcColor} strokeWidth={1.6} strokeOpacity={0.5} strokeLinecap="round">
        <path d="M 11.5 25 A 13.5 13.5 0 0 1 25 11.5" />
        <path d="M 75 11.5 A 13.5 13.5 0 0 1 88.5 25" />
        <path d="M 88.5 75 A 13.5 13.5 0 0 1 75 88.5" />
        <path d="M 25 88.5 A 13.5 13.5 0 0 1 11.5 75" />
      </g>

      {/* Four cardinal geometric marks along N/E/S/W mid-edges strictly within [6.5..93.5] */}
      {RADIAL_ANGLES.map((angle) => {
        const transform = angle === 0 ? undefined : `rotate(${angle} 50 50)`;
        if (glyph === 'chevron') {
          return (
            <path
              key={`glyph-${angle}`}
              d="M 42.5 16.5 L 50 8.5 L 57.5 16.5 L 53.7 16.5 L 50 12.5 L 46.3 16.5 Z"
              fill={fillColor}
              stroke={strokeColor}
              strokeOpacity={0.85}
              strokeWidth={1.25}
              strokeLinejoin="round"
              transform={transform}
            />
          );
        }
        if (glyph === 'bolt') {
          return (
            <polygon
              key={`glyph-${angle}`}
              points="51.8,6.5 45.2,13.2 49.4,13.2 48.2,18.5 54.8,11.8 50.6,11.8"
              fill={fillColor}
              stroke={strokeColor}
              strokeOpacity={0.88}
              strokeWidth={1.25}
              strokeLinejoin="round"
              transform={transform}
            />
          );
        }
        return (
          <path
            key={`glyph-${angle}`}
            d="M 50 7.5 L 54.5 12.5 L 50 17.5 L 45.5 12.5 Z"
            fill={fillColor}
            stroke={strokeColor}
            strokeOpacity={0.85}
            strokeWidth={1.25}
            strokeLinejoin="round"
            transform={transform}
          />
        );
      })}
    </g>
  );
}

/**
 * Z2_FLOOR renderer: single board-wide SVG (`0 0 800 800`) presenting auto-nested square frames,
 * fills, corner brackets, rings, soft vignettes, and 4-way radial marks under the pieces.
 */
export const FloorSvgLayer = memo(function FloorSvgLayer({
  orientation,
  sprites,
}: FloorSvgLayerProps) {
  const idPrefix = useId();
  if (sprites.length === 0) return null;

  // Collect unique vignette colors for shared radial gradients in <defs>.
  const vignetteColors = new Map<string, string>();
  for (const s of sprites) {
    if (s.shape === 'vignette') {
      const color = s.fill ?? s.stroke ?? '#f59e0b';
      const key = `${color}|${s.opacity.toFixed(2)}`;
      if (!vignetteColors.has(key)) {
        vignetteColors.set(key, `${idPrefix}-vig-${vignetteColors.size}`);
      }
    }
  }

  return (
    <svg
      viewBox="0 0 800 800"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {vignetteColors.size > 0 && (
        <defs>
          {[...vignetteColors.entries()].map(([key, gradId]) => {
            const [color, opStr] = key.split('|');
            const parsedOp = Number(opStr);
            const op = Number.isFinite(parsedOp) ? parsedOp : 0.4;
            return (
              <radialGradient key={gradId} id={gradId} cx="50%" cy="50%" r="70%">
                <stop offset="46%" stopColor={color} stopOpacity={0} />
                <stop offset="100%" stopColor={color} stopOpacity={op} />
              </radialGradient>
            );
          })}
        </defs>
      )}

      {sprites.map((sprite) => {
        const g = squareToVisualGrid(indexToSquare(sprite.cellIndex), orientation);
        if (!g) return null;
        const x0 = g.col * 100;
        const y0 = g.row * 100;
        const cls = animClass(sprite.animation);
        const dashStr = sprite.dasharray ? sprite.dasharray.join(' ') : undefined;

        switch (sprite.shape) {
          case 'fill':
            return (
              <rect
                key={sprite.id}
                x={x0}
                y={y0}
                width={100}
                height={100}
                fill={sprite.fill ?? sprite.stroke ?? '#38bdf8'}
                fillOpacity={sprite.opacity}
                className={cls}
              />
            );

          case 'vignette': {
            const color = sprite.fill ?? sprite.stroke ?? '#f59e0b';
            const key = `${color}|${sprite.opacity.toFixed(2)}`;
            const gradId = vignetteColors.get(key);
            return (
              <rect
                key={sprite.id}
                x={x0}
                y={y0}
                width={100}
                height={100}
                rx={sprite.radius}
                fill={gradId ? `url(#${gradId})` : color}
                className={cls}
              />
            );
          }

          case 'frame': {
            const minInset = (sprite.strokeWidth + (sprite.backingColor ? 2 : 0)) / 2;
            const inset = Math.min(36, Math.max(minInset, sprite.resolvedInset));
            const size = Math.max(12, 100 - inset * 2);
            const rx = Math.max(1, sprite.radius - Math.max(0, inset - sprite.inset) * 0.25);
            return (
              <g key={sprite.id} className={cls} opacity={sprite.opacity}>
                {sprite.backingColor && (
                  <rect
                    x={x0 + inset}
                    y={y0 + inset}
                    width={size}
                    height={size}
                    rx={rx}
                    fill="none"
                    stroke={sprite.backingColor}
                    strokeOpacity={sprite.backingOpacity}
                    strokeWidth={sprite.strokeWidth + 2}
                  />
                )}
                <rect
                  x={x0 + inset}
                  y={y0 + inset}
                  width={size}
                  height={size}
                  rx={rx}
                  fill={sprite.fill ?? 'none'}
                  stroke={sprite.stroke ?? '#f43f5e'}
                  strokeWidth={sprite.strokeWidth}
                  strokeDasharray={dashStr}
                  strokeLinecap={sprite.linecap}
                />
              </g>
            );
          }

          case 'corners': {
            const inset = sprite.inset;
            const len = Math.min(35, sprite.cornerLength);
            const xL = x0 + inset;
            const xR = x0 + 100 - inset;
            const yT = y0 + inset;
            const yB = y0 + 100 - inset;
            const d = [
              `M ${xL} ${yT + len} L ${xL} ${yT} L ${xL + len} ${yT}`,
              `M ${xR - len} ${yT} L ${xR} ${yT} L ${xR} ${yT + len}`,
              `M ${xR} ${yB - len} L ${xR} ${yB} L ${xR - len} ${yB}`,
              `M ${xL + len} ${yB} L ${xL} ${yB} L ${xL} ${yB - len}`,
            ].join(' ');
            return (
              <g key={sprite.id} opacity={sprite.opacity} className={cls}>
                {sprite.backingColor && (
                  <path
                    d={d}
                    fill="none"
                    stroke={sprite.backingColor}
                    strokeOpacity={sprite.backingOpacity}
                    strokeWidth={sprite.strokeWidth + 3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
                <path
                  d={d}
                  fill="none"
                  stroke={sprite.stroke ?? '#f59e0b'}
                  strokeWidth={sprite.strokeWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>
            );
          }

          case 'ring': {
            const r = Math.max(8, 46 - sprite.inset);
            return (
              <g key={sprite.id} opacity={sprite.opacity} className={cls}>
                {sprite.backingColor && (
                  <circle
                    cx={x0 + 50}
                    cy={y0 + 50}
                    r={r}
                    fill="none"
                    stroke={sprite.backingColor}
                    strokeOpacity={sprite.backingOpacity}
                    strokeWidth={sprite.strokeWidth + 3}
                  />
                )}
                <circle
                  cx={x0 + 50}
                  cy={y0 + 50}
                  r={r}
                  fill={sprite.fill ?? 'none'}
                  stroke={sprite.stroke ?? '#38bdf8'}
                  strokeWidth={sprite.strokeWidth}
                  strokeDasharray={dashStr}
                />
              </g>
            );
          }

          case 'radial':
            return (
              <g key={sprite.id} opacity={sprite.opacity} className={cls}>
                {renderRadialMark(
                  x0 + 50,
                  y0 + 50,
                  sprite.glyph ?? 'chevron',
                  sprite.stroke ?? '#34d399',
                  sprite.fill ?? sprite.stroke ?? '#34d399',
                  sprite.glyphStroke ?? '#064e3b',
                )}
              </g>
            );
          default:
            return null;
        }
      })}
    </svg>
  );
});
