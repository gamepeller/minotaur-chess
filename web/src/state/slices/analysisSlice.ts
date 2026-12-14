import { EMPTY_UCI_EVAL_SNAPSHOT } from '../../engines/engineTypes';
import { buildMinotaurBoardModel } from '../../hud-engine/boardModel';
import { type AnalysisSlice, INITIAL_ENGINE_CHANNEL, type WorkbenchSliceCreator } from './types';

function fenCoreKey(fen: string): string {
  // Compare placement + side-to-move + castling (tolerates canonical ep normalization differences).
  return fen.trim().split(/\s+/).slice(0, 3).join(' ');
}

export const createAnalysisSlice: WorkbenchSliceCreator<AnalysisSlice> = (set, get) => ({
  telemetry: null,
  telemetryFen: null,
  boardModel: null,
  dragPreview: null,
  lastMovePreview: null,
  uciChannel: INITIAL_ENGINE_CHANNEL,
  maiaChannel: INITIAL_ENGINE_CHANNEL,
  uciEval: EMPTY_UCI_EVAL_SNAPSHOT,
  maiaPredictions: { fen: null, moves: [] },
  isMaiaInferring: false,
  maiaInferenceError: null,

  setTelemetry: (telemetry, sourceFen) => {
    const { game } = get();
    if (!telemetry) {
      set({
        telemetry: null,
        telemetryFen: null,
        boardModel: null,
      });
      return;
    }

    const resolvedFen = sourceFen ?? telemetry.fen;
    if (resolvedFen !== game.fen && fenCoreKey(resolvedFen) !== fenCoreKey(game.fen)) {
      // Drop stale async telemetry for an older position.
      return;
    }

    set({
      telemetry,
      telemetryFen: game.fen,
      boardModel: buildMinotaurBoardModel(telemetry),
    });
  },

  setDragPreview: (dragPreview) => {
    set((state) => {
      const nextLast = dragPreview ?? state.lastMovePreview;
      if (state.dragPreview === dragPreview && state.lastMovePreview === nextLast) {
        return state;
      }
      return {
        dragPreview,
        lastMovePreview: nextLast,
      };
    });
  },

  clearLastMovePreview: () => {
    set((state) => (state.lastMovePreview === null ? state : { lastMovePreview: null }));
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
});
