import { evalToWhitePercent, formatEvalScore, type EvalSnapshot } from './evalMath';
import type { BoardOrientation } from './squareGeometry';

export type EvalBarStatus = 'ready' | 'loading' | 'idle' | 'error';

export interface EvalBarDeltaBadge {
  text: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface EvalBarProps {
  boardOrientation: BoardOrientation;
  snapshot: EvalSnapshot;
  status?: EvalBarStatus;
  /** Optional projected evaluation rendered as an amber marker line across the bar. */
  previewSnapshot?: EvalSnapshot | null;
  /** Optional centered delta chip (e.g. "+120" or "-85") rendered during move previews. */
  previewDelta?: EvalBarDeltaBadge | null;
  /** Optional quiet label pinned at the non-advantaged end (e.g. "1-PLY"). */
  tag?: string;
  /** Visual chrome accent ('neutral' for classic bar, 'sky' for secondary comparison bar). */
  accent?: 'neutral' | 'sky';
  /** Optional responsive width classes overriding the default bar width. */
  widthClassName?: string;
  /** Accessible label and native tooltip override. */
  tooltip?: string;
  /** Vertical caption shown inside the caution button when status is 'idle' or 'error'. */
  unloadedLabel?: string;
  /** Click handler enabling the interactive caution state when status is 'idle' or 'error'. */
  onUnloadedClick?: () => void;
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

/**
 * Data-model-agnostic vertical chess evaluation bar locked to the board's exact height.
 * Supports an interactive unloaded/error caution state, loading pulse, live White-relative
 * logistic fill, projected move preview marker line, centered delta chip, and opposite-end tag.
 */
export function EvalBar({
  boardOrientation,
  snapshot,
  status = 'ready',
  previewSnapshot = null,
  previewDelta = null,
  tag,
  accent = 'neutral',
  widthClassName,
  tooltip,
  unloadedLabel = 'OFF',
  onUnloadedClick,
}: EvalBarProps) {
  const isReady = status === 'ready';
  const isLoading = status === 'loading';
  const isUnloaded = status === 'idle' || status === 'error';

  const resolvedWidth =
    widthClassName ?? (accent === 'sky' ? 'w-9 sm:w-10' : 'w-8 sm:w-9');

  if (isUnloaded) {
    const label = tooltip ?? 'Evaluation source unavailable.';

    return (
      <button
        type="button"
        onClick={onUnloadedClick}
        title={label}
        aria-label={label}
        className={`group relative flex ${resolvedWidth} shrink-0 flex-col items-center justify-between self-stretch overflow-hidden rounded-md border border-amber-500/45 bg-neutral-900/90 py-2 text-amber-300 transition-colors hover:border-amber-400/70 hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400`}
      >
        <span className="font-mono text-[10px] font-medium tabular-nums text-neutral-500">
          —
        </span>
        <span className="flex flex-col items-center gap-1.5">
          <WarningTriangleIcon className="h-4 w-4 text-amber-400 transition-transform duration-150 group-hover:scale-110 motion-reduce:transition-none" />
          <span className="select-none font-mono text-[9px] font-medium tracking-wider text-amber-300/90 [writing-mode:vertical-rl]">
            {unloadedLabel}
          </span>
        </span>
        <span className="font-mono text-[10px] font-medium tabular-nums text-neutral-500">
          —
        </span>
      </button>
    );
  }

  const whitePercent = isReady ? evalToWhitePercent(snapshot) : 50;
  const previewPercent =
    isReady && previewSnapshot ? evalToWhitePercent(previewSnapshot) : null;
  const scoreText = isReady ? formatEvalScore(snapshot) : '…';
  const whiteAdvantaged = whitePercent >= 50;

  const placeScoreAtBottom =
    (boardOrientation === 'white' && whiteAdvantaged) ||
    (boardOrientation === 'black' && !whiteAdvantaged);

  // Determine background luminance at the opposite end where `tag` sits.
  const tagAtTop = placeScoreAtBottom;
  const tagEndIsWhiteFill =
    (boardOrientation === 'white' && !tagAtTop && whitePercent > 8) ||
    (boardOrientation === 'white' && tagAtTop && whitePercent > 92) ||
    (boardOrientation === 'black' && tagAtTop && whitePercent > 8) ||
    (boardOrientation === 'black' && !tagAtTop && whitePercent > 92);

  const percentToTopCss = (pct: number) =>
    boardOrientation === 'white' ? `${100 - pct}%` : `${pct}%`;

  const resolvedLabel =
    tooltip ??
    (isLoading ? 'Loading evaluation' : `Position evaluation ${scoreText}`);

  const frameClass =
    accent === 'sky'
      ? 'border-sky-500/45 bg-neutral-950'
      : 'border-neutral-700/80 bg-neutral-900';

  const guideLineClass =
    accent === 'sky'
      ? 'h-[2px] bg-sky-500/70'
      : 'h-px bg-neutral-500/50';

  const tagColorClass =
    accent === 'sky'
      ? tagEndIsWhiteFill
        ? 'text-sky-700'
        : 'text-sky-400/90'
      : tagEndIsWhiteFill
        ? 'text-neutral-600'
        : 'text-neutral-400';

  const scoreColorClass =
    accent === 'sky'
      ? whiteAdvantaged
        ? 'text-neutral-950 font-bold'
        : 'text-stone-100 font-bold'
      : whiteAdvantaged
        ? 'text-neutral-900 font-semibold'
        : 'text-stone-100 font-semibold';

  return (
    <div
      role="meter"
      aria-label={resolvedLabel}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePercent)}
      aria-valuetext={scoreText}
      title={resolvedLabel}
      className={`relative ${resolvedWidth} shrink-0 self-stretch overflow-hidden rounded-md border ${frameClass} select-none`}
    >
      {/* White advantage fill (GPU-composited scaleY transform from White's edge) */}
      <div
        className={`absolute inset-0 bg-stone-100 transition-transform duration-200 ease-out motion-reduce:transition-none ${
          boardOrientation === 'white' ? 'origin-bottom' : 'origin-top'
        } ${isLoading ? 'opacity-30' : 'opacity-100'}`}
        style={{ transform: `scaleY(${whitePercent / 100})` }}
      />

      {/* Center 0.00 equality guide line */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 ${guideLineClass}`}
        aria-hidden="true"
      />

      {/* Optional projected preview marker line */}
      {previewPercent !== null && (
        <div
          className="pointer-events-none absolute inset-x-0 h-[3px] -translate-y-1/2 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)] transition-[top] duration-100"
          style={{ top: percentToTopCss(previewPercent) }}
          aria-hidden="true"
        />
      )}

      {/* Optional preview delta badge centered on the bar */}
      {previewDelta && (
        <span
          className={`pointer-events-none absolute inset-x-0.5 top-1/2 z-10 -translate-y-1/2 rounded px-0.5 py-0.5 text-center font-mono text-[9px] font-bold leading-none tabular-nums shadow-sm ${
            previewDelta.tone === 'positive'
              ? 'bg-emerald-950/95 text-emerald-300 ring-1 ring-emerald-500/60'
              : previewDelta.tone === 'negative'
                ? 'bg-rose-950/95 text-rose-300 ring-1 ring-rose-500/60'
                : 'bg-neutral-900/95 text-neutral-300 ring-1 ring-neutral-600/60'
          }`}
        >
          {previewDelta.text}
        </span>
      )}

      {/* Optional quiet tag pinned at the non-advantaged end */}
      {tag && (
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 px-0.5 text-center font-mono text-[8px] font-bold leading-none tracking-wider ${
            tagAtTop ? 'top-1.5' : 'bottom-1.5'
          } ${tagColorClass}`}
        >
          {tag}
        </span>
      )}

      {/* Numeric evaluation score pinned at the advantaged side */}
      <span
        className={`pointer-events-none absolute inset-x-0 px-0.5 text-center font-mono text-[10px] leading-none tracking-tight tabular-nums ${
          placeScoreAtBottom ? 'bottom-1.5' : 'top-1.5'
        } ${isLoading ? 'font-medium text-neutral-400' : scoreColorClass}`}
      >
        {scoreText}
      </span>
    </div>
  );
}
