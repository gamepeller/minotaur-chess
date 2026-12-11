import type { MaiaMovePrediction } from '../engines/engineTypes';
import type { HudSoloFilter } from './hudAdapter';

export type InteractionMode =
  | { kind: 'idle' }
  | { kind: 'hovering'; square: string }
  | { kind: 'selected'; square: string; hoveredSquare: string | null }
  | { kind: 'dragging'; from: string; hoveredSquare: string | null }
  | { kind: 'promoting'; from: string; to: string }
  | { kind: 'soloPreview'; filter: HudSoloFilter }
  | {
      kind: 'peeking';
      filter: HudSoloFilter;
      returnTo: 'idle' | 'hovering';
      hoveredSquare: string | null;
    };

export interface InteractionState {
  mode: InteractionMode;
  /** Sticky last hovered square so unpinned Square Receipt panels stay calm on mouse-leave. */
  lastHoveredSquare: string | null;
  hoveredMaiaMove: MaiaMovePrediction | null;
}

export type InteractionEvent =
  | { type: 'SQUARE_HOVER'; square: string | null }
  | { type: 'SQUARE_SELECT'; square: string | null }
  | { type: 'DRAG_START'; from: string }
  | { type: 'DRAG_END' }
  | { type: 'PROMOTION_OPEN'; from: string; to: string }
  | { type: 'PROMOTION_CLOSE' }
  | { type: 'SOLO_START'; filter: HudSoloFilter }
  | { type: 'SOLO_END' }
  | { type: 'PEEK_START'; filter: HudSoloFilter }
  | { type: 'PEEK_END' }
  | { type: 'MAIA_HOVER'; move: MaiaMovePrediction | null }
  | { type: 'POSITION_CHANGED'; clearLastHovered?: boolean };

export const INITIAL_INTERACTION_STATE: InteractionState = {
  mode: { kind: 'idle' },
  lastHoveredSquare: null,
  hoveredMaiaMove: null,
};

/**
 * Pure, conflict-free board interaction finite state machine.
 * Precedence: promoting > dragging > peeking > soloPreview > selected > hovering > idle.
 */
export function reduceInteraction(
  state: InteractionState,
  event: InteractionEvent,
): InteractionState {
  switch (event.type) {
    case 'POSITION_CHANGED':
      return {
        mode:
          state.mode.kind === 'soloPreview' || state.mode.kind === 'peeking'
            ? state.mode
            : { kind: 'idle' },
        lastHoveredSquare: event.clearLastHovered ? null : state.lastHoveredSquare,
        hoveredMaiaMove: null,
      };

    case 'MAIA_HOVER':
      return {
        ...state,
        hoveredMaiaMove: event.move,
      };

    case 'PROMOTION_OPEN':
      return {
        ...state,
        mode: { kind: 'promoting', from: event.from, to: event.to },
      };

    case 'PROMOTION_CLOSE':
      if (state.mode.kind !== 'promoting') return state;
      return {
        ...state,
        mode: { kind: 'idle' },
      };

    case 'DRAG_START':
      if (state.mode.kind === 'promoting') return state;
      return {
        ...state,
        lastHoveredSquare: event.from,
        mode: { kind: 'dragging', from: event.from, hoveredSquare: event.from },
      };

    case 'DRAG_END': {
      if (state.mode.kind !== 'dragging') return state;
      const hover = state.mode.hoveredSquare;
      return {
        ...state,
        mode: hover ? { kind: 'hovering', square: hover } : { kind: 'idle' },
      };
    }

    case 'SQUARE_SELECT': {
      if (state.mode.kind === 'promoting' || state.mode.kind === 'dragging') {
        return state;
      }
      if (!event.square) {
        return {
          ...state,
          mode: { kind: 'idle' },
        };
      }
      const hovered = getActiveHoveredSquare(state);
      return {
        ...state,
        lastHoveredSquare: event.square,
        mode: { kind: 'selected', square: event.square, hoveredSquare: hovered },
      };
    }

    case 'SQUARE_HOVER': {
      const nextLast = event.square ?? state.lastHoveredSquare;

      switch (state.mode.kind) {
        case 'promoting':
          return state;

        case 'dragging':
          return {
            ...state,
            lastHoveredSquare: nextLast,
            mode: { ...state.mode, hoveredSquare: event.square },
          };

        case 'peeking':
          return {
            ...state,
            lastHoveredSquare: nextLast,
            mode: {
              ...state.mode,
              hoveredSquare: event.square,
              returnTo: event.square ? 'hovering' : 'idle',
            },
          };

        case 'selected':
          return {
            ...state,
            lastHoveredSquare: nextLast,
            mode: { ...state.mode, hoveredSquare: event.square },
          };

        case 'soloPreview':
          // Moving onto the board cancels Visual Key solo preview so inspection responds immediately.
          if (event.square !== null) {
            return {
              ...state,
              lastHoveredSquare: event.square,
              mode: { kind: 'hovering', square: event.square },
            };
          }
          return state;

        case 'hovering':
        case 'idle':
          return {
            ...state,
            lastHoveredSquare: nextLast,
            mode: event.square ? { kind: 'hovering', square: event.square } : { kind: 'idle' },
          };
      }
      return state;
    }

    case 'SOLO_START':
      if (state.mode.kind === 'dragging' || state.mode.kind === 'promoting') {
        return state;
      }
      return {
        ...state,
        mode: { kind: 'soloPreview', filter: event.filter },
      };

    case 'SOLO_END':
      if (state.mode.kind !== 'soloPreview') return state;
      return {
        ...state,
        mode: { kind: 'idle' },
      };

    case 'PEEK_START': {
      if (state.mode.kind === 'dragging' || state.mode.kind === 'promoting') {
        return state;
      }
      const currentHover = getActiveHoveredSquare(state);
      return {
        ...state,
        mode: {
          kind: 'peeking',
          filter: event.filter,
          returnTo: currentHover ? 'hovering' : 'idle',
          hoveredSquare: currentHover,
        },
      };
    }

    case 'PEEK_END': {
      if (state.mode.kind !== 'peeking') return state;
      const { returnTo, hoveredSquare } = state.mode;
      return {
        ...state,
        mode:
          returnTo === 'hovering' && hoveredSquare
            ? { kind: 'hovering', square: hoveredSquare }
            : { kind: 'idle' },
      };
    }
  }
}

export function getActiveHoveredSquare(state: InteractionState): string | null {
  switch (state.mode.kind) {
    case 'hovering':
      return state.mode.square;
    case 'selected':
      return state.mode.hoveredSquare;
    case 'dragging':
      return state.mode.hoveredSquare;
    case 'peeking':
      return state.mode.hoveredSquare;
    case 'idle':
    case 'promoting':
    case 'soloPreview':
      return null;
  }
}

export function getActiveDragFrom(state: InteractionState): string | null {
  return state.mode.kind === 'dragging' ? state.mode.from : null;
}

export function getActiveSoloFilter(state: InteractionState): HudSoloFilter | null {
  if (state.mode.kind === 'soloPreview' || state.mode.kind === 'peeking') {
    return state.mode.filter;
  }
  return null;
}
