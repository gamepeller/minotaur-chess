import { createContext, useContext } from 'react';
import type { PanelId, WidgetId } from './panelRegistry';

export interface WorkspaceActions {
  openPanel: (
    panelId: PanelId,
    options?: { config?: Record<string, unknown>; forceNewInstance?: boolean },
  ) => void;
  updateTabConfig: (tabId: string, patch: Record<string, unknown>) => void;
  highlightPanel: (panelId: PanelId | null) => void;
  highlightWidget: (widgetId: WidgetId | null) => void;
}

const NOOP_ACTIONS: WorkspaceActions = {
  openPanel: () => {},
  updateTabConfig: () => {},
  highlightPanel: () => {},
  highlightWidget: () => {},
};

export const WorkspaceActionsContext = createContext<WorkspaceActions>(NOOP_ACTIONS);

export function useWorkspaceActions(): WorkspaceActions {
  return useContext(WorkspaceActionsContext);
}
