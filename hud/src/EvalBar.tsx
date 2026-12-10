import {
  evalToWhitePercent,
  formatEvalScore,
  type UciEvalSnapshot,
} from './evalMath';
import type { EngineLoadStatus } from './engineTypes';

export interface EvalBarProps {
  boardOrientation: 'white' | 'black';
  uciStatus: EngineLoadStatus;
  uciError: string | null;
  evalState: UciEvalSnapshot;
  onLoadUci?: () => void;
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
 * Classic vertical UCI evaluation bar positioned flush to the left of the chessboard.
 * Displays an explicit caution state when no UCI engine is loaded, and smoothly tracks
 * White-relative centipawn / mate scores once active.
 */
export function EvalBar({
  boardOrientation,
  uciStatus,
  uciError,
  evalState,
  onLoadUci,
}: EvalBarProps) {
  const isReady = uciStatus === 'ready';
  const isLoading = uciStatus === 'loading';
  const isUnloaded = uciStatus === 'idle' || uciStatus === 'error';

  const whitePercent = isReady ? evalToWhitePercent(evalState) : 50;
  const scoreText = isReady ? formatEvalScore(evalState) : isLoading ? '…' : '—';
  const whiteAdvantaged = whitePercent >= 50;

  // Position score at the advantageous player's end of the vertical bar.
  const placeScoreAtBottom =
    (boardOrientation === 'white' && whiteAdvantaged) ||
    (boardOrientation === 'black' && !whiteAdvantaged);

  const scoreColorClass = whiteAdvantaged ? 'text-neutral-900' : 'text-stone-100';

  if (isUnloaded) {
    const tooltip =
      uciStatus === 'error'
        ? `UCI engine error: ${uciError ?? 'Failed to load'}. Click to retry.`
        : 'No UCI engine loaded. Click to load UCI engine.';

    return (
      <button
        type="button"
        onClick={onLoadUci}
        title={tooltip}
        aria-label={tooltip}
        className="group relative flex w-8 shrink-0 flex-col items-center justify-between self-stretch overflow-hidden rounded-md border border-amber-500/45 bg-neutral-900/90 py-2 text-amber-300 transition-colors hover:border-amber-400/70 hover:bg-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:w-9"
      >
        <span className="font-mono text-[10px] font-medium tabular-nums text-neutral-500">
          —
        </span>
        <span className="flex flex-col items-center gap-1.5">
          <WarningTriangleIcon className="h-4 w-4 text-amber-400 transition-transform duration-150 group-hover:scale-110 motion-reduce:transition-none" />
          <span className="select-none font-mono text-[9px] font-medium tracking-wider text-amber-300/90 [writing-mode:vertical-rl]">
            NO UCI
          </span>
        </span>
        <span className="font-mono text-[10px] font-medium tabular-nums text-neutral-500">
          —
        </span>
      </button>
    );
  }

  const label = isLoading
    ? 'Loading UCI evaluation engine'
    : `Position evaluation ${scoreText}${evalState.depth ? ` at depth ${evalState.depth}` : ''}`;

  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePercent)}
      aria-valuetext={scoreText}
      title={label}
      className="relative w-8 shrink-0 self-stretch overflow-hidden rounded-md border border-neutral-700/80 bg-neutral-900 select-none sm:w-9"
    >
      {/* White advantage fill (GPU-composited scaleY transform from White's edge). */}
      <div
        className={`absolute inset-0 bg-stone-100 transition-transform duration-300 ease-out motion-reduce:transition-none ${
          boardOrientation === 'white' ? 'origin-bottom' : 'origin-top'
        } ${isLoading ? 'opacity-35' : 'opacity-100'}`}
        style={{ transform: `scaleY(${whitePercent / 100})` }}
      />

      {/* Center 0.00 equality guide line */}
      <div
        className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-neutral-500/50"
        aria-hidden="true"
      />

      {/* Numeric evaluation score pinned at the winning side */}
      <span
        className={`pointer-events-none absolute inset-x-0 px-0.5 text-center font-mono text-[10px] font-semibold leading-none tracking-tight tabular-nums ${
          placeScoreAtBottom ? 'bottom-1.5' : 'top-1.5'
        } ${isLoading ? 'text-neutral-300' : scoreColorClass}`}
      >
        {scoreText}
      </span>
    </div>
  );
}

