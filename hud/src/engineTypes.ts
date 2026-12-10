import type { PieceSymbol } from 'chess.js';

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
