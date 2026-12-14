import { memo } from 'react';
import { type BoardOrientation, squareToBoardCenter } from '../../board/boardGeometry';
import type { AnimationKind, CompositedEdgePath, EdgeCapKind } from '../ir';

export interface UserBoardArrow {
  readonly from: string;
  readonly to: string;
  readonly color?: string;
  readonly preview?: boolean;
}

export interface VectorSvgLayerProps {
  orientation: BoardOrientation;
  edges: readonly CompositedEdgePath[];
  userArrows?: readonly UserBoardArrow[];
  /** Live in-progress arrow rendered while the user is right-click dragging across squares. */
  draftUserArrow?: UserBoardArrow | null;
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

interface Pt {
  x: number;
  y: number;
}

function unitVec(a: Pt, b: Pt): { ux: number; uy: number; dist: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 1e-3) return { ux: 1, uy: 0, dist: 0 };
  return { ux: dx / dist, uy: dy / dist, dist };
}

function arrowPolygonPoints(tip: Pt, ux: number, uy: number, width: number): string {
  const px = -uy;
  const py = ux;
  const headLen = Math.max(18, width * 2.5);
  const halfW = Math.max(11, width * 1.45);
  const bx = tip.x - ux * headLen;
  const by = tip.y - uy * headLen;
  const p1x = bx + px * halfW;
  const p1y = by + py * halfW;
  const p2x = bx - px * halfW;
  const p2y = by - py * halfW;
  return `${tip.x},${tip.y} ${p1x},${p1y} ${p2x},${p2y}`;
}

function diamondPolygonPoints(tip: Pt, ux: number, uy: number, width: number): string {
  const px = -uy;
  const py = ux;
  const r = Math.max(9, width * 1.25);
  return [
    `${tip.x + ux * r},${tip.y + uy * r}`,
    `${tip.x + px * r * 0.72},${tip.y + py * r * 0.72}`,
    `${tip.x - ux * r},${tip.y - uy * r}`,
    `${tip.x - px * r * 0.72},${tip.y - py * r * 0.72}`,
  ].join(' ');
}

function renderEndCapHalo(
  tip: Pt,
  ux: number,
  uy: number,
  kind: EdgeCapKind,
  haloColor: string,
  width: number,
  haloExtra: number,
) {
  if (kind === 'none') return null;
  const px = -uy;
  const py = ux;

  if (kind === 'arrow') {
    return (
      <polygon
        data-vector-cap-halo="arrow"
        points={arrowPolygonPoints(tip, ux, uy, width)}
        fill={haloColor}
        stroke={haloColor}
        strokeWidth={haloExtra}
        strokeLinejoin="round"
      />
    );
  }

  if (kind === 'dot') {
    return (
      <circle
        data-vector-cap-halo="dot"
        cx={tip.x}
        cy={tip.y}
        r={Math.max(7, width * 0.9) + haloExtra * 0.5}
        fill={haloColor}
      />
    );
  }

  if (kind === 'diamond') {
    return (
      <polygon
        data-vector-cap-halo="diamond"
        points={diamondPolygonPoints(tip, ux, uy, width)}
        fill={haloColor}
        stroke={haloColor}
        strokeWidth={haloExtra}
        strokeLinejoin="round"
      />
    );
  }

  // 'bar' (perpendicular blocker T-cap)
  const half = Math.max(12, width * 1.5);
  return (
    <line
      data-vector-cap-halo="bar"
      x1={tip.x + px * half}
      y1={tip.y + py * half}
      x2={tip.x - px * half}
      y2={tip.y - py * half}
      stroke={haloColor}
      strokeWidth={Math.max(4, width * 0.55) + haloExtra}
      strokeLinecap="round"
    />
  );
}

