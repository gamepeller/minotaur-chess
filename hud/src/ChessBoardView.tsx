import { memo, useId, useMemo, useRef, type ReactNode } from 'react';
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
import type { SdfWashTexture } from './sdfWash';
import { SdfWashCanvas } from './SdfWashCanvas';
import { reconcileSquareHover } from './squareHoverTracker';

export interface ChessBoardViewProps {
  /** Unique board identifier for react-chessboard's DnD context (auto-generated if omitted). */
  boardId?: string;
  position: string;
  boardOrientation?: 'white' | 'black';
  boardColors?: BoardColors;
  showAnimations?: boolean;
  /** Optional board-wide RGBA SDF wash texture painted once underneath pieces via `<canvas>`. */
  sdfWashTexture?: SdfWashTexture | null;
  hudLines?: HudOverlayLine[];
  renderSquareUnderlay?: (square: string) => ReactNode;
  renderSquareOverlay?: (square: string) => ReactNode;
  onMoveDrop: (sourceSquare: string, targetSquare: string) => boolean;
  onDragStart?: (square: string, pieceType: string) => void;
  onDragCancel?: () => void;
  onSquareHover?: (square: string | null) => void;
}

interface VisualSquareEntry {
  readonly sq: string;
  readonly isLight: boolean;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

const WHITE_VISUAL_SQUARES: readonly VisualSquareEntry[] = (() => {
  const out: VisualSquareEntry[] = [];
  for (let rank = 7; rank >= 0; rank -= 1) {
    for (let file = 0; file < 8; file += 1) {
      out.push({ sq: `${FILES[file]}${rank + 1}`, isLight: (file + rank) % 2 === 1 });
    }
  }
  return out;
})();

const BLACK_VISUAL_SQUARES: readonly VisualSquareEntry[] = (() => {
  const out: VisualSquareEntry[] = [];
  for (let rank = 0; rank < 8; rank += 1) {
    for (let file = 7; file >= 0; file -= 1) {
      out.push({ sq: `${FILES[file]}${rank + 1}`, isLight: (file + rank) % 2 === 1 });
    }
  }
  return out;
})();

const MemoizedChessboard = memo(Chessboard);

const BoardBackgroundGrid = memo(function BoardBackgroundGrid({
  squares,
  lightSquare,
  darkSquare,
}: {
  squares: readonly VisualSquareEntry[];
  lightSquare: string;
  darkSquare: string;
}) {
  return (
    <div className="pointer-events-none absolute inset-0 grid grid-cols-8 grid-rows-8">
      {squares.map(({ sq, isLight }) => (
        <div key={sq} style={{ backgroundColor: isLight ? lightSquare : darkSquare }} />
      ))}
    </div>
  );
});

/**
 * Isolated board adapter around react-chessboard v5.
 * Decouples dynamic HUD underlays, SDF canvas wash, square overlays, and SVG sightlines
 * from `<Chessboard>` so hover/drag-preview/HUD updates trigger zero re-renders of the
 * 64-square DnD board or its 32 SVG pieces.
 */
export function ChessBoardView({
  boardId,
  position,
  boardOrientation = 'white',
  boardColors = DEFAULT_BOARD_COLORS,
  showAnimations = true,
  sdfWashTexture = null,
  hudLines = [],
  renderSquareUnderlay,
  renderSquareOverlay,
  onMoveDrop,
  onDragStart,
  onDragCancel,
  onSquareHover,
}: ChessBoardViewProps) {
  const autoBoardId = useId();
  const resolvedBoardId = boardId ?? `chess-board-${autoBoardId}`;
  const activeHoveredSquareRef = useRef<string | null>(null);
  const callbacksRef = useRef({
    onMoveDrop,
    onDragStart,
    onDragCancel,
    onSquareHover,
  });
  callbacksRef.current = {
    onMoveDrop,
    onDragStart,
    onDragCancel,
    onSquareHover,
  };

  const { lightSquare, darkSquare } = boardColors;
  const visualSquares = boardOrientation === 'white' ? WHITE_VISUAL_SQUARES : BLACK_VISUAL_SQUARES;

  const options = useMemo<ChessboardOptions>(
    () => ({
      id: resolvedBoardId,
      position,
      boardOrientation,
      showAnimations,
      allowDragging: true,
      // Disable react-chessboard's preventDragOffBoard modifier, which otherwise runs
      // 3× getBoundingClientRect() + 2× querySelector() on every pointermove pixel.
      // Off-board drops still cleanly cancel and return false in onPieceDrop below.
      allowDragOffBoard: true,
      allowDrawingArrows: true,
      lightSquareStyle: { backgroundColor: 'transparent' },
      darkSquareStyle: { backgroundColor: 'transparent' },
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
    }),
    [resolvedBoardId, position, boardOrientation, showAnimations, lightSquare, darkSquare],
  );

  return (
    <div className="relative aspect-square h-full w-full select-none">
      {/* Layer 1 (z-0): Static checkerboard + direct-canvas SDF wash + per-square underlays */}
      <div className="pointer-events-none absolute inset-0 z-0" aria-hidden="true">
        <BoardBackgroundGrid
          squares={visualSquares}
          lightSquare={lightSquare}
          darkSquare={darkSquare}
        />
        <SdfWashCanvas texture={sdfWashTexture} />
        {renderSquareUnderlay && (
          <div className="pointer-events-none absolute inset-0 grid grid-cols-8 grid-rows-8">
            {visualSquares.map(({ sq }) => (
              <div key={sq} className="relative h-full w-full min-h-0 min-w-0">
                {renderSquareUnderlay(sq)}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Layer 2 (z-index: auto): Memoized react-chessboard pieces, notation, arrows & DragOverlay */}
      <MemoizedChessboard options={options} />

      {/* Layer 3 (z-[5] & z-15): Per-square HUD overlays (badges/dots/SEE) + SVG sightlines */}
      {renderSquareOverlay && (
        <div
          className="pointer-events-none absolute inset-0 z-[5] grid grid-cols-8 grid-rows-8"
          aria-hidden="true"
        >
          {visualSquares.map(({ sq }) => (
            <div key={sq} className="relative h-full w-full min-h-0 min-w-0">
              {renderSquareOverlay(sq)}
            </div>
          ))}
        </div>
      )}
      <HudOverlay boardOrientation={boardOrientation} lines={hudLines} />
    </div>
  );
}
