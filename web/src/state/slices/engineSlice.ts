import {
  clampUciSearchDepth,
  getEngineConfig,
  resetEngineConfigOverrides,
  saveEngineConfigOverrides,
} from '../../engines/engineConfig';
import { reduceInteraction } from '../../minotaur/interactionFsm';
import type { EngineSlice, WorkbenchSliceCreator } from './types';

export const createEngineSlice: WorkbenchSliceCreator<EngineSlice> = (set, get) => ({
  engineConfig: getEngineConfig(),
  configRevision: 0,
  showEngineHints: true,
  maiaAutoMove: false,
  maiaElo: 1500,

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
});
