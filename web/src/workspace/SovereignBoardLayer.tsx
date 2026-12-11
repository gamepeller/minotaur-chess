import {
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { MinotaurBoardSurface } from '../components/MinotaurBoardSurface';
import { OnePlyEvalBarView, UciEvalBarView } from '../panels/EvalBarWidgets';
import { useWorkbenchStore } from '../state/WorkbenchStoreProvider';
import {
  clampSovereignBoardPx,
  DEFAULT_SOVEREIGN_BOARD_PX,
  MAX_SOVEREIGN_BOARD_PX,
  MIN_SOVEREIGN_BOARD_PX,
  SOVEREIGN_BOARD_STEP_PX,
} from '../workspace/layoutModel';

function ResizeCornerIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      className="h-3 w-3"
      aria-hidden="true"
    >
      <path d="M12.5 5.5 5.5 12.5" />
      <path d="M12.5 9.5 9.5 12.5" />
    </svg>
  );
}

/**
 * Layer 0 — Sovereign Global Board Stage.
 * Lives permanently beneath FlexLayout at the user's exact `boardStage.sizePx`.
 * Never automatically grows or shrinks when panels open, close, move, or resize.
 * - `pinToCenter: true` (default): pinned dead-center in the workspace stage.
 * - `pinToCenter: false`: glides to the center of the open `board-spacer` rect at fixed size.
 */
export function SovereignBoardLayer() {
  const boardStage = useWorkbenchStore((s) => s.boardStage);
  const spacerRect = useWorkbenchStore((s) =>
    s.boardStage.pinToCenter ? null : s.spacerRect,
  );
  const showEngineHints = useWorkbenchStore((s) => s.showEngineHints);
  const moveError = useWorkbenchStore((s) => s.moveError);
  const setBoardSizePx = useWorkbenchStore((s) => s.setBoardSizePx);
  const clearMoveError = useWorkbenchStore((s) => s.clearMoveError);

  const [isResizing, setIsResizing] = useState(false);
  const resizeDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startSize: number;
  } | null>(null);

  const sizePx = boardStage.sizePx;
  const showUciStrip = boardStage.showUciBar && showEngineHints;
  const showOnePlyStrip = boardStage.showOnePlyBar;

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startSize: sizePx,
    };
    setIsResizing(true);
  };

  const handleResizePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    // Because the board is centered, dragging the bottom-right corner outward moves both sides symmetrically.
    const delta = ((e.clientX - drag.startX) + (e.clientY - drag.startY)) * 0.85;
    setBoardSizePx(clampSovereignBoardPx(drag.startSize + delta));
  };

  const handleResizePointerEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const delta = ((e.clientX - drag.startX) + (e.clientY - drag.startY)) * 0.85;
    resizeDragRef.current = null;
    setIsResizing(false);
    setBoardSizePx(clampSovereignBoardPx(drag.startSize + delta));
  };

  const handleResizeKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      setBoardSizePx(sizePx + SOVEREIGN_BOARD_STEP_PX);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      setBoardSizePx(sizePx - SOVEREIGN_BOARD_STEP_PX);
    } else if (e.key === 'Home') {
      e.preventDefault();
      setBoardSizePx(MIN_SOVEREIGN_BOARD_PX);
    } else if (e.key === 'End') {
      e.preventDefault();
      setBoardSizePx(MAX_SOVEREIGN_BOARD_PX);
    }
  };

  const anchorStyle =
    !boardStage.pinToCenter && spacerRect && spacerRect.width > 0 && spacerRect.height > 0
      ? {
          left: `${Math.round(spacerRect.left + spacerRect.width / 2)}px`,
          top: `${Math.round(spacerRect.top + spacerRect.height / 2)}px`,
        }
      : {
          left: '50%',
          top: '50%',
        };

  return (
    <div
      data-testid="sovereign-board-layer"
      className="absolute inset-0 z-0 overflow-hidden bg-[#111114]"
    >
      <div
        className="absolute -translate-x-1/2 -translate-y-1/2 transition-[left,top] duration-150 ease-out motion-reduce:transition-none"
        style={anchorStyle}
      >
        <div className="flex items-stretch justify-center gap-2" style={{ height: sizePx }}>
          {showUciStrip && <UciEvalBarView widthClassName="w-8" />}

          <div className="relative shrink-0" style={{ width: sizePx, height: sizePx }}>
            <MinotaurBoardSurface boardId="sovereign-main-board" />

            {/* Sovereign Board Resize Handle (explicit user-driven size only) */}
            <button
              type="button"
              role="slider"
              aria-label="Resize sovereign chessboard"
              aria-valuemin={MIN_SOVEREIGN_BOARD_PX}
              aria-valuemax={MAX_SOVEREIGN_BOARD_PX}
              aria-valuenow={sizePx}
              aria-valuetext={`${sizePx} pixels`}
              title="Drag to resize board (double-click to reset to default)"
              onPointerDown={handleResizePointerDown}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerEnd}
              onPointerCancel={handleResizePointerEnd}
              onDoubleClick={() => setBoardSizePx(DEFAULT_SOVEREIGN_BOARD_PX)}
              onKeyDown={handleResizeKeyDown}
              className={`absolute -bottom-2 -right-2 z-20 flex h-5 w-5 touch-none cursor-nwse-resize items-center justify-center rounded-xs border transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
                isResizing
                  ? 'border-sky-400 bg-sky-950 text-sky-200'
                  : 'border-neutral-700/90 bg-neutral-900/95 text-neutral-400 hover:border-neutral-500 hover:text-neutral-100'
              }`}
            >
              <ResizeCornerIcon />
            </button>

            {isResizing && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 right-3 z-20 rounded border border-neutral-700/90 bg-neutral-950/90 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-neutral-100 shadow-lg"
              >
                {sizePx}px
              </div>
            )}
          </div>

          {showOnePlyStrip && <OnePlyEvalBarView widthClassName="w-9" />}
        </div>

        {moveError && (
          <div
            role="alert"
            className="mt-2 flex items-center justify-between gap-2 rounded border border-rose-500/40 bg-rose-950/90 px-2.5 py-1 text-[11px] text-rose-200 shadow-lg"
          >
            <span className="truncate">{moveError}</span>
            <button
              type="button"
              onClick={clearMoveError}
              className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium text-rose-300 hover:bg-rose-900/60"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
