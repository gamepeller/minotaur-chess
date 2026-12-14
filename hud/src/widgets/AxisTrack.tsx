import type { CSSProperties } from 'react';

export type AxisDirection = 'vertical' | 'horizontal';
export type AxisSpanPattern = 'solid' | 'hatch' | 'hatch-reverse';
export type AxisStatusState = 'ready' | 'loading' | 'idle' | 'error';

export interface AxisSpan {
  readonly id: string;
  /** Start coordinate in [0..1] along the logical axis (0 = bottom/left unless reversed). */
  readonly from: number;
  /** End coordinate in [0..1] along the logical axis. */
  readonly to: number;
  /** CSS color string for the span fill. */
  readonly color: string;
  /** Optional diagonal stripe pattern overlay. */
  readonly pattern?: AxisSpanPattern;
  /** Optional stripe highlight color when `pattern` is hatched. */
  readonly patternColor?: string;
  /** Optional opacity [0..1]. */
  readonly opacity?: number;
  /** Optional native hover tooltip for this interval. */
  readonly tooltip?: string;
  readonly onHoverStart?: () => void;
  readonly onHoverEnd?: () => void;
  readonly onClick?: () => void;
}

export interface AxisTick {
  readonly id: string;
  /** Logical coordinate in [0..1]. */
  readonly at: number;
  /** CSS color string. */
  readonly color: string;
  /** Line thickness in px (default 2). */
  readonly thickness?: number;
  /** Optional dashed line style. */
  readonly dashed?: boolean;
  /** Optional CSS glow shadow color (e.g. "rgba(251, 191, 36, 0.9)"). */
  readonly glow?: string;
  /** Optional tiny mono tag rendered on the tick line. */
  readonly tag?: string;
  /** Optional tag text color (default #f5f5f4). */
  readonly tagFg?: string;
  /** Optional tag background (default rgba(10, 10, 14, 0.85)). */
  readonly tagBg?: string;
}

export interface AxisCallout {
  readonly id: string;
  /**
   * Logical placement along the track:
   * - `'start'`: pinned at the 0-end (bottom for vertical, left for horizontal; flips on `reverse`)
   * - `'end'`: pinned at the 1-end (top for vertical, right for horizontal; flips on `reverse`)
   * - `'center'`: centered at 0.5
   * - `number`: positioned at exact [0..1] coordinate along the track
   */
  readonly at: number | 'start' | 'end' | 'center';
  readonly text: string;
  readonly bg?: string;
  readonly fg?: string;
  readonly border?: string;
  readonly fontWeight?: 'normal' | 'medium' | 'semibold' | 'bold';
  readonly fontSizePx?: number;
  readonly tooltip?: string;
  readonly onClick?: () => void;
}

export interface AxisStatusOverlay {
  readonly status: AxisStatusState;
  readonly unloadedLabel?: string;
  readonly tooltip?: string;
  readonly onUnloadedClick?: () => void;
}

export interface AxisTrackProps {
  axis: AxisDirection;
  /** Reverses logical 0..1 direction (e.g. board orientation flip). */
  reverse?: boolean;
  spans: readonly AxisSpan[];
  ticks?: readonly AxisTick[];
  callouts?: readonly AxisCallout[];
  /** Optional equality/reference guide line at logical [0..1] coordinate (e.g. 0.5). */
  guideAt?: number | null;
  guideColor?: string;
  guideThickness?: number;
  /** Optional status overlay for idle/error/loading interactive states. */
  statusOverlay?: AxisStatusOverlay;
  /** Optional CSS frame/sizing class overrides (e.g. "w-10" for vertical or "h-3 w-full" for horizontal). */
  className?: string;
  /** Optional container background color (default #171717). */
  backgroundColor?: string;
  /** Optional container border color class or inline CSS color. */
  borderColor?: string;
  ariaLabel?: string;
  ariaValueNow?: number;
  ariaValueText?: string;
  tooltip?: string;
  testId?: string;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function WarningTriangleIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M8.57 3.22 2.27 14.13A1.65 1.65 0 0 0 3.7 16.6h12.6a1.65 1.65 0 0 0 1.43-2.47L11.43 3.22a1.65 1.65 0 0 0-2.86 0Z" />
      <path d="M10 7.75v3.5" />
      <circle cx="10" cy="13.75" r="0.65" fill="currentColor" stroke="none" />
    </svg>
  );
}

