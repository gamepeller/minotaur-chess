import { createStore, type StoreApi } from 'zustand';
import {
  loadBoardColors,
  saveBoardColors,
  type BoardColors,
  type BoardOrientation,
} from '@minotaur-chess/hud';
import type { MovePreview, PositionTelemetry } from '@minotaur-chess/telemetry';
import type { IJsonModel } from 'flexlayout-react';
import {
  clampUciSearchDepth,
  getEngineConfig,
  resetEngineConfigOverrides,
  saveEngineConfigOverrides,
  type EngineRuntimeConfig,
} from '../engines/engineConfig';
import {
  EMPTY_UCI_EVAL_SNAPSHOT,
  type EngineLoadStatus,
  type MaiaEloLevel,
  type MaiaMovePrediction,
  type UciEvalSnapshot,
} from '../engines/engineTypes';
import {
  applyMoveToState,
  createGamePositionState,
  createInitialGamePositionState,
  undoMoveInState,
  type GamePositionState,
} from '../game/gamePositionState';
import type { RandomPositionResult, RandomPositionSource } from '../game/randomFenClient';
import {
  buildMinotaurBoardModel,
  type MinotaurBoardModel,
} from '../minotaur/hudAdapter';
import {
  INITIAL_INTERACTION_STATE,
  reduceInteraction,
  type InteractionEvent,
  type InteractionState,
} from '../minotaur/interactionFsm';
import {
  createHudConfigFromPreset,
  DEFAULT_HUD_CONFIG,
  sanitizeHudConfig,
  setHudEnabled,
  setHudGroupEnabled,
  toggleHudCue,
  type HudConfig,
  type HudCueId,
  type HudLayerGroupId,
  type HudPresetId,
} from '../minotaur/layerRegistry';
import { TELEMETRY_PRESET_POSITIONS } from '../minotaur/presetPositions';
import {
  buildWorkbenchPreset,
  clampSovereignBoardPx,
  getWorkspacePreset,
  normalizeFlexLayoutJson,
  parseWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
  WORKSPACE_SCHEMA_VERSION,
  type BoardStageSettings,
  type WorkspacePresetId,
  type WorkspaceSnapshot,
} from '../workspace/layoutModel';
import {
  applyOverlayDrop,
  dockOverlayToStage,
  dockOverlayToTopRail,
  hideOverlayWidgetInLayout,
  reconcileOverlayHosts,
  toggleOverlayWidgetCollapsed,
  type OverlayAlign,
  type OverlayDropTarget,
  type OverlayEdge,
  type OverlayWidgetLayout,
} from '../workspace/overlayWidgets';
import type { WidgetId } from '../workspace/panelRegistry';

const STORAGE_KEYS = {
  hudConfig: 'minotaur:hud-config:v2',
  workspace: 'minotaur:workspace:v2',
  legacyWorkspaceV1: 'minotaur:workspace:v1',
} as const;

export interface EngineChannelStatus {
  status: EngineLoadStatus;
  label: string | null;
  error: string | null;
  version: number;
}

const INITIAL_ENGINE_CHANNEL: EngineChannelStatus = {
  status: 'idle',
  label: null,
  error: null,
  version: 0,
};

export interface SpacerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface WorkbenchState {
  // --- Game & Position ---
  game: GamePositionState;
  selectedPreset: string;
  fenNotice: string | null;
  moveError: string | null;
  randomSource: RandomPositionSource;
  randomMeta: RandomPositionResult | null;
  pendingMaiaReplyFen: string | null;

  // --- Telemetry & Ariadne Analysis ---
  telemetry: PositionTelemetry | null;
  boardModel: MinotaurBoardModel | null;
  dragPreview: MovePreview | null;
  lastMovePreview: MovePreview | null;

  // --- Interaction FSM ---
  interaction: InteractionState;

  // --- HUD & Visual Preferences ---
  orientation: BoardOrientation;
  boardColors: BoardColors;
  hudConfig: HudConfig;

  // --- Sovereign Board Stage, FlexLayout & Overlay Widgets ---
  boardStage: BoardStageSettings;
  spacerRect: SpacerRect | null;
  workspacePresetId: WorkspacePresetId | 'custom';
  flexLayoutJson: IJsonModel;
  overlayWidgets: OverlayWidgetLayout;
  /** Incremented whenever a preset/import/reset replaces the FlexLayout Model cleanly. */
  layoutRevision: number;

