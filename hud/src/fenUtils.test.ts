import { describe, expect, it } from 'vitest';
import { normalizeFenInput, parseAndValidateFen, sanitizeFenFields } from './fenUtils';

describe('fenUtils', () => {
  it('normalizes 4-field EPDs and 5-field FENs by filling missing clocks', () => {
    expect(normalizeFenInput('  R4rk1/5ppp/4b3/8/8/3B3P/5PP1/6K1   w - -  ')).toBe(
      'R4rk1/5ppp/4b3/8/8/3B3P/5PP1/6K1 w - - 0 1',
    );
    expect(normalizeFenInput('8/8/4k3/8/8/4K3/4P3/8 w - - 4')).toBe(
      '8/8/4k3/8/8/4K3/4P3/8 w - - 4 1',
    );
  });

  it('validates legal FENs and rejects invalid ones cleanly', () => {
    const valid = parseAndValidateFen('R4rk1/5ppp/4b3/8/8/3B3P/5PP1/6K1 w - -');
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.fen).toBe('R4rk1/5ppp/4b3/8/8/3B3P/5PP1/6K1 w - - 0 1');
    }

    const empty = parseAndValidateFen('   ');
    expect(empty.ok).toBe(false);

    const invalid = parseAndValidateFen('not a valid fen');
    expect(invalid.ok).toBe(false);
  });

  it('strips impossible castling rights from Chess.com puzzle FENs where kings/rooks moved', () => {
    const rawFen = '1k6/p1r1R3/Pp6/7p/8/1Q1P1p2/1PP2q2/1K6 w KQkq - 0 1';
    const parsed = parseAndValidateFen(rawFen);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.fen).toBe('1k6/p1r1R3/Pp6/7p/8/1Q1P1p2/1PP2q2/1K6 w - - 0 1');
      expect(parsed.sanitizedNotes).toEqual([
        'Stripped impossible castling rights (KQkq → -)',
      ]);
    }
  });

  it('preserves physically valid castling rights while stripping only impossible flags', () => {
    // White king on e1 + rook on h1 (K valid, Q invalid); Black king on e8 + rook on a8 (q valid, k invalid).
    const rawFen = 'r3k3/8/8/8/8/8/8/4K2R w KQkq - 0 1';
    const parsed = parseAndValidateFen(rawFen);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.fen).toBe('r3k3/8/8/8/8/8/8/4K2R w Kq - 0 1');
      expect(parsed.sanitizedNotes).toEqual([
        'Stripped impossible castling rights (KQkq → Kq)',
      ]);
    }
  });

  it('clears physically impossible en passant squares while preserving valid ones', () => {
    // Valid en passant with an adjacent opposing pawn that can legally capture (d4xe3)
    const validEp = parseAndValidateFen(
      'rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
    );
    expect(validEp.ok).toBe(true);
    if (validEp.ok) {
      expect(validEp.fen).toBe('rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
      expect(validEp.sanitizedNotes).toEqual([]);
    }

    // Impossible en passant: claims e6 is ep target, but no black pawn sits on e5.
    const staleEp = sanitizeFenFields('4k3/8/8/8/8/8/8/4K3 w - e6 0 1');
    expect(staleEp.fen).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(staleEp.notes).toEqual(['Cleared impossible en passant square (e6 → -)']);

    // Impossible en passant: wrong rank for side to move (white to move with rank-3 ep).
    const wrongRankEp = parseAndValidateFen(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e3 0 1',
    );
    expect(wrongRankEp.ok).toBe(true);
    if (wrongRankEp.ok) {
      expect(wrongRankEp.fen).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1');
      expect(wrongRankEp.sanitizedNotes).toEqual([
        'Cleared impossible en passant square (e3 → -)',
      ]);
    }
  });
});
