import type { ReactNode } from 'react';

export interface HudToggleChipProps {
  label: string;
  active: boolean;
  disabled?: boolean;
  isHighlighted?: boolean;
  onClick: () => void;
  onHighlightStart?: () => void;
  onHighlightEnd?: () => void;
}

/**
 * Compact toggle pill supporting hover/focus solo-preview callbacks.
 */
export function HudToggleChip({
  label,
  active,
  disabled = false,
  isHighlighted = false,
  onClick,
  onHighlightStart,
  onHighlightEnd,
}: HudToggleChipProps) {
  return (
    <span
      className="inline-flex"
      onMouseEnter={onHighlightStart}
      onMouseLeave={onHighlightEnd}
    >
      <button
        type="button"
        aria-pressed={active}
        disabled={disabled}
        onClick={onClick}
        onFocus={onHighlightStart}
        onBlur={onHighlightEnd}
        className={`whitespace-nowrap shrink-0 rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
          isHighlighted
            ? active && !disabled
              ? 'bg-neutral-700 text-sky-200 ring-1 ring-sky-400/80'
              : 'bg-neutral-900 text-sky-300 ring-1 ring-sky-400/70'
            : active && !disabled
              ? 'bg-neutral-700 text-neutral-100 ring-1 ring-neutral-500/70'
              : 'bg-neutral-900 text-neutral-500 ring-1 ring-neutral-800 hover:text-neutral-300'
        } disabled:cursor-not-allowed disabled:opacity-50`}
      >
        {label}
      </button>
    </span>
  );
}

/**
 * Fixed 24x24 square visual swatch frame for HUD legends and keys.
 */
export function HudKeySwatch({ children }: { children: ReactNode }) {
  return (
    <span
      className="relative inline-flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-[3px] bg-neutral-700/75"
      aria-hidden="true"
    >
      {children}
    </span>
  );
}

export interface HudKeyRowProps {
  active: boolean;
  swatch: ReactNode;
  label: string;
  detail?: string;
  ariaLabel?: string;
  onHighlightStart?: () => void;
  onHighlightEnd?: () => void;
}

/**
 * Interactive keyboard-accessible legend row with hover/focus/Escape highlight hooks.
 */
export function HudKeyRow({
  active,
  swatch,
  label,
  detail,
  ariaLabel,
  onHighlightStart,
  onHighlightEnd,
}: HudKeyRowProps) {
  return (
    <div
      role="note"
      tabIndex={0}
      aria-label={ariaLabel ?? `Preview: ${label}${detail ? ` (${detail})` : ''}`}
      onMouseEnter={onHighlightStart}
      onMouseLeave={onHighlightEnd}
      onFocus={onHighlightStart}
      onBlur={onHighlightEnd}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          onHighlightEnd?.();
          e.currentTarget.blur();
        }
      }}
      className={`-mx-1 flex cursor-default items-center gap-2 rounded-md px-1 py-0.5 text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
        active
          ? 'bg-neutral-800/90 text-neutral-100 ring-1 ring-sky-400/60'
          : 'text-neutral-300 hover:bg-neutral-800/70 hover:text-neutral-100'
      }`}
    >
      <HudKeySwatch>{swatch}</HudKeySwatch>
      <span className="min-w-0 leading-tight">
        <span className="block truncate">{label}</span>
        {detail && <span className="block truncate text-[9px] text-neutral-400">{detail}</span>}
      </span>
    </div>
  );
}
