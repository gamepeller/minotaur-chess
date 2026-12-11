import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { ArrowUpToLine, GripHorizontal, GripVertical, X } from 'lucide-react';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';
import {
  renderLightWidget,
  WidgetGlyph,
  type WidgetOrientation,
} from '../widgets/LightWidgets';
import {
  computeOverlayDropTarget,
  getDockedSlotWidgets,
  getFloatingHostWidgets,
  getHostDockedEdgeFlags,
  isVerticalEdge,
  type OverlayAlign,
  type OverlayDropTarget,
  type OverlayEdge,
  type OverlayHostCandidate,
  type OverlayHostId,
  type OverlaySurfaceHostId,
} from './overlayWidgets';
import { getWidgetSpec, type WidgetId } from './panelRegistry';

export interface ActiveOverlayDrag {
  widgetId: WidgetId;
  collapsed: boolean;
  floatingSize: { width: number; height: number };
  dropTarget: OverlayDropTarget | null;
}

interface OverlayDragContextValue {
  activeDrag: ActiveOverlayDrag | null;
  registerHost: (hostId: OverlayHostId, element: HTMLElement | null) => void;
  registerTopRailItem: (widgetId: WidgetId, element: HTMLElement | null) => void;
  startWidgetDrag: (
    event: ReactPointerEvent<HTMLElement>,
    widgetId: WidgetId,
    widgetElement: HTMLElement | null,
  ) => void;
}

const NOOP_OVERLAY_DRAG: OverlayDragContextValue = {
  activeDrag: null,
  registerHost: () => {},
  registerTopRailItem: () => {},
  startWidgetDrag: () => {},
};

const OverlayDragContext = createContext<OverlayDragContextValue>(NOOP_OVERLAY_DRAG);

export function useOverlayDrag(): OverlayDragContextValue {
  return useContext(OverlayDragContext);
}

const DRAG_ACTIVATION_PX = 4;

interface PendingDragSession {
  widgetId: WidgetId;
  collapsed: boolean;
  pointerId: number;
  startX: number;
  startY: number;
  grabOffsetX: number;
  grabOffsetY: number;
  floatingWidth: number;
  floatingHeight: number;
  hasMeasuredFloatingSize: boolean;
  activated: boolean;
  cachedCandidates: OverlayHostCandidate[] | null;
  lastPointerX: number;
  lastPointerY: number;
}

function isSameDropTarget(
  a: OverlayDropTarget | null,
  b: OverlayDropTarget | null,
): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === 'top-rail' && b.kind === 'top-rail') {
    return a.insertIndex === b.insertIndex;
  }
  if (a.kind === 'docked' && b.kind === 'docked') {
    return a.hostId === b.hostId && a.edge === b.edge && a.align === b.align;
  }
  if (a.kind === 'floating' && b.kind === 'floating') {
    // Sub-pixel threshold keeps the dashed preview box locked 1:1 with the cursor at 60/120fps
    return (
      a.hostId === b.hostId &&
      Math.abs(a.rx - b.rx) < 0.0005 &&
      Math.abs(a.ry - b.ry) < 0.0005
    );
  }
  return false;
}

function formatDropTargetLabel(target: OverlayDropTarget | null): string {
  if (!target) return 'Move widget';
  if (target.kind === 'top-rail') return 'Dock on Top Rail';
  const hostLabel = target.hostId === 'stage' ? 'Board Stage' : 'Panel';
  if (target.kind === 'floating') return `Float over ${hostLabel}`;
  const alignLabel =
    isVerticalEdge(target.edge)
      ? target.align === 'start'
        ? 'top'
        : target.align === 'end'
          ? 'bottom'
          : 'mid'
      : target.align === 'start'
        ? 'left'
        : target.align === 'end'
          ? 'right'
          : 'center';
  return `Dock ${hostLabel} · ${target.edge}-${alignLabel}`;
}

