import { createStore, type StoreApi } from 'zustand';
import { DEFAULT_HUD_CONFIG, type HudConfig, sanitizeHudConfig } from '../minotaur/layerRegistry';
import {
  buildWorkbenchPreset,
  parseWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
  WORKSPACE_SCHEMA_VERSION,
  type WorkspaceSnapshot,
} from '../workspace/layoutModel';
import { createAnalysisSlice } from './slices/analysisSlice';
import { createEngineSlice } from './slices/engineSlice';
import { createGameSlice } from './slices/gameSlice';
import { createHudSlice } from './slices/hudSlice';
import type {
  EngineChannelStatus,
  SpacerRect,
  WorkbenchPersistenceHelpers,
  WorkbenchState,
} from './slices/types';
import { createWorkspaceSlice } from './slices/workspaceSlice';

export type { EngineChannelStatus, SpacerRect, WorkbenchState };

const STORAGE_KEYS = {
  hudConfig: 'minotaur:hud-config:v2',
  workspace: 'minotaur:workspace:v2',
  legacyWorkspaceV1: 'minotaur:workspace:v1',
} as const;

function loadPersistedHudConfig(persist: boolean): HudConfig {
  if (!persist || typeof window === 'undefined') {
    return DEFAULT_HUD_CONFIG;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.hudConfig);
    if (!raw) return DEFAULT_HUD_CONFIG;
    return sanitizeHudConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_HUD_CONFIG;
  }
}

function savePersistedHudConfig(persist: boolean, config: HudConfig): void {
  if (!persist || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.hudConfig, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors.
  }
}

function loadPersistedWorkspace(persist: boolean): WorkspaceSnapshot {
  if (!persist || typeof window === 'undefined') {
    return buildWorkbenchPreset();
  }
  try {
    const raw =
      window.localStorage.getItem(STORAGE_KEYS.workspace) ??
      window.localStorage.getItem(STORAGE_KEYS.legacyWorkspaceV1);
    if (!raw) return buildWorkbenchPreset();
    const parsed = parseWorkspaceSnapshot(raw);
    return parsed.ok ? parsed.snapshot : buildWorkbenchPreset();
  } catch {
    return buildWorkbenchPreset();
  }
}

function savePersistedWorkspace(
  persist: boolean,
  state: Pick<
    WorkbenchState,
    'workspacePresetId' | 'flexLayoutJson' | 'overlayWidgets' | 'boardStage'
  >,
): void {
  if (!persist || typeof window === 'undefined') return;
  try {
    const text = serializeWorkspaceSnapshot({
      version: WORKSPACE_SCHEMA_VERSION,
      presetId: state.workspacePresetId,
      flexLayout: state.flexLayoutJson,
      widgets: state.overlayWidgets,
      board: state.boardStage,
    });
    window.localStorage.setItem(STORAGE_KEYS.workspace, text);
  } catch {
    // Ignore storage quota errors.
  }
}

export interface CreateWorkbenchStoreOptions {
  persist?: boolean;
}

export function createWorkbenchStore(
  options: CreateWorkbenchStoreOptions = {},
): StoreApi<WorkbenchState> {
  const persist = options.persist ?? false;
  const helpers: WorkbenchPersistenceHelpers = {
    persist,
    initialWorkspace: loadPersistedWorkspace(persist),
    loadHudConfig: () => loadPersistedHudConfig(persist),
    saveHudConfig: (config) => savePersistedHudConfig(persist, config),
    persistWorkspaceFrom: (state) => savePersistedWorkspace(persist, state),
  };

  return createStore<WorkbenchState>((...args) => ({
    ...createGameSlice(...args),
    ...createAnalysisSlice(...args),
    ...createHudSlice(helpers)(...args),
    ...createWorkspaceSlice(helpers)(...args),
    ...createEngineSlice(...args),
  }));
}

/** Singleton browser workbench store with localStorage persistence enabled. */
export const workbenchStore = createWorkbenchStore({ persist: true });