function buildPatternBackground(
  pattern: AxisSpanPattern | undefined,
  patternColor: string,
): string | undefined {
  if (!pattern || pattern === 'solid') return undefined;
  const angle = pattern === 'hatch' ? '-45deg' : '45deg';
  return `repeating-linear-gradient(${angle}, ${patternColor} 0px, ${patternColor} 3px, transparent 3px, transparent 7px)`;
}

function spanGeometryStyle(
  axis: AxisDirection,
  reverse: boolean,
  rawFrom: number,
  rawTo: number,
): CSSProperties {
  const lo = clamp01(Math.min(rawFrom, rawTo));
  const hi = clamp01(Math.max(rawFrom, rawTo));
  const extentPct = `${(hi - lo) * 100}%`;
  const startPct = `${lo * 100}%`;

  if (axis === 'vertical') {
    return reverse
      ? { top: startPct, height: extentPct, left: 0, right: 0 }
      : { bottom: startPct, height: extentPct, left: 0, right: 0 };
  }
  return reverse
    ? { right: startPct, width: extentPct, top: 0, bottom: 0 }
    : { left: startPct, width: extentPct, top: 0, bottom: 0 };
}

function coordToCssPercent(axis: AxisDirection, reverse: boolean, at: number): CSSProperties {
  const c = clamp01(at);
  if (axis === 'vertical') {
    const topPct = reverse ? c * 100 : (1 - c) * 100;
    return { top: `${topPct}%`, transform: 'translateY(-50%)' };
  }
  const leftPct = reverse ? (1 - c) * 100 : c * 100;
  return { left: `${leftPct}%`, transform: 'translateX(-50%)' };
}

function calloutPositionStyle(
  axis: AxisDirection,
  reverse: boolean,
  at: AxisCallout['at'],
): CSSProperties {
  if (at === 'center') {
    return axis === 'vertical'
      ? { top: '50%', left: 2, right: 2, transform: 'translateY(-50%)' }
      : { left: '50%', top: '50%', transform: 'translate(-50%, -50%)' };
  }
  if (at === 'start') {
    if (axis === 'vertical') {
      return reverse ? { top: 4, left: 1, right: 1 } : { bottom: 4, left: 1, right: 1 };
    }
    return reverse
      ? { right: 4, top: '50%', transform: 'translateY(-50%)' }
      : { left: 4, top: '50%', transform: 'translateY(-50%)' };
  }
  if (at === 'end') {
    if (axis === 'vertical') {
      return reverse ? { bottom: 4, left: 1, right: 1 } : { top: 4, left: 1, right: 1 };
    }
    return reverse
      ? { left: 4, top: '50%', transform: 'translateY(-50%)' }
      : { right: 4, top: '50%', transform: 'translateY(-50%)' };
  }

  // Clamp numeric callouts gently away from edges so chips never clip outside the track frame.
  const clamped = Math.min(0.86, Math.max(0.14, clamp01(at)));
  if (axis === 'vertical') {
    const topPct = reverse ? clamped * 100 : (1 - clamped) * 100;
    return { top: `${topPct}%`, left: 2, right: 2, transform: 'translateY(-50%)' };
  }
  const leftPct = reverse ? (1 - clamped) * 100 : clamped * 100;
  return { left: `${leftPct}%`, top: '50%', transform: 'translate(-50%, -50%)' };
}

/**
 * Pure, zero-semantic 1D [0..1] linear track component.
 * Renders arbitrary interval spans (solid or hatched, hoverable/clickable), reference guides,
 * floating marker ticks, anchored/floating callout chips, and interactive unloaded/loading states.
 */
