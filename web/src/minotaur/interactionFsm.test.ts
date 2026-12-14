import { describe, expect, it } from 'vitest';
import {
  getActiveDragFrom,
  getActiveHoveredSquare,
  getActivePeek,
  getActivePromotion,
  getActiveSelectedSquare,
  getActiveSoloTarget,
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
      targetId: 'tactics.urgent',
    });
    expect(getActiveSoloTarget(s)).toBe('tactics.urgent');

    // Starting a drag cancels solo preview and locks dragging state
    s = reduceInteraction(s, { type: 'DRAG_START', from: 'g1' });
    expect(getActiveDragFrom(s)).toBe('g1');
    expect(getActiveSoloTarget(s)).toBeNull();

    // Stray solo preview cannot interrupt an active drag
    s = reduceInteraction(s, {
      type: 'SOLO_START',
      targetId: 'territory.control',
    });
    expect(s.mode.kind).toBe('dragging');

    s = reduceInteraction(s, { type: 'SQUARE_HOVER', square: 'f3' });
    expect(getActiveHoveredSquare(s)).toBe('f3');

    s = reduceInteraction(s, { type: 'DRAG_END' });
    expect(s.mode).toEqual({ kind: 'hovering', square: 'f3' });
  });

  it('cancels Shader Lab / Visual Key soloPreview immediately when cursor enters a board square', () => {
    let s = INITIAL_INTERACTION_STATE;
    s = reduceInteraction(s, {
      type: 'SOLO_START',
      targetId: 'structure.terrain',
    });
    s = reduceInteraction(s, { type: 'SQUARE_HOVER', square: 'd5' });
    expect(s.mode).toEqual({ kind: 'hovering', square: 'd5' });
    expect(getActiveSoloTarget(s)).toBeNull();
  });

  it('supports click-to-move selection alongside hover and hold-to-peek restoration', () => {
    let s = INITIAL_INTERACTION_STATE;
    s = reduceInteraction(s, { type: 'SQUARE_SELECT', square: 'e2' });
    expect(getActiveSelectedSquare(s)).toBe('e2');

    s = reduceInteraction(s, { type: 'SQUARE_HOVER', square: 'e4' });
    expect(getActiveSelectedSquare(s)).toBe('e2');
    expect(getActiveHoveredSquare(s)).toBe('e4');

    s = reduceInteraction(s, {
      type: 'PEEK_START',
      peek: {
        groupId: 'peek:complex',
        label: 'Color Complex',
        techniqueIds: ['complex.colorComplex', 'complex.bishops'],
      },
    });
    expect(getActivePeek(s)?.groupId).toBe('peek:complex');
    expect(getActiveHoveredSquare(s)).toBe('e4');

    // Releasing a mismatched peek group does nothing; releasing matching restores selection
    s = reduceInteraction(s, { type: 'PEEK_END', groupId: 'peek:pawns' });
    expect(s.mode.kind).toBe('peeking');

    s = reduceInteraction(s, { type: 'PEEK_END', groupId: 'peek:complex' });
    expect(s.mode).toEqual({ kind: 'selected', square: 'e2', hoveredSquare: 'e4' });
    expect(getActivePeek(s)).toBeNull();
  });

  it('locks board hover/drag while promotion picker is open and resets cleanly on position change', () => {
    let s = INITIAL_INTERACTION_STATE;
    s = reduceInteraction(s, { type: 'PROMOTION_OPEN', from: 'e7', to: 'e8' });
    s = reduceInteraction(s, { type: 'DRAG_START', from: 'a2' });
    expect(getActivePromotion(s)).toEqual({ from: 'e7', to: 'e8' });

    s = reduceInteraction(s, { type: 'POSITION_CHANGED', clearLastHovered: true });
    expect(s.mode).toEqual({ kind: 'idle' });
    expect(s.lastHoveredSquare).toBeNull();
    expect(s.hoveredMaiaMove).toBeNull();
  });
});
