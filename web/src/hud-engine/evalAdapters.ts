import type { BalanceMetric } from '@minotaur-chess/ariadne';
import type {
  AxisCallout,
  AxisSpan,
  AxisSpanPattern,
  AxisStatusOverlay,
  AxisTick,
} from '@minotaur-chess/hud';
import type { MovePreview, PositionTelemetry, SideColor } from '@minotaur-chess/telemetry';
import type { EvalBarStatus } from '../components/EvalBar';
import {
  EMPTY_EVAL_SNAPSHOT,
  type EvalSnapshot,
  evalToWhitePercent,
  formatEvalScore,
  formatSignedCp,
} from '../engines/evalMath';
import { telemetryToEvalSnapshot } from './boardModel';

/**
 * Phase 2 PV-Sweep compensation breakdown slice.
 * Dropped directly into the `[min(pUci, p1Ply), max(pUci, p1Ply)]` disagreement interval
 * with zero changes required in `@minotaur-chess/hud`.
 */
export interface PvCompensationSlice {
  readonly id: string;
  readonly label: string;
  /** Positive relative weight (normalized across all slices inside the disagreement span). */
  readonly weight: number;
  readonly color: string;
  readonly pattern?: AxisSpanPattern;
  readonly tooltip?: string;
  /** Optional board squares spotlighted on hover via `hudSlice.setHighlightMask`. */
  readonly squares?: readonly string[];
}

export interface DisagreementEvalInput {
  readonly uciEval: EvalSnapshot & { fen?: string | null; depth?: number | null };
  readonly uciStatus: EvalBarStatus;
  readonly uciError?: string | null;
  readonly showEngineHints?: boolean;
  readonly telemetry: PositionTelemetry | null;
  readonly dragPreview?: MovePreview | null;
  readonly pvCompensationSlices?: readonly PvCompensationSlice[] | null;
  readonly onHoverSquares?: (squares: readonly string[] | null) => void;
  readonly onRequestLoadUci?: () => void;
}

export interface DisagreementAxisModel {
  readonly spans: readonly AxisSpan[];
  readonly ticks: readonly AxisTick[];
  readonly callouts: readonly AxisCallout[];
  readonly statusOverlay: AxisStatusOverlay;
  readonly hasUci: boolean;
  readonly pUci: number;
  readonly p1Ply: number;
  readonly disagreementCp: number | null;
  readonly hiddenAdvantageSide: SideColor | null;
  readonly uciText: string;
  readonly onePlyText: string;
  readonly deltaText: string | null;
  readonly tooltip: string;
  readonly ariaValueNow: number;
  readonly ariaValueText: string;
}

const DISAGREEMENT_GAP_EPSILON = 0.004;
const DISAGREEMENT_CALLOUT_MIN_CP = 25;

function formatDeltaPawns(deltaCp: number): string {
  const absCp = Math.abs(deltaCp);
  const roundedTenths = Math.round(absCp / 10);
  if (roundedTenths === 0) return 'Δ0.0';
  const absText =
    roundedTenths >= 100 ? String(Math.round(absCp / 100)) : (roundedTenths / 10).toFixed(1);
  return deltaCp > 0 ? `Δ+${absText}` : `Δ-${absText}`;
}

function hasUsableEval(snapshot: EvalSnapshot): boolean {
  return (
    snapshot.scoreCp !== null || snapshot.scoreMate !== null || snapshot.terminalOutcome !== null
  );
}

/**
 * Pure adapter translating Deep UCI + 0/1-Ply Telemetry + Drag Preview (+ optional Phase 2
 * Ariadne PV-Sweep compensation slices) into zero-semantic `<AxisTrack>` props.
 */
