import {
  buildWorkbenchPreset,
  clampSovereignBoardPx,
  getWorkspacePreset,
  normalizeFlexLayoutJson,
  parseWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
  WORKSPACE_SCHEMA_VERSION,
} from '../../workspace/layoutModel';
import {
  applyOverlayDrop,
  dockOverlayToStage,
  dockOverlayToTopRail,
  hideOverlayWidgetInLayout,
  reconcileOverlayHosts,
  toggleOverlayWidgetCollapsed,
} from '../../workspace/overlayWidgets';
import type { WorkbenchPersistenceHelpers, WorkbenchSliceCreator, WorkspaceSlice } from './types';

export function createWorkspaceSlice(
  helpers: WorkbenchPersistenceHelpers,
): WorkbenchSliceCreator<WorkspaceSlice> {
  const { initialWorkspace, persistWorkspaceFrom } = helpers;

  return (set, get) => ({
    boardStage: initialWorkspace.board,
    spacerRect: null,
    workspacePresetId: initialWorkspace.presetId,
    flexLayoutJson: initialWorkspace.flexLayout,
    overlayWidgets: initialWorkspace.widgets,
    layoutRevision: 0,

    setBoardSizePx: (sizePx) => {
      const clamped = clampSovereignBoardPx(sizePx);
      set((state) => {
        const nextState = {
          ...state,
          boardStage: { ...state.boardStage, sizePx: clamped },
        };
        persistWorkspaceFrom(nextState);
        return { boardStage: nextState.boardStage };
      });
    },

    setPinToCenter: (pinToCenter) => {
      set((state) => {
        const nextState = {
          ...state,
          boardStage: { ...state.boardStage, pinToCenter },
        };
        persistWorkspaceFrom(nextState);
        return { boardStage: nextState.boardStage };
      });
    },

    setEvalBarMode: (evalBarMode) => {
      set((state) => {
        const nextState = {
          ...state,
          boardStage: { ...state.boardStage, evalBarMode },
        };
        persistWorkspaceFrom(nextState);
        return { boardStage: nextState.boardStage };
      });
    },

    setShowUciBar: (showUciBar) => {
      set((state) => {
        const nextState = {
          ...state,
          boardStage: { ...state.boardStage, showUciBar },
        };
        persistWorkspaceFrom(nextState);
        return { boardStage: nextState.boardStage };
      });
    },

    setShowOnePlyBar: (showOnePlyBar) => {
      set((state) => {
        const nextState = {
          ...state,
          boardStage: { ...state.boardStage, showOnePlyBar },
        };
        persistWorkspaceFrom(nextState);
        return { boardStage: nextState.boardStage };
      });
    },

    setShowMacroBar: (showMacroBar) => {
      set((state) => {
        const nextState = {
          ...state,
          boardStage: { ...state.boardStage, showMacroBar },
        };
        persistWorkspaceFrom(nextState);
        return { boardStage: nextState.boardStage };
      });
    },

    setShowColorComplexStrip: (showColorComplexStrip) => {
      set((state) => {
        const nextState = {
          ...state,
          boardStage: { ...state.boardStage, showColorComplexStrip },
        };
        persistWorkspaceFrom(nextState);
        return { boardStage: nextState.boardStage };
      });
    },

    setSpacerRect: (spacerRect) => set({ spacerRect }),

    commitFlexLayoutJson: (json, validTabIds) => {
      const normalized = normalizeFlexLayoutJson(json);
      set((state) => {
        const reconciledWidgets = validTabIds
          ? reconcileOverlayHosts(state.overlayWidgets, validTabIds)
          : state.overlayWidgets;
        const nextState = {
          ...state,
          flexLayoutJson: normalized,
          overlayWidgets: reconciledWidgets,
          workspacePresetId: 'custom' as const,
        };
        persistWorkspaceFrom(nextState);
        return {
          flexLayoutJson: normalized,
          overlayWidgets: reconciledWidgets,
          workspacePresetId: 'custom' as const,
        };
      });
    },

    applyWorkspacePreset: (presetId) => {
      const snap = getWorkspacePreset(presetId);
      set((state) => {
        const nextState = {
          ...state,
          workspacePresetId: snap.presetId,
          flexLayoutJson: snap.flexLayout,
          overlayWidgets: snap.widgets,
          boardStage: {
            ...snap.board,
            // Preserve user's explicit sovereign board size unless they explicitly reset!
            sizePx: state.boardStage.sizePx,
            pinToCenter: state.boardStage.pinToCenter,
          },
          layoutRevision: state.layoutRevision + 1,
        };
        persistWorkspaceFrom(nextState);
        return {
          workspacePresetId: nextState.workspacePresetId,
          flexLayoutJson: nextState.flexLayoutJson,
          overlayWidgets: nextState.overlayWidgets,
          boardStage: nextState.boardStage,
          layoutRevision: nextState.layoutRevision,
        };
      });
    },

    resetWorkspaceLayout: () => {
      const snap = buildWorkbenchPreset();
      set((state) => {
        const nextState = {
          ...state,
          workspacePresetId: snap.presetId,
          flexLayoutJson: snap.flexLayout,
          overlayWidgets: snap.widgets,
          boardStage: snap.board,
          layoutRevision: state.layoutRevision + 1,
        };
        persistWorkspaceFrom(nextState);
        return {
          workspacePresetId: nextState.workspacePresetId,
          flexLayoutJson: nextState.flexLayoutJson,
          overlayWidgets: nextState.overlayWidgets,
          boardStage: nextState.boardStage,
          layoutRevision: nextState.layoutRevision,
        };
      });
    },

    importWorkspaceJson: (jsonText) => {
      const res = parseWorkspaceSnapshot(jsonText);
      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      const snap = res.snapshot;
      set((state) => {
        const nextState = {
          ...state,
          workspacePresetId: snap.presetId,
          flexLayoutJson: snap.flexLayout,
          overlayWidgets: snap.widgets,
          boardStage: snap.board,
          layoutRevision: state.layoutRevision + 1,
        };
        persistWorkspaceFrom(nextState);
        return {
          workspacePresetId: nextState.workspacePresetId,
          flexLayoutJson: nextState.flexLayoutJson,
          overlayWidgets: nextState.overlayWidgets,
          boardStage: nextState.boardStage,
          layoutRevision: nextState.layoutRevision,
        };
      });
      return { ok: true };
    },

    exportWorkspaceJson: () => {
      const s = get();
      return serializeWorkspaceSnapshot({
        version: WORKSPACE_SCHEMA_VERSION,
        presetId: s.workspacePresetId,
        flexLayout: s.flexLayoutJson,
        widgets: s.overlayWidgets,
        board: s.boardStage,
      });
    },

    placeOverlayWidget: (widgetId, target) => {
      set((state) => {
        const overlayWidgets = applyOverlayDrop(state.overlayWidgets, widgetId, target);
        const nextState = {
          ...state,
          overlayWidgets,
          workspacePresetId: 'custom' as const,
        };
        persistWorkspaceFrom(nextState);
        return { overlayWidgets, workspacePresetId: 'custom' as const };
      });
    },

    dockWidgetToTopRail: (widgetId) => {
      set((state) => {
        const overlayWidgets = dockOverlayToTopRail(state.overlayWidgets, widgetId);
        const nextState = {
          ...state,
          overlayWidgets,
          workspacePresetId: 'custom' as const,
        };
        persistWorkspaceFrom(nextState);
        return { overlayWidgets, workspacePresetId: 'custom' as const };
      });
    },

    dockWidgetToStage: (widgetId, edge = 'top', align = 'start') => {
      set((state) => {
        const overlayWidgets = dockOverlayToStage(state.overlayWidgets, widgetId, edge, align);
        const nextState = {
          ...state,
          overlayWidgets,
          workspacePresetId: 'custom' as const,
        };
        persistWorkspaceFrom(nextState);
        return { overlayWidgets, workspacePresetId: 'custom' as const };
      });
    },

    hideOverlayWidget: (widgetId) => {
      set((state) => {
        const overlayWidgets = hideOverlayWidgetInLayout(state.overlayWidgets, widgetId);
        if (overlayWidgets === state.overlayWidgets) return state;
        const nextState = {
          ...state,
          overlayWidgets,
          workspacePresetId: 'custom' as const,
        };
        persistWorkspaceFrom(nextState);
        return { overlayWidgets, workspacePresetId: 'custom' as const };
      });
    },

    toggleOverlayWidgetCollapse: (widgetId) => {
      set((state) => {
        const overlayWidgets = toggleOverlayWidgetCollapsed(state.overlayWidgets, widgetId);
        if (overlayWidgets === state.overlayWidgets) return state;
        const nextState = {
          ...state,
          overlayWidgets,
          workspacePresetId: 'custom' as const,
        };
        persistWorkspaceFrom(nextState);
        return { overlayWidgets, workspacePresetId: 'custom' as const };
      });
    },
  });
}
