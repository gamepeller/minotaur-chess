import { Chess } from 'chess.js';
import { parseAndValidateFen } from './fenUtils';

export type RandomPositionSource = 'lichess-game' | 'lichess-puzzle' | 'chesscom-puzzle';

export interface RandomPositionResult {
  fen: string;
  source: RandomPositionSource;
  label: string;
  detail: string;
  externalUrl?: string;
  sanitizedNotes?: string[];
}

export interface RandomSourceOption {
  id: RandomPositionSource;
  label: string;
  shortLabel: string;
  description: string;
}

export const RANDOM_POSITION_SOURCES: readonly RandomSourceOption[] = [
  {
    id: 'lichess-game',
    label: 'Lichess Games (1B)',
    shortLabel: 'Lichess Game',
    description: 'Random real-game positions (openings, quiet middlegames, tactics, endgames)',
  },
  {
    id: 'lichess-puzzle',
    label: 'Lichess Puzzles (6M)',
    shortLabel: 'Lichess Puzzle',
    description: 'Random tactical puzzle positions from real Lichess games',
  },
  {
    id: 'chesscom-puzzle',
    label: 'Chess.com Curated',
    shortLabel: 'Chess.com',
    description: 'Curated random daily puzzles from Chess.com',
  },
];

const HF_LICHESS_EVALS_TOTAL_ROWS = 1_000_000_000;
const HF_LICHESS_PUZZLES_TOTAL_ROWS = 6_150_000;
const HF_BATCH_SIZE = 20;

interface HfLichessEvalRow {
  fen?: string;
  depth?: number | null;
  cp?: number | null;
  mate?: number | null;
}

interface HfLichessPuzzleRow {
  PuzzleId?: string;
  FEN?: string;
  Moves?: string;
  Rating?: number | null;
  Themes?: string[] | string | null;
}

interface ChessComPuzzleResponse {
  title?: string;
  url?: string;
  fen?: string;
  publish_time?: number;
}

function formatEvalBadge(cp: number | null | undefined, mate: number | null | undefined): string {
  if (typeof mate === 'number') {
    return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  }
  if (typeof cp === 'number') {
    const pawns = cp / 100;
    return `${pawns >= 0 ? '+' : ''}${pawns.toFixed(2)}`;
  }
  return '';
}

export function parseLichessEvalRow(
  row: HfLichessEvalRow,
  rowIdx?: number,
): RandomPositionResult | null {
  if (typeof row.fen !== 'string') return null;
  const parsed = parseAndValidateFen(row.fen);
  if (!parsed.ok) return null;

  const bits: string[] = [];
  if (typeof row.depth === 'number') bits.push(`d${row.depth}`);
  const evalText = formatEvalBadge(row.cp, row.mate);
  if (evalText) bits.push(`SF ${evalText}`);

  return {
    fen: parsed.fen,
    source: 'lichess-game',
    label: rowIdx !== undefined ? `Lichess Game #${rowIdx}` : 'Lichess Game',
    detail: bits.join(' · ') || 'Lichess position eval',
    ...(parsed.sanitizedNotes.length > 0 ? { sanitizedNotes: parsed.sanitizedNotes } : {}),
  };
}

export function parseLichessPuzzleRow(row: HfLichessPuzzleRow): RandomPositionResult | null {
  if (typeof row.FEN !== 'string') return null;
  const initial = parseAndValidateFen(row.FEN);
  if (!initial.ok) return null;

  // In Lichess puzzles, FEN is before the opponent's setup blunder (Moves[0]).
  // Apply Moves[0] so the user lands directly on the puzzle position to solve.
  const chess = new Chess(initial.fen);
  const moves = typeof row.Moves === 'string' ? row.Moves.trim().split(/\s+/).filter(Boolean) : [];
  if (moves.length > 0) {
    const setup = moves[0];
    if (setup.length >= 4) {
      const from = setup.slice(0, 2);
      const to = setup.slice(2, 4);
      const promo = setup.length >= 5 ? setup[4].toLowerCase() : undefined;
      const legalSetup = chess
        .moves({ verbose: true })
        .find(
          (m) => m.from === from && m.to === to && (!m.promotion || m.promotion === (promo ?? 'q')),
        );
      if (legalSetup) {
        chess.move({
          from: legalSetup.from,
          to: legalSetup.to,
          promotion: legalSetup.promotion,
        });
      }
    }
  }

  const themes = Array.isArray(row.Themes)
    ? row.Themes.slice(0, 3)
    : typeof row.Themes === 'string'
      ? row.Themes.split(/\s+/).filter(Boolean).slice(0, 3)
      : [];

  const bits: string[] = [];
  if (typeof row.Rating === 'number') bits.push(`${row.Rating} Elo`);
  if (themes.length > 0) bits.push(themes.join(', '));

  const puzzleId =
    typeof row.PuzzleId === 'string' && row.PuzzleId.trim() ? row.PuzzleId.trim() : null;

  return {
    fen: chess.fen(),
    source: 'lichess-puzzle',
    label: puzzleId ? `Lichess #${puzzleId}` : 'Lichess Puzzle',
    detail: bits.join(' · ') || 'Tactical puzzle',
    externalUrl: puzzleId ? `https://lichess.org/training/${puzzleId}` : undefined,
    ...(initial.sanitizedNotes.length > 0 ? { sanitizedNotes: initial.sanitizedNotes } : {}),
  };
}

