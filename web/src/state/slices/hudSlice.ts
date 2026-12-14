import {
  type BoardOrientation,
  DEFAULT_BOARD_COLORS,
  loadBoardColors,
  saveBoardColors,
} from '@minotaur-chess/hud';
import {
  createHudConfigFromPreset,
  setHudMasterEnabledInConfig,
  setTechniqueGroupEnabledInConfig,
  setTechniqueParamInConfig,
  toggleTechniqueInConfig,
} from '../../hud-engine/presets';
import {
  parseHudPipelineConfigJson,
  serializeHudPipelineConfig,
} from '../../hud-engine/techniques';
import { INITIAL_INTERACTION_STATE, reduceInteraction } from '../../minotaur/interactionFsm';
import type { HudSlice, WorkbenchPersistenceHelpers, WorkbenchSliceCreator } from './types';

const BOARD_COLORS_STORAGE_KEY = 'minotaur:board-colors:v1';

export function createHudSlice(
  helpers: WorkbenchPersistenceHelpers,
): WorkbenchSliceCreator<HudSlice> {
  return (set, get) => ({
    interaction: INITIAL_INTERACTION_STATE,
    orientation: 'white',
    boardColors: helpers.persist
      ? loadBoardColors(BOARD_COLORS_STORAGE_KEY)
      : { ...DEFAULT_BOARD_COLORS },
    pieceSet: helpers.loadPieceSet(),
    reducedMotion: helpers.loadReducedMotion(),
    hudConfig: helpers.loadHudConfig(),
    highlightMask: null,
    preRecallHudConfig: null,

    dispatchInteraction: (event) => {
      set((state) => {
        const next = reduceInteraction(state.interaction, event);
        return next === state.interaction ? state : { interaction: next };
      });
    },

    flipOrientation: () => {
      const nextOrientation: BoardOrientation = get().orientation === 'white' ? 'black' : 'white';
      set({ orientation: nextOrientation });
    },

    setBoardColors: (boardColors) => {
      if (helpers.persist) saveBoardColors(boardColors, BOARD_COLORS_STORAGE_KEY);
      set({ boardColors });
    },

    setPieceSet: (pieceSet) => {
      helpers.savePieceSet(pieceSet);
      set({ pieceSet });
    },

    setReducedMotion: (reducedMotion) => {
      helpers.saveReducedMotion(reducedMotion);
      set({ reducedMotion });
    },

    setHighlightMask: (highlightMask) => {
      set({ highlightMask });
    },

    setHudMasterEnabled: (enabled) => {
      const next = setHudMasterEnabledInConfig(get().hudConfig, enabled);
      helpers.saveHudConfig(next);
      set({ hudConfig: next });
    },

    applyHudPreset: (presetId) => {
      const currentConfig = get().hudConfig;
      const next = createHudConfigFromPreset(presetId);
      helpers.saveHudConfig(next);
      set((state) => ({
        hudConfig: next,
        preRecallHudConfig:
          presetId === 'active-recall'
            ? currentConfig.activePresetId !== 'active-recall'
              ? currentConfig
              : state.preRecallHudConfig
            : null,
      }));
    },

    toggleActiveRecallMode: () => {
      const state = get();
      if (state.hudConfig.activePresetId === 'active-recall') {
        const next = state.preRecallHudConfig ?? createHudConfigFromPreset('lab');
        helpers.saveHudConfig(next);
        set({ hudConfig: next, preRecallHudConfig: null });
      } else {
        const prev = state.hudConfig;
        const next = createHudConfigFromPreset('active-recall');
        helpers.saveHudConfig(next);
        set({ hudConfig: next, preRecallHudConfig: prev });
      }
    },

    toggleTechniqueById: (techniqueId) => {
      const next = toggleTechniqueInConfig(get().hudConfig, techniqueId);
      helpers.saveHudConfig(next);
      set({ hudConfig: next });
    },

    setTechniqueGroupEnabledById: (groupId, enabled) => {
      const next = setTechniqueGroupEnabledInConfig(get().hudConfig, groupId, enabled);
      helpers.saveHudConfig(next);
      set({ hudConfig: next });
    },

    setTechniqueParam: (techniqueId, paramName, value) => {
      const next = setTechniqueParamInConfig(get().hudConfig, techniqueId, paramName, value);
      helpers.saveHudConfig(next);
      set({ hudConfig: next });
    },

    exportHudConfigJson: () => serializeHudPipelineConfig(get().hudConfig),

    importHudConfigJson: (jsonText) => {
      const parsed = parseHudPipelineConfigJson(jsonText);
      if (!parsed.ok) return parsed;
      helpers.saveHudConfig(parsed.config);
      set({ hudConfig: parsed.config });
      return { ok: true };
    },
  });
}
