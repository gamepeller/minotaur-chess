import { describe, expect, it } from 'vitest';
import {
  getActiveDragFrom,
  getActiveHoveredSquare,
  getActiveSoloFilter,
  INITIAL_INTERACTION_STATE,
  reduceInteraction,
} from './interactionFsm';

describe('minotaur interactionFsm', () => {
  it('tracks hover transitions and retains sticky lastHoveredSquare on mouse leave', () => {
    let s = INITIAL_INTERACTION_STATE;
    s = reduceInteraction(s, { type: 'SQUARE_HOVER', square: 'e4' });
    expect(s.mode).toEqual({ kind: 'hovering', square: 'e4' });
    expect(getActiveHoveredSquare(s)).toBe('e4');
    expect(s.lastHoveredSquare).toBe('e4');

    s = reduceInteraction(s, { type: 'SQUARE_HOVER', square: null });
    expect(s.mode).toEqual({ kind: 'idle' });
    expect(getActiveHoveredSquare(s)).toBeNull();
    expect(s.lastHoveredSquare).toBe('e4');
  });

  it('enforces drag > soloPreview precedence and cleanly restores hover after drag ends', () => {
    let s = INITIAL_INTERACTION_STATE;
    s = reduceInteraction(s, {
      type: 'SOLO_START',
      filter: { kind: 'outline', group: 'urgent' },
    });
    expect(getActiveSoloFilter(s)).toEqual({ kind: 'outline', group: 'urgent' });

    // Starting a drag cancels solo preview and locks dragging state
    s = reduceInteraction(s, { type: 'DRAG_START', from: 'g1' });
    expect(getActiveDragFrom(s)).toBe('g1');
    expect(getActiveSoloFilter(s)).toBeNull();

    // Stray solo preview cannot interrupt an active drag
    s = reduceInteraction(s, {
      type: 'SOLO_START',
      filter: { kind: 'layer', layer: 'wash' },
    });
    expect(s.mode.kind).toBe('dragging');

    s = reduceInteraction(s, { type: 'SQUARE_HOVER', square: 'f3' });
    expect(getActiveHoveredSquare(s)).toBe('f3');

    s = reduceInteraction(s, { type: 'DRAG_END' });
    expect(s.mode).toEqual({ kind: 'hovering', square: 'f3' });
  });

  it('cancels Visual Key soloPreview immediately when cursor enters a board square', () => {
    let s = INITIAL_INTERACTION_STATE;
    s = reduceInteraction(s, {
      type: 'SOLO_START',
      filter: { kind: 'glow', group: 'hole' },
    });
    s = reduceInteraction(s, { type: 'SQUARE_HOVER', square: 'd5' });
    expect(s.mode).toEqual({ kind: 'hovering', square: 'd5' });
    expect(getActiveSoloFilter(s)).toBeNull();
  });

  it('supports hold-to-peek and restores prior hover on release', () => {
    let s = INITIAL_INTERACTION_STATE;
    s = reduceInteraction(s, { type: 'SQUARE_HOVER', square: 'c6' });
    s = reduceInteraction(s, {
      type: 'PEEK_START',
      filter: { kind: 'layer', layer: 'wash' },
    });
    expect(getActiveSoloFilter(s)).toEqual({ kind: 'layer', layer: 'wash' });
    expect(getActiveHoveredSquare(s)).toBe('c6');

    s = reduceInteraction(s, { type: 'PEEK_END' });
    expect(s.mode).toEqual({ kind: 'hovering', square: 'c6' });
    expect(getActiveSoloFilter(s)).toBeNull();
  });

  it('locks board hover/drag while promotion picker is open and resets cleanly on position change', () => {
    let s = INITIAL_INTERACTION_STATE;
    s = reduceInteraction(s, { type: 'PROMOTION_OPEN', from: 'e7', to: 'e8' });
    s = reduceInteraction(s, { type: 'DRAG_START', from: 'a2' });
    expect(s.mode).toEqual({ kind: 'promoting', from: 'e7', to: 'e8' });

    s = reduceInteraction(s, { type: 'POSITION_CHANGED', clearLastHovered: true });
    expect(s.mode).toEqual({ kind: 'idle' });
    expect(s.lastHoveredSquare).toBeNull();
    expect(s.hoveredMaiaMove).toBeNull();
  });
});
