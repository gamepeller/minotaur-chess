import { Chess } from 'chess.js';
import type { TerminalOutcome } from './evalMath';
import { parseAndValidateFen } from './fenUtils';

export interface GamePositionState {
  readonly rootFen: string;
  readonly uciMoves: readonly string[];
  readonly fen: string;
  readonly turn: 'w' | 'b';
  readonly terminalOutcome: TerminalOutcome;
  readonly gameOverReason: string | null;
}

export interface MoveRequest {
  from: string;
  to: string;
  promotion?: string;
}

export type GameStateLoadResult =
  | { ok: true; state: GamePositionState; sanitizedNotes: string[] }
  | { ok: false; error: string };

export type MoveTransitionResult =
  | { ok: true; state: GamePositionState; uci: string }
  | { ok: false; kind: 'illegal-move' }
  | { ok: false; kind: 'error'; message: string };

export type UndoTransitionResult =
  | { ok: true; state: GamePositionState }
  | { ok: false; kind: 'nothing-to-undo' }
  | { ok: false; kind: 'error'; message: string };

export const INITIAL_STARTPOS_FEN =
  'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

export function computeTerminalState(chess: Chess): {
  outcome: TerminalOutcome;
  reason: string | null;
} {
  if (chess.isCheckmate()) {
    const winner = chess.turn() === 'w' ? 'Black' : 'White';
    return {
      outcome: chess.turn() === 'w' ? 'black-mate' : 'white-mate',
      reason: `Checkmate — ${winner} wins.`,
    };
  }
  if (chess.isStalemate()) {
    return { outcome: 'draw', reason: 'Stalemate — draw.' };
  }
  if (chess.isInsufficientMaterial()) {
    return { outcome: 'draw', reason: 'Draw — insufficient material.' };
  }
  if (chess.isThreefoldRepetition()) {
    return { outcome: 'draw', reason: 'Draw — threefold repetition.' };
  }
  if (chess.isDraw()) {
    return { outcome: 'draw', reason: 'Draw — no further moves required.' };
  }
  return { outcome: null, reason: null };
}

function buildSnapshotFromChess(
  chess: Chess,
  rootFen: string,
  uciMoves: readonly string[],
): GamePositionState {
  const fen = chess.fen();
  const turn = chess.turn();
  const terminal = computeTerminalState(chess);
  return {
    rootFen,
    uciMoves,
    fen,
    turn,
    terminalOutcome: terminal.outcome,
    gameOverReason: terminal.reason,
  };
}

function replayScratchChess(rootFen: string, uciMoves: readonly string[]): Chess {
  const chess = new Chess(rootFen);
  for (const uci of uciMoves) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length >= 5 ? uci[4] : undefined;
    const played = chess.move({ from, to, promotion });
    if (!played) {
      throw new Error(`Failed to replay move "${uci}" from root position.`);
    }
  }
  return chess;
}

/**
 * Validates & sanitizes any FEN/EPD string and builds a clean root GamePositionState.
 * Never mutates any external state if loading fails.
 */
export function createGamePositionState(rawFen: string): GameStateLoadResult {
  const parsed = parseAndValidateFen(rawFen);
  if (!parsed.ok) {
    return { ok: false, error: parsed.error };
  }

  try {
    const chess = new Chess(parsed.fen);
    const state = buildSnapshotFromChess(chess, parsed.fen, []);
    return {
      ok: true,
      state,
      sanitizedNotes: parsed.sanitizedNotes,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to initialize chess position.';
    return { ok: false, error: message };
  }
}

export function createInitialGamePositionState(): GamePositionState {
  const chess = new Chess(INITIAL_STARTPOS_FEN);
  return buildSnapshotFromChess(chess, chess.fen(), []);
}

/**
 * Pure transactional move transition:
 * - Replays the committed rootFen + uciMoves onto an isolated scratch Chess instance.
 * - Checks legality against generated legal moves BEFORE mutating, separating expected
 *   illegal drops (`kind: 'illegal-move'`) from unexpected runtime faults (`kind: 'error'`).
 * - Computes the next FEN, side to move, and terminal status atomically before returning.
 * - On any failure, the caller's committed GamePositionState is never modified.
 */
export function applyMoveToState(
  state: GamePositionState,
  move: MoveRequest,
): MoveTransitionResult {
  try {
    const chess = replayScratchChess(state.rootFen, state.uciMoves);
    const legalMoves = chess.moves({ verbose: true });

    const requestedPromo = move.promotion?.toLowerCase();
    const match = legalMoves.find((candidate) => {
      if (candidate.from !== move.from || candidate.to !== move.to) return false;
      if (candidate.promotion) {
        return candidate.promotion === (requestedPromo ?? 'q');
      }
      return true;
    });

    if (!match) {
      return { ok: false, kind: 'illegal-move' };
    }

    const played = chess.move({
      from: match.from,
      to: match.to,
      promotion: match.promotion,
    });
    if (!played) {
      return { ok: false, kind: 'illegal-move' };
    }

    const uci = `${played.from}${played.to}${played.promotion ?? ''}`;
    const nextMoves = [...state.uciMoves, uci];
    const nextState = buildSnapshotFromChess(chess, state.rootFen, nextMoves);
    return { ok: true, state: nextState, uci };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected error while executing move.';
    return { ok: false, kind: 'error', message };
  }
}

/**
 * Pure transactional undo transition: replays rootFen + uciMoves[0..-1] onto a fresh
 * scratch Chess instance and returns a complete, consistent GamePositionState.
 */
export function undoMoveInState(state: GamePositionState): UndoTransitionResult {
  if (state.uciMoves.length === 0) {
    return { ok: false, kind: 'nothing-to-undo' };
  }

  try {
    const nextMoves = state.uciMoves.slice(0, -1);
    const chess = replayScratchChess(state.rootFen, nextMoves);
    const nextState = buildSnapshotFromChess(chess, state.rootFen, nextMoves);
    return { ok: true, state: nextState };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unexpected error while undoing move.';
    return { ok: false, kind: 'error', message };
  }
}
