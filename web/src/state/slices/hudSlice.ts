import { type BoardOrientation, loadBoardColors, saveBoardColors } from '@minotaur-chess/hud';
import { buildMinotaurBoardModel } from '../../minotaur/hudAdapter';
import { INITIAL_INTERACTION_STATE, reduceInteraction } from '../../minotaur/interactionFsm';
import {
  createHudConfigFromPreset,
  setHudEnabled,
  setHudGroupEnabled,
  toggleHudCue,
} from '../../minotaur/layerRegistry';
import type { HudSlice, WorkbenchPersistenceHelpers, WorkbenchSliceCreator } from './types';

export function createHudSlice(
  helpers: WorkbenchPersistenceHelpers,
): WorkbenchSliceCreator<HudSlice> {
  return (set, get) => ({
    interaction: INITIAL_INTERACTION_STATE,
    orientation: 'white',
    boardColors: loadBoardColors(),
    hudConfig: helpers.loadHudConfig(),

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
      if (helpers.persist) saveBoardColors(boardColors);
      set({ boardColors });
    },

    setHudMasterEnabled: (enabled) => {
      const next = setHudEnabled(get().hudConfig, enabled);
      helpers.saveHudConfig(next);
      set({ hudConfig: next });
    },

    applyHudPreset: (presetId) => {
      const next = createHudConfigFromPreset(presetId);
      helpers.saveHudConfig(next);
      set({ hudConfig: next });
    },

    toggleHudCueById: (cueId) => {
      const next = toggleHudCue(get().hudConfig, cueId);
      helpers.saveHudConfig(next);
      set({ hudConfig: next });
    },

    setHudGroupEnabledById: (groupId, enabled) => {
      const next = setHudGroupEnabled(get().hudConfig, groupId, enabled);
      helpers.saveHudConfig(next);
      set({ hudConfig: next });
    },
  });
}
