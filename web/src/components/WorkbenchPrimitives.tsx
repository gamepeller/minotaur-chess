import { Popover } from '@base-ui/react/popover';
import {
  BoardColorPickerPanel,
  type BoardColors,
  BoardSwatchIcon,
  RadialRoundedRingMarks,
} from '@minotaur-chess/hud';
import { ChevronRight } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { INNER_GLOW_SHADOWS, MINOTAUR_RADIAL_MARK_SPECS } from '../minotaur/hudAdapter';
import type { HudCueSwatchKind } from '../minotaur/layerRegistry';

export function PanelShell({
  header,
  children,
  ariaLabel,
  tight = false,
  onMouseLeave,
}: {
  header?: ReactNode;
  children: ReactNode;
  ariaLabel: string;
  tight?: boolean;
  onMouseLeave?: () => void;
}) {
  return (
    <section aria-label={ariaLabel} className="minotaur-panel-shell" onMouseLeave={onMouseLeave}>
      {header && (
        <div className="shrink-0 border-b border-neutral-800/90 bg-[#151519] px-2.5 py-1.5">
          {header}
        </div>
      )}
      <div className={tight ? 'minotaur-panel-scroll-tight' : 'minotaur-panel-scroll'}>
        {children}
      </div>
    </section>
  );
}

/**
 * Compact collapsible inspector foldout with tight header & hairline divider.
 */
export function InspectorFoldout({
  title,
  badge,
  headerAction,
  defaultOpen = true,
  children,
}: {
  title: string;
  badge?: ReactNode;
  headerAction?: ReactNode;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="rounded border border-neutral-800/80 bg-[#141418]/75">
      <div className="flex items-center justify-between gap-1 px-2 py-1 hover:bg-neutral-800/40">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left transition-colors"
        >
          <span className="flex min-w-0 items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-neutral-300">
            <ChevronRight
              className={`h-3 w-3 shrink-0 text-neutral-500 transition-transform duration-100 ${
                open ? 'rotate-90 text-neutral-300' : ''
              }`}
            />
            <span className="truncate">{title}</span>
          </span>
          {badge && <span className="shrink-0">{badge}</span>}
        </button>
        {headerAction && <span className="shrink-0">{headerAction}</span>}
      </div>
      {open && <div className="border-t border-neutral-800/70 px-2 py-1.5">{children}</div>}
    </div>
  );
}

