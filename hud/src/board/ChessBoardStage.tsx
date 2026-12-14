import {
  memo,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import '../styles/hudAnimations.css';
import type { PipelineFrame } from '../pipeline/ir';
import { FieldCanvasLayer } from '../pipeline/renderers/FieldCanvasLayer';
import { FloorSvgLayer } from '../pipeline/renderers/FloorSvgLayer';
import { RegionSvgLayer } from '../pipeline/renderers/RegionSvgLayer';
import { type TokenIconRegistry, TokenOverlayLayer } from '../pipeline/renderers/TokenOverlayLayer';
import { type UserBoardArrow, VectorSvgLayer } from '../pipeline/renderers/VectorSvgLayer';
import { type BoardColors, getContrastingNotationColor } from './boardColors';
import {
  type BoardOrientation,
  clientPointToSquare,
  getVisualSquareOrder,
  isLightSquare,
  squareToVisualGrid,
} from './boardGeometry';
import { type PieceCode, parseFenPlacement } from './fenPlacement';
import { type CustomPieceMap, type PieceSetId, PieceSprite } from './pieceSets';

export interface ChessBoardStageProps {
  /** Standard FEN string or bare field-0 piece placement string. */
  position: string;
  orientation: BoardOrientation;
  boardColors: BoardColors;
  pieceSet?: PieceSetId;
  customPieces?: CustomPieceMap;
  /** Composited frame produced by `PipelineEngine.run(...)` across Z0..Z5. */
  frame?: PipelineFrame | null;
  /** Optional custom icon map for `Z4_TOKEN` badges & pills. */
  tokenIcons?: TokenIconRegistry;
  /** Optional currently selected square (for click-to-move feedback). */
  selectedSquare?: string | null;
  /** Optional legal destination squares shown as crisp indicators when a piece is selected. */
  legalTargets?: readonly string[];
  showCoordinates?: boolean;
  reducedMotion?: boolean;
  animationDurationMs?: number;
  allowRightClickMarks?: boolean;
  /** Called when a user drags a piece onto `to` or clicks a legal move target. */
  onMoveAttempt?: (from: string, to: string) => boolean | undefined;
  /** Called on crisp left-click (pointer did not cross drag threshold). */
  onSquareClick?: (square: string) => void;
  /** Called whenever the pointer enters a different square or leaves the board (`null`). */
  onSquareHover?: (square: string | null) => void;
  /** Called once a drag crosses the movement threshold. */
  onDragStart?: (square: string, piece: PieceCode) => void;
  /** Called when an active drag completes or cancels. */
  onDragEnd?: () => void;
  className?: string;
  /** Optional overlay children rendered inside the board frame (e.g., Promotion Picker). */
  children?: ReactNode;
}

interface ActiveDragState {
  pointerId: number;
  from: string;
  piece: PieceCode;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  activated: boolean;
  boardRect: DOMRect;
}

interface RightDragState {
  pointerId: number;
  from: string;
  color: string;
  boardRect: DOMRect;
}

function resolveRightMarkColor(e: ReactPointerEvent<HTMLDivElement>): string {
  if (e.shiftKey) return '#10b981';
  if (e.altKey) return '#38bdf8';
  if (e.ctrlKey || e.metaKey) return '#f43f5e';
  return '#f59e0b';
}

interface FlipOffset {
  dxSquares: number;
  dySquares: number;
}

const DRAG_THRESHOLD_PX = 4;

/**
 * Native zero-dependency Pointer-Event 8×8 chessboard renderer (`@minotaur-chess/hud`).
 * Owns base checkerboard, `Z0_FIELD`..`Z5_VECTOR` fixed-function pipeline renderers,
 * native `Z3_PIECE` (`ENTITY_MOD` opacity/saturate/scale/tint/halo + ghosts),
 * 144 Hz pointer-captured drag, click-to-move, right-click arrows/highlights,
 * and FLIP `translate3d` piece move animations.
 */
export const ChessBoardStage = memo(function ChessBoardStage({
  position,
  orientation,
  boardColors,
  pieceSet = 'chessnut',
  customPieces,
  frame = null,
  tokenIcons,
  selectedSquare = null,
  legalTargets = [],
  showCoordinates = true,
  reducedMotion = false,
  animationDurationMs = 150,
  allowRightClickMarks = true,
  onMoveAttempt,
  onSquareClick,
  onSquareHover,
  onDragStart,
  onDragEnd,
  className = '',
  children,
}: ChessBoardStageProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const dragGhostRef = useRef<HTMLDivElement>(null);
  const activeDragRef = useRef<ActiveDragState | null>(null);
  const rightDragRef = useRef<RightDragState | null>(null);
  const suppressContextMenuRef = useRef(false);
  const lastHoveredRef = useRef<string | null>(null);
  const skipNextFlipRef = useRef(false);

  const [draggingPiece, setDraggingPiece] = useState<{ from: string; piece: PieceCode } | null>(
    null,
  );
  const [userHighlights, setUserHighlights] = useState<ReadonlyMap<string, string>>(
    () => new Map(),
  );
  const [userArrows, setUserArrows] = useState<readonly UserBoardArrow[]>([]);
  const [draftUserArrow, setDraftUserArrow] = useState<UserBoardArrow | null>(null);

  const piecesMap = useMemo(() => parseFenPlacement(position), [position]);
  const visualSquares = useMemo(() => getVisualSquareOrder(orientation), [orientation]);
  const legalTargetSet = useMemo(() => new Set(legalTargets), [legalTargets]);

  // Lightweight FLIP animation state for piece moves (skipped on direct drag-drop or reducedMotion).
  const prevPiecesRef = useRef<Map<string, PieceCode>>(piecesMap);
  const [flipOffsets, setFlipOffsets] = useState<Map<string, FlipOffset>>(() => new Map());

  useLayoutEffect(() => {
    const prev = prevPiecesRef.current;
    prevPiecesRef.current = piecesMap;

    if (reducedMotion || skipNextFlipRef.current || prev === piecesMap) {
      skipNextFlipRef.current = false;
      setFlipOffsets((old) => (old.size > 0 ? new Map() : old));
      return;
    }

    const removedByCode = new Map<PieceCode, string[]>();
    const addedByCode = new Map<PieceCode, string[]>();

    for (const [sq, code] of prev.entries()) {
      if (piecesMap.get(sq) !== code) {
        const list = removedByCode.get(code);
        if (list) list.push(sq);
        else removedByCode.set(code, [sq]);
      }
    }
    for (const [sq, code] of piecesMap.entries()) {
      if (prev.get(sq) !== code) {
        const list = addedByCode.get(code);
        if (list) list.push(sq);
        else addedByCode.set(code, [sq]);
      }
    }

    const offsets = new Map<string, FlipOffset>();
    for (const [code, addedSquares] of addedByCode.entries()) {
      const removedSquares = removedByCode.get(code);
      if (removedSquares?.length !== 1 || addedSquares.length !== 1) continue;
      const fromGrid = squareToVisualGrid(removedSquares[0], orientation);
      const toGrid = squareToVisualGrid(addedSquares[0], orientation);
      if (!fromGrid || !toGrid) continue;
      offsets.set(addedSquares[0], {
        dxSquares: fromGrid.col - toGrid.col,
        dySquares: fromGrid.row - toGrid.row,
      });
    }

    if (offsets.size === 0) {
      setFlipOffsets((old) => (old.size > 0 ? new Map() : old));
      return;
    }
    setFlipOffsets(offsets);

    // Double-rAF guarantees the inverted translate3d paints on frame 1 before clearing to 0 on frame 2.
    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setFlipOffsets(new Map());
      });
    });
    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [piecesMap, orientation, reducedMotion]);

  const emitHover = useCallback(
    (next: string | null) => {
      if (lastHoveredRef.current === next) return;
      lastHoveredRef.current = next;
      onSquareHover?.(next);
    },
    [onSquareHover],
  );

  const updateDragGhostPosition = useCallback((clientX: number, clientY: number, rect: DOMRect) => {
    const ghost = dragGhostRef.current;
    if (!ghost) return;
    const sqSize = rect.width / 8;
    const x = clientX - rect.left - sqSize / 2;
    const y = clientY - rect.top - sqSize / 2;
    ghost.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }, []);

  const cancelActiveLeftDrag = useCallback((): boolean => {
    const drag = activeDragRef.current;
    if (!drag) return false;
    activeDragRef.current = null;
    suppressContextMenuRef.current = true;

    const el = boardRef.current;
    if (el) {
      try {
        if (el.hasPointerCapture(drag.pointerId)) {
          el.releasePointerCapture(drag.pointerId);
        }
      } catch {
        // Ignore release errors in synthetic environments.
      }
    }

    if (drag.activated) {
      setDraggingPiece(null);
      onDragEnd?.();
    }
    return true;
  }, [onDragEnd]);

  const cancelActiveRightDrag = useCallback((): boolean => {
    const rDrag = rightDragRef.current;
    if (!rDrag) return false;
    rightDragRef.current = null;
    setDraftUserArrow(null);
    const el = boardRef.current;
    if (el) {
      try {
        if (el.hasPointerCapture(rDrag.pointerId)) {
          el.releasePointerCapture(rDrag.pointerId);
        }
      } catch {
        // Ignore release errors in synthetic environments.
      }
    }
    return true;
  }, []);

  // Cancel active drags and clear user right-click marks whenever the board position changes.
  useEffect(() => {
    void position;
    cancelActiveLeftDrag();
    cancelActiveRightDrag();
    setUserHighlights((prev) => (prev.size > 0 ? new Map() : prev));
    setUserArrows((prev) => (prev.length > 0 ? [] : prev));
  }, [position, cancelActiveLeftDrag, cancelActiveRightDrag]);

  const handlePointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const el = boardRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const sq = clientPointToSquare(e.clientX, e.clientY, rect, orientation);
      if (!sq) return;

      // Right mouse button: cancel any active piece drag immediately, otherwise mark square/arrow
      if (e.button === 2) {
        if (cancelActiveLeftDrag()) {
          e.preventDefault();
          return;
        }
        if (allowRightClickMarks) {
          e.preventDefault();
          cancelActiveRightDrag();
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            // Ignore capture errors in synthetic test environments.
          }
          rightDragRef.current = {
            pointerId: e.pointerId,
            from: sq,
            color: resolveRightMarkColor(e),
            boardRect: rect,
          };
          setDraftUserArrow(null);
        }
        return;
      }

      if (e.button !== 0) return;
      suppressContextMenuRef.current = false;

      // Cancel any in-progress right-click drag or prior left-drag (multi-touch) and clear user marks
      cancelActiveRightDrag();
      if (activeDragRef.current) {
        cancelActiveLeftDrag();
      }
      setUserHighlights((prev) => (prev.size > 0 ? new Map() : prev));
      setUserArrows((prev) => (prev.length > 0 ? [] : prev));

      const piece = piecesMap.get(sq);
      if (piece) {
        e.preventDefault();
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          // Ignore capture errors in synthetic test environments.
        }
        activeDragRef.current = {
          pointerId: e.pointerId,
          from: sq,
          piece,
          startX: e.clientX,
          startY: e.clientY,
          lastX: e.clientX,
          lastY: e.clientY,
          activated: false,
          boardRect: rect,
        };
      } else {
        // Empty square click: delegate immediately (e.g. click-to-move destination or deselect)
        onSquareClick?.(sq);
      }
    },
    [
      orientation,
      allowRightClickMarks,
      piecesMap,
      onSquareClick,
      cancelActiveLeftDrag,
      cancelActiveRightDrag,
    ],
  );

  const handlePointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const el = boardRef.current;
      if (!el) return;
      const drag = activeDragRef.current;
      const rDrag = rightDragRef.current;
      const liveRect = el.getBoundingClientRect();
      const rect =
        liveRect.width > 0 ? liveRect : (drag?.boardRect ?? rDrag?.boardRect ?? liveRect);
      const sq = clientPointToSquare(e.clientX, e.clientY, rect, orientation);
      emitHover(sq);

      // Live preview while right-click dragging an arrow across squares
      if (rDrag && rDrag.pointerId === e.pointerId) {
        // W3C chorded-button guard: when real pointer buttons bitmask is present, cancel if
        // right button was released while another button is held or if left button was chorded.
        if (e.buttons !== 0 && ((e.buttons & 2) === 0 || (e.buttons & 1) !== 0)) {
          cancelActiveRightDrag();
          return;
        }
        if (sq && sq !== rDrag.from) {
          setDraftUserArrow((prev) =>
            prev && prev.from === rDrag.from && prev.to === sq && prev.color === rDrag.color
              ? prev
              : { from: rDrag.from, to: sq, color: rDrag.color, preview: true },
          );
        } else {
          setDraftUserArrow((prev) => (prev === null ? prev : null));
        }
        return;
      }

      if (!drag || drag.pointerId !== e.pointerId) return;

      // W3C Pointer Events: chorded right-click while holding left button fires pointermove
      // with `(buttons & 2) !== 0` or `button === 2` (no second pointerdown) — cancel drag immediately!
      if ((e.buttons & 2) !== 0 || e.button === 2) {
        cancelActiveLeftDrag();
        return;
      }

      drag.boardRect = rect;
      drag.lastX = e.clientX;
      drag.lastY = e.clientY;

      if (!drag.activated) {
        const dist = Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY);
        if (dist < DRAG_THRESHOLD_PX) return;
        drag.activated = true;
        setDraggingPiece({ from: drag.from, piece: drag.piece });
        onDragStart?.(drag.from, drag.piece);
      }

      updateDragGhostPosition(e.clientX, e.clientY, rect);
    },
    [
      orientation,
      emitHover,
      cancelActiveLeftDrag,
      cancelActiveRightDrag,
      onDragStart,
      updateDragGhostPosition,
    ],
  );

  // Sync ghost position on initial mount of draggingPiece
  useLayoutEffect(() => {
    const drag = activeDragRef.current;
    if (draggingPiece && drag?.activated) {
      updateDragGhostPosition(drag.lastX, drag.lastY, drag.boardRect);
    }
  }, [draggingPiece, updateDragGhostPosition]);

  const finishLeftDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const drag = activeDragRef.current;
      if (!drag || drag.pointerId !== e.pointerId) return;
      activeDragRef.current = null;

      const el = boardRef.current;
      if (el) {
        try {
          if (el.hasPointerCapture(e.pointerId)) {
            el.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors in synthetic environments.
        }
      }

      if (drag.activated) {
        setDraggingPiece(null);
        onDragEnd?.();
        if (!cancelled) {
          const liveRect = el?.getBoundingClientRect();
          const rect = liveRect && liveRect.width > 0 ? liveRect : drag.boardRect;
          const targetSq = clientPointToSquare(e.clientX, e.clientY, rect, orientation);
          if (targetSq && targetSq !== drag.from) {
            const accepted = onMoveAttempt?.(drag.from, targetSq);
            skipNextFlipRef.current = accepted === true;
          }
        }
      } else if (!cancelled) {
        // Did not cross drag threshold -> crisp click-to-move / select interaction!
        onSquareClick?.(drag.from);
      }
    },
    [orientation, onDragEnd, onMoveAttempt, onSquareClick],
  );

  const finishRightDrag = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
      const rDrag = rightDragRef.current;
      if (!rDrag || rDrag.pointerId !== e.pointerId) return;
      rightDragRef.current = null;
      setDraftUserArrow(null);

      const el = boardRef.current;
      if (el) {
        try {
          if (el.hasPointerCapture(e.pointerId)) {
            el.releasePointerCapture(e.pointerId);
          }
        } catch {
          // Ignore release errors.
        }
      }
      if (cancelled || !el) return;

      const liveRect = el.getBoundingClientRect();
      const rect = liveRect.width > 0 ? liveRect : rDrag.boardRect;
      const targetSq = clientPointToSquare(e.clientX, e.clientY, rect, orientation);
      if (!targetSq) return;

      if (targetSq === rDrag.from) {
        setUserHighlights((prev) => {
          const next = new Map(prev);
          if (next.get(targetSq) === rDrag.color) next.delete(targetSq);
          else next.set(targetSq, rDrag.color);
          return next;
        });
      } else {
        setUserArrows((prev) => {
          const existing = prev.find((a) => a.from === rDrag.from && a.to === targetSq);
          if (existing) {
            if ((existing.color ?? '#f59e0b') === rDrag.color) {
              return prev.filter((a) => !(a.from === rDrag.from && a.to === targetSq));
            }
            return prev.map((a) =>
              a.from === rDrag.from && a.to === targetSq ? { ...a, color: rDrag.color } : a,
            );
          }
          return [...prev, { from: rDrag.from, to: targetSq, color: rDrag.color }];
        });
      }
    },
    [orientation],
  );

  const handleLostPointerCapture = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (activeDragRef.current?.pointerId === e.pointerId) {
        cancelActiveLeftDrag();
      }
      if (rightDragRef.current?.pointerId === e.pointerId) {
        cancelActiveRightDrag();
      }
    },
    [cancelActiveLeftDrag, cancelActiveRightDrag],
  );

  const handlePointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      finishLeftDrag(e, false);
      finishRightDrag(e, false);
    },
    [finishLeftDrag, finishRightDrag],
  );

  const handlePointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      finishLeftDrag(e, true);
      finishRightDrag(e, true);
    },
    [finishLeftDrag, finishRightDrag],
  );

  const handlePointerLeave = useCallback(() => {
    if (!activeDragRef.current?.activated) {
      emitHover(null);
    }
  }, [emitHover]);

  const lightNotationColor = useMemo(
    () => getContrastingNotationColor(boardColors.lightSquare, boardColors.darkSquare),
    [boardColors],
  );
  const darkNotationColor = useMemo(
    () => getContrastingNotationColor(boardColors.darkSquare, boardColors.lightSquare),
    [boardColors],
  );

  return (
    <div
      ref={boardRef}
      data-hud-board-stage="true"
      data-hud-reduced-motion={reducedMotion ? 'true' : 'false'}
      onPointerDown={handlePointerDown}
      onMouseDown={(e) => {
        if (e.button === 2 && cancelActiveLeftDrag()) {
          e.preventDefault();
        }
      }}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onLostPointerCapture={handleLostPointerCapture}
      onPointerLeave={handlePointerLeave}
      onContextMenu={(e) => {
        if (cancelActiveLeftDrag() || suppressContextMenuRef.current || allowRightClickMarks) {
          e.preventDefault();
          suppressContextMenuRef.current = false;
        }
      }}
      className={`relative aspect-square w-full select-none overflow-hidden rounded-sm touch-none shadow-2xl ring-1 ring-neutral-800 ${className}`}
    >
      {/* Base 8×8 Checkerboard & Coordinates */}
      <div className="grid h-full w-full grid-cols-8 grid-rows-8">
        {visualSquares.map((sq, visualIdx) => {
          const col = visualIdx & 7;
          const row = visualIdx >> 3;
          const light = isLightSquare(sq);
          const bg = light ? boardColors.lightSquare : boardColors.darkSquare;
          const ink = light ? lightNotationColor : darkNotationColor;
          const isSelected = selectedSquare === sq;
          const userMarkColor = userHighlights.get(sq);
          const isLegalTarget = legalTargetSet.has(sq);
          const hasPiece = piecesMap.has(sq);

          return (
            <div
              key={sq}
              data-square={sq}
              className="relative h-full w-full"
              style={{ backgroundColor: bg }}
            >
              {isSelected && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-sky-400/30 ring-2 ring-inset ring-sky-300/80"
                />
              )}
              {userMarkColor && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    backgroundColor: `color-mix(in srgb, ${userMarkColor} 32%, transparent)`,
                    boxShadow: `inset 0 0 0 2px color-mix(in srgb, ${userMarkColor} 85%, transparent)`,
                  }}
                />
              )}
              {isLegalTarget && !hasPiece && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-center justify-center"
                >
                  <span className="h-[26%] w-[26%] rounded-full bg-neutral-950/32 ring-1 ring-white/20" />
                </div>
              )}
              {isLegalTarget && hasPiece && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-[4%] rounded-full border-[3.5px] border-neutral-950/35"
                />
              )}
              {showCoordinates && col === 0 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute left-[5%] top-[3%] font-mono text-[10px] font-bold leading-none opacity-80"
                  style={{ color: ink }}
                >
                  {sq[1]}
                </span>
              )}
              {showCoordinates && row === 7 && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute bottom-[3%] right-[5%] font-mono text-[10px] font-bold leading-none opacity-80"
                  style={{ color: ink }}
                >
                  {sq[0]}
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Z0_FIELD: Continuous diffusion heatmaps & exact Euclidean SDFs */}
      {frame?.raster && <FieldCanvasLayer raster={frame.raster} />}

      {/* Z1_REGION: Connected-component islands, rects & Retina SVG pattern hatches */}
      {frame && frame.regions.length > 0 && (
        <RegionSvgLayer orientation={orientation} regions={frame.regions} />
      )}

      {/* Z2_FLOOR: Auto-nested frames, corners, rings, vignettes & radial marks */}
      {frame && frame.floorSprites.length > 0 && (
        <FloorSvgLayer orientation={orientation} sprites={frame.floorSprites} />
      )}

      {/* Z3_PIECE: Native piece layer with direct ENTITY_MOD + Ghost Entities + FLIP animations */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        {/* Spawned ghost pieces (e.g., drag preview destination ghost) */}
        {frame?.ghosts.map((ghost) => {
          const g = squareToVisualGrid(ghost.cell, orientation);
          if (!g) return null;
          return (
            <div
              key={ghost.id}
              data-hud-ghost={ghost.cell}
              className="minotaur-hud-anim-fade-in absolute flex items-center justify-center"
              style={{
                left: `${g.col * 12.5}%`,
                top: `${g.row * 12.5}%`,
                width: '12.5%',
                height: '12.5%',
                opacity: ghost.opacity,
              }}
            >
              <PieceSprite
                code={ghost.sprite}
                pieceSet={pieceSet}
                customPieces={customPieces}
                className="relative h-[98%] w-[98%] select-none pointer-events-none"
              />
            </div>
          );
        })}

        {/* Live pieces */}
        {[...piecesMap.entries()].map(([sq, code]) => {
          const g = squareToVisualGrid(sq, orientation);
          if (!g) return null;
          const mod = frame?.entityMods.get(sq);
          const isBeingDragged = draggingPiece?.from === sq;
          const flip = flipOffsets.get(sq);

          const opacity = isBeingDragged ? 0.18 : (mod?.opacity ?? 1);
          const scale = mod?.scale ?? 1;
          const filters: string[] = [];
          if (mod && mod.saturate < 0.999) {
            filters.push(`saturate(${mod.saturate})`);
          }
          if (mod?.halo) {
            filters.push(`drop-shadow(0 0 ${mod.halo.radius}px ${mod.halo.color})`);
          }
          if (mod?.tint) {
            filters.push(`drop-shadow(0 0 3px ${mod.tint})`);
          }

          const transform = flip
            ? `translate3d(${flip.dxSquares * 100}%, ${flip.dySquares * 100}%, 0) scale(${scale})`
            : `translate3d(0, 0, 0) scale(${scale})`;

          return (
            <div
              key={`${sq}:${code}`}
              data-piece-square={sq}
              data-piece-code={code}
              className="absolute flex items-center justify-center"
              style={{
                left: `${g.col * 12.5}%`,
                top: `${g.row * 12.5}%`,
                width: '12.5%',
                height: '12.5%',
                opacity,
                transform,
                filter: filters.length > 0 ? filters.join(' ') : undefined,
                transition:
                  reducedMotion || flip
                    ? 'none'
                    : `transform ${animationDurationMs}ms cubic-bezier(0.2, 0.8, 0.2, 1), opacity 120ms ease`,
                willChange: flip ? 'transform' : undefined,
              }}
            >
              {mod?.halo && (
                <span
                  className="pointer-events-none absolute inset-[8%] rounded-full"
                  style={{
                    background: `radial-gradient(circle, ${mod.halo.color} 0%, transparent 72%)`,
                    opacity: mod.halo.opacity,
                  }}
                />
              )}
              <PieceSprite
                code={code}
                pieceSet={pieceSet}
                customPieces={customPieces}
                className="relative h-[98%] w-[98%] select-none pointer-events-none"
              />
            </div>
          );
        })}
      </div>

      {/* Z4_TOKEN: 7-anchor slot-arbitrated badges, pips, dots & pills */}
      {frame && frame.tokens.length > 0 && (
        <TokenOverlayLayer
          orientation={orientation}
          tokens={frame.tokens}
          iconRegistry={tokenIcons}
        />
      )}

      {/* Z5_VECTOR: Straight/arc/elbow/via[] paths, auto-separated opposing arcs & user arrows */}
      {(userArrows.length > 0 || draftUserArrow !== null || (frame && frame.edges.length > 0)) && (
        <VectorSvgLayer
          orientation={orientation}
          edges={frame?.edges ?? []}
          userArrows={userArrows}
          draftUserArrow={draftUserArrow}
        />
      )}

      {/* 144 Hz Hardware-Composited Drag Ghost */}
      {draggingPiece && (
        <div
          ref={dragGhostRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-0 z-30 flex items-center justify-center drop-shadow-xl"
          style={{
            width: '12.5%',
            height: '12.5%',
            willChange: 'transform',
          }}
        >
          <PieceSprite
            code={draggingPiece.piece}
            pieceSet={pieceSet}
            customPieces={customPieces}
            className="h-[98%] w-[98%] scale-105 select-none pointer-events-none"
          />
        </div>
      )}

      {/* Optional host overlay slot (e.g. Promotion Picker anchored inside board frame) */}
      {children}
    </div>
  );
});
