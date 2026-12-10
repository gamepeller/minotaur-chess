import { afterEach, describe, expect, it } from 'vitest';
import {
  clampUciSearchDepth,
  DEFAULT_UCI_SEARCH_DEPTH,
  getDefaultEngineConfig,
  getEngineConfig,
  resetEngineConfigOverrides,
  saveEngineConfigOverrides,
} from './engineConfig';
import {
  buildCrossOriginUciWorkerBootstrap,
  buildPositionCommand,
  inferCompanionWasmUrl,
  parseUciInfoLine,
  UciWorkerClient,
  type UciSearchInfo,
  type UciWorkerLike,
} from './uciWorkerClient';
import { isValidModelUrl } from './maiaWorkerClient';
import {
  decodeMaiaTopMoves,
  encodeMaiaBoardTensor,
  MAIA_ALL_MOVES,
  MAIA_MOVE_TO_INDEX,
  mapEloToMaiaCategory,
  mirrorFen,
  mirrorUciMove,
} from './maiaCodec';

describe('engineConfig', () => {
  afterEach(() => {
    resetEngineConfigOverrides();
  });

  it('resolves subpath-safe default telemetry WASM URL', () => {
    const cfg = getDefaultEngineConfig();
    expect(cfg.telemetryWasmUrl).toMatch(/\/wasm\/minotaur_telemetry\.wasm$/);
    expect(getEngineConfig().telemetryWasmUrl).toBeTruthy();
    expect(saveEngineConfigOverrides({}).telemetryWasmUrl).toBeTruthy();
  });

  it('clamps UCI search depth and defaults to 18', () => {
    expect(getDefaultEngineConfig().uciSearchDepth).toBe(DEFAULT_UCI_SEARCH_DEPTH);
    expect(DEFAULT_UCI_SEARCH_DEPTH).toBe(18);
    expect(clampUciSearchDepth(20)).toBe(20);
    expect(clampUciSearchDepth('14')).toBe(14);
    expect(clampUciSearchDepth(2)).toBe(8);
    expect(clampUciSearchDepth(40)).toBe(24);
    expect(clampUciSearchDepth('not-a-number')).toBe(18);
  });
});

class MockUciWorker implements UciWorkerLike {
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  commands: string[] = [];
  terminated = false;

  postMessage(message: unknown): void {
    const cmd = String(message);
    this.commands.push(cmd);
    if (cmd === 'uci') {
      this.emitAsync('id name Stockfish 19 Lite Mock\nuciok');
    } else if (cmd === 'isready') {
      this.emitAsync('readyok');
    }
  }

  emit(text: string): void {
    this.onmessage?.({ data: text } as MessageEvent<unknown>);
  }

  emitAsync(text: string): void {
    queueMicrotask(() => this.emit(text));
  }

  terminate(): void {
    this.terminated = true;
  }
}

