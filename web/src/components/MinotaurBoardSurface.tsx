import { memo, useCallback, useMemo } from 'react';
import {
  ChessBoardView,
  computeSdfWashRgba,
  SquareOverlay,
  SquareUnderlay,
  type BoardOrientation,
  type HudOverlayLine,
} from '@minotaur-chess/hud';
import {
  buildMinotaurBoardModel,
  buildMovesByFromSquare,
} from '../minotaur/hudAdapter';
import {
  getActiveDragFrom,
  getActiveHoveredSquare,
  getActiveSoloFilter,
} from '../minotaur/interactionFsm';
import {
  buildDragPreviewLinesFromConfig,
  buildHoverLinesFromConfig,
  buildSquareOverlayPropsFromConfig,
  buildSquareUnderlayPropsFromConfig,
  resolveSdfWashModeFromConfig,
} from '../minotaur/layerRegistry';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';

export interface MinotaurBoardSurfaceProps {
  /** Unique DnD board ID so Layer 0 Sovereign Board and Board Mirrors never collide. */
  boardId: string;
  /** Optional local orientation override (used by independently-flipped Board Mirror panels). */
  orientationOverride?: BoardOrientation;
}

/**
 * Store-connected chessboard surface rendering Ariadne/Minotaur HUD layers onto `@minotaur-chess/hud`.
 * Reused identically by both Layer 0 Sovereign Board and any dockable Board Mirror panel.
 */
export const MinotaurBoardSurface = memo(function MinotaurBoardSurface({
  boardId,
  orientationOverride,
}: MinotaurBoardSurfaceProps) {
  const storeApi = useWorkbenchStoreApi();
  const fen = useWorkbenchStore((s) => s.game.fen);
  const storeOrientation = useWorkbenchStore((s) => s.orientation);
  const boardColors = useWorkbenchStore((s) => s.boardColors);
  const telemetry = useWorkbenchStore((s) => s.telemetry);
  const storeBoardModel = useWorkbenchStore((s) => s.boardModel);
  const dragPreview = useWorkbenchStore((s) => s.dragPreview);
  const hudConfig = useWorkbenchStore((s) => s.hudConfig);
  const interaction = useWorkbenchStore((s) => s.interaction);
  const showEngineHints = useWorkbenchStore((s) => s.showEngineHints);

  const orientation = orientationOverride ?? storeOrientation;

  // Reuse cached store boardModel when orientation matches; recompute only for an independently flipped mirror.
  const boardModel = useMemo(() => {
    if (orientation === storeOrientation) {
      return storeBoardModel;
    }
    return buildMinotaurBoardModel(telemetry, orientation);
  }, [orientation, storeOrientation, storeBoardModel, telemetry]);

  const dragFrom = getActiveDragFrom(interaction);
  const hoveredSquare = getActiveHoveredSquare(interaction);
  const soloFilter = getActiveSoloFilter(interaction);
  const hoveredMaiaMove = interaction.hoveredMaiaMove;

  const movesByFrom = useMemo(() => buildMovesByFromSquare(telemetry), [telemetry]);
  const activeDragMoves = useMemo(
    () => (dragFrom ? movesByFrom.get(dragFrom) : undefined),
    [dragFrom, movesByFrom],
  );
  const newlyHangingSet = useMemo(() => {
    if (!dragPreview?.legal) return new Set<string>();
    return new Set(dragPreview.newly_hanging);
  }, [dragPreview]);

  const overlayLines = useMemo<HudOverlayLine[]>(() => {
    const lines: HudOverlayLine[] = [];

    if (showEngineHints && hoveredMaiaMove) {
      lines.push({
        id: `maia-arrow-${hoveredMaiaMove.uci}`,
        from: hoveredMaiaMove.from,
        to: hoveredMaiaMove.to,
        color: '#38bdf8',
        kind: 'arrow',
        opacity: 0.9,
        strokeWidth: 14,
      });
    }

    if (soloFilter !== null) {
      return lines;
    }

    if (dragFrom && hoveredSquare && dragFrom !== hoveredSquare) {
      lines.push(...buildDragPreviewLinesFromConfig(dragFrom, hoveredSquare, dragPreview, hudConfig));
    } else if (!dragFrom && hoveredSquare) {
      lines.push(...buildHoverLinesFromConfig(telemetry, hoveredSquare, hudConfig, orientation));
    }

    return lines;
  }, [
    showEngineHints,
    hoveredMaiaMove,
    soloFilter,
    dragFrom,
    hoveredSquare,
    dragPreview,
    telemetry,
    hudConfig,
    orientation,
  ]);

  const sdfWashMode = resolveSdfWashModeFromConfig(hudConfig, soloFilter);
  const sdfWashTexture = useMemo(
    () =>
      boardModel ? computeSdfWashRgba(boardModel.sdfSamples, orientation, sdfWashMode) : null,
    [boardModel, orientation, sdfWashMode],
  );
  const hasBoardWideSdfWash = sdfWashTexture !== null;

  const renderSquareUnderlay = useCallback(
    (square: string) => (
      <SquareUnderlay
        {...buildSquareUnderlayPropsFromConfig({
          square,
          boardOrientation: orientation,
          sdfWashUrl: null,
          hasBoardWideSdfWash,
          ambient: boardModel?.squares.get(square),
          config: hudConfig,
          soloFilter,
          isHovered: hoveredSquare === square,
          isNewlyHangingInDrag: newlyHangingSet.has(square),
        })}
      />
    ),
    [
      orientation,
      hasBoardWideSdfWash,
      boardModel,
      hudConfig,
      soloFilter,
      hoveredSquare,
      newlyHangingSet,
    ],
  );

  const renderSquareOverlay = useCallback(
    (square: string) => (
      <SquareOverlay
        {...buildSquareOverlayPropsFromConfig({
          ambient: boardModel?.squares.get(square),
          config: hudConfig,
          soloFilter,
          legalMoveTarget: activeDragMoves?.get(square),
          isDragHoveredTarget:
            dragFrom !== null && hoveredSquare === square && dragFrom !== square,
          dragPreview,
        })}
      />
    ),
    [boardModel, hudConfig, soloFilter, activeDragMoves, dragFrom, hoveredSquare, dragPreview],
  );

  const handleMoveDrop = useCallback(
    (from: string, to: string) =>
      storeApi.getState().playMove({ from, to, promotion: 'q' }, { triggerMaiaAutoReply: true }),
    [storeApi],
  );

  const handleDragStart = useCallback(
    (sq: string) => {
      storeApi.getState().dispatchInteraction({ type: 'DRAG_START', from: sq });
    },
    [storeApi],
  );

  const handleDragCancel = useCallback(() => {
    storeApi.getState().dispatchInteraction({ type: 'DRAG_END' });
  }, [storeApi]);

  const handleSquareHover = useCallback(
    (sq: string | null) => {
      storeApi.getState().dispatchInteraction({ type: 'SQUARE_HOVER', square: sq });
    },
    [storeApi],
  );

  return (
    <ChessBoardView
      boardId={boardId}
      position={fen}
      boardOrientation={orientation}
      boardColors={boardColors}
      sdfWashTexture={sdfWashTexture}
      hudLines={overlayLines}
      renderSquareUnderlay={renderSquareUnderlay}
      renderSquareOverlay={renderSquareOverlay}
      onMoveDrop={handleMoveDrop}
      onDragStart={handleDragStart}
      onDragCancel={handleDragCancel}
      onSquareHover={handleSquareHover}
    />
  );
});
