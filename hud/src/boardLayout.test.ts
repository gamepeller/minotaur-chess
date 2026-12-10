import { describe, expect, it } from 'vitest';
import {
  boardSizePctToPx,
  clampBoardSizePct,
  computeMaxBoardSizeForViewport,
  computeMinBoardSizePct,
  computeResizedBoardSizePct,
  DEFAULT_BOARD_SIZE_PCT,
  MIN_BOARD_SIZE_PX,
  pickMaiaAutoReplyMove,
  shouldTriggerMaiaAutoReply,
} from './boardLayout';
import type { MaiaMovePrediction } from './engineTypes';

describe('boardLayout', () => {
  it('scales max board size purely from viewport width and height with no arbitrary 760px cap', () => {
    const at1440 = computeMaxBoardSizeForViewport(1440, 900, true);
    const at1440NoSf = computeMaxBoardSizeForViewport(1440, 900, false);
    expect(at1440).toBeGreaterThanOrEqual(600);
    expect(at1440NoSf).toBeGreaterThan(at1440);

    // 1440p / 4K monitors scale smoothly well past 760px
    const at2560 = computeMaxBoardSizeForViewport(2560, 1440, true);
    expect(at2560).toBeGreaterThan(1000);

    // Constrained by height on ultrawide short screens
    const ultrawideShort = computeMaxBoardSizeForViewport(2560, 700, true);
    expect(ultrawideShort).toBe(700 - 172);

    // Never drops below minimum usable board floor
    const tiny = computeMaxBoardSizeForViewport(375, 600, true);
    expect(tiny).toBe(MIN_BOARD_SIZE_PX);
  });

  it('clamps and converts screen-relative board percentages to pixels cleanly', () => {
    const maxPx = 800;
    expect(computeMinBoardSizePct(maxPx)).toBe(40);
    expect(clampBoardSizePct(10, maxPx)).toBe(40);
    expect(clampBoardSizePct(125, maxPx)).toBe(100);
    expect(clampBoardSizePct(Number.NaN, maxPx)).toBe(DEFAULT_BOARD_SIZE_PCT);

    expect(boardSizePctToPx(100, maxPx)).toBe(800);
    expect(boardSizePctToPx(75, maxPx)).toBe(600);
    expect(boardSizePctToPx(40, maxPx)).toBe(320);

    // On a tight screen where max == MIN_BOARD_SIZE_PX, min percentage is 100%
    expect(computeMinBoardSizePct(MIN_BOARD_SIZE_PX)).toBe(100);
    expect(boardSizePctToPx(80, MIN_BOARD_SIZE_PX)).toBe(MIN_BOARD_SIZE_PX);
  });

  it('computes diagonal corner-drag resize deltas as clamped percentages', () => {
    const maxPx = 800;
    expect(computeResizedBoardSizePct(600, 80, 80, maxPx)).toBe(85);
    expect(computeResizedBoardSizePct(600, -160, -160, maxPx)).toBe(55);
    expect(computeResizedBoardSizePct(600, 600, 600, maxPx)).toBe(100);
    expect(computeResizedBoardSizePct(600, -600, -600, maxPx)).toBe(40);
  });

  it('gates Maia auto-reply strictly to fresh predictions matching the pending manual-move FEN', () => {
    const fenAfterUserMove = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const previousFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    expect(
      shouldTriggerMaiaAutoReply({
        autoMoveEnabled: true,
        pendingReplyFen: fenAfterUserMove,
        currentFen: fenAfterUserMove,
        predictionsFen: fenAfterUserMove,
        isGameOver: false,
        maiaStatus: 'ready',
        movesCount: 5,
      }),
    ).toBe(true);

    // Must NOT fire on stale predictions from the previous ply!
    expect(
      shouldTriggerMaiaAutoReply({
        autoMoveEnabled: true,
        pendingReplyFen: fenAfterUserMove,
        currentFen: fenAfterUserMove,
        predictionsFen: previousFen,
        isGameOver: false,
        maiaStatus: 'ready',
        movesCount: 5,
      }),
    ).toBe(false);

    expect(
      shouldTriggerMaiaAutoReply({
        autoMoveEnabled: false,
        pendingReplyFen: fenAfterUserMove,
        currentFen: fenAfterUserMove,
        predictionsFen: fenAfterUserMove,
        isGameOver: false,
        maiaStatus: 'ready',
        movesCount: 5,
      }),
    ).toBe(false);

    expect(
      shouldTriggerMaiaAutoReply({
        autoMoveEnabled: true,
        pendingReplyFen: null,
        currentFen: fenAfterUserMove,
        predictionsFen: fenAfterUserMove,
        isGameOver: false,
        maiaStatus: 'ready',
        movesCount: 5,
      }),
    ).toBe(false);

    expect(
      shouldTriggerMaiaAutoReply({
        autoMoveEnabled: true,
        pendingReplyFen: fenAfterUserMove,
        currentFen: fenAfterUserMove,
        predictionsFen: fenAfterUserMove,
        isGameOver: true,
        maiaStatus: 'ready',
        movesCount: 5,
      }),
    ).toBe(false);
  });

  it('selects the highest-probability Maia move for auto-reply', () => {
    const moves: MaiaMovePrediction[] = [
      { uci: 'e7e5', san: 'e5', from: 'e7', to: 'e5', probability: 0.44 },
      { uci: 'c7c5', san: 'c5', from: 'c7', to: 'c5', probability: 0.31 },
    ];
    expect(pickMaiaAutoReplyMove(moves)?.uci).toBe('e7e5');
    expect(pickMaiaAutoReplyMove([])).toBeNull();
  });
});
