import type { ReactNode } from 'react';

export interface HudChipProps {
  label: string;
  active?: boolean;
  disabled?: boolean;
  highlighted?: boolean;
  tone?: 'neutral' | 'sky' | 'emerald' | 'amber' | 'rose';
  onClick?: () => void;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
  title?: string;
}

const ACTIVE_TONES: Record<NonNullable<HudChipProps['tone']>, string> = {
  neutral: 'bg-neutral-700 text-neutral-100 ring-1 ring-neutral-500/70',
  sky: 'bg-sky-950/90 text-sky-200 ring-1 ring-sky-500/60',
  emerald: 'bg-emerald-950/90 text-emerald-200 ring-1 ring-emerald-500/60',
  amber: 'bg-amber-950/90 text-amber-200 ring-1 ring-amber-500/60',
  rose: 'bg-rose-950/90 text-rose-200 ring-1 ring-rose-500/60',
};

/**
 * Plain zero-semantic pill/toggle chip supporting hover/focus highlight hooks.
 */
export function HudChip({
  label,
  active = false,
  disabled = false,
  highlighted = false,
  tone = 'neutral',
  onClick,
  onHoverStart,
  onHoverEnd,
  title,
}: HudChipProps) {
  const visualCls = highlighted
    ? 'bg-sky-950/90 text-sky-200 ring-1 ring-sky-400/80'
    : active && !disabled
      ? ACTIVE_TONES[tone]
      : 'bg-neutral-900 text-neutral-400 ring-1 ring-neutral-800 hover:text-neutral-200';

  if (!onClick) {
    return (
      <span
        title={title}
        onMouseEnter={onHoverStart}
        onMouseLeave={onHoverEnd}
        className={`inline-flex shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${visualCls}`}
      >
        {label}
      </span>
    );
  }

  return (
    <span className="inline-flex" onMouseEnter={onHoverStart} onMouseLeave={onHoverEnd}>
      <button
        type="button"
        title={title}
        aria-pressed={active}
        disabled={disabled}
        onClick={onClick}
        onFocus={onHoverStart}
        onBlur={onHoverEnd}
        className={`shrink-0 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 disabled:cursor-not-allowed disabled:opacity-50 ${visualCls}`}
      >
        {label}
      </button>
    </span>
  );
}

export interface LegendRowProps {
  active?: boolean;
  swatch: ReactNode;
  label: string;
  detail?: string;
  ariaLabel?: string;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
}

/**
 * Interactive keyboard-accessible legend row pairing any visual swatch with label & hover solo hook.
 */
export function LegendRow({
  active = false,
  swatch,
  label,
  detail,
  ariaLabel,
  onHoverStart,
  onHoverEnd,
}: LegendRowProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel ?? `Preview: ${label}${detail ? ` (${detail})` : ''}`}
      onMouseEnter={onHoverStart}
      onMouseLeave={onHoverEnd}
      onFocus={onHoverStart}
      onBlur={onHoverEnd}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          onHoverEnd?.();
          e.currentTarget.blur();
        }
      }}
      className={`-mx-1 flex w-[calc(100%+0.5rem)] cursor-default items-center gap-2 rounded-md px-1 py-0.5 text-left text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
        active
          ? 'bg-neutral-800/90 text-neutral-100 ring-1 ring-sky-400/60'
          : 'text-neutral-300 hover:bg-neutral-800/70 hover:text-neutral-100'
      }`}
    >
      {swatch}
      <span className="min-w-0 leading-tight">
        <span className="block truncate">{label}</span>
        {detail && <span className="block truncate text-[9px] text-neutral-400">{detail}</span>}
      </span>
    </button>
  );
}
