import { describe, expect, it } from 'vitest';
import {
  applyMoveToState,
  createGamePositionState,
  createInitialGamePositionState,
  undoMoveInState,
  type GamePositionState,
} from './gamePositionState';

describe('gamePositionState', () => {
  const CHESSCOM_BUG_FEN = '1k6/p1r1R3/Pp6/7p/8/1Q1P1p2/1PP2q2/1K6 w KQkq - 0 1';

  it('loads the reported Chess.com puzzle with sanitized castling and executes non-checking moves atomically', () => {
    const loaded = createGamePositionState(CHESSCOM_BUG_FEN);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) return;

    expect(loaded.state.fen).toBe('1k6/p1r1R3/Pp6/7p/8/1Q1P1p2/1PP2q2/1K6 w - - 0 1');
    expect(loaded.state.turn).toBe('w');
    expect(loaded.sanitizedNotes.length).toBe(1);

    // Non-checking moves (Rxc7, Qd5, Ka2) previously crashed chess.js inside isStalemate()
    // and left turn flipped to 'b' while the visual board stayed unchanged.
    for (const move of [
      { from: 'e7', to: 'c7' },
      { from: 'b3', to: 'd5' },
      { from: 'b1', to: 'a2' },
      { from: 'e7', to: 'e8' },
      { from: 'b3', to: 'g8' },
    ]) {
      const moved = applyMoveToState(loaded.state, { ...move, promotion: 'q' });
      expect(moved.ok).toBe(true);
      if (moved.ok) {
        expect(moved.state.turn).toBe('b');
        expect(moved.state.fen).not.toBe(loaded.state.fen);
        expect(moved.state.uciMoves).toEqual([`${move.from}${move.to}`]);

        // Undo restores the exact original snapshot atomically.
        const undone = undoMoveInState(moved.state);
        expect(undone.ok).toBe(true);
        if (undone.ok) {
          expect(undone.state.fen).toBe(loaded.state.fen);
          expect(undone.state.turn).toBe('w');
          expect(undone.state.uciMoves).toEqual([]);
        }
      }
    }

    // Bogus king castling move (b1 -> d1) must be rejected as illegal once KQkq is stripped.
    const bogusCastle = applyMoveToState(loaded.state, { from: 'b1', to: 'd1' });
    expect(bogusCastle).toEqual({ ok: false, kind: 'illegal-move' });
  });

  it('rejects illegal moves cleanly without mutating the committed snapshot', () => {
    const initial = createInitialGamePositionState();
    const illegal = applyMoveToState(initial, { from: 'e2', to: 'e5' });

    expect(illegal).toEqual({ ok: false, kind: 'illegal-move' });
    expect(initial.turn).toBe('w');
    expect(initial.uciMoves).toEqual([]);
  });

  it('returns an explicit error and leaves committed state untouched on unexpected chess.js failures', () => {
    // Simulate a state that bypassed sanitization (raw KQkq with king on b8) to verify
    // transactional rollback / immutability guarantees when chess.js throws mid-transition.
    const unsanitizedState: GamePositionState = {
      rootFen: CHESSCOM_BUG_FEN,
      uciMoves: [],
      fen: CHESSCOM_BUG_FEN,
      turn: 'w',
      terminalOutcome: null,
      gameOverReason: null,
    };

    const result = applyMoveToState(unsanitizedState, { from: 'e7', to: 'c7' });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.kind).toBe('error');
      if (result.kind === 'error') {
        expect(result.message.length).toBeGreaterThan(0);
      }
    }

    // Original committed state must remain completely untouched (turn still 'w', fen unchanged).
    expect(unsanitizedState.turn).toBe('w');
    expect(unsanitizedState.fen).toBe(CHESSCOM_BUG_FEN);
    expect(unsanitizedState.uciMoves).toEqual([]);
  });

  it('tracks threefold repetition and checkmate atomically on the snapshot', () => {
    let state = createInitialGamePositionState();
    const repetitionMoves = [
      { from: 'g1', to: 'f3' },
      { from: 'g8', to: 'f6' },
      { from: 'f3', to: 'g1' },
      { from: 'f6', to: 'g8' },
      { from: 'g1', to: 'f3' },
      { from: 'g8', to: 'f6' },
      { from: 'f3', to: 'g1' },
      { from: 'f6', to: 'g8' },
    ];
    for (const move of repetitionMoves) {
      const next = applyMoveToState(state, move);
      expect(next.ok).toBe(true);
      if (next.ok) state = next.state;
    }
    expect(state.terminalOutcome).toBe('draw');
    expect(state.gameOverReason).toContain('threefold repetition');

    // Fool's mate checkmate detection
    let mateState = createInitialGamePositionState();
    for (const move of [
      { from: 'f2', to: 'f3' },
      { from: 'e7', to: 'e5' },
      { from: 'g2', to: 'g4' },
      { from: 'd8', to: 'h4' },
    ]) {
      const next = applyMoveToState(mateState, move);
      expect(next.ok).toBe(true);
      if (next.ok) mateState = next.state;
    }
    expect(mateState.terminalOutcome).toBe('black-mate');
    expect(mateState.gameOverReason).toBe('Checkmate — Black wins.');
  });

  it('returns nothing-to-undo at root and surfaces errors cleanly on corrupt move history', () => {
    const initial = createInitialGamePositionState();
    expect(undoMoveInState(initial)).toEqual({ ok: false, kind: 'nothing-to-undo' });

    const corruptHistoryState: GamePositionState = {
      ...initial,
      uciMoves: ['e2e5', 'e7e5'],
    };
    const undoErr = undoMoveInState(corruptHistoryState);
    expect(undoErr.ok).toBe(false);
    if (!undoErr.ok) {
      expect(undoErr.kind).toBe('error');
    }
  });
});
