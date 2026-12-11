import type { EngineLoadStatus, MaiaMovePrediction } from '../engines/engineTypes';

export const MIN_BOARD_SIZE_PX = 320;
export const DEFAULT_BOARD_SIZE_PCT = 80;
export const BOARD_SIZE_PCT_STEP = 5;

const BOARD_SIZE_PCT_STORAGE_KEY = 'minotaur:board-size-pct:v1';

/**
 * Computes the largest square board dimension (in CSS pixels) that fits comfortably
 * inside the current viewport width AND height without overflowing or requiring scroll
 * to see the full board + flanking eval bars + collapsed under-board bar.
 */
export function computeMaxBoardSizeForViewport(
  viewportWidth: number,
  viewportHeight: number,
  showLeftEvalBar: boolean,
): number {
  const safeW = Number.isFinite(viewportWidth) && viewportWidth > 0 ? viewportWidth : 1440;
  const safeH = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 900;

  const heightBudget = safeH - 172;
  const leftBarWidth = showLeftEvalBar ? 46 : 0;
  const rightBarWidth = 52;
  let widthBudget: number;
  if (safeW >= 1280) {
    const sidePanelsAndPadding = safeW >= 1536 ? 720 : 676;
    widthBudget = safeW - sidePanelsAndPadding - leftBarWidth - rightBarWidth;
  } else {
    widthBudget = safeW - leftBarWidth - rightBarWidth - 40;
  }

  return Math.max(MIN_BOARD_SIZE_PX, Math.floor(Math.min(widthBudget, heightBudget)));
}

export function computeMinBoardSizePct(maxBoardSizePx: number): number {
  const safeMax = Math.max(MIN_BOARD_SIZE_PX, Math.floor(maxBoardSizePx));
  return Math.min(100, Math.ceil((MIN_BOARD_SIZE_PX / safeMax) * 100));
}

export function clampBoardSizePct(pct: number, maxBoardSizePx: number): number {
  const minPct = computeMinBoardSizePct(maxBoardSizePx);
  if (!Number.isFinite(pct)) {
    return Math.max(minPct, Math.min(100, DEFAULT_BOARD_SIZE_PCT));
  }
  return Math.round(Math.min(100, Math.max(minPct, pct)));
}

export function boardSizePctToPx(pct: number, maxBoardSizePx: number): number {
  const safeMax = Math.max(MIN_BOARD_SIZE_PX, Math.floor(maxBoardSizePx));
  const clampedPct = clampBoardSizePct(pct, safeMax);
  const px = Math.round((clampedPct / 100) * safeMax);
  return Math.min(safeMax, Math.max(MIN_BOARD_SIZE_PX, px));
}

export function computeResizedBoardSizePct(
  startPx: number,
  dx: number,
  dy: number,
  maxBoardSizePx: number,
): number {
  const safeMax = Math.max(MIN_BOARD_SIZE_PX, Math.floor(maxBoardSizePx));
  const targetPx = startPx + (dx + dy) * 0.5;
  const rawPct = (targetPx / safeMax) * 100;
  return clampBoardSizePct(rawPct, safeMax);
}

export function loadBoardSizePct(): number {
  if (typeof window === 'undefined') {
    return DEFAULT_BOARD_SIZE_PCT;
  }
  try {
    const raw = window.localStorage.getItem(BOARD_SIZE_PCT_STORAGE_KEY);
    if (!raw) return DEFAULT_BOARD_SIZE_PCT;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed)
      ? Math.min(100, Math.max(1, Math.round(parsed)))
      : DEFAULT_BOARD_SIZE_PCT;
  } catch {
    return DEFAULT_BOARD_SIZE_PCT;
  }
}

export function saveBoardSizePct(pct: number): void {
  if (typeof window === 'undefined') return;
  try {
    const safe = Math.min(100, Math.max(1, Math.round(pct)));
    window.localStorage.setItem(BOARD_SIZE_PCT_STORAGE_KEY, String(safe));
  } catch {
    // Ignore storage quota / private browsing errors.
  }
}

export interface MaiaAutoReplyCheck {
  autoMoveEnabled: boolean;
  pendingReplyFen: string | null;
  currentFen: string;
  predictionsFen: string | null;
  isGameOver: boolean;
  maiaStatus: EngineLoadStatus;
  movesCount: number;
}

export function shouldTriggerMaiaAutoReply({
  autoMoveEnabled,
  pendingReplyFen,
  currentFen,
  predictionsFen,
  isGameOver,
  maiaStatus,
  movesCount,
}: MaiaAutoReplyCheck): boolean {
  return (
    autoMoveEnabled &&
    !isGameOver &&
    maiaStatus === 'ready' &&
    pendingReplyFen !== null &&
    pendingReplyFen === currentFen &&
    predictionsFen === currentFen &&
    movesCount > 0
  );
}

export function pickMaiaAutoReplyMove(
  moves: readonly MaiaMovePrediction[],
): MaiaMovePrediction | null {
  return moves.length > 0 ? moves[0] : null;
}
