import { describe, expect, it } from 'vitest';
import {
  buildCandidateUci,
  normalizeFenInput,
  parseAndValidateFen,
  sanitizeFenFields,
} from './fenUtils';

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
      expect(parsed.sanitizedNotes).toEqual(['Stripped impossible castling rights (KQkq → -)']);
    }
  });

  it('preserves physically valid castling rights while stripping only impossible flags', () => {
    const rawFen = 'r3k3/8/8/8/8/8/8/4K2R w KQkq - 0 1';
    const parsed = parseAndValidateFen(rawFen);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.fen).toBe('r3k3/8/8/8/8/8/8/4K2R w Kq - 0 1');
      expect(parsed.sanitizedNotes).toEqual(['Stripped impossible castling rights (KQkq → Kq)']);
    }
  });

  it('clears physically impossible en passant squares while preserving valid ones', () => {
    const validEp = parseAndValidateFen(
      'rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1',
    );
    expect(validEp.ok).toBe(true);
    if (validEp.ok) {
      expect(validEp.fen).toBe('rnbqkbnr/ppp1pppp/8/8/3pP3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1');
      expect(validEp.sanitizedNotes).toEqual([]);
    }

    const staleEp = sanitizeFenFields('4k3/8/8/8/8/8/8/4K3 w - e6 0 1');
    expect(staleEp.fen).toBe('4k3/8/8/8/8/8/8/4K3 w - - 0 1');
    expect(staleEp.notes).toEqual(['Cleared impossible en passant square (e6 → -)']);

    const wrongRankEp = parseAndValidateFen(
      'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e3 0 1',
    );
    expect(wrongRankEp.ok).toBe(true);
    if (wrongRankEp.ok) {
      expect(wrongRankEp.fen).toBe('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 1');
      expect(wrongRankEp.sanitizedNotes).toEqual(['Cleared impossible en passant square (e3 → -)']);
    }
  });

  it('builds candidate UCI strings with optional promotion suffixes only for back-rank pawn pushes', () => {
    const pos = {
      pieces: [
        { sq: 'e7', color: 'w', type: 'P' },
        { sq: 'a2', color: 'b', type: 'P' },
        { sq: 'g1', color: 'w', type: 'N' },
      ],
    };

    expect(buildCandidateUci(pos, 'e7', 'e8')).toBe('e7e8q');
    expect(buildCandidateUci(pos, 'e7', 'e8', 'n')).toBe('e7e8n');
    expect(buildCandidateUci(pos, 'a2', 'a1')).toBe('a2a1q');
    expect(buildCandidateUci(pos, 'g1', 'f3')).toBe('g1f3');
    expect(buildCandidateUci(null, 'e7', 'e8')).toBe('e7e8');
  });
});
