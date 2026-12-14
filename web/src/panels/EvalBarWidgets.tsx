import {
  EMPTY_EVAL_SNAPSHOT,
  EvalBar,
  type EvalBarDeltaBadge,
  formatEvalScore,
  formatSignedCp,
} from '@minotaur-chess/hud';
import { memo } from 'react';
import { useEngineCommands } from '../engines/EngineControllers';
import { telemetryToEvalSnapshot } from '../hud-engine/boardModel';
import { useWorkbenchStore } from '../state/WorkbenchStoreProvider';

export const UciEvalBarView = memo(function UciEvalBarView({
  widthClassName,
}: {
  widthClassName?: string;
}) {
  const orientation = useWorkbenchStore((s) => s.orientation);
  const uciEval = useWorkbenchStore((s) => s.uciEval);
  const uciChannel = useWorkbenchStore((s) => s.uciChannel);
  const { loadUci } = useEngineCommands();

  const tooltip =
    uciChannel.status === 'error'
      ? `UCI engine error: ${uciChannel.error ?? 'Failed to load'}. Click to retry.`
      : uciChannel.status === 'idle'
        ? 'No UCI engine loaded. Click to load UCI engine.'
        : uciChannel.status === 'loading'
          ? 'Loading UCI evaluation engine'
          : `Position evaluation ${formatEvalScore(uciEval)}${uciEval.depth ? ` at depth ${uciEval.depth}` : ''}`;

  return (
    <EvalBar
      boardOrientation={orientation}
      snapshot={uciEval}
      status={uciChannel.status}
      unloadedLabel="NO UCI"
      tooltip={tooltip}
      widthClassName={widthClassName}
      onUnloadedClick={() => void loadUci()}
    />
  );
});

export const OnePlyEvalBarView = memo(function OnePlyEvalBarView({
  widthClassName,
}: {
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
