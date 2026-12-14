export interface MiniGridCell {
  readonly id: string;
  readonly label?: string;
  readonly sublabel?: string;
  /** CSS background color for the cell. */
  readonly bg: string;
  /** CSS foreground color for label text (default #f5f5f4). */
  readonly fg?: string;
  /** Optional CSS border color override. */
  readonly border?: string;
  readonly tooltip?: string;
  readonly active?: boolean;
  readonly onHoverStart?: () => void;
  readonly onHoverEnd?: () => void;
  readonly onClick?: () => void;
}

export interface MiniGridProps {
  rows: number;
  cols: number;
  cells: readonly MiniGridCell[];
  /** Optional explicit width/height per cell in px (omit to flex naturally with grid). */
  cellWidthPx?: number;
  cellHeightPx?: number;
  gapPx?: number;
  ariaLabel?: string;
  className?: string;
}

/**
 * Plain zero-semantic R×C grid of interactive colored tiles.
 * Supports hover/focus spotlight hooks and click handlers for compact peripheral instruments.
 */
export function MiniGrid({
  rows,
  cols,
  cells,
  cellWidthPx,
  cellHeightPx,
  gapPx = 2,
  ariaLabel = 'Mini grid',
  className = '',
}: MiniGridProps) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-grid select-none ${className}`}
      style={{
        gridTemplateColumns: `repeat(${Math.max(1, cols)}, ${cellWidthPx ? `${cellWidthPx}px` : 'minmax(0, 1fr)'})`,
        gridTemplateRows: `repeat(${Math.max(1, rows)}, ${cellHeightPx ? `${cellHeightPx}px` : 'auto'})`,
        gap: `${gapPx}px`,
      }}
    >
      {cells.map((cell) => {
        const interactive = Boolean(cell.onHoverStart || cell.onHoverEnd || cell.onClick);
        const commonStyle = {
          backgroundColor: cell.bg,
          color: cell.fg ?? '#f5f5f4',
          borderColor: cell.border ?? 'rgba(255, 255, 255, 0.14)',
        };
        const commonCls = `flex flex-col items-center justify-center rounded-[3px] border px-1 py-0.5 text-center font-mono leading-none transition-[transform,filter,border-color] ${
          cell.active ? 'ring-1 ring-sky-400 brightness-110' : ''
        }`;

        if (interactive) {
          return (
            <button
              key={cell.id}
              type="button"
              data-mini-grid-cell={cell.id}
              title={cell.tooltip}
              aria-label={cell.tooltip ?? cell.label ?? cell.id}
              onMouseEnter={cell.onHoverStart}
              onMouseLeave={cell.onHoverEnd}
              onFocus={cell.onHoverStart}
              onBlur={cell.onHoverEnd}
              onClick={cell.onClick}
              className={`${commonCls} cursor-pointer hover:brightness-115 focus-visible:outline-2 focus-visible:outline-sky-400`}
              style={commonStyle}
            >
              {cell.label && (
                <span className="text-[9px] font-bold tracking-tight">{cell.label}</span>
              )}
              {cell.sublabel && (
                <span className="text-[8px] font-medium opacity-85">{cell.sublabel}</span>
              )}
            </button>
          );
        }

        return (
          <div
            key={cell.id}
            data-mini-grid-cell={cell.id}
            title={cell.tooltip}
            className={commonCls}
            style={commonStyle}
          >
            {cell.label && (
              <span className="text-[9px] font-bold tracking-tight">{cell.label}</span>
            )}
            {cell.sublabel && (
              <span className="text-[8px] font-medium opacity-85">{cell.sublabel}</span>
            )}
          </div>
        );
      })}
    </div>
  );
}