function renderEndCap(
  tip: Pt,
  ux: number,
  uy: number,
  kind: EdgeCapKind,
  color: string,
  width: number,
  opacity = 1,
) {
  if (kind === 'none') return null;
  const px = -uy;
  const py = ux;

  if (kind === 'arrow') {
    return (
      <polygon points={arrowPolygonPoints(tip, ux, uy, width)} fill={color} fillOpacity={opacity} />
    );
  }

  if (kind === 'dot') {
    return (
      <circle
        cx={tip.x}
        cy={tip.y}
        r={Math.max(7, width * 0.9)}
        fill={color}
        fillOpacity={opacity}
      />
    );
  }

  if (kind === 'diamond') {
    return (
      <polygon
        points={diamondPolygonPoints(tip, ux, uy, width)}
        fill={color}
        fillOpacity={opacity}
      />
    );
  }

  // 'bar' (perpendicular blocker T-cap)
  const half = Math.max(12, width * 1.5);
  return (
    <line
      x1={tip.x + px * half}
      y1={tip.y + py * half}
      x2={tip.x - px * half}
      y2={tip.y - py * half}
      stroke={color}
      strokeWidth={Math.max(4, width * 0.55)}
      strokeOpacity={opacity}
      strokeLinecap="round"
    />
  );
}

function renderMidStamp(
  mid: Pt,
  stamp: NonNullable<CompositedEdgePath['midStamp']>,
  opacity: number,
) {
  const s = stamp.size;
  if (stamp.kind === 'cross') {
    const r = s * 0.55;
    return (
      <g opacity={opacity}>
        <circle cx={mid.x} cy={mid.y} r={r + 4} fill="#141418" fillOpacity={0.85} />
        <line
          x1={mid.x - r}
          y1={mid.y - r}
          x2={mid.x + r}
          y2={mid.y + r}
          stroke={stamp.color}
          strokeWidth={4.5}
          strokeLinecap="round"
        />
        <line
          x1={mid.x + r}
          y1={mid.y - r}
          x2={mid.x - r}
          y2={mid.y + r}
          stroke={stamp.color}
          strokeWidth={4.5}
          strokeLinecap="round"
        />
      </g>
    );
  }

  if (stamp.kind === 'dot') {
    return (
      <circle
        cx={mid.x}
        cy={mid.y}
        r={s * 0.45}
        fill={stamp.color}
        stroke="#141418"
        strokeWidth={2.5}
        opacity={opacity}
      />
    );
  }

  // 'pill'
  const text = stamp.text ?? '';
  if (!text) return null;
  const pillW = Math.max(36, text.length * 10 + 14);
  const pillH = 22;
  return (
    <g opacity={opacity}>
      <rect
        x={mid.x - pillW / 2}
        y={mid.y - pillH / 2}
        width={pillW}
        height={pillH}
        rx={pillH / 2}
        fill={stamp.bg ?? '#18181b'}
        stroke={stamp.color}
        strokeWidth={2}
      />
      <text
        x={mid.x}
        y={mid.y + 4.5}
        textAnchor="middle"
        fill={stamp.fg ?? '#f8fafc'}
        fontSize={13}
        fontWeight={700}
        fontFamily="ui-monospace, monospace"
      >
        {text}
      </text>
    </g>
  );
}

function renderUserBoardArrow(
  arrow: UserBoardArrow,
  orientation: BoardOrientation,
  key: string,
  opacity: number,
  isPreview: boolean,
) {
  const startPt = squareToBoardCenter(arrow.from, orientation, 800);
  const endPt = squareToBoardCenter(arrow.to, orientation, 800);
  if (!startPt || !endPt) return null;
  const vec = unitVec(startPt, endPt);
  if (vec.dist < 1) return null;
  const color = arrow.color ?? '#f59e0b';
  const width = 13;
  const headLen = Math.max(18, width * 2.5);
  const pStart: Pt = { x: startPt.x + vec.ux * 18, y: startPt.y + vec.uy * 18 };
  const tipPt: Pt = { x: endPt.x - vec.ux * 14, y: endPt.y - vec.uy * 14 };
  const pEnd: Pt = {
    x: tipPt.x - vec.ux * (headLen - 2),
    y: tipPt.y - vec.uy * (headLen - 2),
  };
  return (
    <g
      key={key}
      opacity={opacity}
      data-user-arrow={isPreview ? undefined : `${arrow.from}-${arrow.to}`}
      data-user-arrow-preview={isPreview ? `${arrow.from}-${arrow.to}` : undefined}
    >
      <line
        x1={pStart.x}
        y1={pStart.y}
        x2={pEnd.x}
        y2={pEnd.y}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
      />
      {renderEndCap(tipPt, vec.ux, vec.uy, 'arrow', color, width, 1)}
    </g>
  );
}

