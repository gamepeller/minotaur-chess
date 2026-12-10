import { useMemo, useRef, type ReactNode } from 'react';
import {
  Chessboard,
  type ChessboardOptions,
  type PieceDropHandlerArgs,
  type PieceHandlerArgs,
  type SquareHandlerArgs,
} from 'react-chessboard';
import {
  DEFAULT_BOARD_COLORS,
  getContrastingNotationColor,
  type BoardColors,
} from './boardColors';
import { HudOverlay, type HudOverlayLine } from './HudOverlay';
import { reconcileSquareHover } from './squareHoverTracker';

export interface ChessBoardViewProps {
  position: string;
  boardOrientation?: 'white' | 'black';
  boardColors?: BoardColors;
  showAnimations?: boolean;
  hudLines?: HudOverlayLine[];
  renderSquareUnderlay?: (square: string) => ReactNode;
  renderSquareOverlay?: (square: string) => ReactNode;
  onMoveDrop: (sourceSquare: string, targetSquare: string) => boolean;
  onDragStart?: (square: string, pieceType: string) => void;
  onDragCancel?: () => void;
  onSquareHover?: (square: string | null) => void;
}

/**
 * Isolated board adapter around react-chessboard v5.
 * Keeps drag callbacks behind refs to avoid stale closures if the position
 * updates while a drag is active, and mounts our sibling <HudOverlay /> SVG.
 */
export function ChessBoardView({
  position,
  boardOrientation = 'white',
  boardColors = DEFAULT_BOARD_COLORS,
  showAnimations = true,
  hudLines = [],
  renderSquareUnderlay,
  renderSquareOverlay,
  onMoveDrop,
  onDragStart,
  onDragCancel,
  onSquareHover,
}: ChessBoardViewProps) {
  const activeHoveredSquareRef = useRef<string | null>(null);
  const callbacksRef = useRef({
    onMoveDrop,
    onDragStart,
    onDragCancel,
    onSquareHover,
    renderSquareUnderlay,
    renderSquareOverlay,
  });
  callbacksRef.current = {
    onMoveDrop,
    onDragStart,
    onDragCancel,
    onSquareHover,
    renderSquareUnderlay,
    renderSquareOverlay,
  };

  const { lightSquare, darkSquare } = boardColors;

  const options = useMemo<ChessboardOptions>(
    () => ({
      id: 'main-game-board',
      position,
      boardOrientation,
      showAnimations,
      allowDragging: true,
      allowDrawingArrows: true,
      lightSquareStyle: { backgroundColor: lightSquare },
      darkSquareStyle: { backgroundColor: darkSquare },
      lightSquareNotationStyle: {
        color: getContrastingNotationColor(lightSquare, darkSquare),
      },
      darkSquareNotationStyle: {
        color: getContrastingNotationColor(darkSquare, lightSquare),
      },
      onPieceDrag: ({ piece, square }: PieceHandlerArgs) => {
        if (square) {
          activeHoveredSquareRef.current = reconcileSquareHover(
            activeHoveredSquareRef.current,
            { type: 'enter', square },
          );
          callbacksRef.current.onSquareHover?.(activeHoveredSquareRef.current);
          callbacksRef.current.onDragStart?.(square, piece.pieceType);
        }
      },
      onPieceDragCancel: () => {
        callbacksRef.current.onDragCancel?.();
      },
      onPieceDrop: ({ sourceSquare, targetSquare }: PieceDropHandlerArgs) => {
        callbacksRef.current.onDragCancel?.();
        if (!targetSquare || targetSquare === sourceSquare) {
          return false;
        }
        return callbacksRef.current.onMoveDrop(sourceSquare, targetSquare);
      },
      onMouseOverSquare: ({ square }: SquareHandlerArgs) => {
        const nextSquare = reconcileSquareHover(activeHoveredSquareRef.current, {
          type: 'enter',
          square,
        });
        activeHoveredSquareRef.current = nextSquare;
        callbacksRef.current.onSquareHover?.(nextSquare);
      },
      onMouseOutSquare: ({ square }: SquareHandlerArgs) => {
        const prevSquare = activeHoveredSquareRef.current;
        const nextSquare = reconcileSquareHover(prevSquare, {
          type: 'leave',
          square,
        });
        if (nextSquare !== prevSquare) {
          activeHoveredSquareRef.current = nextSquare;
          callbacksRef.current.onSquareHover?.(nextSquare);
        }
      },
      squareRenderer: ({ square, children }) => (
        <div className="relative h-full w-full">
          {callbacksRef.current.renderSquareUnderlay?.(square)}
          <div className="relative z-[1] h-full w-full">{children}</div>
          {callbacksRef.current.renderSquareOverlay?.(square)}
        </div>
      ),
    }),
    [position, boardOrientation, showAnimations, lightSquare, darkSquare],
  );

  return (
    <div className="relative aspect-square h-full w-full select-none">
      <Chessboard options={options} />
      <HudOverlay boardOrientation={boardOrientation} lines={hudLines} />
    </div>
  );
}