export function AxisTrack({
  axis,
  reverse = false,
  spans,
  ticks = [],
  callouts = [],
  guideAt = null,
  guideColor = 'rgba(115, 115, 115, 0.5)',
  guideThickness = 1,
  statusOverlay,
  className,
  backgroundColor = '#171717',
  borderColor = 'rgba(64, 64, 64, 0.85)',
  ariaLabel,
  ariaValueNow,
  ariaValueText,
  tooltip,
  testId,
}: AxisTrackProps) {
  const isVertical = axis === 'vertical';
  const status = statusOverlay?.status ?? 'ready';
  const isUnloaded = status === 'idle' || status === 'error';
  const isLoading = status === 'loading';

  const defaultSizeClass = isVertical ? 'w-9 self-stretch' : 'h-4 w-full';

  if (isUnloaded) {
    const label = statusOverlay?.tooltip ?? tooltip ?? 'Data source unavailable.';
    const unloadedText = statusOverlay?.unloadedLabel ?? 'OFF';

    return (
      <button
        type="button"
        data-testid={testId}
        data-axis={axis}
        data-axis-status={status}
        onClick={statusOverlay?.onUnloadedClick}
        title={label}
        aria-label={label}
        className={`group relative flex shrink-0 items-center justify-between overflow-hidden rounded-md border border-amber-500/45 bg-neutral-900/90 text-amber-300 transition-colors hover:border-amber-400/70 hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 ${
          isVertical ? 'flex-col py-2' : 'flex-row px-2'
        } ${className ?? defaultSizeClass}`}
      >
        <span className="font-mono text-[10px] font-medium tabular-nums text-neutral-500">—</span>
        <span className={`flex items-center gap-1.5 ${isVertical ? 'flex-col' : 'flex-row'}`}>
          <WarningTriangleIcon className="h-3.5 w-3.5 text-amber-400 transition-transform duration-150 group-hover:scale-110 motion-reduce:transition-none" />
          <span
            className={`select-none font-mono text-[9px] font-medium tracking-wider text-amber-300/90 ${
              isVertical ? '[writing-mode:vertical-rl]' : ''
            }`}
          >
            {unloadedText}
          </span>
        </span>
        <span className="font-mono text-[10px] font-medium tabular-nums text-neutral-500">—</span>
      </button>
    );
  }

  return (
    <div
      role="meter"
      data-testid={testId}
      data-axis={axis}
      data-axis-status={status}
      aria-label={ariaLabel ?? tooltip ?? 'Axis track'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={ariaValueNow !== undefined ? Math.round(ariaValueNow) : undefined}
      aria-valuetext={ariaValueText}
      title={tooltip}
      className={`relative shrink-0 overflow-hidden rounded-md border select-none ${
        className ?? defaultSizeClass
      }`}
      style={{ backgroundColor, borderColor }}
    >
      {/* Interval spans */}
      {spans.map((span) => {
        const extent = Math.abs(clamp01(span.to) - clamp01(span.from));
        if (extent <= 0.0001) return null;

        const interactive = Boolean(span.onHoverStart || span.onHoverEnd || span.onClick);
        const patternBg = buildPatternBackground(
          span.pattern,
          span.patternColor ?? 'rgba(255, 255, 255, 0.28)',
        );

        const style: CSSProperties = {
          ...spanGeometryStyle(axis, reverse, span.from, span.to),
          backgroundColor: span.color,
          backgroundImage: patternBg,
          opacity: isLoading ? (span.opacity ?? 1) * 0.35 : (span.opacity ?? 1),
        };

        return (
          <div
            key={span.id}
            data-axis-span={span.id}
            data-axis-pattern={span.pattern ?? 'solid'}
            title={span.tooltip}
            onMouseEnter={span.onHoverStart}
            onMouseLeave={span.onHoverEnd}
            onClick={span.onClick}
            className={`absolute transition-[top,bottom,left,right,width,height,opacity] duration-150 ease-out motion-reduce:transition-none ${
              interactive ? 'pointer-events-auto cursor-pointer' : 'pointer-events-none'
            }`}
            style={style}
          />
        );
      })}

      {/* Optional reference guide line */}
      {guideAt !== null && guideAt !== undefined && (
        <div
          aria-hidden="true"
          data-axis-guide="true"
          className={`pointer-events-none absolute z-[5] ${isVertical ? 'inset-x-0' : 'inset-y-0'}`}
          style={{
            ...coordToCssPercent(axis, reverse, guideAt),
            backgroundColor: guideColor,
            ...(isVertical ? { height: `${guideThickness}px` } : { width: `${guideThickness}px` }),
          }}
        />
      )}

      {/* Optional marker ticks */}
      {ticks.map((tick) => {
        const thickness = tick.thickness ?? 2;
        const posStyle = coordToCssPercent(axis, reverse, tick.at);
        const lineStyle: CSSProperties = isVertical
          ? {
              ...posStyle,
              height: `${thickness}px`,
              backgroundColor: tick.dashed ? 'transparent' : tick.color,
              borderTop: tick.dashed ? `${thickness}px dashed ${tick.color}` : undefined,
              boxShadow: tick.glow ? `0 0 8px ${tick.glow}` : undefined,
            }
          : {
              ...posStyle,
              width: `${thickness}px`,
              backgroundColor: tick.dashed ? 'transparent' : tick.color,
              borderLeft: tick.dashed ? `${thickness}px dashed ${tick.color}` : undefined,
              boxShadow: tick.glow ? `0 0 8px ${tick.glow}` : undefined,
            };

        return (
          <div
            key={tick.id}
            aria-hidden="true"
            data-axis-tick={tick.id}
            className={`pointer-events-none absolute z-10 transition-[top,left] duration-100 motion-reduce:transition-none ${
              isVertical ? 'inset-x-0' : 'inset-y-0'
            }`}
            style={lineStyle}
          >
            {tick.tag && (
              <span
                className={`absolute rounded-[2px] px-0.5 font-mono text-[7px] font-bold leading-[1.1] tracking-tight ${
                  isVertical ? 'right-0.5 -top-2.5' : 'top-0.5 left-1'
                }`}
                style={{
                  color: tick.tagFg ?? '#f5f5f4',
                  backgroundColor: tick.tagBg ?? 'rgba(10, 10, 14, 0.82)',
                }}
              >
                {tick.tag}
              </span>
            )}
          </div>
        );
      })}

      {/* Anchored or floating callout chips */}
      {callouts.map((callout) => {
        const pos = calloutPositionStyle(axis, reverse, callout.at);
        const weightClass =
          callout.fontWeight === 'bold'
            ? 'font-bold'
            : callout.fontWeight === 'semibold'
              ? 'font-semibold'
              : callout.fontWeight === 'medium'
                ? 'font-medium'
                : 'font-normal';

        const style: CSSProperties = {
          ...pos,
          color: callout.fg,
          backgroundColor: callout.bg,
          borderColor: callout.border,
          fontSize: `${callout.fontSizePx ?? 9}px`,
        };

        const baseCls = `absolute z-20 rounded px-0.5 py-0.5 text-center font-mono leading-none tracking-tight tabular-nums ${weightClass} ${
          callout.border ? 'border' : ''
        } ${callout.bg ? 'shadow-xs' : ''}`;

        if (callout.onClick) {
          return (
            <button
              key={callout.id}
              type="button"
              data-axis-callout={callout.id}
              title={callout.tooltip}
              onClick={callout.onClick}
              className={`${baseCls} pointer-events-auto cursor-pointer hover:brightness-110 focus-visible:outline-2 focus-visible:outline-sky-400`}
              style={style}
            >
              {callout.text}
            </button>
          );
        }

        return (
          <span
            key={callout.id}
            data-axis-callout={callout.id}
            title={callout.tooltip}
            className={`${baseCls} pointer-events-none`}
            style={style}
          >
            {callout.text}
          </span>
        );
      })}
    </div>
  );
}
