import type { CSSProperties } from 'react';
import type { MoveLedgerEntry, MovePreview } from '@minotaur-chess/telemetry';
import {
  formatSignedCp,
  resolveSquareRenderState,
  squareToVisualGrid,
  type BoardOrientation,
  type ControlPolarity,
  type ControlStrength,
  type DashedOutlineKind,
  type HudLayerSettings,
  type HudSoloFilter,
  type InnerGlowKind,
  type IslandGeometry,
  type RadialMarkKind,
  type SolidOutlineKind,
  type SquareAmbientModel,
} from './hudViewModel';

const CONTROL_WASH_CLASSES: Record<ControlPolarity, Record<ControlStrength, string>> = {
  neutral: { 0: '', 1: '', 2: '' },
  friendly: { 0: '', 1: 'bg-emerald-500/10', 2: 'bg-emerald-500/18' },
  enemy: { 0: '', 1: 'bg-rose-500/10', 2: 'bg-rose-500/18' },
};

/** Soft inner glow channel: strictly static square structure (never piece tactics). */
export const INNER_GLOW_SHADOWS: Record<Exclude<InnerGlowKind, 'none'>, string> = {
  'outpost-friendly': 'inset 0 0 15px 3px rgba(245, 158, 11, 0.44)',
  'outpost-enemy': 'inset 0 0 15px 3px rgba(234, 88, 12, 0.38)',
  hole: 'inset 0 0 15px 3px rgba(139, 92, 246, 0.40)',
};

const SOLID_OUTLINE_COLORS: Record<Exclude<SolidOutlineKind, 'none'>, string> = {
  mate: '#ef4444',
  hanging: '#f43f5e',
};

const DASHED_OUTLINE_STYLES: Record<
  Exclude<DashedOutlineKind, 'none'>,
  { color: string; dasharray: string; linecap: 'butt' | 'round' }
> = {
  'pin-abs': { color: '#f59e0b', dasharray: '12 7', linecap: 'butt' },
  overloaded: { color: '#f59e0b', dasharray: '12 7', linecap: 'butt' },
  'pin-rel': { color: '#fbbf24', dasharray: '3.5 6.5', linecap: 'round' },
  exposed: { color: '#fb7185', dasharray: '3.5 6.5', linecap: 'round' },
};

export interface RadialMarkSpec {
  id: Exclude<RadialMarkKind, 'none'>;
  label: string;
  detail: string;
  arcColor: string;
}

/**
 * Extensible registry for sharp 4-way radial marks rendered in the rounded-edge
 * square ring. Add new mark concepts here alongside `RadialMarkKind` & `deriveRadialMark`.
 */
export const RADIAL_MARK_SPECS: Record<Exclude<RadialMarkKind, 'none'>, RadialMarkSpec> = {
  boost: {
    id: 'boost',
    label: 'Boosted piece',
    detail: 'TEV +35 cp',
    arcColor: '#34d399',
  },
  strike: {
    id: 'strike',
    label: 'Tactical strike',
    detail: 'SEE / X-ray',
    arcColor: '#fb7185',
  },
};

const CARDINAL_ANGLES = [0, 90, 180, 270] as const;

/**
 * Builds an SVG path (in 0..100 square coordinates) tracing ONLY the exposed
 * outer perimeter edges of a multi-square island, with subtle rounded outer
 * corners and seamless concave inner-corner joins.
 */
