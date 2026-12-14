import { isPieceSetId, type PieceSetId } from '@minotaur-chess/hud';
import { createStore, type StoreApi } from 'zustand';
import { DEFAULT_HUD_PIPELINE_CONFIG } from '../hud-engine/presets';
import { type HudPipelineConfig, sanitizeHudPipelineConfig } from '../hud-engine/techniques';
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
  hudConfig: 'minotaur:hud-pipeline:v3',
  pieceSet: 'minotaur:piece-set:v1',
  reducedMotion: 'minotaur:reduced-motion:v1',
  workspace: 'minotaur:workspace:v2',
  legacyWorkspaceV1: 'minotaur:workspace:v1',
} as const;

function loadPersistedHudConfig(persist: boolean): HudPipelineConfig {
  if (!persist || typeof window === 'undefined') {
    return DEFAULT_HUD_PIPELINE_CONFIG;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.hudConfig);
    if (!raw) return DEFAULT_HUD_PIPELINE_CONFIG;
    return sanitizeHudPipelineConfig(JSON.parse(raw));
  } catch {
    return DEFAULT_HUD_PIPELINE_CONFIG;
  }
}

function savePersistedHudConfig(persist: boolean, config: HudPipelineConfig): void {
  if (!persist || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.hudConfig, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors.
  }
}

function loadPersistedPieceSet(persist: boolean): PieceSetId {
  if (!persist || typeof window === 'undefined') return 'chessnut';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.pieceSet);
    return isPieceSetId(raw) ? raw : 'chessnut';
  } catch {
    return 'chessnut';
  }
}

function savePersistedPieceSet(persist: boolean, pieceSet: PieceSetId): void {
  if (!persist || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.pieceSet, pieceSet);
  } catch {
    // Ignore storage quota errors.
  }
}

function loadPersistedReducedMotion(persist: boolean): boolean {
  if (!persist || typeof window === 'undefined') return false;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.reducedMotion);
    if (raw === 'true') return true;
    if (raw === 'false') return false;
    return false;
  } catch {
    return false;
  }
}

function savePersistedReducedMotion(persist: boolean, reduced: boolean): void {
  if (!persist || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.reducedMotion, String(reduced));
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
    loadPieceSet: () => loadPersistedPieceSet(persist),
    savePieceSet: (pieceSet) => savePersistedPieceSet(persist, pieceSet),
    loadReducedMotion: () => loadPersistedReducedMotion(persist),
    saveReducedMotion: (reduced) => savePersistedReducedMotion(persist, reduced),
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