  // --- Black-Box Engines ---
  engineConfig: EngineRuntimeConfig;
  configRevision: number;
  uciChannel: EngineChannelStatus;
  maiaChannel: EngineChannelStatus;
  uciEval: UciEvalSnapshot;
  showEngineHints: boolean;
  maiaAutoMove: boolean;
  maiaElo: MaiaEloLevel;
  maiaPredictions: { fen: string | null; moves: MaiaMovePrediction[] };
  isMaiaInferring: boolean;
  maiaInferenceError: string | null;

  // --- Game Actions ---
  playMove: (
    move: { from: string; to: string; promotion?: string },
    options?: { triggerMaiaAutoReply?: boolean },
  ) => boolean;
  undoMove: () => boolean;
  resetGame: () => void;
  loadFenPosition: (
    fen: string,
    presetId?: string,
    meta?: RandomPositionResult | null,
  ) => { ok: true } | { ok: false; error: string };
  selectPresetPosition: (presetId: string) => void;
  setRandomSource: (source: RandomPositionSource) => void;
  clearMoveError: () => void;
  setPendingMaiaReplyFen: (fen: string | null) => void;

  // --- Analysis Actions (driven by Headless Engine Controllers) ---
  setTelemetry: (telemetry: PositionTelemetry | null) => void;
  setDragPreview: (preview: MovePreview | null) => void;
  setUciChannel: (next: EngineChannelStatus) => void;
  setMaiaChannel: (next: EngineChannelStatus) => void;
  setUciEval: (next: UciEvalSnapshot | ((prev: UciEvalSnapshot) => UciEvalSnapshot)) => void;
  setMaiaPredictions: (fen: string | null, moves: MaiaMovePrediction[]) => void;
  setMaiaInferring: (inferring: boolean) => void;
  setMaiaInferenceError: (error: string | null) => void;

  // --- Interaction Actions ---
  dispatchInteraction: (event: InteractionEvent) => void;

  // --- HUD & Board Preferences ---
  flipOrientation: () => void;
  setOrientation: (orientation: BoardOrientation) => void;
  setBoardColors: (colors: BoardColors) => void;
  setHudMasterEnabled: (enabled: boolean) => void;
  applyHudPreset: (presetId: HudPresetId) => void;
  toggleHudCueById: (cueId: HudCueId) => void;
  setHudGroupEnabledById: (groupId: HudLayerGroupId, enabled: boolean) => void;

  // --- Sovereign Board Stage, Workspace & Overlay Widget Actions ---
  setBoardSizePx: (sizePx: number) => void;
  setPinToCenter: (pin: boolean) => void;
  setShowUciBar: (show: boolean) => void;
  setShowOnePlyBar: (show: boolean) => void;
  setSpacerRect: (rect: SpacerRect | null) => void;
  commitFlexLayoutJson: (json: IJsonModel, validTabIds?: ReadonlySet<string>) => void;
  applyWorkspacePreset: (presetId: WorkspacePresetId) => void;
  resetWorkspaceLayout: () => void;
  importWorkspaceJson: (jsonText: string) => { ok: true } | { ok: false; error: string };
  exportWorkspaceJson: () => string;
  placeOverlayWidget: (widgetId: WidgetId, target: OverlayDropTarget) => void;
  dockWidgetToTopRail: (widgetId: WidgetId) => void;
  dockWidgetToStage: (widgetId: WidgetId, edge?: OverlayEdge, align?: OverlayAlign) => void;
  hideOverlayWidget: (widgetId: WidgetId) => void;
  toggleOverlayWidgetCollapse: (widgetId: WidgetId) => void;