export function parseChessComPuzzlePayload(
  data: ChessComPuzzleResponse,
): RandomPositionResult | null {
  if (typeof data.fen !== 'string') return null;
  const parsed = parseAndValidateFen(data.fen);
  if (!parsed.ok) return null;

  const title =
    typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'Daily Puzzle';
  let dateLabel = '';
  if (typeof data.publish_time === 'number' && Number.isFinite(data.publish_time)) {
    const iso = new Date(data.publish_time * 1000).toISOString().slice(0, 10);
    dateLabel = iso;
  }

  return {
    fen: parsed.fen,
    source: 'chesscom-puzzle',
    label: `Chess.com · ${title}`,
    detail: dateLabel ? `Curated puzzle (${dateLabel})` : 'Curated puzzle',
    externalUrl:
      typeof data.url === 'string' && data.url.startsWith('https://') ? data.url : undefined,
    ...(parsed.sanitizedNotes.length > 0 ? { sanitizedNotes: parsed.sanitizedNotes } : {}),
  };
}

function shuffleInPlace<T>(items: T[]): T[] {
  for (let i = items.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

const prefetchQueues: Record<'lichess-game' | 'lichess-puzzle', RandomPositionResult[]> = {
  'lichess-game': [],
  'lichess-puzzle': [],
};

export function clearRandomPositionBuffers(): void {
  prefetchQueues['lichess-game'] = [];
  prefetchQueues['lichess-puzzle'] = [];
}

async function refillLichessQueue(
  source: 'lichess-game' | 'lichess-puzzle',
  fetchImpl: typeof fetch,
): Promise<void> {
  const isPuzzle = source === 'lichess-puzzle';
  const dataset = isPuzzle ? 'Lichess/chess-puzzles' : 'Lichess/chess-position-evaluations';
  const maxOffset =
    (isPuzzle ? HF_LICHESS_PUZZLES_TOTAL_ROWS : HF_LICHESS_EVALS_TOTAL_ROWS) - HF_BATCH_SIZE;
  const offset = Math.floor(Math.random() * maxOffset);
  const url =
    `https://datasets-server.huggingface.co/rows` +
    `?dataset=${encodeURIComponent(dataset)}&config=default&split=train` +
    `&offset=${offset}&length=${HF_BATCH_SIZE}`;

  const resp = await fetchImpl(url);
  if (!resp.ok) {
    throw new Error(`Lichess dataset HTTP ${resp.status}`);
  }
  const payload = (await resp.json()) as { rows?: Array<{ row_idx?: number; row?: unknown }> };
  const parsed: RandomPositionResult[] = [];
  for (const entry of payload.rows ?? []) {
    const item = isPuzzle
      ? parseLichessPuzzleRow((entry.row ?? {}) as HfLichessPuzzleRow)
      : parseLichessEvalRow((entry.row ?? {}) as HfLichessEvalRow, entry.row_idx);
    if (item) {
      parsed.push(item);
    }
  }
  if (parsed.length === 0) {
    throw new Error('No valid positions returned from Lichess dataset.');
  }
  shuffleInPlace(parsed);
  prefetchQueues[source] = parsed;
}

export async function fetchRandomPosition(
  source: RandomPositionSource,
  fetchImpl: typeof fetch = fetch,
): Promise<RandomPositionResult> {
  if (source === 'chesscom-puzzle') {
    const resp = await fetchImpl('https://api.chess.com/pub/puzzle/random', {
      cache: 'no-store',
    });
    if (!resp.ok) {
      throw new Error(`Chess.com puzzle API HTTP ${resp.status}`);
    }
    const payload = (await resp.json()) as ChessComPuzzleResponse;
    const item = parseChessComPuzzlePayload(payload);
    if (!item) {
      throw new Error('Chess.com API returned an invalid FEN.');
    }
    return item;
  }

  const queue = prefetchQueues[source];
  if (queue.length === 0) {
    await refillLichessQueue(source, fetchImpl);
  }
  const next = prefetchQueues[source].pop();
  if (!next) {
    throw new Error('Random position queue is empty.');
  }
  return next;
}
