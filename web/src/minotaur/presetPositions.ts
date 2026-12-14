import { DEFAULT_STARTPOS_FEN, type PieceLetter, type SideColor } from '@minotaur-chess/telemetry';

export const PIECE_GLYPHS: Record<SideColor, Record<PieceLetter, string>> = {
  w: { P: '♙', N: '♘', B: '♗', R: '♖', Q: '♕', K: '♔' },
  b: { P: '♟', N: '♞', B: '♝', R: '♜', Q: '♛', K: '♚' },
};

export const PIECE_NAMES: Record<PieceLetter, string> = {
  P: 'Pawn',
  N: 'Knight',
  B: 'Bishop',
  R: 'Rook',
  Q: 'Queen',
  K: 'King',
};

export interface TelemetryPresetPosition {
  id: string;
  label: string;
  fen: string;
  corpusSlot?: string;
  sourceUrl?: string;
}

/**
 * Curated showcase positions synced 1:1 to provenance-tracked real Lichess games in
 * `telemetry/fixtures/lichess_corpus.json` (verified automatically by `hudEngine.test.ts`).
 */
export const TELEMETRY_PRESET_POSITIONS: readonly TelemetryPresetPosition[] = [
  {
    id: 'startpos',
    label: 'Startpos',
    fen: DEFAULT_STARTPOS_FEN,
  },
  {
    id: 'pins',
    label: 'Pins, Outpost & X-Ray (Lichess #GiYGO)',
    fen: 'r4rk1/p1p4p/p2p4/3Pbpq1/5R2/P1N4P/1PPQ2P1/5RK1 w - - 4 22',
    corpusSlot: 'pins_abs_and_rel',
    sourceUrl: 'https://lichess.org/training/GiYGO',
  },
  {
    id: 'hanging',
    label: 'Hanging Piece (Lichess #T5v6F)',
    fen: '8/7p/3K4/2p5/2b5/2N2P1P/1k4P1/8 b - - 1 47',
    corpusSlot: 'hanging_piece',
    sourceUrl: 'https://lichess.org/training/T5v6F',
  },
  {
    id: 'mate-in-1',
    label: 'Mate in 1 (Lichess #2DVeh)',
    fen: '7k/p5p1/5n2/2p5/P2R3P/6p1/6P1/4rR1K b - - 2 32',
    corpusSlot: 'mate_in_1',
    sourceUrl: 'https://lichess.org/training/2DVeh',
  },
  {
    id: 'king-attack',
    label: 'King Attack Pile-Up (Lichess #h18D1)',
    fen: '2r5/5p1k/p2q3p/1p1N1b2/5P2/1P5P/P5QK/6R1 b - - 2 30',
    corpusSlot: 'king_attack',
    sourceUrl: 'https://lichess.org/training/h18D1',
  },
  {
    id: 'overloaded',
    label: 'Overloaded Multi-Threat (Lichess #051q4)',
    fen: 'r5r1/p1p2p1k/2p2p1p/3b1N2/7R/3n3P/PPP2PP1/R1B3K1 b - - 5 20',
    corpusSlot: 'overloaded_multi_threat',
    sourceUrl: 'https://lichess.org/training/051q4',
  },
  {
    id: 'masked-battery',
    label: 'Masked Battery on King (Lichess #1682343)',
    fen: 'r1b2r2/ppp1qpk1/5n2/2p1p1B1/4P3/3P2Q1/PPP2PPP/R4RK1 b - - 0 1',
    corpusSlot: 'masked_battery_king',
    sourceUrl: 'https://huggingface.co/datasets/Lichess/chess-position-evaluations#row=1682343',
  },
  {
    id: 'skewer',
    label: 'Skewer (Lichess #z2311)',
    fen: '8/3k3p/2rp2p1/p2N4/2K4P/P4P2/8/2R5 w - - 2 45',
    corpusSlot: 'skewer',
    sourceUrl: 'https://lichess.org/training/z2311',
  },
  {
    id: 'french-bad-bishop',
    label: 'French Bad Bishop (Lichess #WAreJ)',
    fen: 'r3k1n1/pbppq1r1/1p2pN2/4P2p/2Pn1Bp1/P2B2P1/1P3P1P/R2Q1RK1 b q - 5 19',
    corpusSlot: 'french_bad_bishop',
    sourceUrl: 'https://lichess.org/training/WAreJ',
  },
  {
    id: 'exchange-imbalance',
    label: 'Exchange Imbalance (Lichess #e70x4)',
    fen: '8/p7/4p1P1/5k2/1P1P4/1K3N2/1P6/7r b - - 2 45',
    corpusSlot: 'material_imbalance_exchange',
    sourceUrl: 'https://lichess.org/training/e70x4',
  },
  {
    id: 'rook-endgame',
    label: 'Rook + Passed Pawn (Lichess #V955u)',
    fen: '8/p2r4/p2P3p/P1B1k1p1/1P2p1P1/4K2P/1b1R4/8 b - - 2 39',
    corpusSlot: 'rook_endgame_passer',
    sourceUrl: 'https://lichess.org/training/V955u',
  },
  {
    id: 'opposite-bishops',
    label: 'Opposite Bishops 0.5x (Lichess #9r66S)',
    fen: '8/p2b4/3P4/2P5/8/P2k3p/4p2K/4B3 b - - 9 52',
    corpusSlot: 'opposite_bishops_endgame',
    sourceUrl: 'https://lichess.org/training/9r66S',
  },
  {
    id: 'pawn-endgame-square',
    label: 'Rule of the Square (Lichess #3g89d)',
    fen: '8/3P1k2/8/5K2/p5P1/8/8/8 b - - 0 53',
    corpusSlot: 'pawn_endgame_outside_square',
    sourceUrl: 'https://lichess.org/training/3g89d',
  },
  {
    id: 'pawn-opposition',
    label: 'Direct Opposition (Lichess #8f6O4)',
    fen: '8/8/6K1/7p/6kP/8/8/8 w - - 2 53',
    corpusSlot: 'pawn_endgame_opposition',
    sourceUrl: 'https://lichess.org/training/8f6O4',
  },
  {
    id: 'pawnless-draw',
    label: 'Pawnless Draw Scale (Lichess #59Z2G)',
    fen: '8/5k2/2r1p2p/4R1p1/3B2K1/8/8/8 b - - 1 45',
    corpusSlot: 'pawnless_draw_endgame',
    sourceUrl: 'https://lichess.org/training/59Z2G',
  },
  {
    id: 'tether-preview',
    label: 'Broken Defense Preview (Lichess #6i13S)',
    fen: '2k5/6p1/N1p3r1/1p2B3/1P1P4/7r/P3K3/2R5 b - - 0 37',
    corpusSlot: 'broken_defense_preview',
    sourceUrl: 'https://lichess.org/training/6i13S',
  },
];
