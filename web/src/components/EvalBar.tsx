import {
  type AxisCallout,
  type AxisDirection,
  type AxisSpan,
  type AxisTick,
  AxisTrack,
  type BoardOrientation,
} from '@minotaur-chess/hud';
import { type EvalSnapshot, evalToWhitePercent, formatEvalScore } from '../engines/evalMath';

export type EvalBarStatus = 'ready' | 'loading' | 'idle' | 'error';

export interface EvalBarDeltaBadge {
  text: string;
  tone: 'positive' | 'negative' | 'neutral';
}

export interface EvalBarProps {
  boardOrientation: BoardOrientation;
  snapshot: EvalSnapshot;
  /** Track orientation (defaults to 'vertical'). */
  axis?: AxisDirection;
  status?: EvalBarStatus;
  /** Optional projected evaluation rendered as an amber marker line across the bar. */
  previewSnapshot?: EvalSnapshot | null;
  /** Optional centered delta chip (e.g. "+120" or "-85") rendered during move previews. */
  previewDelta?: EvalBarDeltaBadge | null;
  /** Optional quiet label pinned at the non-advantaged end (e.g. "1-PLY"). */
  tag?: string;
  /** Visual chrome accent ('neutral' for classic bar, 'sky' for secondary comparison bar). */
  accent?: 'neutral' | 'sky';
  /** Optional responsive sizing classes overriding the default track size. */
  widthClassName?: string;
  /** Accessible label and native tooltip override. */
  tooltip?: string;
  /** Vertical caption shown inside the caution button when status is 'idle' or 'error'. */
  unloadedLabel?: string;
  /** Click handler enabling the interactive caution state when status is 'idle' or 'error'. */
  onUnloadedClick?: () => void;
}

/**
 * Chess evaluation bar built over `@minotaur-chess/hud`'s zero-semantic `<AxisTrack>`.
 * Lives in `web/` so `@minotaur-chess/hud` stays free of centipawn, mate, and White/Black
 * scoring semantics.
 */
export function EvalBar({
  boardOrientation,
  snapshot,
  axis = 'vertical',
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
  const resolvedSizeClass =
    widthClassName ??
    (axis === 'horizontal'
      ? 'h-5 w-32'
      : accent === 'sky'
        ? 'w-9 sm:w-10 self-stretch'
        : 'w-8 sm:w-9 self-stretch');

  const whitePercent = isReady ? evalToWhitePercent(snapshot) : 50;
  const whiteRatio = whitePercent / 100;
  const previewPercent = isReady && previewSnapshot ? evalToWhitePercent(previewSnapshot) : null;
  const scoreText = isReady ? formatEvalScore(snapshot) : '…';
  const whiteAdvantaged = whitePercent >= 50;

  const darkFillColor = accent === 'sky' ? '#0a0a0a' : '#171717';
  const borderColor = accent === 'sky' ? 'rgba(14, 165, 233, 0.48)' : 'rgba(64, 64, 64, 0.82)';
  const guideColor = accent === 'sky' ? 'rgba(14, 165, 233, 0.72)' : 'rgba(115, 115, 115, 0.52)';

  const spans: AxisSpan[] = [
    { id: 'white', from: 0, to: whiteRatio, color: '#f5f5f4' },
    { id: 'black', from: whiteRatio, to: 1, color: darkFillColor },
  ];

  const ticks: AxisTick[] = [];
  if (previewPercent !== null) {
    ticks.push({
      id: 'preview',
      at: previewPercent / 100,
      color: '#fbbf24',
      thickness: 3,
      glow: 'rgba(251, 191, 36, 0.9)',
    });
  }

  const callouts: AxisCallout[] = [];

  if (isReady && previewDelta) {
    const toneColors =
      previewDelta.tone === 'positive'
        ? { bg: 'rgba(2, 44, 34, 0.95)', fg: '#6ee7b7', border: 'rgba(16, 185, 129, 0.6)' }
        : previewDelta.tone === 'negative'
          ? { bg: 'rgba(76, 5, 25, 0.95)', fg: '#fda4af', border: 'rgba(244, 63, 94, 0.6)' }
          : { bg: 'rgba(23, 23, 23, 0.95)', fg: '#d4d4d4', border: 'rgba(82, 82, 82, 0.6)' };

    callouts.push({
      id: 'preview-delta',
      at: 'center',
      text: previewDelta.text,
      bg: toneColors.bg,
      fg: toneColors.fg,
      border: toneColors.border,
      fontWeight: 'bold',
      fontSizePx: 9,
    });
  }

  if (tag) {
    const tagAtStart = !whiteAdvantaged;
    // Horizontal pills have wider text relative to track length than vertical strips.
    const edgeThreshold = axis === 'horizontal' ? 22 : 8;
    const tagOverWhite =
      (tagAtStart && whitePercent > edgeThreshold) ||
      (!tagAtStart && whitePercent > 100 - edgeThreshold);
    const tagFg =
      accent === 'sky'
        ? tagOverWhite
          ? '#0369a1'
          : '#38bdf8'
        : tagOverWhite
          ? '#525252'
          : '#a3a3a3';

    callouts.push({
      id: 'tag',
      at: tagAtStart ? 'start' : 'end',
      text: tag,
      fg: tagFg,
      fontWeight: 'bold',
      fontSizePx: 8,
    });
  }

  callouts.push({
    id: 'score',
    at: whiteAdvantaged ? 'start' : 'end',
    text: scoreText,
    fg: isLoading
      ? '#a3a3a3'
      : whiteAdvantaged
        ? accent === 'sky'
          ? '#0a0a0a'
          : '#171717'
        : '#f5f5f4',
    fontWeight: isLoading ? 'medium' : accent === 'sky' ? 'bold' : 'semibold',
    fontSizePx: 10,
  });

  const resolvedLabel =
    tooltip ?? (isLoading ? 'Loading evaluation' : `Position evaluation ${scoreText}`);

  return (
    <AxisTrack
      axis={axis}
      reverse={boardOrientation === 'black'}
      spans={spans}
      ticks={ticks}
      callouts={callouts}
      guideAt={0.5}
      guideColor={guideColor}
      guideThickness={accent === 'sky' ? 2 : 1}
      statusOverlay={{
        status,
        unloadedLabel,
        tooltip: tooltip ?? 'Evaluation source unavailable.',
        onUnloadedClick,
      }}
      className={
        axis === 'vertical' &&
        !resolvedSizeClass.includes('h-') &&
        !resolvedSizeClass.includes('self-stretch')
          ? `${resolvedSizeClass} self-stretch`
          : resolvedSizeClass
      }
      backgroundColor={darkFillColor}
      borderColor={borderColor}
      ariaLabel={resolvedLabel}
      ariaValueNow={whitePercent}
      ariaValueText={scoreText}
      tooltip={resolvedLabel}
    />
  );
}