describe('uciWorkerClient pure helpers & serialized protocol', () => {
  it('parses UCI info lines with cp, wdl, multipv, and pv', () => {
    const info = parseUciInfoLine(
      'info depth 14 seldepth 21 multipv 2 score cp 37 wdl 412 520 68 nodes 123456 nps 987654 pv e2e4 e7e5 g1f3',
    );
    expect(info).not.toBeNull();
    expect(info?.depth).toBe(14);
    expect(info?.seldepth).toBe(21);
    expect(info?.multipv).toBe(2);
    expect(info?.scoreCp).toBe(37);
    expect(info?.bound).toBeUndefined();
    expect(info?.wdl).toEqual([412, 520, 68]);
    expect(info?.nodes).toBe(123456);
    expect(info?.pv).toEqual(['e2e4', 'e7e5', 'g1f3']);
  });

  it('parses mate scores and aspiration-window lowerbound/upperbound flags', () => {
    const info = parseUciInfoLine('info depth 10 score mate -3 pv d1h5 g7g6 h5e5');
    expect(info?.scoreMate).toBe(-3);
    expect(info?.scoreCp).toBeUndefined();
    expect(info?.bound).toBeUndefined();
    expect(info?.pv).toEqual(['d1h5', 'g7g6', 'h5e5']);

    const lb = parseUciInfoLine('info depth 16 seldepth 24 multipv 1 score cp 245 lowerbound pv e2e4');
    expect(lb?.scoreCp).toBe(245);
    expect(lb?.bound).toBe('lowerbound');

    const ub = parseUciInfoLine('info depth 16 seldepth 22 multipv 1 score cp -180 upperbound pv e2e4');
    expect(ub?.scoreCp).toBe(-180);
    expect(ub?.bound).toBe('upperbound');
  });

  it('formats position commands with and without move history', () => {
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    expect(buildPositionCommand(startFen)).toBe(`position fen ${startFen}`);
    expect(buildPositionCommand(startFen, ['e2e4', 'e7e5', 'g1f3'])).toBe(
      `position fen ${startFen} moves e2e4 e7e5 g1f3`,
    );
  });

  it('infers companion .wasm URL and builds locateFile bootstrap', () => {
    const jsUrl = 'https://cdn.example.com/engines/uci-engine.js';
    expect(inferCompanionWasmUrl(jsUrl)).toBe('https://cdn.example.com/engines/uci-engine.wasm');
    const bootstrap = buildCrossOriginUciWorkerBootstrap(jsUrl, 'console.log("ok");');
    expect(bootstrap).toContain('locateFile');
    expect(bootstrap).toContain('https://cdn.example.com/engines/uci-engine.wasm');
    expect(bootstrap).toContain('console.log("ok");');
  });

  it('drains prior bestmove after stop before sending ucinewgame/position/go and blocks stale lines', async () => {
    const mockWorker = new MockUciWorker();
    const client = new UciWorkerClient({ workerFactory: () => mockWorker });
    const name = await client.init('/mock/stockfish.js');
    expect(name).toBe('Stockfish 19 Lite Mock');

    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const firstInfos: UciSearchInfo[] = [];
    const secondInfos: UciSearchInfo[] = [];

    const search1 = client.analyzeFen(startFen, {
      depth: 18,
      moves: ['e2e4'],
      onInfo: (info) => firstInfos.push(info),
    });

    await new Promise((r) => setTimeout(r, 10));
    expect(mockWorker.commands).toContain('ucinewgame');
    expect(mockWorker.commands).toContain(`position fen ${startFen} moves e2e4`);
    expect(mockWorker.commands[mockWorker.commands.length - 1]).toBe('go depth 18');

    const search2 = client.analyzeFen(startFen, {
      depth: 18,
      moves: ['e2e4', 'e7e5'],
      onInfo: (info) => secondInfos.push(info),
    });

    await new Promise((r) => setTimeout(r, 10));
    const res1 = await search1;
    expect(res1.aborted).toBe(true);
    expect(mockWorker.commands[mockWorker.commands.length - 1]).toBe('stop');
    expect(mockWorker.commands.filter((c) => c.includes('moves e2e4 e7e5'))).toHaveLength(0);

    mockWorker.emit('info depth 12 multipv 1 score cp 450 pv e7e5');
    mockWorker.emit('bestmove e7e5');

    await new Promise((r) => setTimeout(r, 10));
    expect(secondInfos).toHaveLength(0);
    expect(mockWorker.commands).toContain(`position fen ${startFen} moves e2e4 e7e5`);
    expect(mockWorker.commands[mockWorker.commands.length - 1]).toBe('go depth 18');

    mockWorker.emit('info depth 18 multipv 1 score cp 320 lowerbound pv g1f3');
    mockWorker.emit('info depth 18 multipv 1 score cp 28 pv g1f3 b8c6');
    mockWorker.emit('bestmove g1f3 ponder b8c6');

    const res2 = await search2;
    expect(res2.aborted).toBe(false);
    expect(res2.bestMove).toBe('g1f3');
    expect(res2.ponder).toBe('b8c6');
    expect(secondInfos).toHaveLength(1);
    expect(secondInfos[0].scoreCp).toBe(28);
    expect(res2.lines[0].scoreCp).toBe(28);

    client.dispose();
    expect(mockWorker.terminated).toBe(true);
  });

  it('aborts intermediate searches cleanly in rapid move bursts without sending duplicate stops', async () => {
    const mockWorker = new MockUciWorker();
    const client = new UciWorkerClient({ workerFactory: () => mockWorker });
    await client.init('/mock/stockfish.js');
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    const s1 = client.analyzeFen(startFen, { depth: 18, moves: ['e2e4'] });
    await new Promise((r) => setTimeout(r, 10));

    const s2 = client.analyzeFen(startFen, { depth: 18, moves: [] });
    const s3 = client.analyzeFen(startFen, { depth: 18, moves: ['e2e4'] });

    await new Promise((r) => setTimeout(r, 10));
    expect(mockWorker.commands.filter((c) => c === 'stop')).toHaveLength(1);

    mockWorker.emit('bestmove e7e5');
    await new Promise((r) => setTimeout(r, 10));

    expect((await s1).aborted).toBe(true);
    expect((await s2).aborted).toBe(true);

    mockWorker.emit('info depth 18 multipv 1 score cp -30 pv e7e5');
    mockWorker.emit('bestmove e7e5');
    const res3 = await s3;
    expect(res3.aborted).toBe(false);
    expect(res3.lines[0].scoreCp).toBe(-30);

    client.dispose();
  });

  it('sends stop to worker when a search times out so no orphan search leaks', async () => {
    const mockWorker = new MockUciWorker();
    const client = new UciWorkerClient({ workerFactory: () => mockWorker });
    await client.init('/mock/stockfish.js');
    const startFen = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

    await expect(
      client.analyzeFen(startFen, { depth: 18, timeoutMs: 30 }),
    ).rejects.toThrow(/timed out/i);

    expect(mockWorker.commands[mockWorker.commands.length - 1]).toBe('stop');
    client.dispose();
  });
});

