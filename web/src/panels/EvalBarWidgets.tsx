import { type AxisDirection, AxisTrack } from '@minotaur-chess/hud';
import { memo, useCallback, useMemo } from 'react';
import { EvalBar, type EvalBarDeltaBadge } from '../components/EvalBar';
import { useEngineCommands } from '../engines/EngineControllers';
import { EMPTY_UCI_EVAL_SNAPSHOT } from '../engines/engineTypes';
import { EMPTY_EVAL_SNAPSHOT, formatEvalScore, formatSignedCp } from '../engines/evalMath';
import { telemetryToEvalSnapshot } from '../hud-engine/boardModel';
import { buildDisagreementAxisModel, type PvCompensationSlice } from '../hud-engine/evalAdapters';
import { buildSquareMask } from '../hud-engine/spotlightMasks';
import { useWorkbenchStore } from '../state/WorkbenchStoreProvider';

export const UciEvalBarView = memo(function UciEvalBarView({
  axis = 'vertical',
  widthClassName,
}: {
  axis?: AxisDirection;
  widthClassName?: string;
}) {
  const orientation = useWorkbenchStore((s) => s.orientation);
  const currentFen = useWorkbenchStore((s) => s.game.fen);
  const uciEval = useWorkbenchStore((s) => s.uciEval);
  const uciChannel = useWorkbenchStore((s) => s.uciChannel);
  const showEngineHints = useWorkbenchStore((s) => s.showEngineHints);
  const { loadUci } = useEngineCommands();

  const uciMatchesFen = !uciEval.fen || uciEval.fen === currentFen;
  const effectiveSnapshot = showEngineHints && uciMatchesFen ? uciEval : EMPTY_UCI_EVAL_SNAPSHOT;
  const effectiveStatus = !showEngineHints
    ? 'idle'
    : uciChannel.status === 'ready' && !uciMatchesFen
      ? 'loading'
      : uciChannel.status;

  const tooltip = !showEngineHints
    ? 'Engine hints are hidden.'
    : uciChannel.status === 'error'
      ? `UCI engine error: ${uciChannel.error ?? 'Failed to load'}. Click to retry.`
      : uciChannel.status === 'idle'
        ? 'No UCI engine loaded. Click to load UCI engine.'
        : effectiveStatus === 'loading'
          ? 'Loading UCI evaluation engine'
          : `Position evaluation ${formatEvalScore(effectiveSnapshot)}${effectiveSnapshot.depth ? ` at depth ${effectiveSnapshot.depth}` : ''}`;

  return (
    <EvalBar
      axis={axis}
      boardOrientation={orientation}
      snapshot={effectiveSnapshot}
      status={effectiveStatus}
      unloadedLabel={showEngineHints ? 'NO UCI' : 'HINTS OFF'}
      tooltip={tooltip}
      widthClassName={widthClassName}
      onUnloadedClick={showEngineHints ? () => void loadUci() : undefined}
    />
  );
});

export const OnePlyEvalBarView = memo(function OnePlyEvalBarView({
  axis = 'vertical',
  widthClassName,
}: {
  axis?: AxisDirection;
  widthClassName?: string;
}) {
  const orientation = useWorkbenchStore((s) => s.orientation);
  const telemetry = useWorkbenchStore((s) => s.telemetry);
  const dragPreview = useWorkbenchStore((s) => s.dragPreview);

  const snapshot = telemetry ? telemetryToEvalSnapshot(telemetry) : EMPTY_EVAL_SNAPSHOT;
  const deltaCp = telemetry && dragPreview?.legal ? dragPreview.summary_delta.total_1ply_cp : null;
  const previewSnapshot =
    telemetry && deltaCp !== null
      ? telemetryToEvalSnapshot(telemetry, telemetry.summary.total_1ply_cp + deltaCp)
      : null;
  const previewDelta: EvalBarDeltaBadge | null =
    deltaCp !== null
      ? {
          text: formatSignedCp(deltaCp),
          tone: deltaCp > 0 ? 'positive' : deltaCp < 0 ? 'negative' : 'neutral',
        }
      : null;

  const tooltip = telemetry
    ? [
        `1-Ply Evaluation: ${formatEvalScore(snapshot)} (${formatSignedCp(telemetry.summary.total_1ply_cp)} cp)`,
        `MAT ${formatSignedCp(telemetry.summary.material_cp)}`,
        `POS ${formatSignedCp(telemetry.summary.positional_total_cp)}`,
        `KNG ${formatSignedCp(telemetry.summary.king_safety_cp)}`,
        `SEE ${formatSignedCp(telemetry.summary.tactical_see_adjustment_cp)}`,
      ].join(' · ')
    : 'Loading 1-ply static evaluation';

  return (
    <EvalBar
      axis={axis}
      boardOrientation={orientation}
      snapshot={snapshot}
      status={telemetry ? 'ready' : 'loading'}
      previewSnapshot={previewSnapshot}
      previewDelta={previewDelta}
      tag="1-PLY"
      accent="sky"
      tooltip={tooltip}
      widthClassName={widthClassName}
    />
  );
});

