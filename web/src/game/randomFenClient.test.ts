import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearRandomPositionBuffers,
  fetchRandomPosition,
  parseChessComPuzzlePayload,
  parseLichessEvalRow,
  parseLichessPuzzleRow,
} from './randomFenClient';

describe('randomFenClient', () => {
  beforeEach(() => {
    clearRandomPositionBuffers();
  });

  it('parses Lichess position-evaluation rows and appends clocks', () => {
    const parsed = parseLichessEvalRow(
      {
        fen: 'R4rk1/5ppp/4b3/8/8/3B3P/5PP1/6K1 w - -',
        depth: 23,
        cp: -5,
        mate: null,
      },
      12345,
    );
    expect(parsed).not.toBeNull();
    expect(parsed?.fen).toBe('R4rk1/5ppp/4b3/8/8/3B3P/5PP1/6K1 w - - 0 1');
    expect(parsed?.source).toBe('lichess-game');
    expect(parsed?.detail).toContain('d23');
    expect(parsed?.detail).toContain('-0.05');
  });

  it('parses Lichess puzzle rows and applies Moves[0] setup blunder', () => {
    const parsed = parseLichessPuzzleRow({
      PuzzleId: '07hwO',
      FEN: '8/5pp1/4kb2/4p3/4N3/5P1p/3r1P1P/5RK1 b - - 1 25',
      Moves: 'd2d3 e4c5 e6d5 c5d3',
      Rating: 729,
      Themes: ['advantage', 'endgame', 'fork'],
    });
    expect(parsed).not.toBeNull();
    // After 25...Rd3, rook moves from d2 to d3 and it is White's turn.
    expect(parsed?.fen).toBe('8/5pp1/4kb2/4p3/4N3/3r1P1p/5P1P/5RK1 w - - 2 26');
    expect(parsed?.label).toBe('Lichess #07hwO');
    expect(parsed?.externalUrl).toBe('https://lichess.org/training/07hwO');
  });

  it('parses Chess.com curated random puzzle payloads', () => {
    const parsed = parseChessComPuzzlePayload({
      title: 'Last Pattern Standing',
      url: 'https://www.chess.com/daily/2024-06-21',
      publish_time: 1718953200,
      fen: '4R3/1p2b1p1/4k1P1/p7/7B/1P6/1r2rP2/3K2R1 b - - 0 33',
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.source).toBe('chesscom-puzzle');
    expect(parsed?.label).toBe('Chess.com · Last Pattern Standing');
    expect(parsed?.fen).toBe('4R3/1p2b1p1/4k1P1/p7/7B/1P6/1r2rP2/3K2R1 b - - 0 33');
    expect(parsed?.externalUrl).toBe('https://www.chess.com/daily/2024-06-21');
  });

  it('sanitizes Chess.com puzzle payloads that emit impossible KQkq castling rights', () => {
    const parsed = parseChessComPuzzlePayload({
      title: 'Back-Rank Crunch',
      url: 'https://www.chess.com/daily/2026-11-27',
      publish_time: 1795766400,
      fen: '1k6/p1r1R3/Pp6/7p/8/1Q1P1p2/1PP2q2/1K6 w KQkq - 0 1',
    });
    expect(parsed).not.toBeNull();
    expect(parsed?.fen).toBe('1k6/p1r1R3/Pp6/7p/8/1Q1P1p2/1PP2q2/1K6 w - - 0 1');
    expect(parsed?.sanitizedNotes).toEqual(['Stripped impossible castling rights (KQkq → -)']);
  });

  it('batches Lichess fetches into an in-memory queue and fetches Chess.com directly', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('Lichess%2Fchess-position-evaluations')) {
        return new Response(
          JSON.stringify({
            rows: [
              {
                row_idx: 1,
                row: { fen: 'R4rk1/5ppp/4b3/8/8/3B3P/5PP1/6K1 w - -', depth: 20, cp: 12 },
              },
              { row_idx: 2, row: { fen: '8/8/4k1p1/7p/3KPp2/8/6PP/8 w - -', depth: 25, cp: -40 } },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('api.chess.com/pub/puzzle/random')) {
        return new Response(
          JSON.stringify({
            title: 'Test Puzzle',
            url: 'https://www.chess.com/daily/2025-01-01',
            fen: '4R3/1p2b1p1/4k1P1/p7/7B/1P6/1r2rP2/3K2R1 b - - 0 33',
          }),
          { status: 200 },
        );
      }
      return new Response('Not found', { status: 404 });
    });

    const first = await fetchRandomPosition('lichess-game', mockFetch);
    const second = await fetchRandomPosition('lichess-game', mockFetch);
    expect(first.fen).not.toBe(second.fen);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const chesscom = await fetchRandomPosition('chesscom-puzzle', mockFetch);
    expect(chesscom.source).toBe('chesscom-puzzle');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});