export interface UciEngineNoticeProps {
  uciStatus: EngineLoadStatus;
  uciLabel: string | null;
  uciError: string | null;
  evalState: UciEvalSnapshot;
  hideEvalScore?: boolean;
  onLoadUci: () => void;
  onOpenEngines?: () => void;
}

/**
 * Compact UCI / Stockfish status & loader panel for the left Black-Box Engines container.
 * Suppresses numeric evaluation output when `hideEvalScore` is enabled.
 */
export function UciEngineNotice({
  uciStatus,
  uciLabel,
  uciError,
  evalState,
  hideEvalScore = false,
  onLoadUci,
  onOpenEngines,
}: UciEngineNoticeProps) {
  if (uciStatus === 'ready') {
    const score = formatEvalScore(evalState);
    const hasDepth = evalState.depth !== null;
    const targetDepth = evalState.targetDepth ?? null;
    const depthLabel = hasDepth
      ? targetDepth !== null && evalState.isSearching
        ? `d${evalState.depth}/${targetDepth}`
        : `d${evalState.depth}`
      : targetDepth !== null && evalState.isSearching
        ? `d0/${targetDepth}`
        : null;

    return (
      <div className="space-y-1 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="truncate font-semibold text-neutral-100">
            {uciLabel ?? 'UCI Engine'}
          </span>
          {!hideEvalScore ? (
            <span className="shrink-0 font-mono font-semibold tabular-nums text-neutral-200">
              {score}
            </span>
          ) : (
            <span className="shrink-0 text-[11px] text-neutral-500">Hidden</span>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-400">
          {hideEvalScore ? (
            <span>Eval bar paused while hints are off</span>
          ) : (
            <>
              <span className="font-mono tabular-nums">{depthLabel ?? 'Ready'}</span>
              <span>{evalState.isSearching ? 'Analyzing…' : 'Idle'}</span>
            </>
          )}
        </div>
      </div>
    );
  }

  if (uciStatus === 'loading') {
    return (
      <div
        role="status"
        className="rounded-lg border border-neutral-800 bg-neutral-950/60 p-3 text-xs text-neutral-300"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-neutral-200">Loading UCI engine…</span>
          <span className="font-mono text-[11px] text-neutral-500">Init</span>
        </div>
      </div>
    );
  }

  const isError = uciStatus === 'error';

  return (
    <div
      role="alert"
      className="rounded-lg border border-amber-500/35 bg-amber-500/[0.08] p-3 text-xs"
    >
      <div className="flex items-start gap-2">
        <WarningTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
        <div className="min-w-0">
          <p className="font-medium text-amber-200">
            {isError ? 'UCI engine failed to load' : 'No UCI engine loaded'}
          </p>
          <p className="mt-0.5 break-words leading-relaxed text-neutral-300/90">
            {isError
              ? (uciError ?? 'Check the configured engine URL and try again.')
              : 'Load a browser UCI engine to drive the live evaluation bar.'}
          </p>
        </div>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-6">
        <button
          type="button"
          onClick={onLoadUci}
          className="whitespace-nowrap rounded-md bg-amber-400 px-2.5 py-1 text-xs font-semibold text-neutral-950 transition-colors hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
        >
          {isError ? 'Retry UCI' : 'Load UCI'}
        </button>
        {onOpenEngines && (
          <button
            type="button"
            onClick={onOpenEngines}
            className="whitespace-nowrap rounded-md border border-neutral-700 bg-neutral-900 px-2.5 py-1 text-xs font-medium text-neutral-200 transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-400"
          >
            Configure
          </button>
        )}
      </div>
    </div>
  );
}