/**
 * Combined Deep UCI vs. 0/1-Ply Disagreement Eval Bar rendered directly over `<AxisTrack>`.
 * - Agreement intervals render crisp White/Black fill (`[0, min]` & `[max, 1]`).
 * - Disagreement interval (`[min, max]`) renders a hatched horizon-divergence span (emerald for
 *   hidden White edge, rose for hidden Black edge) — and accepts Phase 2 PV-Sweep compensation
 *   slices with live board-square spotlight hooks at zero `@minotaur-chess/hud` cost.
 */
export const DisagreementEvalBarView = memo(function DisagreementEvalBarView({
  axis = 'vertical',
  widthClassName,
  pvCompensationSlices = null,
}: {
  axis?: AxisDirection;
  widthClassName?: string;
  pvCompensationSlices?: readonly PvCompensationSlice[] | null;
}) {
  const orientation = useWorkbenchStore((s) => s.orientation);
  const uciEval = useWorkbenchStore((s) => s.uciEval);
  const uciChannel = useWorkbenchStore((s) => s.uciChannel);
  const showEngineHints = useWorkbenchStore((s) => s.showEngineHints);
  const telemetry = useWorkbenchStore((s) => s.telemetry);
  const dragPreview = useWorkbenchStore((s) => s.dragPreview);
  const setHighlightMask = useWorkbenchStore((s) => s.setHighlightMask);
  const { loadUci } = useEngineCommands();

  const handleHoverSquares = useCallback(
    (squares: readonly string[] | null) => {
      setHighlightMask(buildSquareMask(squares));
    },
    [setHighlightMask],
  );

  const handleRequestLoadUci = useCallback(() => {
    void loadUci();
  }, [loadUci]);

  const model = useMemo(
    () =>
      buildDisagreementAxisModel({
        uciEval,
        uciStatus: uciChannel.status,
        uciError: uciChannel.error,
        showEngineHints,
        telemetry,
        dragPreview,
        pvCompensationSlices,
        onHoverSquares: handleHoverSquares,
        onRequestLoadUci: handleRequestLoadUci,
      }),
    [
      uciEval,
      uciChannel.status,
      uciChannel.error,
      showEngineHints,
      telemetry,
      dragPreview,
      pvCompensationSlices,
      handleHoverSquares,
      handleRequestLoadUci,
    ],
  );

  const sizeClass = widthClassName ?? (axis === 'horizontal' ? 'h-5 w-36' : 'w-10 self-stretch');

  return (
    <AxisTrack
      axis={axis}
      reverse={orientation === 'black'}
      spans={model.spans}
      ticks={model.ticks}
      callouts={model.callouts}
      guideAt={0.5}
      guideColor="rgba(148, 163, 184, 0.55)"
      guideThickness={1}
      statusOverlay={model.statusOverlay}
      className={
        axis === 'vertical' && !sizeClass.includes('h-') && !sizeClass.includes('self-stretch')
          ? `${sizeClass} self-stretch`
          : sizeClass
      }
      backgroundColor="#171717"
      borderColor={
        model.hiddenAdvantageSide === 'w'
          ? 'rgba(16, 185, 129, 0.5)'
          : model.hiddenAdvantageSide === 'b'
            ? 'rgba(244, 63, 94, 0.5)'
            : 'rgba(14, 165, 233, 0.45)'
      }
      ariaLabel={`Combined UCI and 1-Ply evaluation: ${model.ariaValueText}`}
      ariaValueNow={model.ariaValueNow}
      ariaValueText={model.ariaValueText}
      tooltip={model.tooltip}
      testId="disagreement-eval-bar"
    />
  );
});
