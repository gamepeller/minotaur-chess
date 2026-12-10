import { describe, expect, it } from 'vitest';
import {
  applyUciScoreToSnapshot,
  EMPTY_EVAL_SNAPSHOT,
  evalToWhitePercent,
  formatEvalScore,
  normalizeUciScoreToWhite,
} from './evalMath';

describe('evalMath helpers', () => {
  it('normalizes side-to-move UCI scores to White perspective', () => {
    expect(normalizeUciScoreToWhite('w', 120)).toEqual({ scoreCp: 120, scoreMate: null });
    expect(normalizeUciScoreToWhite('b', 120)).toEqual({ scoreCp: -120, scoreMate: null });
    expect(normalizeUciScoreToWhite('b', undefined, 3)).toEqual({ scoreCp: null, scoreMate: -3 });
    expect(normalizeUciScoreToWhite('w', undefined, -2)).toEqual({ scoreCp: null, scoreMate: -2 });
  });

  it('atomically replaces mate scores with centipawn scores without stale mate bleed-through', () => {
    const afterMate = applyUciScoreToSnapshot(EMPTY_EVAL_SNAPSHOT, 'w', {
      scoreMate: 2,
      depth: 12,
      targetDepth: 18,
      bestMove: 'd1h5',
      isSearching: false,
    });
    expect(afterMate.scoreMate).toBe(2);
    expect(afterMate.scoreCp).toBeNull();

    // Switching to a centipawn position MUST clear scoreMate to null
    const afterCp = applyUciScoreToSnapshot(afterMate, 'b', {
      scoreCp: -140,
      depth: 18,
      targetDepth: 18,
      bestMove: 'g8f6',
      isSearching: false,
    });
    expect(afterCp.scoreMate).toBeNull();
    expect(afterCp.scoreCp).toBe(140);
    expect(afterCp.depth).toBe(18);
    expect(afterCp.targetDepth).toBe(18);
  });

  it('maps centipawns, mates, and terminal states to White bar percentages', () => {
    expect(evalToWhitePercent({ scoreCp: 0, scoreMate: null, terminalOutcome: null })).toBeCloseTo(
      50,
      4,
    );
    expect(
      evalToWhitePercent({ scoreCp: 300, scoreMate: null, terminalOutcome: null }),
    ).toBeGreaterThan(70);
    expect(
      evalToWhitePercent({ scoreCp: -300, scoreMate: null, terminalOutcome: null }),
    ).toBeLessThan(30);
    expect(evalToWhitePercent({ scoreCp: 10000, scoreMate: null, terminalOutcome: null })).toBe(98);
    expect(evalToWhitePercent({ scoreCp: -10000, scoreMate: null, terminalOutcome: null })).toBe(2);
    expect(evalToWhitePercent({ scoreCp: null, scoreMate: 2, terminalOutcome: null })).toBe(100);
    expect(evalToWhitePercent({ scoreCp: null, scoreMate: -1, terminalOutcome: null })).toBe(0);
    expect(evalToWhitePercent({ scoreCp: null, scoreMate: null, terminalOutcome: 'draw' })).toBe(
      50,
    );
  });

  it('formats evaluation scores concisely', () => {
    expect(formatEvalScore({ scoreCp: 145, scoreMate: null, terminalOutcome: null })).toBe('+1.5');
    expect(formatEvalScore({ scoreCp: -82, scoreMate: null, terminalOutcome: null })).toBe('-0.8');
    expect(formatEvalScore({ scoreCp: 2, scoreMate: null, terminalOutcome: null })).toBe('0.0');
    expect(formatEvalScore({ scoreCp: null, scoreMate: 3, terminalOutcome: null })).toBe('M3');
    expect(formatEvalScore({ scoreCp: null, scoreMate: -2, terminalOutcome: null })).toBe('-M2');
    expect(
      formatEvalScore({ scoreCp: null, scoreMate: null, terminalOutcome: 'white-mate' }),
    ).toBe('#');
    expect(formatEvalScore({ scoreCp: null, scoreMate: null, terminalOutcome: 'draw' })).toBe('½');
  });
});
