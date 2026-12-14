export interface PipTrackBadge {
  readonly id: string;
  readonly text: string;
  readonly active: boolean;
  /** CSS accent color when active (default #38bdf8). */
  readonly activeColor?: string;
  readonly tooltip?: string;
}

export interface PipTrackProps {
  /** Number of filled pips (clamped to [0..total]). */
  filled: number;
  /** Total number of discrete pips. */
  total: number;
  /** Fill color for active pips (default #34d399). */
  color?: string;
  /** Fill color for inactive pips (default rgba(64, 64, 64, 0.55)). */
  emptyColor?: string;
  /** Optional leading compact label. */
  label?: string;
  /** Optional numeric/text summary beside the pips. */
  valueText?: string;
  /** Optional trailing boolean indicator pills (e.g. castled, connected). */
  badges?: readonly PipTrackBadge[];
  /** Compact pip sizing for slim rails. */
  compact?: boolean;
  tooltip?: string;
  ariaLabel?: string;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
  className?: string;
}

function colorWithAlpha(color: string, alphaPercent: number): string {
  return `color-mix(in srgb, ${color} ${alphaPercent}%, transparent)`;
}

/**
 * Plain zero-semantic discrete pip strip with optional status micro-badges.
 */
export function PipTrack({
  filled,
  total,
  color = '#34d399',
  emptyColor = 'rgba(64, 64, 64, 0.55)',
  label,
  valueText,
  badges = [],
  compact = false,
  tooltip,
  ariaLabel,
  onHoverStart,
  onHoverEnd,
  className = '',
}: PipTrackProps) {
  const safeTotal = Number.isFinite(total) ? Math.min(64, Math.max(0, Math.round(total))) : 0;
  const safeFilled = Number.isFinite(filled)
    ? Math.min(safeTotal, Math.max(0, Math.round(filled)))
    : 0;

  return (
    <div
      role="meter"
      aria-label={ariaLabel ?? label ?? 'Pip track'}
      aria-valuemin={0}
      aria-valuemax={safeTotal}
      aria-valuenow={safeFilled}
      title={tooltip}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      className={`inline-flex items-center gap-1 select-none ${className}`}
    >
      {label && (
        <span className="font-mono text-[9px] font-semibold uppercase tracking-tight text-neutral-400">
          {label}
        </span>
      )}

      <span className="inline-flex items-center gap-0.5" aria-hidden="true">
        {Array.from({ length: safeTotal }, (_, i) => {
          const isFilled = i < safeFilled;
          return (
            <span
              key={i}
              data-pip-index={i}
              data-pip-filled={isFilled ? 'true' : 'false'}
              className={`rounded-[2px] transition-colors ${compact ? 'h-2 w-1.5' : 'h-2.5 w-2'}`}
              style={{
                backgroundColor: isFilled ? color : emptyColor,
                boxShadow: isFilled ? `0 0 4px ${colorWithAlpha(color, 27)}` : undefined,
              }}
            />
          );
        })}
      </span>

      {valueText && (
        <span className="font-mono text-[9px] tabular-nums text-neutral-300">{valueText}</span>
      )}

      {badges.length > 0 && (
        <span className="inline-flex items-center gap-0.5">
          {badges.map((b) => (
            <span
              key={b.id}
              data-pip-badge={b.id}
              data-pip-badge-active={b.active ? 'true' : 'false'}
              title={b.tooltip}
              className="rounded-[3px] border px-1 py-px font-mono text-[8px] font-semibold leading-tight"
              style={
                b.active
                  ? {
                      color: b.activeColor ?? '#7dd3fc',
                      borderColor: colorWithAlpha(b.activeColor ?? '#38bdf8', 40),
                      backgroundColor: colorWithAlpha(b.activeColor ?? '#38bdf8', 12),
                    }
                  : {
                      color: '#737373',
                      borderColor: 'rgba(64, 64, 64, 0.6)',
                      backgroundColor: 'rgba(23, 23, 23, 0.6)',
                    }
              }
            >
              {b.text}
            </span>
          ))}
        </span>
      )}
    </div>
  );
}
