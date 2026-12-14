import { type BoardOrientation, loadBoardColors, saveBoardColors } from '@minotaur-chess/hud';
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

export function createHudSlice(
  helpers: WorkbenchPersistenceHelpers,
): WorkbenchSliceCreator<HudSlice> {
  return (set, get) => ({
    interaction: INITIAL_INTERACTION_STATE,
    orientation: 'white',
    boardColors: loadBoardColors(),
    pieceSet: helpers.loadPieceSet(),
    reducedMotion: helpers.loadReducedMotion(),
    hudConfig: helpers.loadHudConfig(),
    highlightMask: null,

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

    setOrientation: (orientation) => {
      set({ orientation });
    },

    setBoardColors: (boardColors) => {
      if (helpers.persist) saveBoardColors(boardColors);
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
      const next = createHudConfigFromPreset(presetId);
      helpers.saveHudConfig(next);
      set({ hudConfig: next });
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
