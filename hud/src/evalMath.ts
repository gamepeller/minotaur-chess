export type TerminalOutcome = 'white-mate' | 'black-mate' | 'draw' | null;

export interface UciEvalSnapshot {
  /** Centipawn score normalized to White's perspective (+ favors White, - favors Black). */
  scoreCp: number | null;
  /** Forced mate in N moves normalized to White's perspective (+N White mates, -N Black mates). */
  scoreMate: number | null;
  depth: number | null;
  targetDepth?: number | null;
  bestMove: string | null;
  isSearching: boolean;
  terminalOutcome: TerminalOutcome;
}

export const EMPTY_EVAL_SNAPSHOT: UciEvalSnapshot = {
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
    // Handle mate 0 carefully: if side-to-move is mated, sign * 0 is 0; otherwise flip sign.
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
    scoreCp: hasNewScore ? normalized.scoreCp : prev.scoreCp,
    scoreMate: hasNewScore ? normalized.scoreMate : prev.scoreMate,
    depth: update.depth ?? prev.depth,
    targetDepth: update.targetDepth !== undefined ? update.targetDepth : (prev.targetDepth ?? null),
    bestMove: update.bestMove ?? prev.bestMove,
    isSearching: update.isSearching,
    terminalOutcome: null,
  };
}

/**
 * Maps a White-relative evaluation snapshot to the White fill percentage [0, 100]
 * using the standard Lichess logistic win-chance curve, clamped to [2, 98] for non-mate scores.
 */
export function evalToWhitePercent(
  evalState: Pick<UciEvalSnapshot, 'scoreCp' | 'scoreMate' | 'terminalOutcome'>,
): number {
  if (evalState.terminalOutcome === 'white-mate') return 100;
  if (evalState.terminalOutcome === 'black-mate') return 0;
  if (evalState.terminalOutcome === 'draw') return 50;

  if (evalState.scoreMate !== null) {
    if (evalState.scoreMate > 0) return 100;
    if (evalState.scoreMate < 0) return 0;
    return 50;
  }

  if (evalState.scoreCp !== null) {
    // Lichess win-chance multiplier: 2 / (1 + exp(-0.00368208 * cp)) - 1
    const winChance = 2 / (1 + Math.exp(-0.00368208 * evalState.scoreCp)) - 1;
    const rawPercent = 50 + 50 * winChance;
    return Math.min(98, Math.max(2, rawPercent));
  }

  return 50;
}

/**
 * Formats a White-relative evaluation snapshot into a concise tournament readout
 * such as "+1.4", "-0.8", "0.0", "M3", "-M2", "#", or "½".
 */
export function formatEvalScore(
  evalState: Pick<UciEvalSnapshot, 'scoreCp' | 'scoreMate' | 'terminalOutcome'>,
): string {
  if (evalState.terminalOutcome === 'white-mate' || evalState.terminalOutcome === 'black-mate') {
    return '#';
  }
  if (evalState.terminalOutcome === 'draw') {
    return '½';
  }
  if (evalState.scoreMate !== null) {
    if (evalState.scoreMate > 0) return `M${evalState.scoreMate}`;
    if (evalState.scoreMate < 0) return `-M${Math.abs(evalState.scoreMate)}`;
    return '#';
  }
  if (evalState.scoreCp !== null) {
    const absCp = Math.abs(evalState.scoreCp);
    const roundedTenths = Math.round(absCp / 10);
    if (roundedTenths === 0) return '0.0';
    const absText =
      roundedTenths >= 100
        ? String(Math.round(absCp / 100))
        : (roundedTenths / 10).toFixed(1);
    return evalState.scoreCp > 0 ? `+${absText}` : `-${absText}`;
  }
  return '—';
}