export function CompactSwitch({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2">
      <div className="min-w-0">
        <label
          htmlFor={id}
          className="block cursor-pointer text-[11px] font-medium text-neutral-200"
        >
          {label}
        </label>
        {description && <p className="text-[10px] leading-snug text-neutral-500">{description}</p>}
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
          checked ? 'border-sky-500/70 bg-sky-500/85' : 'border-neutral-700 bg-neutral-800'
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-2.5 w-2.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
            checked ? 'translate-x-3.5' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}

/**
 * Portaled board color picker using @base-ui/react Popover so it never clips inside
 * overflow-hidden FlexLayout panes, overlay widgets, or the Top Dock Rail.
 */
export function BoardColorPopover({
  colors,
  onChange,
  compact = false,
}: {
  colors: BoardColors;
  onChange: (next: BoardColors) => void;
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        type="button"
        title="Customize board square colors"
        className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-sky-400 ${
          open
            ? 'border-neutral-500 bg-neutral-800 text-neutral-100'
            : 'border-neutral-800 bg-neutral-900/90 text-neutral-300 hover:border-neutral-700 hover:bg-neutral-800 hover:text-neutral-100'
        }`}
      >
        <BoardSwatchIcon
          lightSquare={colors.lightSquare}
          darkSquare={colors.darkSquare}
          className="h-3 w-3"
        />
        {!compact && <span>Colors</span>}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={6} align="end" className="z-[2000]">
          <Popover.Popup className="outline-none">
            <BoardColorPickerPanel
              colors={colors}
              onChange={onChange}
              onClose={() => setOpen(false)}
            />
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

/**
 * Data-driven visual swatch renderer for every cue in `HUD_CUES`.
 */
export function HudCueSwatch({ kind }: { kind: HudCueSwatchKind }) {
  switch (kind) {
    case 'wash-friendly':
      return (
        <span
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(16,185,129,0.48) 36%, rgba(16,185,129,0.04) 94%)',
          }}
        />
      );
    case 'wash-enemy':
      return (
        <span
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(244,63,94,0.48) 36%, rgba(244,63,94,0.04) 94%)',
          }}
        />
      );
    case 'island-king-danger':
      return (
        <>
          <span
            className="absolute inset-0"
            style={{
              boxShadow:
                'inset 0 5px 7px -2px rgba(239,68,68,0.62), inset 5px 0 7px -2px rgba(239,68,68,0.62)',
            }}
          />
          <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
            <path
              d="M 6 95 L 6 18 Q 6 6 18 6 L 95 6"
              fill="none"
              stroke="rgba(239,68,68,0.82)"
              strokeWidth={8}
              strokeDasharray="16 10"
              strokeLinecap="butt"
            />
          </svg>
        </>
      );
    case 'island-runway':
      return (
        <>
          <span
            className="absolute inset-0"
            style={{
              boxShadow:
                'inset 0 5px 7px -2px rgba(56,189,248,0.52), inset 5px 0 7px -2px rgba(56,189,248,0.52)',
            }}
          />
          <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
            <path
              d="M 6 95 L 6 18 Q 6 6 18 6 L 95 6"
              fill="none"
              stroke="rgba(56,189,248,0.88)"
              strokeWidth={8}
              strokeLinecap="butt"
            />
          </svg>
        </>
      );
    case 'outline-urgent':
      return (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <rect
            x={5}
            y={5}
            width={90}
            height={90}
            rx={8}
            fill="none"
            stroke="#f43f5e"
            strokeWidth={9}
          />
        </svg>
      );
    case 'outline-pin':
      return (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <rect
            x={6}
            y={6}
            width={88}
            height={88}
            rx={8}
            fill="none"
            stroke="#f59e0b"
            strokeWidth={8}
            strokeDasharray="22 14"
          />
        </svg>
      );
    case 'outline-exposed':
      return (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <rect
            x={6}
            y={6}
            width={88}
            height={88}
            rx={8}
            fill="none"
            stroke="#fb7185"
            strokeWidth={8}
            strokeDasharray="6 14"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'glow-outpost':
      return (
        <span
          className="absolute inset-0 rounded-[14%]"
          style={{ boxShadow: INNER_GLOW_SHADOWS['outpost-friendly'] }}
        />
      );
    case 'glow-hole':
      return (
        <span
          className="absolute inset-0 rounded-[14%]"
          style={{ boxShadow: INNER_GLOW_SHADOWS.hole }}
        />
      );
    case 'radial-boost':
      return (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <RadialRoundedRingMarks mark={MINOTAUR_RADIAL_MARK_SPECS.boost.visual} />
        </svg>
      );
    case 'radial-strike':
      return (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <RadialRoundedRingMarks mark={MINOTAUR_RADIAL_MARK_SPECS.strike.visual} />
        </svg>
      );
    case 'tokens-badges':
      return (
        <div className="absolute inset-0 flex items-center justify-center gap-0.5 text-[7px] font-bold">
          <span className="h-2 w-2 rounded-xs bg-amber-400/90" />
          <span className="h-2 w-2 rounded-xs bg-rose-400/90" />
          <span className="h-2 w-2 rounded-xs bg-emerald-400/90" />
        </div>
      );
    case 'dynamic-rays':
      return (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <line
            x1={18}
            y1={82}
            x2={82}
            y2={18}
            stroke="#38bdf8"
            strokeWidth={8}
            strokeLinecap="round"
          />
        </svg>
      );
    case 'dynamic-diff':
      return (
        <svg aria-hidden="true" viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
          <line
            x1={18}
            y1={82}
            x2={82}
            y2={18}
            stroke="#fb7185"
            strokeWidth={8}
            strokeDasharray="16 10"
            strokeLinecap="round"
          />
        </svg>
      );
  }
}
