import {
  type BoardOrientation,
  ChessBoardStage,
  PiecePicker,
  PipelineEngine,
  type PromotionChoice,
  squareToVisualGrid,
} from '@minotaur-chess/hud';
import { memo, useCallback, useMemo, useRef } from 'react';
import { getLegalTargetsFromSquare, isPromotionMoveInState } from '../game/gamePositionState';
import { ariadneToBuffers, buildStaticPositionBuffers } from '../hud-engine/ariadneToBuffers';
import {
  buildEnabledTechniqueMap,
  buildParamOverridesMap,
  MINOTAUR_TECHNIQUES,
} from '../hud-engine/techniques';
import {
  getActiveDragFrom,
  getActiveHoveredSquare,
  getActivePeek,
  getActivePromotion,
  getActiveSelectedSquare,
  getActiveSoloTarget,
} from '../minotaur/interactionFsm';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';

export interface MinotaurBoardSurfaceProps {
  /** Unique board ID so Layer 0 Sovereign Board and Board Mirrors stay clearly identified. */
  boardId: string;
  /** Optional local orientation override (used by independently-flipped Board Mirror panels). */
  orientationOverride?: BoardOrientation;
}

/**
 * Store-connected chessboard surface wiring Ariadne buffers & Minotaur Fluent TS techniques
 * into `@minotaur-chess/hud`'s native `<ChessBoardStage>` + Fixed-Function Shader Pipeline.
 * Supports 144 Hz drag, click-to-move, right-click arrows/highlights, Promotion Picker,
 * and Hold-to-Peek / Solo Preview. Reused identically by Sovereign Board and Board Mirrors.
 */