/**
 * Root drag-and-dock coordinator for Overlay Widgets.
 * Uses cached host geometry + direct rAF GPU transform positioning so widget dragging
 * runs at native 60/120fps with zero per-pixel React re-renders or DOM layout reads.
 */
export function OverlayDragProvider({ children }: { children: ReactNode }) {
  const storeApi = useWorkbenchStoreApi();
  const hostMapRef = useRef<Map<OverlayHostId, HTMLElement>>(new Map());
  const topRailItemMapRef = useRef<Map<WidgetId, HTMLElement>>(new Map());
  const sessionRef = useRef<PendingDragSession | null>(null);
  const activeDragRef = useRef<ActiveOverlayDrag | null>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const ghostPillRef = useRef<HTMLDivElement>(null);
  const rafIdRef = useRef<number | null>(null);
  const [activeDrag, setActiveDrag] = useState<ActiveOverlayDrag | null>(null);

  const registerHost = useCallback((hostId: OverlayHostId, element: HTMLElement | null) => {
    if (element) {
      hostMapRef.current.set(hostId, element);
    } else {
      hostMapRef.current.delete(hostId);
    }
  }, []);

  const registerTopRailItem = useCallback((widgetId: WidgetId, element: HTMLElement | null) => {
    if (element) {
      topRailItemMapRef.current.set(widgetId, element);
    } else {
      topRailItemMapRef.current.delete(widgetId);
    }
  }, []);

  const snapshotCandidates = useCallback((): OverlayHostCandidate[] => {
    const out: OverlayHostCandidate[] = [];
    for (const [hostId, el] of hostMapRef.current.entries()) {
      if (!el.isConnected) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      if (typeof window !== 'undefined') {
        const style = window.getComputedStyle(el);
        if (style.visibility === 'hidden' || style.display === 'none') continue;
      }

      if (hostId === 'top-rail') {
        const railItems: Array<{ widgetId: WidgetId; rect: DOMRect }> = [];
        for (const [wId, itemEl] of topRailItemMapRef.current.entries()) {
          if (!itemEl.isConnected) continue;
          const itemRect = itemEl.getBoundingClientRect();
          if (itemRect.width > 0 && itemRect.height > 0) {
            railItems.push({ widgetId: wId, rect: itemRect });
          }
        }
        out.push({ hostId, rect, railItems });
      } else if (hostId.startsWith('panel:')) {
        const inOverlayBorder = Boolean(
          el.closest('.flexlayout__border_tab_contents, .flexlayout__tab_border_overlay'),
        );
        out.push({ hostId, rect, zOrder: inOverlayBorder ? 20 : 10 });
      } else {
        out.push({ hostId, rect, zOrder: 0 });
      }
    }
    return out;
  }, []);

  const syncGhostTransform = useCallback((session: PendingDragSession) => {
    if (!ghostRef.current) return;
    const x = Math.round(session.lastPointerX - session.grabOffsetX);
    const y = Math.round(session.lastPointerY - session.grabOffsetY);
    ghostRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
  }, []);

  const clearSession = useCallback(() => {
    if (rafIdRef.current !== null) {
      window.cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }
    sessionRef.current = null;
    activeDragRef.current = null;
    setActiveDrag(null);
  }, []);

  useEffect(() => {
    const processMoveFrame = () => {
      rafIdRef.current = null;
      const session = sessionRef.current;
      if (!session?.activated || !session.cachedCandidates) return;

      syncGhostTransform(session);

      const dropTarget = computeOverlayDropTarget(
        { x: session.lastPointerX, y: session.lastPointerY },
        session.cachedCandidates,
        {
          draggedWidgetId: session.widgetId,
          widgetSize: { width: session.floatingWidth, height: session.floatingHeight },
          grabOffset: { x: session.grabOffsetX, y: session.grabOffsetY },
        },
      );

      if (
        !activeDragRef.current ||
        activeDragRef.current.widgetId !== session.widgetId ||
        !isSameDropTarget(activeDragRef.current.dropTarget, dropTarget)
      ) {
        const next: ActiveOverlayDrag = {
          widgetId: session.widgetId,
          collapsed: session.collapsed,
          floatingSize: { width: session.floatingWidth, height: session.floatingHeight },
          dropTarget,
        };
        activeDragRef.current = next;
        setActiveDrag(next);
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      const session = sessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      session.lastPointerX = e.clientX;
      session.lastPointerY = e.clientY;

      if (!session.activated) {
        if (Math.hypot(e.clientX - session.startX, e.clientY - session.startY) < DRAG_ACTIVATION_PX) {
          return;
        }
        session.activated = true;
        // Snapshot all host geometry ONCE on drag activation — zero DOM reads during move frames!
        session.cachedCandidates = snapshotCandidates();
        processMoveFrame();
        return;
      }

      // Immediately move the GPU-composited ghost with zero React work, and batch drop-target diffing to rAF
      syncGhostTransform(session);
      if (rafIdRef.current === null) {
        rafIdRef.current = window.requestAnimationFrame(processMoveFrame);
      }
    };

    const handlePointerEnd = (e: PointerEvent) => {
      const session = sessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      let finalTarget = activeDragRef.current?.dropTarget ?? null;
      if (session.activated && session.cachedCandidates) {
        // Compute exact final drop coordinates on release (never quantized)
        finalTarget = computeOverlayDropTarget(
          { x: e.clientX, y: e.clientY },
          session.cachedCandidates,
          {
            draggedWidgetId: session.widgetId,
            widgetSize: { width: session.floatingWidth, height: session.floatingHeight },
            grabOffset: { x: session.grabOffsetX, y: session.grabOffsetY },
          },
        );
      }

      const wasActivated = session.activated;
      const widgetId = session.widgetId;
      clearSession();
      if (wasActivated && finalTarget) {
        storeApi.getState().placeOverlayWidget(widgetId, finalTarget);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && sessionRef.current) {
        clearSession();
      }
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [clearSession, snapshotCandidates, storeApi, syncGhostTransform]);

  const ghostOrientation: WidgetOrientation =
    activeDrag?.dropTarget?.kind === 'docked' && isVerticalEdge(activeDrag.dropTarget.edge)
      ? 'vertical'
      : 'horizontal';

  // Measure the actual rendered horizontal floating pill once before paint so floating
  // `(rx, ry)` math, dashed preview box, and landed `OverlayWidgetPill` agree to 0px
  // regardless of whether the drag started from Top Rail, a vertical edge, or collapsed pill.
  useLayoutEffect(() => {
    const session = sessionRef.current;
    if (!activeDrag || !session?.activated) return;

    if (ghostOrientation === 'horizontal' && ghostPillRef.current) {
      const rect = ghostPillRef.current.getBoundingClientRect();
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        (!session.hasMeasuredFloatingSize ||
          Math.abs(rect.width - session.floatingWidth) > 0.5 ||
          Math.abs(rect.height - session.floatingHeight) > 0.5)
      ) {
        session.floatingWidth = rect.width;
        session.floatingHeight = rect.height;
        session.hasMeasuredFloatingSize = true;
        session.grabOffsetX = Math.max(4, Math.min(rect.width - 4, session.grabOffsetX));
        session.grabOffsetY = Math.max(4, Math.min(rect.height - 4, session.grabOffsetY));
        syncGhostTransform(session);

        if (session.cachedCandidates) {
          const exactTarget = computeOverlayDropTarget(
            { x: session.lastPointerX, y: session.lastPointerY },
            session.cachedCandidates,
            {
              draggedWidgetId: session.widgetId,
              widgetSize: { width: session.floatingWidth, height: session.floatingHeight },
              grabOffset: { x: session.grabOffsetX, y: session.grabOffsetY },
            },
          );
          const next: ActiveOverlayDrag = {
            widgetId: session.widgetId,
            collapsed: session.collapsed,
            floatingSize: { width: session.floatingWidth, height: session.floatingHeight },
            dropTarget: exactTarget,
          };
          activeDragRef.current = next;
          setActiveDrag(next);
        }
        return;
      }
    }

    syncGhostTransform(session);
  }, [activeDrag, ghostOrientation, syncGhostTransform]);

  const startWidgetDrag = useCallback(
    (
      event: ReactPointerEvent<HTMLElement>,
      widgetId: WidgetId,
      widgetElement: HTMLElement | null,
    ) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      const placement = storeApi.getState().overlayWidgets[widgetId];
      const collapsed =
        placement.kind === 'docked' || placement.kind === 'floating'
          ? Boolean(placement.collapsed)
          : false;
      const box = widgetElement?.getBoundingClientRect();
      const sourceOrientation = widgetElement?.getAttribute('data-overlay-orientation');
      const isSourceHorizontalPill = sourceOrientation === 'horizontal';
      const isSourceVerticalPill = sourceOrientation === 'vertical';

      const initialWidth = isSourceVerticalPill
        ? collapsed
          ? Math.max(36, box?.width ?? 42)
          : Math.max(120, box?.height ?? 160)
        : box?.width || (collapsed ? 42 : 160);
      const initialHeight = isSourceVerticalPill
        ? collapsed
          ? Math.max(24, box?.height ?? 28)
          : 28
        : box?.height || 28;

      const rawGrabX = box ? event.clientX - box.left : 7;
      const rawGrabY = box ? event.clientY - box.top : Math.round(initialHeight / 2);
      const grabOffsetX = isSourceVerticalPill
        ? 7
        : Math.max(4, Math.min(initialWidth - 4, rawGrabX));
      const grabOffsetY = isSourceVerticalPill
        ? Math.round(initialHeight / 2)
        : Math.max(4, Math.min(initialHeight - 4, rawGrabY));

      sessionRef.current = {
        widgetId,
        collapsed,
        pointerId: event.pointerId,
        startX: event.clientX,
        startY: event.clientY,
        lastPointerX: event.clientX,
        lastPointerY: event.clientY,
        grabOffsetX,
        grabOffsetY,
        floatingWidth: initialWidth,
        floatingHeight: initialHeight,
        hasMeasuredFloatingSize:
          isSourceHorizontalPill && Boolean(box && box.width > 0 && box.height > 0),
        activated: false,
        cachedCandidates: null,
      };
    },
    [storeApi],
  );

  const ctxValue = useMemo<OverlayDragContextValue>(
    () => ({
      activeDrag,
      registerHost,
      registerTopRailItem,
      startWidgetDrag,
    }),
    [activeDrag, registerHost, registerTopRailItem, startWidgetDrag],
  );

  const ghostVertical = ghostOrientation === 'vertical';

  const initialGhostTransform = sessionRef.current
    ? `translate3d(${Math.round(sessionRef.current.lastPointerX - sessionRef.current.grabOffsetX)}px, ${Math.round(sessionRef.current.lastPointerY - sessionRef.current.grabOffsetY)}px, 0)`
    : undefined;

  return (
    <OverlayDragContext.Provider value={ctxValue}>
      {children}

      {/* GPU-composited floating drag preview mirroring exact OverlayWidgetPill geometry */}
      {activeDrag && (
        <div
          ref={ghostRef}
          aria-hidden="true"
          data-testid="overlay-drag-ghost"
          className="pointer-events-none fixed left-0 top-0 z-[1500] will-change-transform select-none"
          style={{ transform: initialGhostTransform }}
        >
          <div className="flex w-max flex-col items-start gap-1">
            <div
              ref={ghostPillRef}
              className={`flex rounded border border-sky-400/75 bg-[#16161d]/95 shadow-[0_10px_28px_rgba(0,0,0,0.65)] ring-1 ring-sky-400/30 ${
                ghostVertical ? 'flex-col items-center' : 'flex-row items-center'
              }`}
            >
              <div
                className={`flex shrink-0 items-center justify-center bg-neutral-900/80 text-sky-400 ${
                  ghostVertical
                    ? 'h-3.5 w-full rounded-t border-b border-neutral-800/90'
                    : 'w-3.5 self-stretch rounded-l border-r border-neutral-800/90'
                }`}
              >
                {ghostVertical ? (
                  <GripHorizontal className="h-2.5 w-2.5" />
                ) : (
                  <GripVertical className="h-2.5 w-2.5" />
                )}
              </div>

              {activeDrag.collapsed ? (
                <div className="inline-flex items-center justify-center p-1.5 text-neutral-200">
                  <WidgetGlyph widgetId={activeDrag.widgetId} className="h-3.5 w-3.5" />
                </div>
              ) : (
                <>
                  <div className={ghostVertical ? 'px-1 py-1' : 'px-1.5 py-0.5'}>
                    {renderLightWidget(activeDrag.widgetId, 'overlay', ghostOrientation)}
                  </div>
                  <div
                    className={`flex shrink-0 items-center justify-center gap-0.5 text-neutral-500 opacity-45 ${
                      ghostVertical
                        ? 'w-full border-t border-neutral-800/80 px-0.5 py-0.5'
                        : 'self-stretch border-l border-neutral-800/80 px-0.5'
                    }`}
                  >
                    <span className="inline-flex h-4 w-4 items-center justify-center">
                      <ArrowUpToLine className="h-2.5 w-2.5" />
                    </span>
                    <span className="inline-flex h-4 w-4 items-center justify-center">
                      <X className="h-2.5 w-2.5" />
                    </span>
                  </div>
                </>
              )}
            </div>
            <span className="rounded bg-sky-950/95 px-1.5 py-0.5 font-mono text-[9px] font-medium text-sky-200 ring-1 ring-sky-400/50 shadow">
              {formatDropTargetLabel(activeDrag.dropTarget)}
            </span>
          </div>
        </div>
      )}
    </OverlayDragContext.Provider>
  );
}

/**
 * Compact overlay widget pill with a micro draggable grip handle, double-click collapse,
 * 1-click "Dock on Top Rail", and hide controls.
 */
function OverlayWidgetPill({
  widgetId,
  orientation,
  collapsed,
}: {
  widgetId: WidgetId;
  orientation: WidgetOrientation;
  collapsed: boolean;
}) {
  const pillRef = useRef<HTMLDivElement>(null);
  const { activeDrag, startWidgetDrag } = useOverlayDrag();
  const dockWidgetToTopRail = useWorkbenchStore((s) => s.dockWidgetToTopRail);
  const hideOverlayWidget = useWorkbenchStore((s) => s.hideOverlayWidget);
  const toggleOverlayWidgetCollapse = useWorkbenchStore((s) => s.toggleOverlayWidgetCollapse);

  const spec = getWidgetSpec(widgetId);
  const vertical = orientation === 'vertical';
  const isDraggingThis = activeDrag?.widgetId === widgetId;

  return (
    <div
      ref={pillRef}
      data-overlay-widget={widgetId}
      data-overlay-orientation={orientation}
      data-overlay-collapsed={collapsed ? 'true' : 'false'}
      className={`pointer-events-auto group flex rounded border border-neutral-700/85 bg-[#15151b]/94 shadow-[0_4px_14px_rgba(0,0,0,0.48)] backdrop-blur-xs select-none transition-opacity ${
        vertical ? 'flex-col items-center' : 'flex-row items-center'
      } ${isDraggingThis ? 'opacity-30' : 'opacity-100'}`}
    >
      {/* Micro grip handle: drag anywhere to dock/float; double-click to collapse/expand */}
      <button
        type="button"
        aria-label={`Drag ${spec.title} overlay widget`}
        title={`${spec.title} — drag to dock inside any panel, board edge, or top rail (double-click to ${
          collapsed ? 'expand' : 'collapse'
        })`}
        onPointerDown={(e) => startWidgetDrag(e, widgetId, pillRef.current)}
        onDoubleClick={() => toggleOverlayWidgetCollapse(widgetId)}
        className={`flex shrink-0 cursor-grab touch-none items-center justify-center bg-neutral-900/80 text-neutral-500 transition-colors hover:bg-neutral-800 hover:text-neutral-200 active:cursor-grabbing ${
          vertical
            ? 'h-3.5 w-full rounded-t border-b border-neutral-800/90'
            : 'w-3.5 self-stretch rounded-l border-r border-neutral-800/90'
        }`}
      >
        {vertical ? (
          <GripHorizontal className="h-2.5 w-2.5" />
        ) : (
          <GripVertical className="h-2.5 w-2.5" />
        )}
      </button>

      {collapsed ? (
        <button
          type="button"
          onClick={() => toggleOverlayWidgetCollapse(widgetId)}
          title={`Expand ${spec.title}`}
          aria-label={`Expand ${spec.title}`}
          className="inline-flex items-center justify-center p-1.5 text-neutral-300 hover:text-sky-300"
        >
          <WidgetGlyph widgetId={widgetId} className="h-3.5 w-3.5" />
        </button>
      ) : (
        <>
          <div className={vertical ? 'px-1 py-1' : 'px-1.5 py-0.5'}>
            {renderLightWidget(widgetId, 'overlay', orientation)}
          </div>

          {/* Subtle zero-shift micro actions: Dock on Top Rail + Hide */}
          <div
            className={`flex shrink-0 items-center justify-center gap-0.5 text-neutral-500 opacity-45 transition-opacity group-hover:opacity-100 focus-within:opacity-100 ${
              vertical
                ? 'w-full border-t border-neutral-800/80 px-0.5 py-0.5'
                : 'self-stretch border-l border-neutral-800/80 px-0.5'
            }`}
          >
            <button
              type="button"
              onClick={() => dockWidgetToTopRail(widgetId)}
              title={`Dock ${spec.title} on Top Rail`}
              aria-label={`Dock ${spec.title} on Top Rail`}
              className="inline-flex h-4 w-4 items-center justify-center rounded-xs hover:bg-neutral-800 hover:text-sky-300"
            >
              <ArrowUpToLine className="h-2.5 w-2.5" />
            </button>
            <button
              type="button"
              onClick={() => hideOverlayWidget(widgetId)}
              title={`Hide ${spec.title}`}
              aria-label={`Hide ${spec.title}`}
              className="inline-flex h-4 w-4 items-center justify-center rounded-xs hover:bg-neutral-800 hover:text-neutral-200"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function EdgeRailRow({
  hostId,
  edge,
  topOffsetPx,
  bottomOffsetPx,
}: {
  hostId: OverlaySurfaceHostId;
  edge: OverlayEdge;
  topOffsetPx?: number;
  bottomOffsetPx?: number;
}) {
  const overlayWidgets = useWorkbenchStore((s) => s.overlayWidgets);

  const startItems = getDockedSlotWidgets(overlayWidgets, hostId, edge, 'start');
  const centerItems = getDockedSlotWidgets(overlayWidgets, hostId, edge, 'center');
  const endItems = getDockedSlotWidgets(overlayWidgets, hostId, edge, 'end');

  if (startItems.length === 0 && centerItems.length === 0 && endItems.length === 0) {
    return null;
  }

  const vertical = isVerticalEdge(edge);
  const orientation: WidgetOrientation = vertical ? 'vertical' : 'horizontal';
  const hasCenter = centerItems.length > 0;

  const renderSlot = (items: typeof startItems, align: OverlayAlign) => (
    <div
      data-overlay-slot={`${edge}-${align}`}
      className={`pointer-events-none flex gap-1 ${
        vertical
          ? `flex-col ${edge === 'right' ? 'items-end' : 'items-start'}`
          : `flex-wrap ${edge === 'bottom' ? 'items-end' : 'items-start'}`
      } ${
        align === 'end'
          ? 'justify-end'
          : align === 'center'
            ? 'justify-center'
            : 'justify-start'
      }`}
    >
      {items.map((item) => (
        <OverlayWidgetPill
          key={item.widgetId}
          widgetId={item.widgetId}
          orientation={orientation}
          collapsed={item.collapsed}
        />
      ))}
    </div>
  );

  if (!vertical) {
    return (
      <div
        className={`pointer-events-none absolute inset-x-1 z-20 ${
          edge === 'top' ? 'top-1' : 'bottom-1'
        } ${
          hasCenter
            ? 'grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-1'
            : 'flex justify-between gap-1'
        } ${edge === 'bottom' ? 'items-end' : 'items-start'}`}
      >
        {renderSlot(startItems, 'start')}
        {hasCenter && renderSlot(centerItems, 'center')}
        {renderSlot(endItems, 'end')}
      </div>
    );
  }

  return (
    <div
      className={`pointer-events-none absolute z-20 ${
        edge === 'left' ? 'left-1' : 'right-1'
      } ${
        hasCenter
          ? 'grid grid-rows-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-1'
          : 'flex flex-col justify-between gap-1'
      } ${edge === 'right' ? 'items-end' : 'items-start'}`}
      style={{
        top: topOffsetPx ?? 4,
        bottom: bottomOffsetPx ?? 4,
      }}
    >
      {renderSlot(startItems, 'start')}
      {hasCenter && renderSlot(centerItems, 'center')}
      {renderSlot(endItems, 'end')}
    </div>
  );
}

function DropZonePreview({
  target,
  floatingSize,
}: {
  target: OverlayDropTarget;
  floatingSize: { width: number; height: number };
}) {
  if (target.kind === 'top-rail') return null;

  if (target.kind === 'floating') {
    return (
      <div
        aria-hidden="true"
        data-testid="overlay-drop-preview-float"
        className="pointer-events-none absolute inset-1 z-30"
      >
        <div
          className="absolute rounded border border-dashed border-sky-400/90 bg-sky-500/15 shadow-[0_0_16px_rgba(56,189,248,0.25)]"
          style={{
            width: `${floatingSize.width}px`,
            height: `${floatingSize.height}px`,
            left: `${target.rx * 100}%`,
            top: `${target.ry * 100}%`,
            transform: `translate(-${target.rx * 100}%, -${target.ry * 100}%)`,
          }}
        />
      </div>
    );
  }

  const { edge, align } = target;
  const vertical = isVerticalEdge(edge);

  const segmentStyle = vertical
    ? align === 'start'
      ? { top: 4, height: '32%' }
      : align === 'end'
        ? { bottom: 4, height: '32%' }
        : { top: '34%', height: '32%' }
    : align === 'start'
      ? { left: 4, width: '32%' }
      : align === 'end'
        ? { right: 4, width: '32%' }
        : { left: '34%', width: '32%' };

  const edgeClass =
    edge === 'top'
      ? 'top-1 h-7'
      : edge === 'bottom'
        ? 'bottom-1 h-7'
        : edge === 'left'
          ? 'left-1 w-8'
          : 'right-1 w-8';

  return (
    <div
      aria-hidden="true"
      data-testid={`overlay-drop-preview-${edge}-${align}`}
      className={`pointer-events-none absolute z-30 rounded border-2 border-sky-400 bg-sky-400/20 shadow-[0_0_18px_rgba(56,189,248,0.3)] ${edgeClass}`}
      style={segmentStyle}
    />
  );
}

/**
 * Isolated sibling chrome layer for `OverlayHostSurface` so drag-preview updates never
 * re-render the hosted panel's React children.
 */
function OverlayHostChrome({ hostId }: { hostId: OverlaySurfaceHostId }) {
  const { activeDrag } = useOverlayDrag();
  const overlayWidgets = useWorkbenchStore((s) => s.overlayWidgets);

  const edgeFlags = getHostDockedEdgeFlags(overlayWidgets, hostId);
  const floatingWidgets = getFloatingHostWidgets(overlayWidgets, hostId);

  const activeTarget =
    activeDrag?.dropTarget &&
    activeDrag.dropTarget.kind !== 'top-rail' &&
    activeDrag.dropTarget.hostId === hostId
      ? activeDrag.dropTarget
      : null;

  return (
    <>
      <EdgeRailRow hostId={hostId} edge="top" />
      <EdgeRailRow hostId={hostId} edge="bottom" />
      <EdgeRailRow
        hostId={hostId}
        edge="left"
        topOffsetPx={edgeFlags.top ? 36 : 4}
        bottomOffsetPx={edgeFlags.bottom ? 36 : 4}
      />
      <EdgeRailRow
        hostId={hostId}
        edge="right"
        topOffsetPx={edgeFlags.top ? 36 : 4}
        bottomOffsetPx={edgeFlags.bottom ? 36 : 4}
      />

      {floatingWidgets.length > 0 && (
        <div className="pointer-events-none absolute inset-1 z-20">
          {floatingWidgets.map((w) => (
            <div
              key={w.widgetId}
              className="pointer-events-none absolute w-max max-w-full"
              style={{
                left: `${w.rx * 100}%`,
                top: `${w.ry * 100}%`,
                transform: `translate(-${w.rx * 100}%, -${w.ry * 100}%)`,
              }}
            >
              <OverlayWidgetPill
                widgetId={w.widgetId}
                orientation="horizontal"
                collapsed={w.collapsed}
              />
            </div>
          ))}
        </div>
      )}

      {activeTarget && activeDrag && (
        <DropZonePreview target={activeTarget} floatingSize={activeDrag.floatingSize} />
      )}
    </>
  );
}

/**
 * Overlay Host Surface wrapping either the open Board Stage (`hostId="stage"`) or any
 * FlexLayout Panel (`hostId="panel:<tabId>"`).
 * Lets overlay widgets dock inside & on top of any edge/corner OR free-float inside the host.
 */
export function OverlayHostSurface({
  hostId,
  passthrough = false,
  children,
}: {
  hostId: OverlaySurfaceHostId;
  /** True for the transparent click-through `board-spacer` stage surface. */
  passthrough?: boolean;
  children?: ReactNode;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const { registerHost } = useOverlayDrag();

  // Primitive selector so this wrapper ONLY re-renders when THIS host's docked edges change
  const edgeMask = useWorkbenchStore((s) => {
    if (passthrough) return 0;
    const f = getHostDockedEdgeFlags(s.overlayWidgets, hostId);
    return (f.top ? 1 : 0) | (f.bottom ? 2 : 0) | (f.left ? 4 : 0) | (f.right ? 8 : 0);
  });

  useEffect(() => {
    registerHost(hostId, hostRef.current);
    return () => registerHost(hostId, null);
  }, [hostId, registerHost]);

  return (
    <div
      ref={hostRef}
      data-overlay-host={hostId}
      data-has-overlay-top={(edgeMask & 1) !== 0 ? 'true' : undefined}
      data-has-overlay-bottom={(edgeMask & 2) !== 0 ? 'true' : undefined}
      data-has-overlay-left={(edgeMask & 4) !== 0 ? 'true' : undefined}
      data-has-overlay-right={(edgeMask & 8) !== 0 ? 'true' : undefined}
      className={
        passthrough
          ? 'pointer-events-none relative h-full w-full flex-1 bg-transparent'
          : 'minotaur-overlay-host'
      }
    >
      {children}
      <OverlayHostChrome hostId={hostId} />
    </div>
  );
}
