import {
  type Action,
  Actions,
  type BorderNode,
  type ILayoutApi,
  type ITabRenderValues,
  type ITabSetRenderValues,
  Layout,
  Model,
  TabNode,
  type TabSetNode,
} from 'flexlayout-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './flexlayoutTheme.css';
import { findPeekHotkeyByEvent, isEditableEventTarget } from '../hud-engine/peekHotkeys';
import { HudControlsPanel, VisualKeyPanel } from '../panels/HudPanels';
import {
  LiveContextPanel,
  MovePreviewPanel,
  PositionSummaryPanel,
  SquareReceiptPanel,
} from '../panels/TelemetryPanels';
import {
  BoardMirrorPanel,
  ColorComplexPanel,
  DisagreementEvalPanel,
  EngineSettingsPanel,
  MaiaPanel,
  OnePlyEvalPanel,
  PositionPanel,
  UciEnginePanel,
  UciEvalPanel,
} from '../panels/WorkbenchPanels';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';
import {
  BOARD_SPACER_TABSET_ID,
  collectModelTabIds,
  findTabsByComponent,
  guardFlexLayoutAction,
  openOrFocusPanelInModel,
  syncLiveModelAttributes,
} from './layoutModel';
import { OverlayDragProvider, OverlayHostSurface } from './OverlayWidgetSystem';
import { makePanelHostId } from './overlayWidgets';
import { isValidPanelId, type PanelId, type WidgetId } from './panelRegistry';
import { SovereignBoardLayer } from './SovereignBoardLayer';
import { TopDockRail } from './TopDockRail';
import { type WorkspaceActions, WorkspaceActionsContext } from './WorkspaceActionsContext';

function flexDomId(prefix: string, nodeId: string): string {
  return `${prefix}${nodeId.replace(/\s/g, '_')}`;
}

/**
 * Transparent click-through viewport surface rendered inside the empty `board-spacer` tabset.
 * - Measures its live bounding box (rAF-throttled, only when `pinToCenter` is off) so the
 *   Sovereign Board glides smoothly to the open spacer center with zero wasted re-renders.
 * - Acts as the `'stage'` OverlayHostSurface so overlay widgets can dock to any inner edge
 *   or float over the open board viewport while empty pixels pass clicks straight to Layer 0.
 */
function BoardSpacerViewport({
  stageContainerRef,
}: {
  stageContainerRef: React.RefObject<HTMLDivElement | null>;
}) {
  const storeApi = useWorkbenchStoreApi();
  const pinToCenter = useWorkbenchStore((s) => s.boardStage.pinToCenter);
  const probeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (pinToCenter) return;
    const el = probeRef.current;
    if (!el) return;

    let rafId: number | null = null;

    const flushRect = () => {
      rafId = null;
      const stage = stageContainerRef.current;
      const probe = probeRef.current;
      if (!stage || !probe) return;
      const stageBox = stage.getBoundingClientRect();
      const box = probe.getBoundingClientRect();
      const next = {
        left: Math.round(box.left - stageBox.left),
        top: Math.round(box.top - stageBox.top),
        width: Math.round(box.width),
        height: Math.round(box.height),
      };
      const prev = storeApi.getState().spacerRect;
      if (
        prev &&
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height
      ) {
        return;
      }
      storeApi.getState().setSpacerRect(next);
    };

    const scheduleRect = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(flushRect);
    };

    flushRect();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(scheduleRect);
    observer.observe(el);
    if (stageContainerRef.current) {
      observer.observe(stageContainerRef.current);
    }
    window.addEventListener('resize', scheduleRect);
    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      observer.disconnect();
      window.removeEventListener('resize', scheduleRect);
    };
  }, [pinToCenter, stageContainerRef, storeApi]);

  return (
    <div
      ref={probeRef}
      data-minotaur-board-spacer="true"
      className="pointer-events-none relative flex h-full w-full flex-1 bg-transparent"
    >
      <OverlayHostSurface hostId="stage" passthrough />
    </div>
  );
}

/**
 * Full-viewport Minotaur Chess dockable workbench:
 * - Slim Composable Top Dock Rail (~34px)
 * - Layer 0: Sovereign Global Board (fixed user-set size, Pin-to-Center toggle)
 * - Layer 1: `flexlayout-react` with transparent click-through `board-spacer`
 * - Per-Host Overlay Widget Layer: compact widgets that dock inside & on top of ANY panel,
 *   the Board Stage viewport, or the Top Rail, or free-float anywhere.
 */
