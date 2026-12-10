import type { MovePreview, PositionTelemetry } from '@minotaur-chess/telemetry';
import {
  evalToWhitePercent,
  formatEvalScore,
  type TerminalOutcome,
  type UciEvalSnapshot,
} from './evalMath';
import { formatSignedCp } from './hudViewModel';

export interface OnePlyEvalBarProps {
  boardOrientation: 'white' | 'black';
  telemetry: PositionTelemetry | null;
  dragPreview?: MovePreview | null;
}

export function telemetryToEvalSnapshot(
  telemetry: PositionTelemetry,
  overrideTotalCp?: number,
): Pick<UciEvalSnapshot, 'scoreCp' | 'scoreMate' | 'terminalOutcome'> {
  if (overrideTotalCp === undefined) {
    if (telemetry.status === 'checkmate') {
      const terminalOutcome: TerminalOutcome =
        telemetry.side_to_move === 'w' ? 'black-mate' : 'white-mate';
      return { scoreCp: null, scoreMate: null, terminalOutcome };
    }
    if (
      telemetry.status === 'stalemate' ||
      telemetry.status === 'insufficient' ||
      telemetry.status === 'fifty_move'
    ) {
      return { scoreCp: 0, scoreMate: null, terminalOutcome: 'draw' };
    }
  }

  return {
    scoreCp: overrideTotalCp ?? telemetry.summary.total_1ply_cp,
    scoreMate: null,
    terminalOutcome: null,
  };
}

/**
 * Vertical 1-ply static + SEE evaluation bar positioned directly to the right of
 * the chessboard and locked strictly to the board's exact height (`self-stretch`).
 * Shares the same logistic win-chance curve as the left UCI EvalBar so deep-vs-1-ply
 * divergences align horizontally across the board at every board size.
 */
export function OnePlyEvalBar({
  boardOrientation,
  telemetry,
  dragPreview = null,
}: OnePlyEvalBarProps) {
  const isReady = telemetry !== null;
  const activeDeltaCp =
    isReady && dragPreview?.legal ? dragPreview.summary_delta.total_1ply_cp : null;
  const baseTotalCp = telemetry?.summary.total_1ply_cp ?? 0;
  const previewTotalCp = activeDeltaCp !== null ? baseTotalCp + activeDeltaCp : null;

  const baseSnapshot = isReady
    ? telemetryToEvalSnapshot(telemetry)
    : { scoreCp: null, scoreMate: null, terminalOutcome: null };
  const whitePercent = isReady ? evalToWhitePercent(baseSnapshot) : 50;
  const previewPercent =
    isReady && previewTotalCp !== null
      ? evalToWhitePercent(telemetryToEvalSnapshot(telemetry, previewTotalCp))
      : null;

  const scoreText = isReady ? formatEvalScore(baseSnapshot) : '…';
  const whiteAdvantaged = whitePercent >= 50;
  const placeScoreAtBottom =
    (boardOrientation === 'white' && whiteAdvantaged) ||
    (boardOrientation === 'black' && !whiteAdvantaged);

  // Determine the background luminance at the opposite end where the "1-PLY" tag sits.
  const labelAtTop = placeScoreAtBottom;
  const labelEndIsWhiteFill =
    (boardOrientation === 'white' && !labelAtTop && whitePercent > 8) ||
    (boardOrientation === 'white' && labelAtTop && whitePercent > 92) ||
    (boardOrientation === 'black' && labelAtTop && whitePercent > 8) ||
    (boardOrientation === 'black' && !labelAtTop && whitePercent > 92);

  // Convert a White fill % into a CSS `top` percentage matching current orientation.
  const percentToTopCss = (pct: number) =>
    boardOrientation === 'white' ? `${100 - pct}%` : `${pct}%`;

  const tooltip = telemetry
    ? [
        `1-Ply Evaluation: ${scoreText} (${formatSignedCp(baseTotalCp)} cp)`,
        `MAT ${formatSignedCp(telemetry.summary.material_cp)}`,
        `POS ${formatSignedCp(telemetry.summary.positional_total_cp)}`,
        `KNG ${formatSignedCp(telemetry.summary.king_safety_cp)}`,
        `SEE ${formatSignedCp(telemetry.summary.tactical_see_adjustment_cp)}`,
      ].join(' · ')
    : 'Loading 1-ply static evaluation';

  return (
    <div
      role="meter"
      aria-label={tooltip}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(whitePercent)}
      aria-valuetext={scoreText}
      title={tooltip}
      className="relative w-9 shrink-0 self-stretch overflow-hidden rounded-md border border-sky-500/45 bg-neutral-950 select-none sm:w-10"
    >
      {/* White advantage fill (GPU-composited scaleY transform from White's edge) */}
      <div
        className={`absolute inset-0 bg-stone-100 transition-transform duration-200 ease-out motion-reduce:transition-none ${
          boardOrientation === 'white' ? 'origin-bottom' : 'origin-top'
        } ${isReady ? 'opacity-100' : 'opacity-30'}`}
        style={{ transform: `scaleY(${whitePercent / 100})` }}
      />

      {/* Center 0.00 equality guide line */}
      <div
        className="pointer-events-none absolute inset-x-0 top-1/2 h-[2px] -translate-y-1/2 bg-sky-500/70"
        aria-hidden="true"
      />

      {/* Drag-preview projected marker line */}
      {previewPercent !== null && (
        <div
          className="pointer-events-none absolute inset-x-0 h-[3px] -translate-y-1/2 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.9)] transition-[top] duration-100"
          style={{ top: percentToTopCss(previewPercent) }}
          aria-hidden="true"
        />
      )}

      {/* Drag-preview centipawn delta chip centered on the bar */}
      {activeDeltaCp !== null && (
        <span
          className={`pointer-events-none absolute inset-x-0.5 top-1/2 z-10 -translate-y-1/2 rounded px-0.5 py-0.5 text-center font-mono text-[9px] font-bold leading-none tabular-nums shadow-sm ${
            activeDeltaCp > 0
              ? 'bg-emerald-950/95 text-emerald-300 ring-1 ring-emerald-500/60'
              : activeDeltaCp < 0
                ? 'bg-rose-950/95 text-rose-300 ring-1 ring-rose-500/60'
                : 'bg-neutral-900/95 text-neutral-300 ring-1 ring-neutral-600/60'
          }`}
        >
          {formatSignedCp(activeDeltaCp)}
        </span>
      )}

      {/* Quiet "1-PLY" tag pinned at the non-advantaged end */}
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-x-0 px-0.5 text-center font-mono text-[8px] font-bold leading-none tracking-wider ${
          labelAtTop ? 'top-1.5' : 'bottom-1.5'
        } ${labelEndIsWhiteFill ? 'text-sky-700' : 'text-sky-400/90'}`}
      >
        1-PLY
      </span>

      {/* Numeric 1-ply score pinned at the advantaged side */}
      <span
        className={`pointer-events-none absolute inset-x-0 px-0.5 text-center font-mono text-[10px] font-bold leading-none tracking-tight tabular-nums ${
          placeScoreAtBottom ? 'bottom-1.5' : 'top-1.5'
        } ${!isReady ? 'text-neutral-400' : whiteAdvantaged ? 'text-neutral-950' : 'text-stone-100'}`}
      >
        {scoreText}
      </span>
    </div>
  );
}
