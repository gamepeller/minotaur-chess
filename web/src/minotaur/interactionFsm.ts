import type { MaiaMovePrediction } from '../engines/engineTypes';

export interface ActivePeekState {
  readonly groupId: string;
  readonly label: string;
  readonly techniqueIds: readonly string[];
}

export type InteractionMode =
  | { readonly kind: 'idle' }
  | { readonly kind: 'hovering'; readonly square: string }
  | { readonly kind: 'selected'; readonly square: string; readonly hoveredSquare: string | null }
  | { readonly kind: 'dragging'; readonly from: string; readonly hoveredSquare: string | null }
  | { readonly kind: 'promoting'; readonly from: string; readonly to: string }
  | { readonly kind: 'soloPreview'; readonly targetId: string }
  | {
      readonly kind: 'peeking';
      readonly peek: ActivePeekState;
      readonly returnTo: 'idle' | 'hovering' | 'selected';
      readonly hoveredSquare: string | null;
      readonly selectedSquare: string | null;
    };

export interface InteractionState {
  readonly mode: InteractionMode;
  /** Sticky last hovered square so unpinned Square Receipt panels stay calm on mouse-leave. */
  readonly lastHoveredSquare: string | null;
  readonly hoveredMaiaMove: MaiaMovePrediction | null;
}

export type InteractionEvent =
  | { readonly type: 'SQUARE_HOVER'; readonly square: string | null }
  | { readonly type: 'SQUARE_SELECT'; readonly square: string | null }
  | { readonly type: 'DRAG_START'; readonly from: string }
  | { readonly type: 'DRAG_END' }
  | { readonly type: 'PROMOTION_OPEN'; readonly from: string; readonly to: string }
  | { readonly type: 'PROMOTION_CLOSE' }
  | { readonly type: 'SOLO_START'; readonly targetId: string }
  | { readonly type: 'SOLO_END' }
  | { readonly type: 'PEEK_START'; readonly peek: ActivePeekState }
  | { readonly type: 'PEEK_END'; readonly groupId?: string }
  | { readonly type: 'MAIA_HOVER'; readonly move: MaiaMovePrediction | null }
  | { readonly type: 'POSITION_CHANGED'; readonly clearLastHovered?: boolean };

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
        const hover = getActiveHoveredSquare(state);
        return {
          ...state,
          mode: hover ? { kind: 'hovering', square: hover } : { kind: 'idle' },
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
              returnTo: state.mode.selectedSquare ? 'selected' : event.square ? 'hovering' : 'idle',
            },
          };

        case 'selected':
          return {
            ...state,
            lastHoveredSquare: nextLast,
            mode: { ...state.mode, hoveredSquare: event.square },
          };

        case 'soloPreview':
          // Moving onto the board cancels Shader Lab / Visual Key solo preview so inspection responds immediately.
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
        default:
          return state;
      }
    }

    case 'SOLO_START':
      if (state.mode.kind === 'dragging' || state.mode.kind === 'promoting') {
        return state;
      }
      return {
        ...state,
        mode: { kind: 'soloPreview', targetId: event.targetId },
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
      const currentSelect = getActiveSelectedSquare(state);
      return {
        ...state,
        mode: {
          kind: 'peeking',
          peek: event.peek,
          returnTo: currentSelect ? 'selected' : currentHover ? 'hovering' : 'idle',
          hoveredSquare: currentHover,
          selectedSquare: currentSelect,
        },
      };
    }

    case 'PEEK_END': {
      if (state.mode.kind !== 'peeking') return state;
      if (event.groupId && state.mode.peek.groupId !== event.groupId) {
        return state;
      }
      const { returnTo, hoveredSquare, selectedSquare } = state.mode;
      if (returnTo === 'selected' && selectedSquare) {
        return {
          ...state,
          mode: { kind: 'selected', square: selectedSquare, hoveredSquare },
        };
      }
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
    case 'dragging':
    case 'peeking':
      return state.mode.hoveredSquare;
    case 'idle':
    case 'promoting':
    case 'soloPreview':
      return null;
  }
}

export function getActiveSelectedSquare(state: InteractionState): string | null {
  if (state.mode.kind === 'selected') return state.mode.square;
  if (state.mode.kind === 'peeking') return state.mode.selectedSquare;
  return null;
}

export function getActiveDragFrom(state: InteractionState): string | null {
  return state.mode.kind === 'dragging' ? state.mode.from : null;
}

export function getActiveSoloTarget(state: InteractionState): string | null {
  return state.mode.kind === 'soloPreview' ? state.mode.targetId : null;
}

export function getActivePeek(state: InteractionState): ActivePeekState | null {
  return state.mode.kind === 'peeking' ? state.mode.peek : null;
}

export function getActivePromotion(
  state: InteractionState,
): { readonly from: string; readonly to: string } | null {
  return state.mode.kind === 'promoting' ? { from: state.mode.from, to: state.mode.to } : null;
}