export function WorkbenchShell() {
  const storeApi = useWorkbenchStoreApi();
  const layoutRevision = useWorkbenchStore((s) => s.layoutRevision);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const layoutRef = useRef<ILayoutApi>(null);
  const syncingRef = useRef(false);
  const highlightedPanelElsRef = useRef<HTMLElement[]>([]);
  const highlightedWidgetElsRef = useRef<HTMLElement[]>([]);

  const [model, setModel] = useState<Model>(() =>
    Model.fromJson(storeApi.getState().flexLayoutJson),
  );
  const modelRef = useRef(model);
  modelRef.current = model;

  // Rebuild live FlexLayout Model whenever a preset / import / reset bumps `layoutRevision`.
  const prevRevisionRef = useRef(layoutRevision);
  useEffect(() => {
    if (prevRevisionRef.current !== layoutRevision) {
      prevRevisionRef.current = layoutRevision;
      const nextModel = Model.fromJson(storeApi.getState().flexLayoutJson);
      modelRef.current = nextModel;
      setModel(nextModel);
    }
  }, [layoutRevision, storeApi]);

  const highlightPanel = useCallback((panelId: PanelId | null) => {
    for (const el of highlightedPanelElsRef.current) {
      el.classList.remove('minotaur-panel-highlight');
    }
    highlightedPanelElsRef.current = [];

    if (!panelId || typeof document === 'undefined') return;
    const tabs = findTabsByComponent(modelRef.current, panelId);
    const nextEls: HTMLElement[] = [];
    for (const tab of tabs) {
      const id = tab.getId();
      const tabBtn = document.getElementById(flexDomId('flexlayout-tabbutton-', id));
      if (tabBtn) {
        tabBtn.classList.add('minotaur-panel-highlight');
        nextEls.push(tabBtn);
      }
      const tabPanel = document.getElementById(flexDomId('flexlayout-tab-', id));
      if (tabPanel) {
        tabPanel.classList.add('minotaur-panel-highlight');
        nextEls.push(tabPanel);
      }
    }
    highlightedPanelElsRef.current = nextEls;
  }, []);

  const highlightWidget = useCallback((widgetId: WidgetId | null) => {
    for (const el of highlightedWidgetElsRef.current) {
      el.classList.remove('minotaur-widget-highlight');
    }
    highlightedWidgetElsRef.current = [];

    if (!widgetId || typeof document === 'undefined') return;
    const matches = document.querySelectorAll<HTMLElement>(
      `[data-overlay-widget="${widgetId}"], [data-top-rail-widget="${widgetId}"]`,
    );
    const nextEls: HTMLElement[] = [];
    for (const el of matches) {
      el.classList.add('minotaur-widget-highlight');
      nextEls.push(el);
    }
    highlightedWidgetElsRef.current = nextEls;
  }, []);

  useEffect(() => {
    return () => {
      for (const el of highlightedPanelElsRef.current) {
        el.classList.remove('minotaur-panel-highlight');
      }
      for (const el of highlightedWidgetElsRef.current) {
        el.classList.remove('minotaur-widget-highlight');
      }
    };
  }, []);

  // Global Hold-to-Peek hotkey listener (Tab, C, P, L, E)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || isEditableEventTarget(e.target)) return;
      const spec = findPeekHotkeyByEvent(e);
      if (!spec) return;
      if (spec.key === 'Tab') {
        e.preventDefault();
      }
      storeApi.getState().dispatchInteraction({
        type: 'PEEK_START',
        peek: {
          groupId: spec.peekGroupId,
          label: spec.label,
          techniqueIds: spec.techniqueIds,
        },
      });
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const spec = findPeekHotkeyByEvent(e);
      if (!spec) return;
      storeApi.getState().dispatchInteraction({
        type: 'PEEK_END',
        groupId: spec.peekGroupId,
      });
    };

    const handleBlur = () => {
      storeApi.getState().dispatchInteraction({ type: 'PEEK_END' });
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
    };
  }, [storeApi]);

  const handleAction = useCallback((action: Action) => {
    return guardFlexLayoutAction(modelRef.current, action);
  }, []);

  const handleModelChange = useCallback(
    (nextModel: Model, action: Action) => {
      // Skip 60Hz intermediate splitter-drag frames — only serialize & persist once the user releases!
      if (action.isAdjusting()) return;
      if (syncingRef.current) return;
      syncingRef.current = true;
      try {
        syncLiveModelAttributes(nextModel);
      } finally {
        syncingRef.current = false;
      }
      storeApi.getState().commitFlexLayoutJson(nextModel.toJson(), collectModelTabIds(nextModel));
    },
    [storeApi],
  );

  const openPanel = useCallback(
    (
      panelId: PanelId,
      options?: { config?: Record<string, unknown>; forceNewInstance?: boolean },
    ) => {
      openOrFocusPanelInModel(modelRef.current, panelId, options);
      storeApi
        .getState()
        .commitFlexLayoutJson(modelRef.current.toJson(), collectModelTabIds(modelRef.current));
    },
    [storeApi],
  );

  const updateTabConfig = useCallback(
    (tabId: string, patch: Record<string, unknown>) => {
      const node = modelRef.current.getNodeById(tabId);
      if (!(node instanceof TabNode)) return;
      const existing = (node.getConfig() as Record<string, unknown> | undefined) ?? {};
      modelRef.current.doAction(
        Actions.updateNodeAttributes(tabId, {
          config: { ...existing, ...patch },
        }),
      );
      storeApi
        .getState()
        .commitFlexLayoutJson(modelRef.current.toJson(), collectModelTabIds(modelRef.current));
    },
    [storeApi],
  );

  const workspaceActions = useMemo<WorkspaceActions>(
    () => ({
      openPanel,
      updateTabConfig,
      highlightPanel,
      highlightWidget,
    }),
    [openPanel, updateTabConfig, highlightPanel, highlightWidget],
  );

  const factory = useCallback((node: TabNode) => {
    const component = node.getComponent();
    if (!isValidPanelId(component)) {
      return null;
    }

    let content: React.ReactNode;
    switch (component) {
      case 'position-summary':
        content = <PositionSummaryPanel />;
        break;
      case 'square-receipt': {
        const cfg = (node.getConfig() as { pinnedSquare?: string | null } | undefined) ?? {};
        content = (
          <SquareReceiptPanel
            tabId={node.getId()}
            pinnedSquare={typeof cfg.pinnedSquare === 'string' ? cfg.pinnedSquare : null}
          />
        );
        break;
      }
      case 'move-preview':
        content = <MovePreviewPanel />;
        break;
      case 'live-context':
        content = <LiveContextPanel />;
        break;
      case 'color-complex':
        content = <ColorComplexPanel />;
        break;
      case 'hud-controls':
        content = <HudControlsPanel />;
        break;
      case 'visual-key':
        content = <VisualKeyPanel />;
        break;
      case 'board-mirror':
        content = <BoardMirrorPanel tabId={node.getId()} />;
        break;
      case 'eval-disagreement':
        content = <DisagreementEvalPanel />;
        break;
      case 'eval-uci':
        content = <UciEvalPanel />;
        break;
      case 'eval-1ply':
        content = <OnePlyEvalPanel />;
        break;
      case 'position':
        content = <PositionPanel />;
        break;
      case 'uci-engine':
        content = <UciEnginePanel />;
        break;
      case 'maia':
        content = <MaiaPanel />;
        break;
      case 'engine-settings':
        content = <EngineSettingsPanel />;
        break;
    }

    // Every FlexLayout panel automatically hosts overlay widgets inside & on top of itself!
    return (
      <OverlayHostSurface hostId={makePanelHostId(node.getId())}>{content}</OverlayHostSurface>
    );
  }, []);

  const handleTabSetPlaceHolder = useCallback((node: TabSetNode) => {
    if (node.getId() === BOARD_SPACER_TABSET_ID) {
      return <BoardSpacerViewport stageContainerRef={stageContainerRef} />;
    }
    return null;
  }, []);

  const handleRenderTab = useCallback((node: TabNode, renderValues: ITabRenderValues) => {
    const comp = node.getComponent();
    if (comp === 'square-receipt') {
      const cfg = (node.getConfig() as { pinnedSquare?: string | null } | undefined) ?? {};
      if (typeof cfg.pinnedSquare === 'string') {
        renderValues.content = (
          <span className="inline-flex items-center gap-1">
            <span>Receipt</span>
            <span className="rounded-xs bg-amber-950/90 px-1 font-mono text-[9px] text-amber-300">
              {cfg.pinnedSquare}
            </span>
          </span>
        );
      }
    }
  }, []);

  const handleRenderTabSet = useCallback(
    (_node: TabSetNode | BorderNode, _renderValues: ITabSetRenderValues) => {
      // Reserved for future tabset-level quick actions (e.g., Phase 1.4 link groups).
    },
    [],
  );

  return (
    <WorkspaceActionsContext.Provider value={workspaceActions}>
      <OverlayDragProvider>
        <div className="minotaur-workbench flex h-screen w-screen flex-col overflow-hidden bg-[#111114] text-neutral-100">
          <TopDockRail />

          <div ref={stageContainerRef} className="relative min-h-0 flex-1 overflow-hidden">
            {/* Layer 0: Sovereign Global Board (fixed user-set size, Pin-to-Center toggle) */}
            <SovereignBoardLayer />

            {/* Layer 1: Dockable FlexLayout Workbench (transparent click-through board-spacer) */}
            <div className="pointer-events-none absolute inset-0 z-10">
              <Layout
                ref={layoutRef}
                model={model}
                factory={factory}
                onAction={handleAction}
                onModelChange={handleModelChange}
                onTabSetPlaceHolder={handleTabSetPlaceHolder}
                onRenderTab={handleRenderTab}
                onRenderTabSet={handleRenderTabSet}
                invalidateTabContentOnParentRender={false}
                realtimeResize={true}
                tabDragSpeed={0.01}
              />
            </div>
          </div>
        </div>
      </OverlayDragProvider>
    </WorkspaceActionsContext.Provider>
  );
}
