import type { CSSProperties } from 'react';
import {
  buildIslandPerimeterPath,
  squareToVisualGrid,
  type BoardOrientation,
  type IslandGeometry,
} from './squareGeometry';

export type RadialMarkGlyphKind = 'chevron' | 'bolt';

export interface SquareRadialMark {
  glyph: RadialMarkGlyphKind;
  arcColor: string;
  fillColor: string;
  strokeColor: string;
}

export interface SquareIslandOverlay {
  id: string;
  geometry: IslandGeometry;
  strokeColor: string;
  strokeWidth?: number;
  strokeDasharray?: string;
  glowColor?: string;
  inset?: number;
  cornerRadius?: number;
}

export interface SquareOutlineSpec {
  id: string;
  color: string;
  strokeWidth?: number;
  inset?: number;
  radius?: number;
  dasharray?: string;
  linecap?: 'butt' | 'round';
  backingColor?: string;
  backingOpacity?: number;
  backingWidth?: number;
}

export type SquareIconKind = 'lock' | 'sword' | 'shield';
export type SquareBadgeCorner = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export interface SquareCornerBadge {
  id: string;
  corner: SquareBadgeCorner;
  icon?: SquareIconKind;
  text?: string;
  className: string;
  title?: string;
}

export interface SquareBottomMeter {
  filled: number;
  total: number;
  filledClassName?: string;
  emptyClassName?: string;
  label?: string;
  labelClassName?: string;
  title?: string;
}

export interface SquareCenterDot {
  className: string;
}

export interface SquareBottomPill {
  text: string;
  className: string;
}

export interface SquareUnderlayProps {
  square: string;
  boardOrientation?: BoardOrientation;
  sdfWashUrl?: string | null;
  fallbackWashClassName?: string;
  islands?: readonly SquareIslandOverlay[];
  innerGlow?: string | null;
  tints?: readonly string[];
  radialMark?: SquareRadialMark | null;
  outlines?: readonly SquareOutlineSpec[];
  hoverFrameColor?: string | null;
}

export interface SquareOverlayProps {
  badges?: readonly SquareCornerBadge[];
  bottomMeter?: SquareBottomMeter | null;
  centerDot?: SquareCenterDot | null;
  bottomPill?: SquareBottomPill | null;
}

const CARDINAL_ANGLES = [0, 90, 180, 270] as const;

const CORNER_POSITION_CLASSES: Record<SquareBadgeCorner, string> = {
  'top-left': 'left-0.5 top-0.5',
  'top-right': 'right-0.5 top-0.5',
  'bottom-left': 'bottom-0.5 left-0.5',
  'bottom-right': 'bottom-0.5 right-0.5',
};

function buildDirectionalIslandGlowStyle(
  geometry: IslandGeometry,
  color: string,
): CSSProperties | undefined {
  const shadows: string[] = [];
  if (geometry.edges.top) shadows.push(`inset 0 11px 12px -6px ${color}`);
  if (geometry.edges.bottom) shadows.push(`inset 0 -11px 12px -6px ${color}`);
  if (geometry.edges.left) shadows.push(`inset 11px 0 12px -6px ${color}`);
  if (geometry.edges.right) shadows.push(`inset -11px 0 12px -6px ${color}`);
  if (shadows.length === 0) return undefined;
  return { boxShadow: shadows.join(', ') };
}

function RadialMarkGlyph({ mark }: { mark: SquareRadialMark }) {
  switch (mark.glyph) {
    case 'chevron':
      return (
        <path
          d="M 42.5 16.5 L 50 8.5 L 57.5 16.5 L 53.7 16.5 L 50 12.5 L 46.3 16.5 Z"
          fill={mark.fillColor}
          stroke={mark.strokeColor}
          strokeOpacity={0.85}
          strokeWidth={1.25}
          strokeLinejoin="round"
        />
      );
    case 'bolt':
      return (
        <polygon
          points="51.8,6.5 45.2,13.2 49.4,13.2 48.2,18.5 54.8,11.8 50.6,11.8"
          fill={mark.fillColor}
          stroke={mark.strokeColor}
          strokeOpacity={0.88}
          strokeWidth={1.25}
          strokeLinejoin="round"
        />
      );
  }
}

/**
 * 4-way radially arranged sharp geometric marks positioned along a rounded-edge
 * square halo track (N/E/S/W cardinal mid-edges + subtle rounded corner arcs),
 * keeping all four corners clear for badges and board notation.
 */
