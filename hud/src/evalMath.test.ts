import { describe, expect, it } from 'vitest';
import {
  EMPTY_EVAL_SNAPSHOT,
  evalToWhitePercent,
  formatEvalScore,
  formatPawnsFromCp,
  formatSignedCp,
} from './evalMath';

describe('evalMath helpers', () => {
  it('maps centipawns, mates, and terminal states to White bar percentages', () => {
    expect(evalToWhitePercent(EMPTY_EVAL_SNAPSHOT)).toBe(50);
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

  it('formats evaluation scores and centipawn helpers concisely', () => {
    expect(formatEvalScore(EMPTY_EVAL_SNAPSHOT)).toBe('—');
    expect(formatEvalScore({ scoreCp: 145, scoreMate: null, terminalOutcome: null })).toBe('+1.5');
    expect(formatEvalScore({ scoreCp: -82, scoreMate: null, terminalOutcome: null })).toBe('-0.8');
    expect(formatEvalScore({ scoreCp: 2, scoreMate: null, terminalOutcome: null })).toBe('0.0');
    expect(formatEvalScore({ scoreCp: null, scoreMate: 3, terminalOutcome: null })).toBe('M3');
    expect(formatEvalScore({ scoreCp: null, scoreMate: -2, terminalOutcome: null })).toBe('-M2');
    expect(
      formatEvalScore({ scoreCp: null, scoreMate: null, terminalOutcome: 'white-mate' }),
    ).toBe('#');
    expect(formatEvalScore({ scoreCp: null, scoreMate: null, terminalOutcome: 'draw' })).toBe('½');

    expect(formatSignedCp(45)).toBe('+45');
    expect(formatSignedCp(0)).toBe('0');
    expect(formatSignedCp(-120)).toBe('-120');

    expect(formatPawnsFromCp(145)).toBe('+1.45');
    expect(formatPawnsFromCp(0)).toBe('0.00');
    expect(formatPawnsFromCp(-82)).toBe('-0.82');
  });
});
