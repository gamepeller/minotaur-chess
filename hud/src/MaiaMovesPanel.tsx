import {
  MAIA_ELO_LEVELS,
  type EngineLoadStatus,
  type MaiaEloLevel,
  type MaiaMovePrediction,
} from './engineTypes';

export interface MaiaMovesPanelProps {
  maiaStatus: EngineLoadStatus;
  maiaLabel: string | null;
  maiaError: string | null;
  elo: MaiaEloLevel;
  onEloChange: (elo: MaiaEloLevel) => void;
  moves: MaiaMovePrediction[];
  isInferring: boolean;
  inferenceError: string | null;
  isGameOver: boolean;
  gameOverReason: string | null;
  showProbabilities?: boolean;
  isAutoReplying?: boolean;
  hoveredMoveUci: string | null;
  onHoverMove: (move: MaiaMovePrediction | null) => void;
  onPlayMove: (move: MaiaMovePrediction) => void;
  onLoadMaia: () => void;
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
 * Top 5 Maia human move predictions panel with single Elo selector (1100-2000),
 * hover-to-arrow board previews, click-to-play rows, hidden-hints mode, and explicit unloaded notice.
 */
export function MaiaMovesPanel({
  maiaStatus,
  maiaLabel,
  maiaError,
  elo,
  onEloChange,
  moves,
  isInferring,
  inferenceError,
  isGameOver,
  gameOverReason,
  showProbabilities = true,
  isAutoReplying = false,
  hoveredMoveUci,
  onHoverMove,
  onPlayMove,
  onLoadMaia,
  onOpenEngines,
}: MaiaMovesPanelProps) {
  return (
    <section aria-labelledby="maia-panel-heading">
      <div className="flex items-center justify-between gap-2">
        <h3
          id="maia-panel-heading"
          className="text-xs font-semibold tracking-tight text-neutral-100"
        >
          Maia-2 Moves
        </h3>

        <label className="flex shrink-0 items-center gap-1.5 text-xs text-neutral-400">
          <span>Elo</span>
          <select
            aria-label="Maia target Elo rating"
            value={elo}
            onChange={(e) => onEloChange(Number(e.target.value) as MaiaEloLevel)}
            className="rounded-md border border-neutral-700/90 bg-neutral-950 px-1.5 py-0.5 font-mono text-xs font-medium tabular-nums text-neutral-100 transition-colors hover:border-neutral-600 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400"
          >
            {MAIA_ELO_LEVELS.map((level) => (
              <option key={level} value={level}>
                {level}
              </option>
            ))}
          </select>
        </label>
      </div>

      {maiaStatus === 'idle' && (
        <div
          role="alert"
          className="mt-2.5 rounded-lg border border-amber-500/35 bg-amber-500/[0.08] p-3 text-xs"
        >
          <div className="flex items-start gap-2">
            <WarningTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0">
              <p className="font-medium text-amber-200">No Maia engine loaded</p>
              <p className="mt-0.5 leading-relaxed text-neutral-300/90">
                Load Maia-2 ONNX for human move probabilities and auto-reply sparring.
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-6">
            <button
              type="button"
              onClick={onLoadMaia}
              className="whitespace-nowrap rounded-md bg-amber-400 px-2.5 py-1 text-xs font-semibold text-neutral-950 transition-colors hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              Load Maia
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
      )}

      {maiaStatus === 'loading' && (
        <div
          role="status"
          className="mt-2.5 rounded-lg border border-neutral-800 bg-neutral-950/60 p-3 text-xs text-neutral-300"
        >
          <p className="font-medium text-neutral-200">Loading Maia-2 model…</p>
          <p className="mt-1 text-[11px] text-neutral-400">
            Initializing ONNX Runtime in the browser. Cached for repeat visits.
          </p>
          <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-neutral-800">
            <div className="h-full w-2/5 animate-pulse rounded-full bg-sky-400/75 motion-reduce:animate-none" />
          </div>
        </div>
      )}

      {maiaStatus === 'error' && (
        <div
          role="alert"
          className="mt-2.5 rounded-lg border border-amber-500/35 bg-amber-500/[0.08] p-3 text-xs"
        >
          <div className="flex items-start gap-2">
            <WarningTriangleIcon className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <div className="min-w-0">
              <p className="font-medium text-amber-200">Maia engine failed to load</p>
              <p className="mt-0.5 break-words text-neutral-300/90">
                {maiaError ?? 'Unable to initialize Maia-2 ONNX model.'}
              </p>
            </div>
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 pl-6">
            <button
              type="button"
              onClick={onLoadMaia}
              className="whitespace-nowrap rounded-md bg-amber-400 px-2.5 py-1 text-xs font-semibold text-neutral-950 transition-colors hover:bg-amber-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
            >
              Retry Maia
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
      )}

      {maiaStatus === 'ready' && (
        <div className="mt-2.5">
          {isGameOver ? (
            <p className="rounded-lg border border-neutral-800 bg-neutral-950/60 px-3 py-2.5 text-xs text-neutral-400">
              {gameOverReason ?? 'Game over — no legal moves available.'}
            </p>
          ) : inferenceError ? (
            <div
              role="alert"
              className="rounded-lg border border-amber-500/35 bg-amber-500/[0.08] px-3 py-2 text-xs text-amber-200"
            >
              Inference error: {inferenceError}
            </div>
          ) : !showProbabilities ? (
            <div className="rounded-lg border border-neutral-800/90 bg-neutral-950/60 px-3 py-2.5 text-xs text-neutral-400">
              {isAutoReplying
                ? 'Maia is playing its reply…'
                : 'Move probabilities hidden.'}
            </div>
          ) : moves.length === 0 && isInferring ? (
            <div className="space-y-1.5" aria-label="Computing Maia moves">
              {[0, 1, 2, 3, 4].map((idx) => (
                <div
                  key={idx}
                  className="h-9 animate-pulse rounded-md bg-neutral-800/60 motion-reduce:animate-none"
                />
              ))}
            </div>
          ) : (
            <ul
              className="space-y-1.5"
              onMouseLeave={() => onHoverMove(null)}
            >
              {moves.map((move, index) => {
                const isHovered = hoveredMoveUci === move.uci;
                const pct = (move.probability * 100).toFixed(1);
                const barScale = Math.min(1, Math.max(0.02, move.probability));

                return (
                  <li key={move.uci}>
                    <button
                      type="button"
                      onMouseEnter={() => onHoverMove(move)}
                      onMouseLeave={() => onHoverMove(null)}
                      onFocus={() => onHoverMove(move)}
                      onBlur={() => onHoverMove(null)}
                      onClick={() => onPlayMove(move)}
                      aria-label={`Play ${move.san}, ${(move.probability * 100).toFixed(1)} percent likelihood`}
                      className={`group relative flex min-h-[38px] w-full items-center justify-between overflow-hidden rounded-md border px-2.5 py-1.5 text-left transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
                        isHovered
                          ? 'border-sky-400/60 bg-neutral-800/90'
                          : 'border-neutral-800/90 bg-neutral-950/60 hover:border-sky-400/50 hover:bg-neutral-800/80'
                      }`}
                    >
                      {/* Proportional probability bar (GPU-composited scaleX) */}
                      <span
                        aria-hidden="true"
                        className={`pointer-events-none absolute inset-0 origin-left transition-transform duration-200 ease-out motion-reduce:transition-none ${
                          isHovered ? 'bg-sky-400/22' : 'bg-sky-400/12'
                        }`}
                        style={{ transform: `scaleX(${barScale})` }}
                      />

                      <span className="relative z-10 flex items-center gap-2">
                        <span className="w-3.5 font-mono text-[11px] tabular-nums text-neutral-500">
                          {index + 1}.
                        </span>
                        <span className="font-mono text-sm font-semibold text-neutral-100">
                          {move.san}
                        </span>
                        <span className="font-mono text-[10px] text-neutral-500">
                          {move.from}→{move.to}
                        </span>
                      </span>

                      <span className="relative z-10 font-mono text-xs font-medium tabular-nums text-neutral-200">
                        {pct}%
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}

          <div className="mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] text-neutral-500">
            <span className="truncate">{maiaLabel ?? 'Maia-2'}</span>
            <span aria-hidden="true">·</span>
            <span className="tabular-nums">{elo} Elo</span>
            {isAutoReplying ? (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-sky-400">Replying…</span>
              </>
            ) : showProbabilities && isInferring ? (
              <>
                <span aria-hidden="true">·</span>
                <span>Updating…</span>
              </>
            ) : null}
          </div>
        </div>
      )}
    </section>
  );
}