export function RadialRoundedRingMarks({ mark }: { mark: SquareRadialMark }) {
  return (
    <g>
      <g
        fill="none"
        stroke={mark.arcColor}
        strokeWidth={1.6}
        strokeOpacity={0.46}
        strokeLinecap="round"
      >
        <path d="M 11.5 25 A 13.5 13.5 0 0 1 25 11.5" />
        <path d="M 75 11.5 A 13.5 13.5 0 0 1 88.5 25" />
        <path d="M 88.5 75 A 13.5 13.5 0 0 1 75 88.5" />
        <path d="M 25 88.5 A 13.5 13.5 0 0 1 11.5 75" />
      </g>

      {CARDINAL_ANGLES.map((angle) => (
        <g key={angle} transform={angle === 0 ? undefined : `rotate(${angle} 50 50)`}>
          <RadialMarkGlyph mark={mark} />
        </g>
      ))}
    </g>
  );
}

export function SquareIconGlyph({
  kind,
  className = 'h-2.5 w-2.5 fill-current',
}: {
  kind: SquareIconKind;
  className?: string;
}) {
  switch (kind) {
    case 'lock':
      return (
        <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
          <path d="M5 7V5a3 3 0 1 1 6 0v2h1a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h1zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v2z" />
        </svg>
      );
    case 'sword':
      return (
        <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
          <path d="M13.8 2.2a.75.75 0 0 0-.68-.2l-3.4.68-4.7 4.7-1.15-.6a.75.75 0 0 0-.88.14l-.53.53a.75.75 0 0 0 0 1.06l1.36 1.36-1.6 1.6a.75.75 0 1 0 1.06 1.06l1.6-1.6 1.36 1.36a.75.75 0 0 0 1.06 0l.53-.53a.75.75 0 0 0 .14-.88l-.6-1.15 4.7-4.7.68-3.4a.75.75 0 0 0-.2-.68z" />
        </svg>
      );
    case 'shield':
      return (
        <svg viewBox="0 0 16 16" className={className} aria-hidden="true">
          <path d="M8 1.5 2.5 3.8v3.9c0 3.4 2.3 5.9 5.5 6.8 3.2-.9 5.5-3.4 5.5-6.8V3.8L8 1.5z" />
        </svg>
      );
  }
}

/**
 * Pure declarative square underlay (z-0, rendered underneath chess pieces):
 * board-wide SDF wash slice, multi-square island perimeters & directional glows,
 * soft inner glow, flat tints, 4-way radial marks, stackable tile outlines, and hover frame.
 */
