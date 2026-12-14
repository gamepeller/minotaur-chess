import type { PieceSymbol } from 'chess.js';
import type { EvalSnapshot } from './evalMath';

export type EngineLoadStatus = 'idle' | 'loading' | 'ready' | 'error';

export const MAIA_ELO_LEVELS = [
  1100, 1200, 1300, 1400, 1500, 1600, 1700, 1800, 1900, 2000,
] as const;

export type MaiaEloLevel = (typeof MAIA_ELO_LEVELS)[number];

export interface MaiaMovePrediction {
  uci: string;
  san: string;
  from: string;
  to: string;
  promotion?: PieceSymbol;
  /** Legal-move normalized probability in [0, 1]. */
  probability: number;
}

export interface UciEvalSnapshot extends EvalSnapshot {
  /** Exact FEN associated with this UCI evaluation snapshot (`null` when empty/uncorrelated). */
  fen?: string | null;
  depth: number | null;
  targetDepth?: number | null;
  bestMove: string | null;
  isSearching: boolean;
}

export const EMPTY_UCI_EVAL_SNAPSHOT: UciEvalSnapshot = {
  fen: null,
  scoreCp: null,
  scoreMate: null,
  depth: null,
  targetDepth: null,
  bestMove: null,
  isSearching: false,
  terminalOutcome: null,
};

/**
 * UCI engines report scores from the side-to-move's perspective.
 * Convert them to White's perspective so + always favors White and - favors Black.
 */
export function normalizeUciScoreToWhite(
  turn: 'w' | 'b',
  scoreCp?: number,
  scoreMate?: number,
): { scoreCp: number | null; scoreMate: number | null } {
  const sign = turn === 'w' ? 1 : -1;
  if (scoreMate !== undefined && Number.isFinite(scoreMate)) {
    return {
      scoreCp: null,
      scoreMate: scoreMate === 0 ? 0 : scoreMate * sign,
    };
  }
  if (scoreCp !== undefined && Number.isFinite(scoreCp)) {
    return {
      scoreCp: scoreCp * sign,
      scoreMate: null,
    };
  }
  return { scoreCp: null, scoreMate: null };
}

/**
 * Atomically applies a new UCI score to an existing snapshot so switching between
 * forced-mate and centipawn evaluations never leaves a stale scoreMate or scoreCp behind.
 */
export function applyUciScoreToSnapshot(
  prev: UciEvalSnapshot,
  turn: 'w' | 'b',
  update: {
    fen?: string | null;
    scoreCp?: number;
    scoreMate?: number;
    depth?: number | null;
    targetDepth?: number | null;
    bestMove?: string | null;
    isSearching: boolean;
  },
): UciEvalSnapshot {
  const normalized = normalizeUciScoreToWhite(turn, update.scoreCp, update.scoreMate);
  const hasNewScore = normalized.scoreCp !== null || normalized.scoreMate !== null;
  return {
    fen: update.fen !== undefined ? update.fen : (prev.fen ?? null),
    scoreCp: hasNewScore ? normalized.scoreCp : prev.scoreCp,
    scoreMate: hasNewScore ? normalized.scoreMate : prev.scoreMate,
    depth: update.depth ?? prev.depth,
    targetDepth: update.targetDepth !== undefined ? update.targetDepth : (prev.targetDepth ?? null),
    bestMove: update.bestMove ?? prev.bestMove,
    isSearching: update.isSearching,
    terminalOutcome: null,
  };
}