describe('maiaWorkerClient & maiaCodec helpers', () => {
  it('validates http(s) and relative model URLs', () => {
    expect(isValidModelUrl('https://huggingface.co/example/maia2.onnx')).toBe(true);
    expect(isValidModelUrl('/models/maia2.onnx')).toBe(true);
    expect(isValidModelUrl('')).toBe(false);
    expect(isValidModelUrl('javascript:alert(1)')).toBe(false);
  });

  it('builds the exact 1,880-move canonical Maia-2 vocabulary in reverse-bitboard order', () => {
    expect(MAIA_ALL_MOVES.length).toBe(1880);
    expect(MAIA_MOVE_TO_INDEX.size).toBe(1880);
    expect(MAIA_ALL_MOVES[0]).toBe('a1h8');
    expect(MAIA_ALL_MOVES[1]).toBe('a1a8');
    expect(MAIA_MOVE_TO_INDEX.has('e7e8q')).toBe(true);
    expect(MAIA_MOVE_TO_INDEX.has('a7b8n')).toBe(true);
  });

  it('maps Elo ratings to Maia-2 discrete categories 0..10', () => {
    expect(mapEloToMaiaCategory(950)).toBe(0);
    expect(mapEloToMaiaCategory(1100)).toBe(1);
    expect(mapEloToMaiaCategory(1500)).toBe(5);
    expect(mapEloToMaiaCategory(1900)).toBe(9);
    expect(mapEloToMaiaCategory(2000)).toBe(10);
    expect(mapEloToMaiaCategory(2400)).toBe(10);
  });

  it('mirrors FEN and UCI moves accurately for Black to move', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const mirrored = mirrorFen(afterE4);
    expect(mirrored).toBe('rnbqkbnr/pppp1ppp/8/4p3/8/8/PPPPPPPP/RNBQKBNR w KQkq e6 0 1');
    expect(mirrorUciMove('e7e5')).toBe('e2e4');
    expect(mirrorUciMove('a2a1q')).toBe('a7a8q');
  });

  it('encodes 18x8x8 board tensor with correct piece, turn, castling, and en-passant planes', () => {
    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const { data, dims, mirrored } = encodeMaiaBoardTensor(afterE4);
    expect(dims).toEqual([1, 18, 8, 8]);
    expect(mirrored).toBe(true);
    expect(data[6 * 64 + 4 * 8 + 4]).toBe(1.0);
    expect(data[12 * 64]).toBe(1.0);
    expect(data[13 * 64]).toBe(1.0);
    expect(data[16 * 64]).toBe(1.0);
    expect(data[17 * 64 + 5 * 8 + 4]).toBe(1.0);
  });

  it('masks illegal moves, applies softmax, and returns top 5 moves for White and Black', () => {
    const startpos = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
    const logits = new Float32Array(1880).fill(-5);
    logits[MAIA_MOVE_TO_INDEX.get('a1h8')!] = 100;
    logits[MAIA_MOVE_TO_INDEX.get('e2e4')!] = 4.0;
    logits[MAIA_MOVE_TO_INDEX.get('d2d4')!] = 3.0;
    logits[MAIA_MOVE_TO_INDEX.get('g1f3')!] = 2.0;

    const topWhite = decodeMaiaTopMoves(startpos, logits, 5);
    expect(topWhite).toHaveLength(5);
    expect(topWhite[0].uci).toBe('e2e4');
    expect(topWhite[0].san).toBe('e4');
    expect(topWhite[1].uci).toBe('d2d4');
    expect(topWhite[2].uci).toBe('g1f3');
    expect(topWhite[0].probability).toBeGreaterThan(topWhite[1].probability);

    const afterE4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    const topBlack = decodeMaiaTopMoves(afterE4, logits, 5);
    expect(topBlack).toHaveLength(5);
    expect(topBlack[0].uci).toBe('e7e5');
    expect(topBlack[0].san).toBe('e5');
  });
});
