import { describe, expect, it } from 'vitest';
import { reconcileSquareHover, type SquareHoverEvent } from './squareHoverTracker';

function runSequence(initial: string | null, events: SquareHoverEvent[]): string | null {
  return events.reduce(reconcileSquareHover, initial);
}

describe('reconcileSquareHover', () => {
  it('retains the new square when enter fires before leave (upward or leftward drag)', () => {
    // White orientation: dragging e2 -> e3 fires e3 enter before e2 leave in DOM order
    expect(
      runSequence('e2', [
        { type: 'enter', square: 'e3' },
        { type: 'leave', square: 'e2' },
      ]),
    ).toBe('e3');

    // Dragging left across the same rank: f4 -> e4 fires e4 enter before f4 leave
    expect(
      runSequence('f4', [
        { type: 'enter', square: 'e4' },
        { type: 'leave', square: 'f4' },
      ]),
    ).toBe('e4');
  });

  it('tracks transitions when leave fires before enter (downward or rightward drag)', () => {
    expect(
      runSequence('e4', [
        { type: 'leave', square: 'e4' },
        { type: 'enter', square: 'e3' },
      ]),
    ).toBe('e3');

    expect(
      runSequence('e4', [
        { type: 'leave', square: 'e4' },
        { type: 'enter', square: 'f4' },
      ]),
    ).toBe('f4');
  });

  it('clears the hovered square when leaving the active square off-board', () => {
    expect(runSequence('e4', [{ type: 'leave', square: 'e4' }])).toBeNull();
  });

  it('preserves the latest square across multi-square upward sweeps', () => {
    expect(
      runSequence('e2', [
        { type: 'enter', square: 'e3' },
        { type: 'leave', square: 'e2' },
        { type: 'enter', square: 'e4' },
        { type: 'leave', square: 'e3' },
        { type: 'enter', square: 'e5' },
        { type: 'leave', square: 'e4' },
      ]),
    ).toBe('e5');
  });
});
