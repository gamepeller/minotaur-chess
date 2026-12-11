import { formatEvalScore } from '@minotaur-chess/hud';
import type { EngineLoadStatus, UciEvalSnapshot } from '../engines/engineTypes';

export interface UciEngineNoticeProps {
  uciStatus: EngineLoadStatus;
  uciLabel: string | null;
  uciError: string | null;
  evalState: UciEvalSnapshot;
  hideEvalScore?: boolean;
  onLoadUci: () => void;
  onOpenEngines?: () => void;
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
 * Compact UCI engine status & loader panel for the left Black-Box Engines container.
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