export const MinotaurBoardSurface = memo(function MinotaurBoardSurface({
  boardId,
  orientationOverride,
}: MinotaurBoardSurfaceProps) {
  const storeApi = useWorkbenchStoreApi();
  const game = useWorkbenchStore((s) => s.game);
  const storeOrientation = useWorkbenchStore((s) => s.orientation);
  const boardColors = useWorkbenchStore((s) => s.boardColors);
  const pieceSet = useWorkbenchStore((s) => s.pieceSet);
  const reducedMotion = useWorkbenchStore((s) => s.reducedMotion);
  const boardModel = useWorkbenchStore((s) => s.boardModel);
  const dragPreview = useWorkbenchStore((s) => s.dragPreview);
  const hudConfig = useWorkbenchStore((s) => s.hudConfig);
  const highlightMask = useWorkbenchStore((s) => s.highlightMask);
  const interaction = useWorkbenchStore((s) => s.interaction);
  const showEngineHints = useWorkbenchStore((s) => s.showEngineHints);

  const orientation = orientationOverride ?? storeOrientation;

  const dragFrom = getActiveDragFrom(interaction);
  const hoveredSquare = getActiveHoveredSquare(interaction);
  const selectedSquare = getActiveSelectedSquare(interaction);
  const soloTarget = getActiveSoloTarget(interaction);
  const activePeek = getActivePeek(interaction);
  const activePromotion = getActivePromotion(interaction);
  const hoveredMaiaMove = interaction.hoveredMaiaMove;

  // Position-frequency static semantic buffers (recomputed ONLY when boardModel or orientation changes!)
  const staticBuffers = useMemo(
    () => (boardModel ? buildStaticPositionBuffers(boardModel, orientation) : null),
    [boardModel, orientation],
  );

  // Per-surface PipelineEngine + frequency-partitioned version counters for O(1) static pass caching.
  const engineRef = useRef<PipelineEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new PipelineEngine();
  }
  const versionsRef = useRef({
    positionKey: staticBuffers,
    highlightMaskKey: null as Float32Array | null,
    hoverKey: '',
    dragKey: '',
    position: 1,
    hover: 1,
    drag: 1,
  });

  const enabledTechniques = useMemo(() => buildEnabledTechniqueMap(hudConfig), [hudConfig]);
  const paramOverrides = useMemo(() => buildParamOverridesMap(hudConfig), [hudConfig]);

  const frame = useMemo(() => {
    const v = versionsRef.current;
    if (v.positionKey !== staticBuffers) {
      v.positionKey = staticBuffers;
      v.position += 1;
    }
    const nextHoverKey = `${hoveredSquare ?? ''}|${selectedSquare ?? ''}|${hoveredMaiaMove?.uci ?? ''}|${hoveredMaiaMove ? hoveredMaiaMove.probability.toFixed(4) : ''}|${showEngineHints ? '1' : '0'}`;
    if (v.hoverKey !== nextHoverKey || v.highlightMaskKey !== highlightMask) {
      v.hoverKey = nextHoverKey;
      v.highlightMaskKey = highlightMask;
      v.hover += 1;
    }
    const nextDragKey = `${dragFrom ?? ''}|${dragFrom ? (hoveredSquare ?? '') : ''}|${dragPreview?.uci ?? ''}|${dragPreview?.legal ? '1' : '0'}`;
    if (v.dragKey !== nextDragKey) {
      v.dragKey = nextDragKey;
      v.drag += 1;
    }

    const scene = ariadneToBuffers({
      boardModel,
      staticBuffers,
      orientation,
      hoveredSquare,
      selectedSquare,
      dragFrom,
      dragPreview,
      hoveredMaiaMove,
      showEngineHints,
      peekGroup: activePeek?.groupId ?? null,
      soloPass: soloTarget,
      highlightMask,
      versions: {
        position: v.position,
        hover: v.hover,
        drag: v.drag,
      },
    });

    return engineRef.current!.run(MINOTAUR_TECHNIQUES, scene, {
      masterEnabled: hudConfig.enabled,
      enabledTechniques,
      paramOverrides,
      soloTarget,
      peekTechniqueIds: activePeek?.techniqueIds ?? null,
      rasterResolution: 192,
    });
  }, [
    boardModel,
    staticBuffers,
    orientation,
    hoveredSquare,
    selectedSquare,
    dragFrom,
    dragPreview,
    hoveredMaiaMove,
    showEngineHints,
    activePeek,
    soloTarget,
    highlightMask,
    hudConfig.enabled,
    enabledTechniques,
    paramOverrides,
  ]);

  // Legal destination squares for click-to-move or drag feedback
  const activeSourceSquare = dragFrom ?? selectedSquare;
  const legalTargets = useMemo(() => {
    if (!activeSourceSquare) return [];
    return getLegalTargetsFromSquare(game, activeSourceSquare);
  }, [game, activeSourceSquare]);

  const handleMoveAttempt = useCallback(
    (from: string, to: string): boolean => {
      const state = storeApi.getState();
      if (isPromotionMoveInState(state.game, from, to)) {
        state.dispatchInteraction({ type: 'PROMOTION_OPEN', from, to });
        return false;
      }
      return state.playMove({ from, to }, { triggerMaiaAutoReply: true });
    },
    [storeApi],
  );

  const handleSquareClick = useCallback(
    (square: string) => {
      const state = storeApi.getState();
      if (getActivePromotion(state.interaction)) {
        state.dispatchInteraction({ type: 'PROMOTION_CLOSE' });
        return;
      }

      const curSelected = getActiveSelectedSquare(state.interaction);
      if (curSelected) {
        if (curSelected === square) {
          state.dispatchInteraction({ type: 'SQUARE_SELECT', square: null });
          return;
        }
        const targets = getLegalTargetsFromSquare(state.game, curSelected);
        if (targets.includes(square)) {
          handleMoveAttempt(curSelected, square);
          return;
        }
      }

      // Select clicked square if it has a legal move for the side to move
      const ownTargets = getLegalTargetsFromSquare(state.game, square);
      if (ownTargets.length > 0) {
        state.dispatchInteraction({ type: 'SQUARE_SELECT', square });
      } else if (curSelected) {
        state.dispatchInteraction({ type: 'SQUARE_SELECT', square: null });
      }
    },
    [storeApi, handleMoveAttempt],
  );

  const handlePromotionSelect = useCallback(
    (choice: PromotionChoice) => {
      const state = storeApi.getState();
      const promo = getActivePromotion(state.interaction);
      if (!promo) return;
      state.playMove(
        { from: promo.from, to: promo.to, promotion: choice },
        { triggerMaiaAutoReply: true },
      );
    },
    [storeApi],
  );

  const handlePromotionCancel = useCallback(() => {
    storeApi.getState().dispatchInteraction({ type: 'PROMOTION_CLOSE' });
  }, [storeApi]);

  const handleDragStart = useCallback(
    (sq: string) => {
      storeApi.getState().dispatchInteraction({ type: 'DRAG_START', from: sq });
    },
    [storeApi],
  );

  const handleDragEnd = useCallback(() => {
    storeApi.getState().dispatchInteraction({ type: 'DRAG_END' });
  }, [storeApi]);

  const handleSquareHover = useCallback(
    (sq: string | null) => {
      storeApi.getState().dispatchInteraction({ type: 'SQUARE_HOVER', square: sq });
    },
    [storeApi],
  );

  // Anchor promotion picker cleanly over the target square
  const promoAnchor = useMemo(() => {
    if (!activePromotion) return null;
    const grid = squareToVisualGrid(activePromotion.to, orientation);
    if (!grid) return null;
    const leftPct = Math.min(62, Math.max(4, grid.col * 12.5 - 12));
    const nearTop = grid.row < 4;
    return {
      leftPct,
      topPct: nearTop ? Math.min(72, (grid.row + 1) * 12.5) : Math.max(4, grid.row * 12.5 - 16),
    };
  }, [activePromotion, orientation]);

  return (
    <div data-minotaur-board-id={boardId} className="relative h-full w-full">
      <ChessBoardStage
        position={game.fen}
        orientation={orientation}
        boardColors={boardColors}
        pieceSet={pieceSet}
        frame={frame}
        selectedSquare={selectedSquare}
        legalTargets={legalTargets}
        reducedMotion={reducedMotion}
        onMoveAttempt={handleMoveAttempt}
        onSquareClick={handleSquareClick}
        onSquareHover={handleSquareHover}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        {/* Active Hold-to-Peek HUD pill badge */}
        {activePeek && (
          <div
            aria-live="polite"
            className="pointer-events-none absolute left-2 top-2 z-20 rounded border border-sky-400/60 bg-sky-950/90 px-2 py-0.5 font-mono text-[10px] font-semibold text-sky-200 shadow-lg backdrop-blur-xs"
          >
            PEEK · {activePeek.label}
          </div>
        )}

        {/* Interactive Promotion Picker (replaces hardcoded 'q' promotion!) */}
        {activePromotion && promoAnchor && (
          <div
            className="absolute inset-0 z-40 bg-black/35"
            onPointerDown={(e) => {
              e.stopPropagation();
              if (e.target === e.currentTarget) {
                handlePromotionCancel();
              }
            }}
          >
            <div
              className="absolute"
              style={{ left: `${promoAnchor.leftPct}%`, top: `${promoAnchor.topPct}%` }}
              onPointerDown={(e) => e.stopPropagation()}
            >
              <PiecePicker
                color={game.turn}
                pieceSet={pieceSet}
                onSelect={handlePromotionSelect}
                onCancel={handlePromotionCancel}
              />
            </div>
          </div>
        )}
      </ChessBoardStage>
    </div>
  );
});
