import {
  applyMoveToState,
  createGamePositionState,
  createInitialGamePositionState,
  undoMoveInState,
} from '../../game/gamePositionState';
import { reduceInteraction } from '../../minotaur/interactionFsm';
import { TELEMETRY_PRESET_POSITIONS } from '../../minotaur/presetPositions';
import type { GameSlice, WorkbenchSliceCreator } from './types';

function staleTelemetryReset(
  currentTelemetryFen: string | null,
  nextFen: string,
): {
  telemetry?: null;
  telemetryFen?: null;
  boardModel?: null;
} {
  if (currentTelemetryFen === nextFen) {
    return {};
  }
  return {
    telemetry: null,
    telemetryFen: null,
    boardModel: null,
  };
}

export const createGameSlice: WorkbenchSliceCreator<GameSlice> = (set, get) => ({
  game: createInitialGamePositionState(),
  selectedPreset: 'startpos',
  fenNotice: null,
  moveError: null,
  randomSource: 'lichess-game',
  randomMeta: null,
  pendingMaiaReplyFen: null,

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
      ...staleTelemetryReset(current.telemetryFen, transition.state.fen),
      moveError: null,
      fenNotice: null,
      dragPreview: null,
      lastMovePreview: null,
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
      ...staleTelemetryReset(current.telemetryFen, result.state.fen),
      moveError: null,
      fenNotice: null,
      dragPreview: null,
      lastMovePreview: null,
      pendingMaiaReplyFen: null,
      interaction: reduceInteraction(current.interaction, { type: 'POSITION_CHANGED' }),
    });
    return true;
  },

  resetGame: () => {
    const current = get();
    const initial = createInitialGamePositionState();
    set({
      game: initial,
      ...staleTelemetryReset(current.telemetryFen, initial.fen),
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

    const combinedNotes = [...(meta?.sanitizedNotes ?? []), ...loaded.sanitizedNotes].filter(
      (note, idx, arr) => arr.indexOf(note) === idx,
    );

    const current = get();
    set({
      game: loaded.state,
      ...staleTelemetryReset(current.telemetryFen, loaded.state.fen),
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
});