export function SquareUnderlay({
  square,
  boardOrientation = 'white',
  sdfWashUrl = null,
  fallbackWashClassName = '',
  islands = [],
  innerGlow = null,
  tints = [],
  radialMark = null,
  outlines = [],
  hoverFrameColor = null,
}: SquareUnderlayProps) {
  const visualGrid = sdfWashUrl ? squareToVisualGrid(square, boardOrientation) : null;
  const sdfWashStyle: CSSProperties | undefined =
    sdfWashUrl && visualGrid
      ? {
          backgroundImage: `url(${sdfWashUrl})`,
          backgroundSize: '800% 800%',
          backgroundPosition: `${(visualGrid.col / 7) * 100}% ${(visualGrid.row / 7) * 100}%`,
          backgroundRepeat: 'no-repeat',
        }
      : undefined;

  const fallbackWash = !sdfWashStyle ? fallbackWashClassName : '';

  const renderedIslands = islands.map((island) => ({
    island,
    glowStyle: island.glowColor
      ? buildDirectionalIslandGlowStyle(island.geometry, island.glowColor)
      : undefined,
    perimeterPath: buildIslandPerimeterPath(
      island.geometry,
      island.inset ?? 2.2,
      island.cornerRadius ?? 8,
    ),
  }));

  const hasIslandGlow = renderedIslands.some((entry) => entry.glowStyle !== undefined);
  const hasIslandPath = renderedIslands.some((entry) => entry.perimeterPath.length > 0);
  const hasSvgContent =
    hasIslandPath ||
    radialMark !== null ||
    outlines.length > 0 ||
    hoverFrameColor !== null;

  if (
    !sdfWashStyle &&
    !fallbackWash &&
    !hasIslandGlow &&
    !innerGlow &&
    tints.length === 0 &&
    !hasSvgContent
  ) {
    return null;
  }

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-0 transition-colors duration-150 motion-reduce:transition-none ${fallbackWash}`}
      aria-hidden="true"
    >
      {sdfWashStyle && <div className="absolute inset-0" style={sdfWashStyle} />}

      {renderedIslands.map(
        ({ island, glowStyle }) =>
          glowStyle && (
            <div key={`glow-${island.id}`} className="absolute inset-0" style={glowStyle} />
          ),
      )}

      {innerGlow && (
        <div
          className="absolute inset-0 rounded-[12%]"
          style={{ boxShadow: innerGlow }}
        />
      )}

      {tints.map((tintClassName, idx) => (
        <div key={`tint-${idx}`} className={`absolute inset-0 ${tintClassName}`} />
      ))}

      {hasSvgContent && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full overflow-hidden">
          {renderedIslands.map(
            ({ island, perimeterPath }) =>
              perimeterPath && (
                <path
                  key={`path-${island.id}`}
                  d={perimeterPath}
                  fill="none"
                  stroke={island.strokeColor}
                  strokeWidth={island.strokeWidth ?? 2.3}
                  strokeDasharray={island.strokeDasharray}
                  strokeLinecap="butt"
                  strokeLinejoin="round"
                />
              ),
          )}

          {radialMark && <RadialRoundedRingMarks mark={radialMark} />}

          {outlines.map((outline) => {
            const inset = outline.inset ?? 2;
            const size = 100 - inset * 2;
            const rx = outline.radius ?? 4;
            const strokeWidth = outline.strokeWidth ?? 3.8;
            return (
              <g key={outline.id}>
                {outline.backingColor && (
                  <rect
                    x={inset}
                    y={inset}
                    width={size}
                    height={size}
                    rx={rx}
                    fill="none"
                    stroke={outline.backingColor}
                    strokeOpacity={outline.backingOpacity ?? 0.42}
                    strokeWidth={outline.backingWidth ?? strokeWidth + 1.5}
                    strokeDasharray={outline.dasharray}
                    strokeLinecap={outline.linecap}
                  />
                )}
                <rect
                  x={inset}
                  y={inset}
                  width={size}
                  height={size}
                  rx={rx}
                  fill="none"
                  stroke={outline.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={outline.dasharray}
                  strokeLinecap={outline.linecap}
                />
              </g>
            );
          })}

          {hoverFrameColor && (
            <rect
              x={1.5}
              y={1.5}
              width={97}
              height={97}
              rx={3}
              fill="none"
              stroke={hoverFrameColor}
              strokeOpacity={0.78}
              strokeWidth={3}
            />
          )}
        </svg>
      )}
    </div>
  );
}

/**
 * Pure declarative square overlay (z-10, rendered above chess pieces):
 * corner badges, bottom segmented pip meter, center indicator dot, and bottom pill.
 */
export function SquareOverlay({
  badges = [],
  bottomMeter = null,
  centerDot = null,
  bottomPill = null,
}: SquareOverlayProps) {
  if (badges.length === 0 && !bottomMeter && !centerDot && !bottomPill) {
    return null;
  }

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
      {badges.map((badge) => (
        <div
          key={badge.id}
          className={`absolute ${CORNER_POSITION_CLASSES[badge.corner]} ${badge.className}`}
          title={badge.title}
        >
          {badge.icon && <SquareIconGlyph kind={badge.icon} />}
          {badge.text && <span>{badge.text}</span>}
        </div>
      ))}

      {bottomMeter && bottomMeter.total > 0 && (
        <div
          className="absolute bottom-0.5 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded bg-neutral-950/85 px-1 py-0.5 shadow ring-1 ring-neutral-700/80"
          title={bottomMeter.title}
        >
          {Array.from({ length: bottomMeter.total }, (_, pip) => (
            <span
              key={pip}
              className={`h-1.5 w-2 rounded-[1px] ${
                pip < bottomMeter.filled
                  ? (bottomMeter.filledClassName ?? 'bg-emerald-400')
                  : (bottomMeter.emptyClassName ?? 'bg-neutral-700')
              }`}
            />
          ))}
          {bottomMeter.label && (
            <span
              className={
                bottomMeter.labelClassName ??
                'ml-0.5 font-mono text-[8px] font-bold leading-none text-rose-400'
              }
            >
              {bottomMeter.label}
            </span>
          )}
        </div>
      )}

      {centerDot && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={centerDot.className} />
        </div>
      )}

      {bottomPill && (
        <div className="absolute inset-x-0.5 bottom-0.5 flex justify-center">
          <span className={bottomPill.className}>{bottomPill.text}</span>
        </div>
      )}
    </div>
  );
}
