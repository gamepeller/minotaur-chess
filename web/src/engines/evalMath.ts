export type TerminalOutcome = 'white-mate' | 'black-mate' | 'draw' | null;

export interface EvalSnapshot {
  /** Centipawn score normalized to White's perspective (+ favors White, - favors Black). */
  scoreCp: number | null;
  /** Forced mate in N moves normalized to White's perspective (+N White mates, -N Black mates). */
  scoreMate: number | null;
  terminalOutcome: TerminalOutcome;
}

export const EMPTY_EVAL_SNAPSHOT: EvalSnapshot = {
  scoreCp: null,
  scoreMate: null,
  terminalOutcome: null,
};

/**
 * Maps a White-relative evaluation snapshot to the White fill percentage [0, 100]
 * using the standard Lichess logistic win-chance curve, clamped to [2, 98] for non-mate scores.
 */
export function evalToWhitePercent(evalState: EvalSnapshot): number {
  if (evalState.terminalOutcome === 'white-mate') return 100;
  if (evalState.terminalOutcome === 'black-mate') return 0;
  if (evalState.terminalOutcome === 'draw') return 50;

  if (evalState.scoreMate !== null && Number.isFinite(evalState.scoreMate)) {
    if (evalState.scoreMate > 0) return 100;
    if (evalState.scoreMate < 0) return 0;
    return 50;
  }

  if (evalState.scoreCp !== null && Number.isFinite(evalState.scoreCp)) {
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
export function formatEvalScore(evalState: EvalSnapshot): string {
  if (evalState.terminalOutcome === 'white-mate' || evalState.terminalOutcome === 'black-mate') {
    return '#';
  }
  if (evalState.terminalOutcome === 'draw') {
    return '½';
  }
  if (evalState.scoreMate !== null) {
    if (!Number.isFinite(evalState.scoreMate)) return '—';
    if (evalState.scoreMate > 0) return `M${evalState.scoreMate}`;
    if (evalState.scoreMate < 0) return `-M${Math.abs(evalState.scoreMate)}`;
    return '#';
  }
  if (evalState.scoreCp !== null) {
    if (!Number.isFinite(evalState.scoreCp)) return '—';
    const absCp = Math.abs(evalState.scoreCp);
    const roundedTenths = Math.round(absCp / 10);
    if (roundedTenths === 0) return '0.0';
    const absText =
      roundedTenths >= 100 ? String(Math.round(absCp / 100)) : (roundedTenths / 10).toFixed(1);
    return evalState.scoreCp > 0 ? `+${absText}` : `-${absText}`;
  }
  return '—';
}

export function formatSignedCp(cp: number): string {
  if (!Number.isFinite(cp)) return '—';
  if (cp > 0) return `+${cp}`;
  return String(cp);
}

export function formatPawnsFromCp(cp: number): string {
  if (!Number.isFinite(cp)) return '—';
  const pawns = cp / 100;
  const sign = pawns > 0 ? '+' : '';
  return `${sign}${pawns.toFixed(2)}`;
}