  // --- Engine Config & Sparring Toggles ---
  setShowEngineHints: (show: boolean) => void;
  setMaiaAutoMove: (enabled: boolean) => void;
  setMaiaElo: (elo: MaiaEloLevel) => void;
  saveEngineConfig: (draft: EngineRuntimeConfig) => { urlsChanged: boolean };
  resetEngineConfig: () => void;
}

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
  const initialWorkspace = loadPersistedWorkspace(persist);

  const persistWorkspaceFrom = (s: WorkbenchState) => {
    savePersistedWorkspace(persist, {
      workspacePresetId: s.workspacePresetId,
      flexLayoutJson: s.flexLayoutJson,
      overlayWidgets: s.overlayWidgets,
      boardStage: s.boardStage,
    });
  };

  return createStore<WorkbenchState>((set, get) => ({
    game: createInitialGamePositionState(),
    selectedPreset: 'startpos',
    fenNotice: null,
    moveError: null,
    randomSource: 'lichess-game',
    randomMeta: null,
    pendingMaiaReplyFen: null,

    telemetry: null,
    boardModel: null,
    dragPreview: null,
    lastMovePreview: null,

    interaction: INITIAL_INTERACTION_STATE,

    orientation: 'white',
    boardColors: loadBoardColors(),
    hudConfig: loadPersistedHudConfig(persist),

    boardStage: initialWorkspace.board,
    spacerRect: null,
    workspacePresetId: initialWorkspace.presetId,
    flexLayoutJson: initialWorkspace.flexLayout,
    overlayWidgets: initialWorkspace.widgets,
    layoutRevision: 0,

    engineConfig: getEngineConfig(),
    configRevision: 0,
    uciChannel: INITIAL_ENGINE_CHANNEL,
    maiaChannel: INITIAL_ENGINE_CHANNEL,
    uciEval: EMPTY_UCI_EVAL_SNAPSHOT,
    showEngineHints: true,
    maiaAutoMove: false,
    maiaElo: 1500,
    maiaPredictions: { fen: null, moves: [] },
    isMaiaInferring: false,
    maiaInferenceError: null,

    playMove: (move, opts) => {
      const current = get();
      const transition = applyMoveToState(current.game, {
        from: move.from,
        to: move.to,
        promotion: move.promotion ?? 'q',
      });

      if (!transition.ok) {
        if (transition.kind === 'error') {
          set({ moveError: `Could not execute move: ${transition.message}` });
        }
        return false;
      }

      const nextIsOver = transition.state.terminalOutcome !== null;
      const shouldScheduleMaia =
        (opts?.triggerMaiaAutoReply ?? false) && current.maiaAutoMove && !nextIsOver;

      set({
        game: transition.state,
        moveError: null,
        fenNotice: null,
        dragPreview: null,
        pendingMaiaReplyFen: shouldScheduleMaia ? transition.state.fen : null,
        interaction: reduceInteraction(current.interaction, { type: 'POSITION_CHANGED' }),
      });
      return true;
    },

    undoMove: () => {
      const current = get();
      const result = undoMoveInState(current.game);
      if (!result.ok) {
        if (result.kind === 'error') {
          set({ moveError: `Could not undo move: ${result.message}` });
        }
        return false;
      }
      set({
        game: result.state,
        moveError: null,
        fenNotice: null,
        dragPreview: null,
        pendingMaiaReplyFen: null,
        interaction: reduceInteraction(current.interaction, { type: 'POSITION_CHANGED' }),
      });
      return true;
    },

    resetGame: () => {
      const current = get();
      set({
        game: createInitialGamePositionState(),
        selectedPreset: 'startpos',
        randomMeta: null,
        fenNotice: null,
        moveError: null,
        dragPreview: null,
        lastMovePreview: null,
        pendingMaiaReplyFen: null,
        interaction: reduceInteraction(current.interaction, {
          type: 'POSITION_CHANGED',
          clearLastHovered: true,
        }),
      });
    },

    loadFenPosition: (fen, presetId = 'custom', meta = null) => {
      const loaded = createGamePositionState(fen);
      if (!loaded.ok) {
        return { ok: false, error: loaded.error };
      }

      const combinedNotes = [
        ...(meta?.sanitizedNotes ?? []),
        ...loaded.sanitizedNotes,
      ].filter((note, idx, arr) => arr.indexOf(note) === idx);

      const current = get();
      set({
        game: loaded.state,
        selectedPreset: presetId,
        randomMeta: meta,
        moveError: null,
        dragPreview: null,
        lastMovePreview: null,
        pendingMaiaReplyFen: null,
        fenNotice:
          combinedNotes.length > 0 ? `Auto-corrected FEN: ${combinedNotes.join('; ')}.` : null,
        interaction: reduceInteraction(current.interaction, {
          type: 'POSITION_CHANGED',
          clearLastHovered: true,
        }),
      });
      return { ok: true };
    },

    selectPresetPosition: (presetId) => {
      const preset = TELEMETRY_PRESET_POSITIONS.find((p) => p.id === presetId);
      if (!preset) return;
      const res = get().loadFenPosition(preset.fen, preset.id, null);
      if (!res.ok) {
        set({ moveError: `Failed to load preset "${preset.label}": ${res.error}` });
      }
    },

    setRandomSource: (randomSource) => set({ randomSource }),
    clearMoveError: () => set({ moveError: null }),
    setPendingMaiaReplyFen: (pendingMaiaReplyFen) => set({ pendingMaiaReplyFen }),

    setTelemetry: (telemetry) => {
      const { orientation } = get();
      set({
        telemetry,
        boardModel: buildMinotaurBoardModel(telemetry, orientation),
      });
    },

    setDragPreview: (dragPreview) => {
      set((state) => ({
        dragPreview,
        lastMovePreview: dragPreview ?? state.lastMovePreview,
      }));
    },

    setUciChannel: (uciChannel) => set({ uciChannel }),
    setMaiaChannel: (maiaChannel) => set({ maiaChannel }),

    setUciEval: (next) => {
      set((state) => ({
        uciEval: typeof next === 'function' ? next(state.uciEval) : next,
      }));
    },

    setMaiaPredictions: (fen, moves) => set({ maiaPredictions: { fen, moves } }),
    setMaiaInferring: (isMaiaInferring) => set({ isMaiaInferring }),
    setMaiaInferenceError: (maiaInferenceError) => set({ maiaInferenceError }),

    dispatchInteraction: (event) => {
      set((state) => {
        const next = reduceInteraction(state.interaction, event);
        return next === state.interaction ? state : { interaction: next };
      });
    },

    flipOrientation: () => {
      const nextOrientation: BoardOrientation = get().orientation === 'white' ? 'black' : 'white';
      get().setOrientation(nextOrientation);
    },

    setOrientation: (orientation) => {
      const { telemetry } = get();
      set({
        orientation,
        boardModel: buildMinotaurBoardModel(telemetry, orientation),
      });
    },

    setBoardColors: (boardColors) => {
      if (persist) saveBoardColors(boardColors);
      set({ boardColors });
    },

    setHudMasterEnabled: (enabled) => {
      const next = setHudEnabled(get().hudConfig, enabled);
      savePersistedHudConfig(persist, next);
      set({ hudConfig: next });
    },

    applyHudPreset: (presetId) => {
      const next = createHudConfigFromPreset(presetId);
      savePersistedHudConfig(persist, next);
      set({ hudConfig: next });
    },

    toggleHudCueById: (cueId) => {
      const next = toggleHudCue(get().hudConfig, cueId);
      savePersistedHudConfig(persist, next);
      set({ hudConfig: next });
    },

    setHudGroupEnabledById: (groupId, enabled) => {
      const next = setHudGroupEnabled(get().hudConfig, groupId, enabled);
      savePersistedHudConfig(persist, next);
      set({ hudConfig: next });
    },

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

    setShowEngineHints: (showEngineHints) => {
      set((state) => ({
        showEngineHints,
        interaction: !showEngineHints
          ? reduceInteraction(state.interaction, { type: 'MAIA_HOVER', move: null })
          : state.interaction,
      }));
    },

    setMaiaAutoMove: (maiaAutoMove) => {
      set((state) => ({
        maiaAutoMove,
        pendingMaiaReplyFen: maiaAutoMove ? state.pendingMaiaReplyFen : null,
      }));
    },

    setMaiaElo: (maiaElo) => set({ maiaElo }),

    saveEngineConfig: (draft) => {
      const current = get().engineConfig;
      const next = saveEngineConfigOverrides({
        telemetryWasmUrl: draft.telemetryWasmUrl,
        uciEngineJsUrl: draft.uciEngineJsUrl,
        uciEngineWasmUrl: draft.uciEngineWasmUrl,
        uciSearchDepth: clampUciSearchDepth(draft.uciSearchDepth),
        maiaModelUrl: draft.maiaModelUrl,
        onnxWasmBaseUrl: draft.onnxWasmBaseUrl,
      });
      const urlsChanged =
        next.telemetryWasmUrl !== current.telemetryWasmUrl ||
        next.uciEngineJsUrl !== current.uciEngineJsUrl ||
        next.uciEngineWasmUrl !== current.uciEngineWasmUrl ||
        next.maiaModelUrl !== current.maiaModelUrl ||
        next.onnxWasmBaseUrl !== current.onnxWasmBaseUrl;

      set((state) => ({
        engineConfig: next,
        configRevision: urlsChanged ? state.configRevision + 1 : state.configRevision,
      }));
      return { urlsChanged };
    },

    resetEngineConfig: () => {
      const next = resetEngineConfigOverrides();
      set((state) => ({
        engineConfig: next,
        configRevision: state.configRevision + 1,
      }));
    },
  }));
}

/** Singleton browser workbench store with localStorage persistence enabled. */
export const workbenchStore = createWorkbenchStore({ persist: true });