/**
 * Z5_VECTOR renderer: single board-wide SVG (`0 0 800 800`) presenting straight, curved
 * (including compositor-auto-separated opposing arcs), elbow, and multi-leg `via[]` rays
 * with unified shaft + terminator halos, per-leg `segmentRules`, mid-stamps, animations, and user arrows.
 */
export const VectorSvgLayer = memo(function VectorSvgLayer({
  orientation,
  edges,
  userArrows = [],
  draftUserArrow = null,
}: VectorSvgLayerProps) {
  if (edges.length === 0 && userArrows.length === 0 && !draftUserArrow) return null;

  const draftColor = draftUserArrow?.color ?? '#f59e0b';
  const draftMatchesExactCommitted = draftUserArrow
    ? userArrows.some(
        (a) =>
          a.from === draftUserArrow.from &&
          a.to === draftUserArrow.to &&
          (a.color ?? '#f59e0b') === draftColor,
      )
    : false;

  return (
    <svg
      viewBox="0 0 800 800"
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {edges.map((edge) => {
        const startPt = squareToBoardCenter(edge.from, orientation, 800);
        const endPt = squareToBoardCenter(edge.to, orientation, 800);
        if (!startPt || !endPt) return null;

        const cls = animClass(edge.animation);
        const trimStart = edge.tail === 'none' ? 16 : 12;
        const trimEnd = edge.head === 'arrow' ? 16 : 14;
        const haloExtra = Math.max(4.5, edge.haloWidth - edge.width);
        const haloOpacity = edge.opacity * 0.55;

        // Multi-leg polyline path when `via[]` waypoints are present
        if (edge.via && edge.via.length > 0) {
          const waypoints: Pt[] = [startPt];
          for (const v of edge.via) {
            const p = squareToBoardCenter(v, orientation, 800);
            if (p) waypoints.push(p);
          }
          waypoints.push(endPt);

          const legCount = waypoints.length - 1;
          const rawLegs = Array.from({ length: legCount }, (_, legIdx) => {
            const pA = waypoints[legIdx];
            const pB = waypoints[legIdx + 1];
            const vec = unitVec(pA, pB);
            if (vec.dist < 1) return null;
            const rule = edge.segmentRules?.find((r) => r.leg === legIdx);
            const stroke = rule?.stroke ?? edge.stroke;
            const width = rule?.width ?? edge.width;
            const opacity = rule?.opacity ?? edge.opacity;
            const dash = rule?.dasharray ?? edge.dasharray;
            return { legIdx, pA, pB, vec, stroke, width, opacity, dash };
          }).filter((leg): leg is NonNullable<typeof leg> => leg !== null);

          if (rawLegs.length === 0) return null;

          const lastRaw = rawLegs[rawLegs.length - 1];
          const tipPt: Pt = {
            x: lastRaw.pB.x - lastRaw.vec.ux * trimEnd,
            y: lastRaw.pB.y - lastRaw.vec.uy * trimEnd,
          };
          const headColor = lastRaw.stroke;
          const headWidth = lastRaw.width;
          const headOpacity = lastRaw.opacity;

          const legs = rawLegs.map((leg, idx) => {
            const isFirst = idx === 0;
            const isLast = idx === rawLegs.length - 1;
            const sTrim = isFirst ? trimStart : 0;
            const eTrim = isLast
              ? edge.head === 'arrow'
                ? trimEnd + Math.max(12, leg.width * 1.65)
                : trimEnd
              : 0;
            return {
              ...leg,
              x1: leg.pA.x + leg.vec.ux * sTrim,
              y1: leg.pA.y + leg.vec.uy * sTrim,
              x2: leg.pB.x - leg.vec.ux * eTrim,
              y2: leg.pB.y - leg.vec.uy * eTrim,
            };
          });
          const leadLegs = legs.slice(0, -1);
          const finalLeg = legs[legs.length - 1];

          return (
            <g key={edge.id} className={cls}>
              {/* Unified halo pass (legs + tail + terminator) composited once for zero seam */}
              {edge.halo && (
                <g opacity={Math.max(haloOpacity, headOpacity * 0.55)}>
                  {legs.map((leg) => (
                    <line
                      key={`${edge.id}:halo:${leg.legIdx}`}
                      x1={leg.x1}
                      y1={leg.y1}
                      x2={leg.x2}
                      y2={leg.y2}
                      stroke={edge.halo ?? undefined}
                      strokeWidth={leg.width + haloExtra}
                      strokeLinecap={edge.linecap}
                    />
                  ))}
                  {edge.tail === 'dot' && (
                    <circle
                      cx={legs[0].x1}
                      cy={legs[0].y1}
                      r={Math.max(5, legs[0].width * 0.7) + haloExtra * 0.5}
                      fill={edge.halo}
                    />
                  )}
                  {renderEndCapHalo(
                    tipPt,
                    finalLeg.vec.ux,
                    finalLeg.vec.uy,
                    edge.head,
                    edge.halo,
                    headWidth,
                    haloExtra,
                  )}
                </g>
              )}

              {/* Earlier foreground legs */}
              {leadLegs.map((leg) => (
                <line
                  key={`${edge.id}:leg:${leg.legIdx}`}
                  x1={leg.x1}
                  y1={leg.y1}
                  x2={leg.x2}
                  y2={leg.y2}
                  stroke={leg.stroke}
                  strokeWidth={leg.width}
                  strokeOpacity={leg.opacity}
                  strokeDasharray={leg.dash ? leg.dash.join(' ') : undefined}
                  strokeLinecap={edge.linecap}
                />
              ))}

              {/* Final leg + terminator composited together at headOpacity for zero arrowhead overlap seam */}
              <g opacity={headOpacity}>
                <line
                  key={`${edge.id}:leg:${finalLeg.legIdx}`}
                  x1={finalLeg.x1}
                  y1={finalLeg.y1}
                  x2={finalLeg.x2}
                  y2={finalLeg.y2}
                  stroke={finalLeg.stroke}
                  strokeWidth={finalLeg.width}
                  strokeDasharray={finalLeg.dash ? finalLeg.dash.join(' ') : undefined}
                  strokeLinecap={edge.linecap}
                />
                {edge.tail === 'dot' && legs.length === 1 && (
                  <circle
                    cx={finalLeg.x1}
                    cy={finalLeg.y1}
                    r={Math.max(5, finalLeg.width * 0.7)}
                    fill={finalLeg.stroke}
                  />
                )}
                {renderEndCap(
                  tipPt,
                  finalLeg.vec.ux,
                  finalLeg.vec.uy,
                  edge.head,
                  headColor,
                  headWidth,
                  1,
                )}
              </g>

              {edge.tail === 'dot' && legs.length > 1 && (
                <circle
                  cx={legs[0].x1}
                  cy={legs[0].y1}
                  r={Math.max(5, legs[0].width * 0.7)}
                  fill={legs[0].stroke}
                  opacity={legs[0].opacity}
                />
              )}

              {/* Waypoint pivot ring on intermediate `via` squares */}
              {waypoints.slice(1, -1).map((vp, i) => (
                <circle
                  key={`${edge.id}:via:${i}`}
                  cx={vp.x}
                  cy={vp.y}
                  r={6.5}
                  fill="#141418"
                  stroke={edge.stroke}
                  strokeWidth={3}
                  opacity={edge.opacity}
                />
              ))}
            </g>
          );
        }

        // Single-segment routing: straight, arc, or elbow
        const vec = unitVec(startPt, endPt);
        if (vec.dist < 1) return null;

        const dashStr = edge.dasharray ? edge.dasharray.join(' ') : undefined;
        const headPullback = edge.head === 'arrow' ? Math.max(12, edge.width * 1.65) : 0;

        if (edge.resolvedRouting === 'arc' && Math.abs(edge.resolvedCurve) > 0.5) {
          const mx = (startPt.x + endPt.x) / 2;
          const my = (startPt.y + endPt.y) / 2;
          const nx = -vec.uy;
          const ny = vec.ux;
          const cx = mx + nx * edge.resolvedCurve;
          const cy = my + ny * edge.resolvedCurve;

          const startTan = unitVec(startPt, { x: cx, y: cy });
          const endTan = unitVec({ x: cx, y: cy }, endPt);

          const pStart: Pt = {
            x: startPt.x + startTan.ux * trimStart,
            y: startPt.y + startTan.uy * trimStart,
          };
          const tipPt: Pt = {
            x: endPt.x - endTan.ux * trimEnd,
            y: endPt.y - endTan.uy * trimEnd,
          };
          const pEnd: Pt = {
            x: tipPt.x - endTan.ux * headPullback,
            y: tipPt.y - endTan.uy * headPullback,
          };
          const d = `M ${pStart.x} ${pStart.y} Q ${cx} ${cy} ${pEnd.x} ${pEnd.y}`;
          const midPt: Pt = {
            x: 0.25 * pStart.x + 0.5 * cx + 0.25 * pEnd.x,
            y: 0.25 * pStart.y + 0.5 * cy + 0.25 * pEnd.y,
          };

          return (
            <g key={edge.id} className={cls}>
              {edge.halo && (
                <g opacity={haloOpacity}>
                  <path
                    d={d}
                    fill="none"
                    stroke={edge.halo}
                    strokeWidth={edge.width + haloExtra}
                    strokeLinecap={edge.linecap}
                  />
                  {edge.tail === 'dot' && (
                    <circle
                      data-vector-cap-halo="tail-dot"
                      cx={pStart.x}
                      cy={pStart.y}
                      r={Math.max(5, edge.width * 0.7) + haloExtra * 0.5}
                      fill={edge.halo}
                    />
                  )}
                  {renderEndCapHalo(
                    tipPt,
                    endTan.ux,
                    endTan.uy,
                    edge.head,
                    edge.halo,
                    edge.width,
                    haloExtra,
                  )}
                </g>
              )}
              <g opacity={edge.opacity}>
                <path
                  d={d}
                  fill="none"
                  stroke={edge.stroke}
                  strokeWidth={edge.width}
                  strokeDasharray={dashStr}
                  strokeLinecap={edge.linecap}
                />
                {edge.tail === 'dot' && (
                  <circle
                    cx={pStart.x}
                    cy={pStart.y}
                    r={Math.max(5, edge.width * 0.7)}
                    fill={edge.stroke}
                  />
                )}
                {renderEndCap(tipPt, endTan.ux, endTan.uy, edge.head, edge.stroke, edge.width, 1)}
              </g>
              {edge.midStamp && renderMidStamp(midPt, edge.midStamp, edge.opacity)}
            </g>
          );
        }

        if (
          edge.resolvedRouting === 'elbow' &&
          Math.abs(endPt.x - startPt.x) >= 1 &&
          Math.abs(endPt.y - startPt.y) >= 1
        ) {
          const bend: Pt =
            Math.abs(endPt.x - startPt.x) >= Math.abs(endPt.y - startPt.y)
              ? { x: endPt.x, y: startPt.y }
              : { x: startPt.x, y: endPt.y };
          const v1 = unitVec(startPt, bend);
          const v2 = unitVec(bend, endPt);
          const pStart: Pt = { x: startPt.x + v1.ux * trimStart, y: startPt.y + v1.uy * trimStart };
          const tipPt: Pt = { x: endPt.x - v2.ux * trimEnd, y: endPt.y - v2.uy * trimEnd };
          const pEnd: Pt = { x: tipPt.x - v2.ux * headPullback, y: tipPt.y - v2.uy * headPullback };
          const d = `M ${pStart.x} ${pStart.y} L ${bend.x} ${bend.y} L ${pEnd.x} ${pEnd.y}`;
          return (
            <g key={edge.id} className={cls}>
              {edge.halo && (
                <g opacity={haloOpacity}>
                  <path
                    d={d}
                    fill="none"
                    stroke={edge.halo}
                    strokeWidth={edge.width + haloExtra}
                    strokeLinecap={edge.linecap}
                    strokeLinejoin="round"
                  />
                  {renderEndCapHalo(
                    tipPt,
                    v2.ux,
                    v2.uy,
                    edge.head,
                    edge.halo,
                    edge.width,
                    haloExtra,
                  )}
                </g>
              )}
              <g opacity={edge.opacity}>
                <path
                  d={d}
                  fill="none"
                  stroke={edge.stroke}
                  strokeWidth={edge.width}
                  strokeDasharray={dashStr}
                  strokeLinecap={edge.linecap}
                  strokeLinejoin="round"
                />
                {renderEndCap(tipPt, v2.ux, v2.uy, edge.head, edge.stroke, edge.width, 1)}
              </g>
            </g>
          );
        }

        // Default straight edge
        const pStart: Pt = { x: startPt.x + vec.ux * trimStart, y: startPt.y + vec.uy * trimStart };
        const tipPt: Pt = { x: endPt.x - vec.ux * trimEnd, y: endPt.y - vec.uy * trimEnd };
        const pEnd: Pt = {
          x: tipPt.x - vec.ux * headPullback,
          y: tipPt.y - vec.uy * headPullback,
        };
        const midPt: Pt = { x: (pStart.x + tipPt.x) / 2, y: (pStart.y + tipPt.y) / 2 };

        return (
          <g key={edge.id} className={cls}>
            {edge.halo && (
              <g opacity={haloOpacity}>
                <line
                  x1={pStart.x}
                  y1={pStart.y}
                  x2={pEnd.x}
                  y2={pEnd.y}
                  stroke={edge.halo}
                  strokeWidth={edge.width + haloExtra}
                  strokeLinecap={edge.linecap}
                />
                {edge.tail === 'dot' && (
                  <circle
                    data-vector-cap-halo="tail-dot"
                    cx={pStart.x}
                    cy={pStart.y}
                    r={Math.max(5, edge.width * 0.7) + haloExtra * 0.5}
                    fill={edge.halo}
                  />
                )}
                {renderEndCapHalo(
                  tipPt,
                  vec.ux,
                  vec.uy,
                  edge.head,
                  edge.halo,
                  edge.width,
                  haloExtra,
                )}
              </g>
            )}
            <g opacity={edge.opacity}>
              <line
                x1={pStart.x}
                y1={pStart.y}
                x2={pEnd.x}
                y2={pEnd.y}
                stroke={edge.stroke}
                strokeWidth={edge.width}
                strokeDasharray={dashStr}
                strokeLinecap={edge.linecap}
              />
              {edge.tail === 'dot' && (
                <circle
                  cx={pStart.x}
                  cy={pStart.y}
                  r={Math.max(5, edge.width * 0.7)}
                  fill={edge.stroke}
                />
              )}
              {renderEndCap(tipPt, vec.ux, vec.uy, edge.head, edge.stroke, edge.width, 1)}
            </g>
            {edge.midStamp && renderMidStamp(midPt, edge.midStamp, edge.opacity)}
          </g>
        );
      })}

      {/* User right-click drawn board arrows (dimmed if currently hovered for toggle-off) */}
      {userArrows.map((arrow) => {
        const isBeingToggledOff =
          draftUserArrow !== null &&
          draftUserArrow.from === arrow.from &&
          draftUserArrow.to === arrow.to &&
          (arrow.color ?? '#f59e0b') === draftColor;
        return renderUserBoardArrow(
          arrow,
          orientation,
          `user-arrow:${arrow.from}:${arrow.to}`,
          isBeingToggledOff ? 0.35 : 0.82,
          false,
        );
      })}

      {/* Live in-progress user arrow preview during right-click drag */}
      {draftUserArrow &&
        !draftMatchesExactCommitted &&
        renderUserBoardArrow(
          draftUserArrow,
          orientation,
          `user-arrow-preview:${draftUserArrow.from}:${draftUserArrow.to}`,
          0.58,
          true,
        )}
    </svg>
  );
});
