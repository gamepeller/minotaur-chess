import type { ReactNode } from 'react';

export interface LegendRowProps {
  active?: boolean;
  swatch: ReactNode;
  label: string;
  detail?: string;
  trailing?: ReactNode;
  ariaLabel?: string;
  onClick?: () => void;
  onHoverStart?: () => void;
  onHoverEnd?: () => void;
}

/**
 * Interactive keyboard-accessible legend row pairing any visual swatch with label & hover/click hooks.
 */
export function LegendRow({
  active = false,
  swatch,
  label,
  detail,
  trailing,
  ariaLabel,
  onClick,
  onHoverStart,
  onHoverEnd,
}: LegendRowProps) {
  return (
    <button
      type="button"
      aria-label={ariaLabel ?? `Preview: ${label}${detail ? ` (${detail})` : ''}`}
      onClick={onClick}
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
      className={`-mx-1 flex w-[calc(100%+0.5rem)] items-center gap-2 rounded-md px-1 py-0.5 text-left text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
        onClick ? 'cursor-pointer' : 'cursor-default'
      } ${
        active
          ? 'bg-neutral-800/90 text-neutral-100 ring-1 ring-sky-400/60'
          : 'text-neutral-300 hover:bg-neutral-800/70 hover:text-neutral-100'
      }`}
    >
      {swatch}
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block truncate">{label}</span>
        {detail && <span className="block truncate text-[9px] text-neutral-400">{detail}</span>}
      </span>
      {trailing && <span className="shrink-0">{trailing}</span>}
    </button>
  );
}
