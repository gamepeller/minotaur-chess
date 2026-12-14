import { Popover } from '@base-ui/react/popover';
import { BoardColorPickerPanel, type BoardColors, BoardSwatchIcon } from '@minotaur-chess/hud';
import { ChevronRight } from 'lucide-react';
import { type ReactNode, useState } from 'react';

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