export function buildIslandPerimeterPath(
  geometry: IslandGeometry,
  inset = 1.6,
  cornerRadius = 8,
): string {
  const { edges, concaveCorners } = geometry;
  const max = 100 - inset;
  const rStart = inset + cornerRadius;
  const rEnd = max - cornerRadius;
  const segments: string[] = [];

  if (edges.top) {
    const x1 = edges.left ? rStart : 0;
    const x2 = edges.right ? rEnd : 100;
    segments.push(`M ${x1} ${inset} L ${x2} ${inset}`);
  }
  if (edges.bottom) {
    const x1 = edges.left ? rStart : 0;
    const x2 = edges.right ? rEnd : 100;
    segments.push(`M ${x1} ${max} L ${x2} ${max}`);
  }
  if (edges.left) {
    const y1 = edges.top ? rStart : 0;
    const y2 = edges.bottom ? rEnd : 100;
    segments.push(`M ${inset} ${y1} L ${inset} ${y2}`);
  }
  if (edges.right) {
    const y1 = edges.top ? rStart : 0;
    const y2 = edges.bottom ? rEnd : 100;
    segments.push(`M ${max} ${y1} L ${max} ${y2}`);
  }

  // Smooth convex outer corners where two exposed edges meet
  if (edges.top && edges.left) {
    segments.push(`M ${inset} ${rStart} Q ${inset} ${inset} ${rStart} ${inset}`);
  }
  if (edges.top && edges.right) {
    segments.push(`M ${rEnd} ${inset} Q ${max} ${inset} ${max} ${rStart}`);
  }
  if (edges.bottom && edges.right) {
    segments.push(`M ${max} ${rEnd} Q ${max} ${max} ${rEnd} ${max}`);
  }
  if (edges.bottom && edges.left) {
    segments.push(`M ${rStart} ${max} Q ${inset} ${max} ${inset} ${rEnd}`);
  }

  // Seamless concave inner-corner joins so L-shaped / T-shaped islands stay closed
  if (concaveCorners.topLeft) {
    segments.push(`M 0 ${inset} L ${inset} ${inset} L ${inset} 0`);
  }
  if (concaveCorners.topRight) {
    segments.push(`M ${max} 0 L ${max} ${inset} L 100 ${inset}`);
  }
  if (concaveCorners.bottomRight) {
    segments.push(`M 100 ${max} L ${max} ${max} L ${max} 100`);
  }
  if (concaveCorners.bottomLeft) {
    segments.push(`M ${inset} 100 L ${inset} ${max} L 0 ${max}`);
  }

  return segments.join(' ');
}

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

