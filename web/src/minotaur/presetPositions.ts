import type { PieceLetter, SideColor } from '@minotaur-chess/telemetry';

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
}

export const TELEMETRY_PRESET_POSITIONS: readonly TelemetryPresetPosition[] = [
  {
    id: 'startpos',
    label: 'Startpos',
    fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  },
  {
    id: 'pinned',
    label: 'Pins (Abs + Rel)',
    fen: '2r1k1nr/4pp1p/pqn3p1/8/Q2bP3/3P1P2/1B3P1P/2R1KB1R w Kk - 0 18',
  },
  {
    id: 'hanging',
    label: 'Hanging Knight',
    fen: '3r3k/ppp3p1/6rp/2P5/1n1P1p2/1Q3P1q/P3R2P/4RN1K w - - 0 32',
  },
  {
    id: 'mate-in-1',
    label: 'Mate in 1 (Nh3#)',
    fen: '8/5k2/Q1b1p1r1/2B2r2/1P3n2/6P1/P4P1P/4RRK1 b - - 2 32',
  },
  {
    id: 'king-attack',
    label: 'King Attack Pile-Up',
    fen: '6rk/pp3prp/5p2/3B4/1P3P2/P3Q2q/6N1/R4NK1 b - - 0 26',
  },
  {
    id: 'quiet-middlegame',
    label: 'Quiet Positional Middlegame',
    fen: '1rq3k1/1Nnbrpb1/6pp/p1P1P3/8/6PP/PPQ2PB1/3R1RK1 w - - 0 1',
  },
  {
    id: 'material-imbalance',
    label: 'Material Imbalance (Exchange)',
    fen: '6rk/p1P2Qp1/1p3p1p/1P2q3/5NP1/P4PKP/8/8 w - - 3 43',
  },
  {
    id: 'overloaded-fork',
    label: 'Overloaded Queen & Multi-Threat',
    fen: 'k6r/P2qb1p1/Pp2p2p/8/2p5/4Q1P1/2Pr1P1P/R3R1K1 w - - 0 30',
  },
  {
    id: 'pawn-endgame',
    label: 'Pawn Endgame',
    fen: '8/8/4k1p1/7p/3KPp2/8/6PP/8 w - - 0 37',
  },
  {
    id: 'rook-endgame',
    label: 'Rook + Passed Pawn Endgame',
    fen: '8/8/5Pk1/6P1/1r6/1p4K1/5R2/8 b - - 8 73',
  },
  {
    id: 'opposite-bishops',
    label: 'Opposite-Colored Bishops (0.5x)',
    fen: '8/8/5p2/p2BbK2/1p4P1/1P5k/P7/8 w - - 0 81',
  },
  {
    id: 'pawnless-draw',
    label: 'Pawnless KRN vs KR (0.25x)',
    fen: '8/6R1/2N4p/8/8/4k3/7r/4K3 b - - 0 45',
  },
  {
    id: 'tether-preview',
    label: 'Broken Defense (Nf3xe5)',
    fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 4',
  },
];
