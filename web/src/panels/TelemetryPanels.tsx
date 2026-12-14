import { CopyPlus, Pin, PinOff, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PanelShell } from '../components/WorkbenchPrimitives';
import { getActiveDragFrom, getActiveHoveredSquare } from '../minotaur/interactionFsm';
import { useWorkbenchStore } from '../state/WorkbenchStoreProvider';
import { useWorkspaceActions } from '../workspace/WorkspaceActionsContext';
import {
  DragPreviewView,
  EmptySquareView,
  PieceReceiptView,
  PositionSummaryView,
} from './TelemetryCards';

export function PositionSummaryPanel() {
  const boardModel = useWorkbenchStore((s) => s.boardModel);

  return (
    <PanelShell ariaLabel="Position Summary">
      {!boardModel ? (
        <p className="text-[11px] text-neutral-500">
          Loading 1-ply telemetry engine (<code>minotaur_telemetry.wasm</code>)…
        </p>
      ) : (
        <PositionSummaryView boardModel={boardModel} />
      )}
    </PanelShell>
  );
}

export function SquareReceiptPanel({
  tabId,
  pinnedSquare = null,
}: {
  tabId?: string;
  pinnedSquare?: string | null;
}) {
  const boardModel = useWorkbenchStore((s) => s.boardModel);
  const orientation = useWorkbenchStore((s) => s.orientation);
  const { openPanel, updateTabConfig } = useWorkspaceActions();

  // Keep local reactive state in lockstep with FlexLayout's tab.config (which doesn't re-invoke
  // `factory(node)` when `invalidateTabContentOnParentRender={false}`).
  const [localPinnedSquare, setLocalPinnedSquare] = useState<string | null>(pinnedSquare);
  useEffect(() => {
    setLocalPinnedSquare(pinnedSquare);
  }, [pinnedSquare]);

  // Avoid subscribing pinned receipt panels to 144 Hz hover updates.
  const isPinned = localPinnedSquare !== null;
  const liveHovered = useWorkbenchStore((s) =>
    isPinned ? null : getActiveHoveredSquare(s.interaction),
  );
  const stickyLast = useWorkbenchStore((s) => (isPinned ? null : s.interaction.lastHoveredSquare));
  const targetSquare = localPinnedSquare ?? liveHovered ?? stickyLast;
  const isLive = !isPinned && liveHovered !== null;

  const piece = boardModel && targetSquare ? boardModel.pieceBySq.get(targetSquare) : undefined;
  const sqData = boardModel && targetSquare ? boardModel.squareBySq.get(targetSquare) : undefined;

  const handleTogglePin = () => {
    if (!tabId) return;
    if (isPinned) {
      setLocalPinnedSquare(null);
      updateTabConfig(tabId, { pinnedSquare: null });
    } else if (targetSquare) {
      setLocalPinnedSquare(targetSquare);
      updateTabConfig(tabId, { pinnedSquare: targetSquare });
    }
  };

  const handleSpawnPinnedCopy = () => {
    if (!targetSquare) return;
    openPanel('square-receipt', {
      forceNewInstance: true,
      config: { pinnedSquare: targetSquare },
    });
  };

  return (
    <PanelShell
      ariaLabel="Piece / Square Receipt"
      header={
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <div className="flex min-w-0 items-center gap-1.5">
            {isPinned ? (
              <span className="rounded-xs bg-amber-950/90 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-amber-300 ring-1 ring-amber-500/40">
                Pinned · {localPinnedSquare}
              </span>
            ) : isLive ? (
              <span className="rounded-xs bg-sky-950/90 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase text-sky-300 ring-1 ring-sky-500/40">
                Live · {liveHovered}
              </span>
            ) : stickyLast ? (
              <span className="rounded-xs bg-neutral-800 px-1.5 py-0.5 font-mono text-[9px] font-medium uppercase text-neutral-300">
                Last · {stickyLast}
              </span>
            ) : (
              <span className="text-[10px] text-neutral-500">Hover any square</span>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {tabId && (
              <button
                type="button"
                onClick={handleTogglePin}
                disabled={!isPinned && !targetSquare}
                title={
                  isPinned
                    ? 'Unpin square (follow live hover)'
                    : targetSquare
                      ? `Pin ${targetSquare} in this panel`
                      : 'Hover a square to pin it'
                }
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  isPinned
                    ? 'border-amber-500/50 bg-amber-950/60 text-amber-200 hover:bg-amber-900/60'
                    : 'border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700 hover:bg-neutral-800'
                }`}
              >
                {isPinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
                <span>{isPinned ? 'Unpin' : 'Pin'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleSpawnPinnedCopy}
              disabled={!targetSquare}
              title={
                targetSquare
                  ? `Open a new receipt panel pinned to ${targetSquare}`
                  : 'Hover a square first'
              }
              className="inline-flex items-center rounded border border-neutral-800 bg-neutral-900 p-1 text-neutral-400 transition-colors hover:border-neutral-700 hover:bg-neutral-800 hover:text-neutral-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <CopyPlus className="h-3 w-3" />
            </button>
          </div>
        </div>
      }
    >
      {!boardModel ? (
        <p className="text-[11px] text-neutral-500">Loading 1-ply telemetry…</p>
      ) : piece ? (
        <PieceReceiptView boardModel={boardModel} piece={piece} />
      ) : sqData ? (
        <EmptySquareView boardModel={boardModel} sqData={sqData} boardOrientation={orientation} />
      ) : (
        <p className="text-[11px] leading-relaxed text-neutral-500">
          Hover any piece or square on the board to inspect its lossless HCE receipt, combat tally,
          and tactical signals. Click <strong className="text-neutral-300">Pin</strong> to lock a
          square in place.
        </p>
      )}
    </PanelShell>
  );
}

export function MovePreviewPanel() {
  const dragPreview = useWorkbenchStore((s) => s.dragPreview);
  const lastMovePreview = useWorkbenchStore((s) => s.lastMovePreview);
  const clearLastMovePreview = useWorkbenchStore((s) => s.clearLastMovePreview);

  const active = dragPreview ?? lastMovePreview;
  const isLive = dragPreview !== null;

  return (
    <PanelShell
      ariaLabel="Move / Drag Preview"
      header={
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span
            className={`rounded-xs px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase ${
              isLive
                ? 'bg-sky-950/90 text-sky-300 ring-1 ring-sky-500/40'
                : active
                  ? 'bg-neutral-800 text-neutral-300'
                  : 'text-neutral-500'
            }`}
          >
            {isLive ? 'Live Drag Diff' : active ? 'Last Preview' : 'Idle'}
          </span>
          {active && !isLive && (
            <button
              type="button"
              onClick={clearLastMovePreview}
              title="Clear last move preview"
              className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-[10px] text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
        </div>
      }
    >
      {active ? (
        <DragPreviewView preview={active} />
      ) : (
        <p className="text-[11px] leading-relaxed text-neutral-500">
          Start dragging any piece over destination squares to inspect 1-ply SEE, broken defense
          tethers, newly hanging pieces, discovered lines, and mobility deltas.
        </p>
      )}
    </PanelShell>
  );
}

export function LiveContextPanel() {
  const boardModel = useWorkbenchStore((s) => s.boardModel);
  const orientation = useWorkbenchStore((s) => s.orientation);
  const interaction = useWorkbenchStore((s) => s.interaction);
  const dragPreview = useWorkbenchStore((s) => s.dragPreview);
  const { openPanel } = useWorkspaceActions();

  const dragFrom = getActiveDragFrom(interaction);
  const hoveredSquare = getActiveHoveredSquare(interaction);
  const hoveredPiece =
    boardModel && hoveredSquare ? boardModel.pieceBySq.get(hoveredSquare) : undefined;
  const hoveredSqData =
    boardModel && hoveredSquare ? boardModel.squareBySq.get(hoveredSquare) : undefined;

  const modeLabel =
    dragFrom && hoveredSquare && dragFrom !== hoveredSquare && dragPreview
      ? `Drag ${dragFrom}→${hoveredSquare}`
      : hoveredSquare
        ? `Hover ${hoveredSquare}`
        : 'Position Summary';

  return (
    <PanelShell
      ariaLabel="Live Inspector"
      header={
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-mono text-[10px] font-medium text-neutral-300">{modeLabel}</span>
          {hoveredSquare && (
            <button
              type="button"
              onClick={() =>
                openPanel('square-receipt', {
                  forceNewInstance: true,
                  config: { pinnedSquare: hoveredSquare },
                })
              }
              title={`Open pinned receipt for ${hoveredSquare}`}
              className="inline-flex items-center gap-1 rounded border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 text-[10px] text-neutral-300 hover:border-neutral-700 hover:bg-neutral-800"
            >
              <Pin className="h-2.5 w-2.5" />
              <span>Pin {hoveredSquare}</span>
            </button>
          )}
        </div>
      }
    >
      {!boardModel ? (
        <p className="text-[11px] text-neutral-500">
          Loading 1-ply telemetry engine (<code>minotaur_telemetry.wasm</code>)…
        </p>
      ) : dragFrom && hoveredSquare && dragFrom !== hoveredSquare && dragPreview ? (
        <DragPreviewView preview={dragPreview} />
      ) : hoveredPiece ? (
        <PieceReceiptView boardModel={boardModel} piece={hoveredPiece} />
      ) : hoveredSqData ? (
        <EmptySquareView
          boardModel={boardModel}
          sqData={hoveredSqData}
          boardOrientation={orientation}
        />
      ) : (
        <PositionSummaryView boardModel={boardModel} />
      )}
    </PanelShell>
  );
}
