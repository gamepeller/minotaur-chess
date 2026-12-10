export type SquareHoverEvent =
  | { type: 'enter'; square: string }
  | { type: 'leave'; square: string };

/**
 * Reconciles square enter/leave transitions regardless of callback firing order.
 *
 * During a drag, react-chessboard v5 emits onMouseOverSquare and onMouseOutSquare
 * from per-square useEffects in DOM order (top-left to bottom-right). Dragging up
 * or left fires enter(nextSquare) BEFORE leave(prevSquare); ignoring leave events
 * that do not match the active hovered square prevents stale clears from wiping
 * out the destination square.
 */
export function reconcileSquareHover(
  currentSquare: string | null,
  event: SquareHoverEvent,
): string | null {
  if (event.type === 'enter') {
    return event.square;
  }
  return currentSquare === event.square ? null : currentSquare;
}
