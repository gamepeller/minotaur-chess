import {
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useRef,
  useState,
} from 'react';
import { MinotaurBoardSurface } from '../components/MinotaurBoardSurface';
import {
  DisagreementEvalBarView,
  OnePlyEvalBarView,
  UciEvalBarView,
} from '../panels/EvalBarWidgets';
import { useWorkbenchStore } from '../state/WorkbenchStoreProvider';
import { ColorComplexGaugeWidget } from '../widgets/ColorComplexGaugeWidget';
import { MacroRtsBarWidget } from '../widgets/MacroRtsBarWidget';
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
 * Layer 0 — Sovereign Global Board Stage with 4 optional board-locked rails (`top`, `bottom`,
 * `left`, `right`) aligned tightly to the user's exact `boardStage.sizePx × sizePx` board.
 * - Never auto-grows or auto-shrinks when panels open, close, move, or resize.
 * - Toggling any of the 4 board-frame rails preserves the board's exact pixel size.
 */
export function SovereignBoardLayer() {
  const boardStage = useWorkbenchStore((s) => s.boardStage);
  const spacerRect = useWorkbenchStore((s) => (s.boardStage.pinToCenter ? null : s.spacerRect));
  const showEngineHints = useWorkbenchStore((s) => s.showEngineHints);
  const moveError = useWorkbenchStore((s) => s.moveError);
  const setBoardSizePx = useWorkbenchStore((s) => s.setBoardSizePx);
  const clearMoveError = useWorkbenchStore((s) => s.clearMoveError);

  const [isResizing, setIsResizing] = useState(false);
  const [dragSizePx, setDragSizePx] = useState<number | null>(null);
  const resizeDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startSize: number;
  } | null>(null);

  const sizePx = dragSizePx ?? boardStage.sizePx;
  const evalBarMode = boardStage.evalBarMode;
  const showDisagreementStrip =
    evalBarMode === 'disagreement' ||
    (evalBarMode === 'both' && (boardStage.showUciBar || boardStage.showOnePlyBar));
  const showSplitUciStrip =
    (evalBarMode === 'split' || evalBarMode === 'both') && boardStage.showUciBar && showEngineHints;
  const showSplitOnePlyStrip =
    (evalBarMode === 'split' || evalBarMode === 'both') && boardStage.showOnePlyBar;

  const hasLeftRail = showDisagreementStrip || showSplitUciStrip;
  const hasRightRail = showSplitOnePlyStrip;
  const hasTopRail = boardStage.showMacroBar;
  const hasBottomRail = boardStage.showColorComplexStrip;

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startSize: sizePx,
    };
    setDragSizePx(sizePx);
    setIsResizing(true);
  };

  const handleResizePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    // Live preview during pointer drag; commit to Zustand + localStorage once on pointerup.
    const delta = (e.clientX - drag.startX + (e.clientY - drag.startY)) * 0.85;
    setDragSizePx(clampSovereignBoardPx(drag.startSize + delta));
  };

  const handleResizePointerEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const delta = (e.clientX - drag.startX + (e.clientY - drag.startY)) * 0.85;
    resizeDragRef.current = null;
    setDragSizePx(null);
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
        {/* 4-Rail Board Frame Grid: Top/Bottom matched to exact board width, Left/Right to exact board height */}
        <div
          className="grid items-stretch justify-items-stretch"
          style={{
            gridTemplateColumns: `auto ${sizePx}px auto`,
            gridTemplateRows: `auto ${sizePx}px auto`,
          }}
        >
          {/* Top Board-Frame Rail (Macro RTS Bar) */}
          {hasTopRail && (
            <div
              data-board-rail="top"
              className="col-start-2 row-start-1 mb-1.5 min-w-0"
              style={{ width: sizePx }}
            >
              <MacroRtsBarWidget variant="board-rail" orientation="horizontal" />
            </div>
          )}

          {/* Left Board-Frame Rail (Disagreement and/or Split UCI Eval Bar) */}
          {hasLeftRail && (
            <div
              data-board-rail="left"
              className="col-start-1 row-start-2 mr-2 flex items-stretch gap-1.5"
              style={{ height: sizePx }}
            >
              {showDisagreementStrip && <DisagreementEvalBarView widthClassName="w-10" />}
              {showSplitUciStrip && (
                <UciEvalBarView widthClassName={evalBarMode === 'both' ? 'w-7' : 'w-8'} />
              )}
            </div>
          )}

          {/* Center Sovereign Chessboard (exact user-set sizePx × sizePx) */}
          <div
            className="relative col-start-2 row-start-2 shrink-0"
            style={{ width: sizePx, height: sizePx }}
          >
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

          {/* Right Board-Frame Rail (Split 1-Ply Eval Bar) */}
          {hasRightRail && (
            <div
              data-board-rail="right"
              className="col-start-3 row-start-2 ml-2 flex items-stretch gap-1.5"
              style={{ height: sizePx }}
            >
              <OnePlyEvalBarView widthClassName={evalBarMode === 'both' ? 'w-8' : 'w-9'} />
            </div>
          )}

          {/* Bottom Board-Frame Rail (Optional Color Complex Strip) */}
          {hasBottomRail && (
            <div
              data-board-rail="bottom"
              className="col-start-2 row-start-3 mt-1.5 min-w-0"
              style={{ width: sizePx }}
            >
              <ColorComplexGaugeWidget variant="board-rail" orientation="horizontal" />
            </div>
          )}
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