function RadialMarkGlyph({ mark }: { mark: Exclude<RadialMarkKind, 'none'> }) {
  switch (mark) {
    case 'boost':
      return (
        <path
          d="M 42.5 16.5 L 50 8.5 L 57.5 16.5 L 53.7 16.5 L 50 12.5 L 46.3 16.5 Z"
          fill="#34d399"
          stroke="#064e3b"
          strokeOpacity={0.85}
          strokeWidth={1.25}
          strokeLinejoin="round"
        />
      );
    case 'strike':
      return (
        <polygon
          points="51.8,6.5 45.2,13.2 49.4,13.2 48.2,18.5 54.8,11.8 50.6,11.8"
          fill="#fda4af"
          stroke="#881337"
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
export function RadialRoundedRingMarks({ mark }: { mark: Exclude<RadialMarkKind, 'none'> }) {
  const spec = RADIAL_MARK_SPECS[mark];

  return (
    <g>
      {/* Subtle rounded-edge square corner guide arcs unifying the 4 radial stations */}
      <g
        fill="none"
        stroke={spec.arcColor}
        strokeWidth={1.6}
        strokeOpacity={0.46}
        strokeLinecap="round"
      >
        <path d="M 11.5 25 A 13.5 13.5 0 0 1 25 11.5" />
        <path d="M 75 11.5 A 13.5 13.5 0 0 1 88.5 25" />
        <path d="M 88.5 75 A 13.5 13.5 0 0 1 75 88.5" />
        <path d="M 25 88.5 A 13.5 13.5 0 0 1 11.5 75" />
      </g>

      {/* 4 cardinal radial micro-marks rotated cleanly around the square center */}
      {CARDINAL_ANGLES.map((angle) => (
        <g key={angle} transform={angle === 0 ? undefined : `rotate(${angle} 50 50)`}>
          <RadialMarkGlyph mark={mark} />
        </g>
      ))}
    </g>
  );
}

function PadlockSvg() {
  return (
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5 fill-current" aria-hidden="true">
      <path d="M5 7V5a3 3 0 1 1 6 0v2h1a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h1zm1.5 0h3V5a1.5 1.5 0 0 0-3 0v2z" />
    </svg>
  );
}

function SwordSvg() {
  return (
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5 fill-current" aria-hidden="true">
      <path d="M13.8 2.2a.75.75 0 0 0-.68-.2l-3.4.68-4.7 4.7-1.15-.6a.75.75 0 0 0-.88.14l-.53.53a.75.75 0 0 0 0 1.06l1.36 1.36-1.6 1.6a.75.75 0 1 0 1.06 1.06l1.6-1.6 1.36 1.36a.75.75 0 0 0 1.06 0l.53-.53a.75.75 0 0 0 .14-.88l-.6-1.15 4.7-4.7.68-3.4a.75.75 0 0 0-.2-.68z" />
    </svg>
  );
}

function ShieldSvg() {
  return (
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5 fill-current" aria-hidden="true">
      <path d="M8 1.5 2.5 3.8v3.9c0 3.4 2.3 5.9 5.5 6.8 3.2-.9 5.5-3.4 5.5-6.8V3.8L8 1.5z" />
    </svg>
  );
}

export interface SquareUnderlayProps {
  square: string;
  boardOrientation?: BoardOrientation;
  controlSdfUrl?: string | null;
  ambient: SquareAmbientModel | undefined;
  settings: HudLayerSettings;
  soloFilter?: HudSoloFilter | null;
  isHovered: boolean;
  isNewlyHangingInDrag: boolean;
}

export function SquareUnderlay({
  square,
  boardOrientation = 'white',
  controlSdfUrl = null,
  ambient,
  settings,
  soloFilter = null,
  isHovered,
  isNewlyHangingInDrag,
}: SquareUnderlayProps) {
  const render = resolveSquareRenderState(ambient, settings, soloFilter, isNewlyHangingInDrag);
  const showHoverFrame = isHovered && soloFilter === null && settings.enabled;

  // Board-wide SDF control wash sliced per square (strictly outline-free).
  // Rendered on every square when active so concave L-corner fillets & feathered edges
  // extending slightly into neutral squares are never clipped at tile borders.
  const visualGrid = controlSdfUrl ? squareToVisualGrid(square, boardOrientation) : null;
  const sdfWashStyle: CSSProperties | undefined =
    controlSdfUrl && visualGrid
      ? {
          backgroundImage: `url(${controlSdfUrl})`,
          backgroundSize: '800% 800%',
          backgroundPosition: `${(visualGrid.col / 7) * 100}% ${(visualGrid.row / 7) * 100}%`,
          backgroundRepeat: 'no-repeat',
        }
      : undefined;

  // Fallback CSS wash only if canvas SDF texture is unavailable (e.g., SSR/jsdom)
  const fallbackWashClass =
    !sdfWashStyle && render.showControlWash && ambient
      ? CONTROL_WASH_CLASSES[ambient.controlPolarity][ambient.controlStrength]
      : '';

  // Multi-square structure 1: Threatened king-zone outer island perimeter
  const kingDangerIsland = render.showKingDangerIsland ? (ambient?.kingDangerIsland ?? null) : null;
  const kingDangerGlowStyle = kingDangerIsland
    ? buildDirectionalIslandGlowStyle(
        kingDangerIsland.geometry,
        kingDangerIsland.severity === 2 ? 'rgba(239, 68, 68, 0.56)' : 'rgba(239, 68, 68, 0.36)',
      )
    : undefined;
  const kingDangerPerimeterPath = kingDangerIsland
    ? buildIslandPerimeterPath(kingDangerIsland.geometry, 2.2, 8)
    : '';

  // Multi-square structure 2: Passed pawn promotion runway outer island perimeter
  const runwayIsland = render.showPassedPawnRunway
    ? (ambient?.passedPawnRunwayIsland ?? null)
    : null;
  const runwayGlowStyle = runwayIsland
    ? buildDirectionalIslandGlowStyle(
        runwayIsland.geometry,
        runwayIsland.polarity === 'friendly'
          ? 'rgba(56, 189, 248, 0.34)'
          : 'rgba(251, 146, 60, 0.34)',
      )
    : undefined;
  const runwayPerimeterPath = runwayIsland
    ? buildIslandPerimeterPath(runwayIsland.geometry, 2.2, 8)
    : '';
  const runwayStrokeColor =
    runwayIsland?.polarity === 'friendly'
      ? 'rgba(56, 189, 248, 0.80)'
      : 'rgba(251, 146, 60, 0.80)';

  const hasSvgContent =
    kingDangerPerimeterPath.length > 0 ||
    runwayPerimeterPath.length > 0 ||
    render.radialMark !== 'none' ||
    render.solidOutline !== 'none' ||
    render.dashedOutline !== 'none' ||
    showHoverFrame;

  if (
    !sdfWashStyle &&
    !fallbackWashClass &&
    !kingDangerGlowStyle &&
    !runwayGlowStyle &&
    render.innerGlow === 'none' &&
    !render.showMateWash &&
    !render.showDragHangWash &&
    !hasSvgContent
  ) {
    return null;
  }

  const dashedInset = render.solidOutline !== 'none' ? 6.8 : 2.4;
  const dashedSize = 100 - dashedInset * 2;
  const dashedRadius = render.solidOutline !== 'none' ? 3 : 4;
  const dashedStyle =
    render.dashedOutline !== 'none' ? DASHED_OUTLINE_STYLES[render.dashedOutline] : null;

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-0 transition-colors duration-150 motion-reduce:transition-none ${fallbackWashClass}`}
      aria-hidden="true"
    >
      {/* SDF-smoothed outline-free net control territory wash */}
      {sdfWashStyle && <div className="absolute inset-0" style={sdfWashStyle} />}

      {/* Multi-square structure outer-edge glows (passed pawn runways + threatened king zones) */}
      {runwayGlowStyle && <div className="absolute inset-0" style={runwayGlowStyle} />}
      {kingDangerGlowStyle && <div className="absolute inset-0" style={kingDangerGlowStyle} />}

      {/* Soft rounded-edge square inner glow (square structure only: outposts & holes) */}
      {render.innerGlow !== 'none' && (
        <div
          className="absolute inset-0 rounded-[12%]"
          style={{ boxShadow: INNER_GLOW_SHADOWS[render.innerGlow] }}
        />
      )}

      {/* Subtle urgent wash only for Mate-in-1 or newly hanging drag blunder */}
      {render.showMateWash && <div className="absolute inset-0 bg-red-600/18" />}
      {render.showDragHangWash && <div className="absolute inset-0 bg-rose-500/18" />}

      {/* Vector layer: multi-square structure perimeters, radial marks, composable tile outlines */}
      {hasSvgContent && (
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full overflow-hidden">
          {/* 1. Passed pawn runway multi-square outer perimeter */}
          {runwayPerimeterPath && (
            <path
              d={runwayPerimeterPath}
              fill="none"
              stroke={runwayStrokeColor}
              strokeWidth={2.3}
              strokeLinecap="butt"
              strokeLinejoin="round"
            />
          )}

          {/* 2. Threatened king-zone multi-square outer perimeter */}
          {kingDangerPerimeterPath && (
            <path
              d={kingDangerPerimeterPath}
              fill="none"
              stroke={
                kingDangerIsland?.severity === 2
                  ? 'rgba(239, 68, 68, 0.74)'
                  : 'rgba(248, 113, 113, 0.58)'
              }
              strokeWidth={2.4}
              strokeDasharray="7 5"
              strokeLinecap="butt"
              strokeLinejoin="round"
            />
          )}

          {/* 3. Independent sharp 4-way radial marks in rounded-edge square ring */}
          {render.radialMark !== 'none' && <RadialRoundedRingMarks mark={render.radialMark} />}

          {/* 4. Primary solid tile outline (Mate-in-1 / Hanging) */}
          {render.solidOutline !== 'none' && (
            <rect
              x={2}
              y={2}
              width={96}
              height={96}
              rx={4}
              fill="none"
              stroke={SOLID_OUTLINE_COLORS[render.solidOutline]}
              strokeWidth={3.8}
            />
          )}

          {/* 5. Secondary segmented/dotted tile outline (nests cleanly inside solid outline) */}
          {dashedStyle && (
            <g>
              <rect
                x={dashedInset}
                y={dashedInset}
                width={dashedSize}
                height={dashedSize}
                rx={dashedRadius}
                fill="none"
                stroke="#171717"
                strokeOpacity={0.42}
                strokeWidth={4.6}
                strokeDasharray={dashedStyle.dasharray}
                strokeLinecap={dashedStyle.linecap}
              />
              <rect
                x={dashedInset}
                y={dashedInset}
                width={dashedSize}
                height={dashedSize}
                rx={dashedRadius}
                fill="none"
                stroke={dashedStyle.color}
                strokeWidth={3.1}
                strokeDasharray={dashedStyle.dasharray}
                strokeLinecap={dashedStyle.linecap}
              />
            </g>
          )}

          {/* 6. Active hover focus frame */}
          {showHoverFrame && (
            <rect
              x={1.5}
              y={1.5}
              width={97}
              height={97}
              rx={3}
              fill="none"
              stroke="#7dd3fc"
              strokeOpacity={0.78}
              strokeWidth={3}
            />
          )}
        </svg>
      )}
    </div>
  );
}

export interface SquareOverlayProps {
  ambient: SquareAmbientModel | undefined;
  settings: HudLayerSettings;
  soloFilter?: HudSoloFilter | null;
  legalMoveTarget: MoveLedgerEntry | undefined;
  isDragHoveredTarget: boolean;
  dragPreview: MovePreview | null;
}

export function SquareOverlay({
  ambient,
  settings,
  soloFilter = null,
  legalMoveTarget,
  isDragHoveredTarget,
  dragPreview,
}: SquareOverlayProps) {
  const render = resolveSquareRenderState(ambient, settings, soloFilter, false);

  if (!render.showTokens && !render.showDragIndicators) {
    return null;
  }

  const showTokens = render.showTokens && ambient !== undefined;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
      {/* Top-left: Padlocks (Restriction / Pin / Sole Defender) */}
      {showTokens && ambient.padlocks > 0 && (
        <div
          className="absolute left-0.5 top-0.5 flex items-center gap-0.5 rounded bg-amber-950/90 px-1 py-0.5 text-[9px] font-bold leading-none text-amber-300 shadow ring-1 ring-amber-400/50"
          title="Restriction / tactical commitment"
        >
          <PadlockSvg />
          {ambient.padlocks > 1 && <span>{ambient.padlocks}</span>}
        </div>
      )}

      {/* Top-right: Swords (Threat / Hanging / Exposure) or Mate-in-1 Alarm */}
      {showTokens && ambient.kingMateIn1 ? (
        <div className="absolute right-0.5 top-0.5 rounded bg-red-600 px-1 py-0.5 font-mono text-[9px] font-extrabold leading-none text-white shadow">
          M1
        </div>
      ) : showTokens && ambient.swords > 0 ? (
        <div
          className="absolute right-0.5 top-0.5 flex items-center gap-0.5 rounded bg-rose-950/90 px-1 py-0.5 text-[9px] font-bold leading-none text-rose-300 shadow ring-1 ring-rose-400/60"
          title="Threat / tactical exposure"
        >
          <SwordSvg />
          {ambient.swords > 1 && <span>{ambient.swords}</span>}
        </div>
      ) : null}

      {/* Bottom-left: Shields (Outpost / Mobility / Open File) */}
      {showTokens && ambient.shields > 0 && ambient.kingShelterPips === null && (
        <div
          className="absolute bottom-0.5 left-0.5 flex items-center gap-0.5 rounded bg-emerald-950/88 px-1 py-0.5 text-[9px] font-bold leading-none text-emerald-300 shadow ring-1 ring-emerald-400/50"
          title="Positional support / activity"
        >
          <ShieldSvg />
          {ambient.shields > 1 && <span>{ambient.shields}</span>}
        </div>
      )}

      {/* Bottom: King 3-Pip Shelter Armor Bar + Danger cp badge */}
      {showTokens && ambient.kingShelterPips !== null && (
        <div className="absolute bottom-0.5 left-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded bg-neutral-950/85 px-1 py-0.5 shadow ring-1 ring-neutral-700/80">
          {[0, 1, 2].map((pip) => (
            <span
              key={pip}
              className={`h-1.5 w-2 rounded-[1px] ${
                pip < ambient.kingShelterPips! ? 'bg-emerald-400' : 'bg-neutral-700'
              }`}
            />
          ))}
          {ambient.kingDangerCp <= -20 && (
            <span className="ml-0.5 font-mono text-[8px] font-bold leading-none text-rose-400">
              {ambient.kingDangerCp}
            </span>
          )}
        </div>
      )}

      {/* Dragging: legal destination indicator dots (colored by 1-ply SEE / mate) */}
      {render.showDragIndicators && legalMoveTarget && !isDragHoveredTarget && (
        <div className="absolute inset-0 flex items-center justify-center">
          <span
            className={`rounded-full shadow ${
              legalMoveTarget.mate
                ? 'h-4 w-4 bg-amber-400/85 ring-2 ring-amber-100'
                : legalMoveTarget.dest_see_cp < 0
                  ? 'h-3 w-3 bg-rose-500/75 ring-2 ring-rose-950/70'
                  : legalMoveTarget.capture
                    ? 'h-4 w-4 bg-emerald-400/75 ring-2 ring-emerald-950/70'
                    : 'h-2.5 w-2.5 bg-emerald-300/65'
            }`}
          />
        </div>
      )}

      {/* Dragging hovered destination: live SEE pill */}
      {render.showDragIndicators && isDragHoveredTarget && dragPreview?.legal && (
        <div className="absolute inset-x-0.5 bottom-0.5 flex justify-center">
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none shadow ${
              legalMoveTarget?.mate
                ? 'bg-amber-500 text-neutral-950'
                : dragPreview.dest_see_cp < 0
                  ? 'bg-rose-600 text-white'
                  : dragPreview.dest_see_cp > 0
                    ? 'bg-emerald-600 text-white'
                    : 'bg-neutral-900/90 text-neutral-100 ring-1 ring-neutral-600'
            }`}
          >
            {legalMoveTarget?.mate
              ? 'MATE!'
              : dragPreview.dest_see_cp === 0
                ? 'SAFE'
                : `${formatSignedCp(dragPreview.dest_see_cp)} cp`}
          </span>
        </div>
      )}
    </div>
  );
}
