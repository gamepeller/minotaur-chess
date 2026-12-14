import { describe, expect, it } from 'vitest';
import type { MaiaMovePrediction } from '../engines/engineTypes';
import { pickMaiaAutoReplyMove, shouldTriggerMaiaAutoReply } from './boardLayout';

describe('boardLayout Maia auto-reply guards', () => {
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