export function buildDisagreementAxisModel(input: DisagreementEvalInput): DisagreementAxisModel {
  const {
    uciEval,
    uciStatus,
    uciError = null,
    showEngineHints = true,
    telemetry,
    dragPreview = null,
    pvCompensationSlices = null,
    onHoverSquares,
    onRequestLoadUci,
  } = input;

  const onePlySnapshot = telemetry ? telemetryToEvalSnapshot(telemetry) : EMPTY_EVAL_SNAPSHOT;
  const hasOnePly = telemetry !== null;
  const p1Ply = hasOnePly ? evalToWhitePercent(onePlySnapshot) / 100 : 0.5;
  const onePlyText = hasOnePly ? formatEvalScore(onePlySnapshot) : '…';

  const uciMatchesPosition = !uciEval.fen || !telemetry || uciEval.fen === telemetry.fen;
  const hasUci =
    showEngineHints && uciStatus === 'ready' && uciMatchesPosition && hasUsableEval(uciEval);
  const pUci = hasUci ? evalToWhitePercent(uciEval) / 100 : p1Ply;
  const uciText = hasUci ? formatEvalScore(uciEval) : '—';

  const lo = Math.min(pUci, p1Ply);
  const hi = Math.max(pUci, p1Ply);
  const gap = hi - lo;

  const hiddenAdvantageSide: SideColor | null =
    !hasUci || !hasOnePly || gap <= DISAGREEMENT_GAP_EPSILON ? null : pUci > p1Ply ? 'w' : 'b';

  const disagreementCp =
    hasUci && hasOnePly && uciEval.scoreCp !== null && uciEval.scoreMate === null
      ? uciEval.scoreCp - telemetry.summary.total_1ply_cp
      : null;

  let deltaText: string | null = null;
  if (hasUci && hasOnePly) {
    if (uciEval.scoreMate !== null && onePlySnapshot.terminalOutcome === null) {
      deltaText = uciEval.scoreMate === 0 ? 'Δ#' : uciEval.scoreMate > 0 ? 'Δ+M' : 'Δ-M';
    } else if (disagreementCp !== null && Math.abs(disagreementCp) >= DISAGREEMENT_CALLOUT_MIN_CP) {
      deltaText = formatDeltaPawns(disagreementCp);
    }
  }

  const spans: AxisSpan[] = [{ id: 'white-agree', from: 0, to: lo, color: '#f5f5f4' }];

  if (hasUci && hasOnePly && gap > DISAGREEMENT_GAP_EPSILON) {
    const validSlices = (pvCompensationSlices ?? []).filter(
      (s) => Number.isFinite(s.weight) && s.weight > 0,
    );
    const totalWeight = validSlices.reduce((acc, s) => acc + s.weight, 0);

    if (validSlices.length > 0 && totalWeight > 0) {
      let cursor = lo;
      for (const slice of validSlices) {
        const spanWidth = (slice.weight / totalWeight) * gap;
        const nextCursor = Math.min(hi, cursor + spanWidth);
        const squares = slice.squares;
        spans.push({
          id: `pv-slice-${slice.id}`,
          from: cursor,
          to: nextCursor,
          color: slice.color,
          pattern: slice.pattern ?? 'hatch',
          patternColor: 'rgba(255, 255, 255, 0.28)',
          tooltip: slice.tooltip ?? slice.label,
          onHoverStart:
            squares && squares.length > 0 && onHoverSquares
              ? () => onHoverSquares(squares)
              : undefined,
          onHoverEnd:
            squares && squares.length > 0 && onHoverSquares
              ? () => onHoverSquares(null)
              : undefined,
        });
        cursor = nextCursor;
      }
    } else {
      const whiteHiddenEdge = pUci > p1Ply;
      const gapTooltip = whiteHiddenEdge
        ? `Hidden White advantage: UCI ${uciText} vs 1-Ply ${onePlyText}${deltaText ? ` (${deltaText})` : ''}`
        : `Hidden Black advantage: UCI ${uciText} vs 1-Ply ${onePlyText}${deltaText ? ` (${deltaText})` : ''}`;

      spans.push({
        id: 'disagreement-gap',
        from: lo,
        to: hi,
        color: whiteHiddenEdge ? 'rgba(16, 185, 129, 0.84)' : 'rgba(244, 63, 94, 0.84)',
        pattern: whiteHiddenEdge ? 'hatch' : 'hatch-reverse',
        patternColor: whiteHiddenEdge ? 'rgba(236, 253, 245, 0.34)' : 'rgba(255, 241, 242, 0.34)',
        tooltip: gapTooltip,
      });
    }
  }

  spans.push({ id: 'black-agree', from: hi, to: 1, color: '#171717' });

  // Marker ticks: 1P (sky), UCI (crisp white), optional drag preview (amber)
  const ticks: AxisTick[] = [];
  if (hasOnePly) {
    ticks.push({
      id: 'one-ply',
      at: p1Ply,
      color: '#38bdf8',
      thickness: 2,
      glow: 'rgba(56, 189, 248, 0.55)',
      tag: hasUci ? '1P' : undefined,
      tagFg: '#bae6fd',
      tagBg: 'rgba(12, 74, 110, 0.88)',
    });
  }
  if (hasUci) {
    ticks.push({
      id: 'uci',
      at: pUci,
      color: '#f5f5f4',
      thickness: 2.5,
      glow: 'rgba(255, 255, 255, 0.6)',
      tag: 'UCI',
      tagFg: '#f5f5f4',
      tagBg: 'rgba(23, 23, 23, 0.88)',
    });
  }

  const dragDeltaCp =
    telemetry && dragPreview?.legal ? dragPreview.summary_delta.total_1ply_cp : null;
  if (telemetry && dragDeltaCp !== null) {
    const projectedSnap = telemetryToEvalSnapshot(
      telemetry,
      telemetry.summary.total_1ply_cp + dragDeltaCp,
    );
    ticks.push({
      id: 'drag-preview',
      at: evalToWhitePercent(projectedSnap) / 100,
      color: '#fbbf24',
      thickness: 3,
      glow: 'rgba(251, 191, 36, 0.9)',
    });
  }

  // Callouts: primary score, opposite-end reference/action, and centered delta chip
  const callouts: AxisCallout[] = [];
  const primaryRatio = hasUci ? pUci : p1Ply;
  const primaryWhiteAdv = primaryRatio >= 0.5;
  const primaryText = hasUci ? uciText : onePlyText;

  callouts.push({
    id: 'primary-score',
    at: primaryWhiteAdv ? 'start' : 'end',
    text: primaryText,
    fg: !hasOnePly && !hasUci ? '#a3a3a3' : primaryWhiteAdv ? '#0a0a0a' : '#f5f5f4',
    fontWeight: 'bold',
    fontSizePx: 10,
  });

  const oppositeEnd: 'start' | 'end' = primaryWhiteAdv ? 'end' : 'start';
  const oppositeOverWhite =
    (oppositeEnd === 'start' && lo > 0.08) || (oppositeEnd === 'end' && lo > 0.92);

  if (hasUci && hasOnePly) {
    callouts.push({
      id: 'secondary-1ply',
      at: oppositeEnd,
      text: onePlyText,
      fg: oppositeOverWhite ? '#0369a1' : '#7dd3fc',
      fontWeight: 'semibold',
      fontSizePx: 9,
      tooltip: `1-Ply static + SEE evaluation: ${onePlyText}`,
    });
  } else if (showEngineHints && (uciStatus === 'idle' || uciStatus === 'error')) {
    callouts.push({
      id: 'load-uci-action',
      at: oppositeEnd,
      text: uciStatus === 'error' ? 'ERR' : '+UCI',
      bg: uciStatus === 'error' ? 'rgba(136, 19, 55, 0.9)' : 'rgba(120, 53, 15, 0.9)',
      fg: uciStatus === 'error' ? '#fda4af' : '#fcd34d',
      border: uciStatus === 'error' ? 'rgba(244, 63, 94, 0.6)' : 'rgba(245, 158, 11, 0.55)',
      fontWeight: 'bold',
      fontSizePx: 8,
      tooltip:
        uciStatus === 'error'
          ? `UCI engine error: ${uciError ?? 'Failed to load'}. Click to retry.`
          : 'Load deep UCI engine to compare against 1-Ply',
      onClick: onRequestLoadUci,
    });
  } else if (showEngineHints && uciStatus === 'loading') {
    callouts.push({
      id: 'uci-loading',
      at: oppositeEnd,
      text: 'UCI…',
      fg: oppositeOverWhite ? '#0369a1' : '#38bdf8',
      fontWeight: 'medium',
      fontSizePx: 8,
    });
  } else if (hasOnePly) {
    callouts.push({
      id: 'tag-1ply',
      at: oppositeEnd,
      text: '1P',
      fg: oppositeOverWhite ? '#0369a1' : '#38bdf8',
      fontWeight: 'bold',
      fontSizePx: 8,
    });
  }

  if (dragDeltaCp !== null) {
    const toneColors =
      dragDeltaCp > 0
        ? { bg: 'rgba(2, 44, 34, 0.95)', fg: '#6ee7b7', border: 'rgba(16, 185, 129, 0.65)' }
        : dragDeltaCp < 0
          ? { bg: 'rgba(76, 5, 25, 0.95)', fg: '#fda4af', border: 'rgba(244, 63, 94, 0.65)' }
          : { bg: 'rgba(23, 23, 23, 0.95)', fg: '#d4d4d4', border: 'rgba(82, 82, 82, 0.65)' };

    callouts.push({
      id: 'drag-delta',
      at: 'center',
      text: formatSignedCp(dragDeltaCp),
      bg: toneColors.bg,
      fg: toneColors.fg,
      border: toneColors.border,
      fontWeight: 'bold',
      fontSizePx: 9,
    });
  } else if (deltaText && hiddenAdvantageSide !== null) {
    const isWhiteEdge = hiddenAdvantageSide === 'w';
    callouts.push({
      id: 'disagreement-delta',
      at: (lo + hi) / 2,
      text: deltaText,
      bg: isWhiteEdge ? 'rgba(6, 78, 59, 0.94)' : 'rgba(136, 19, 55, 0.94)',
      fg: isWhiteEdge ? '#a7f3d0' : '#fecdd3',
      border: isWhiteEdge ? 'rgba(52, 211, 153, 0.65)' : 'rgba(251, 113, 133, 0.65)',
      fontWeight: 'bold',
      fontSizePx: 8,
      tooltip: `Deep UCI vs 1-Ply horizon divergence (${deltaText})`,
    });
  }

  const tooltipParts: string[] = [];
  if (hasUci) {
    tooltipParts.push(`UCI: ${uciText}${uciEval.depth ? ` (d${uciEval.depth})` : ''}`);
  } else if (!showEngineHints) {
    tooltipParts.push('UCI hints hidden');
  } else if (uciStatus === 'loading') {
    tooltipParts.push('UCI: loading…');
  } else if (uciStatus === 'error') {
    tooltipParts.push(`UCI error: ${uciError ?? 'failed'}`);
  } else {
    tooltipParts.push('UCI: not loaded (click +UCI)');
  }
  if (hasOnePly) {
    tooltipParts.push(
      `1-Ply: ${onePlyText} (${formatSignedCp(telemetry.summary.total_1ply_cp)} cp)`,
    );
  }
  if (deltaText) {
    tooltipParts.push(
      `Divergence: ${deltaText}${disagreementCp !== null ? ` (${formatSignedCp(disagreementCp)} cp)` : ''}`,
    );
  }

  const statusOverlay: AxisStatusOverlay = {
    status: !hasOnePly && !hasUci ? 'loading' : 'ready',
  };

  return {
    spans,
    ticks,
    callouts,
    statusOverlay,
    hasUci,
    pUci,
    p1Ply,
    disagreementCp,
    hiddenAdvantageSide,
    uciText,
    onePlyText,
    deltaText,
    tooltip: tooltipParts.join(' · '),
    ariaValueNow: primaryRatio * 100,
    ariaValueText: hasUci ? `UCI ${uciText} vs 1-Ply ${onePlyText}` : `1-Ply ${onePlyText}`,
  };
}

/**
 * Pure helper mapping any Ariadne `BalanceMetric` (Space, Safe Mobility) to horizontal
 * White-vs-Black `<AxisTrack>` spans (keeping left = friendly side when board is flipped).
 */
export function buildBalanceAxisSpans(
  metric: BalanceMetric,
  colors: { white: string; black: string } = { white: '#34d399', black: '#fb7185' },
): readonly AxisSpan[] {
  const share = Math.min(0.95, Math.max(0.05, metric.whiteShare));
  return [
    { id: 'w', from: 0, to: share, color: colors.white },
    { id: 'b', from: share, to: 1, color: colors.black },
  ];
}
