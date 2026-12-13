import { afterEach, describe, expect, it } from 'vitest';
import {
  clampUciSearchDepth,
  DEFAULT_UCI_ENGINE_URL,
  DEFAULT_UCI_SEARCH_DEPTH,
  getDefaultEngineConfig,
  getEngineConfig,
  resetEngineConfigOverrides,
  saveEngineConfigOverrides,
} from './engineConfig';
import {
  applyUciScoreToSnapshot,
  EMPTY_UCI_EVAL_SNAPSHOT,
  normalizeUciScoreToWhite,
} from './engineTypes';
import {
  decodeMaiaTopMoves,
  encodeMaiaBoardTensor,
  MAIA_ALL_MOVES,
  MAIA_MOVE_TO_INDEX,
  mapEloToMaiaCategory,
  mirrorFen,
  mirrorUciMove,
} from './maiaCodec';
import { isValidModelUrl } from './maiaWorkerClient';
import {
  checkUciWasiRefusal,
  createWasiLineWriter,
  DEAF_UCI_REFUSAL,
  filterUnheardUciLine,
  parseUciWasiDeclaration,
  QueueInput,
  runWasiModule,
  ScriptInput,
} from './uciWasiHost';
import {
  buildCrossOriginUciWorkerBootstrap,
  buildPositionCommand,
  inferCompanionWasmUrl,
  isStandaloneWasiUciUrl,
  parseUciInfoLine,
  type UciSearchInfo,
  UciWorkerClient,
  type UciWorkerLike,
} from './uciWorkerClient';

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

  it('defaults to the permissive MIT Caissa 2.0 WASI URL on Hugging Face', () => {
    const cfg = getDefaultEngineConfig();
    expect(cfg.uciEngineJsUrl).toBe(DEFAULT_UCI_ENGINE_URL);
    expect(cfg.uciEngineJsUrl).toMatch(/\/caissa-2\.0\.wasm$/);
    expect(getEngineConfig().uciEngineJsUrl).toBe(DEFAULT_UCI_ENGINE_URL);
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

    const lb = parseUciInfoLine(
      'info depth 16 seldepth 24 multipv 1 score cp 245 lowerbound pv e2e4',
    );
    expect(lb?.scoreCp).toBe(245);
    expect(lb?.bound).toBe('lowerbound');

    const ub = parseUciInfoLine(
      'info depth 16 seldepth 22 multipv 1 score cp -180 upperbound pv e2e4',
    );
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

    await expect(client.analyzeFen(startFen, { depth: 18, timeoutMs: 30 })).rejects.toThrow(
      /timed out/i,
    );

    expect(mockWorker.commands[mockWorker.commands.length - 1]).toBe('stop');
    client.dispose();
  });

  it('detects standalone .wasm UCI-over-WASI URLs cleanly', () => {
    expect(
      isStandaloneWasiUciUrl(
        'https://huggingface.co/sac-winged-bat/caissa-wasi-adapted/resolve/main/caissa-2.0.wasm',
      ),
    ).toBe(true);
    expect(isStandaloneWasiUciUrl('/wasm/caissa-2.0.wasm?v=2#frag')).toBe(true);
    expect(isStandaloneWasiUciUrl('https://cdn.example.com/engine.js')).toBe(false);
    expect(isStandaloneWasiUciUrl('https://cdn.example.com/engine.mjs')).toBe(false);
    expect(isStandaloneWasiUciUrl('')).toBe(false);
  });

  it('initializes standalone .wasm UCI engines via the WASI worker handshake and respects MultiPV options', async () => {
    const sentMessages: unknown[] = [];
    const mockWasiWorker: UciWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(message: unknown) {
        sentMessages.push(message);
        if (typeof message === 'object' && message !== null && '__minotaurWasiInit' in message) {
          queueMicrotask(() => {
            mockWasiWorker.onmessage?.({
              data: { __minotaurWasiLoaded: true, mode: 'jspi', byteLength: 78_383_239 },
            } as MessageEvent<unknown>);
          });
          return;
        }
        if (message === 'uci') {
          queueMicrotask(() => {
            mockWasiWorker.onmessage?.({
              data: 'id name Caissa 2.0\noption name Hash type spin default 16 min 1 max 1024\noption name MultiPV type spin default 1 min 1 max 256\nuciok',
            } as MessageEvent<unknown>);
          });
        } else if (message === 'isready') {
          queueMicrotask(() => {
            mockWasiWorker.onmessage?.({ data: 'readyok' } as MessageEvent<unknown>);
          });
        } else if (typeof message === 'string' && message.startsWith('go ')) {
          queueMicrotask(() => {
            mockWasiWorker.onmessage?.({
              data: 'info depth 14 multipv 1 score cp 24 wdl 300 600 100 pv e2e4 e7e5\nbestmove e2e4',
            } as MessageEvent<unknown>);
          });
        }
      },
      terminate() {},
    };

    const client = new UciWorkerClient({ wasiWorkerFactory: () => mockWasiWorker });
    const name = await client.init(DEFAULT_UCI_ENGINE_URL);
    expect(name).toBe('Caissa 2.0');
    expect(client.wasiMode).toBe('jspi');
    expect(sentMessages[0]).toEqual({
      __minotaurWasiInit: true,
      wasmUrl: DEFAULT_UCI_ENGINE_URL,
    });

    const result = await client.analyzeFen(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
      { depth: 14, multiPv: 1 },
    );
    expect(result.bestMove).toBe('e2e4');
    expect(result.lines[0]?.wdl).toEqual([300, 600, 100]);
    expect(sentMessages).toContain('setoption name MultiPV value 1');
    client.dispose();
  });

  it('skips setoption MultiPV when an engine advertises options without MultiPV and surfaces WASI init errors', async () => {
    const commands: string[] = [];
    const singlePvWorker: UciWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage(message: unknown) {
        if (typeof message === 'object' && message !== null && '__minotaurWasiInit' in message) {
          queueMicrotask(() => {
            singlePvWorker.onmessage?.({
              data: { __minotaurWasiLoaded: true, mode: 'jspi', byteLength: 1024 },
            } as MessageEvent<unknown>);
          });
          return;
        }
        const cmd = String(message);
        commands.push(cmd);
        if (cmd === 'uci') {
          queueMicrotask(() => {
            singlePvWorker.onmessage?.({
              data: 'id name Viridithas 20.0.0\noption name Hash type spin default 16 min 1 max 1024\nuciok',
            } as MessageEvent<unknown>);
          });
        } else if (cmd === 'isready') {
          queueMicrotask(() => {
            singlePvWorker.onmessage?.({ data: 'readyok' } as MessageEvent<unknown>);
          });
        } else if (cmd.startsWith('go ')) {
          queueMicrotask(() => {
            singlePvWorker.onmessage?.({ data: 'bestmove d2d4' } as MessageEvent<unknown>);
          });
        }
      },
      terminate() {},
    };

    const client = new UciWorkerClient({ wasiWorkerFactory: () => singlePvWorker });
    await client.init('/wasm/viridithas-20.0.0.wasm');
    await client.analyzeFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', {
      depth: 12,
    });
    expect(commands.some((c) => c.startsWith('setoption name MultiPV'))).toBe(false);
    client.dispose();

    const failingWorker: UciWorkerLike = {
      onmessage: null,
      onerror: null,
      postMessage() {
        queueMicrotask(() => {
          failingWorker.onmessage?.({
            data: { __minotaurWasiError: true, error: 'HTTP 404 Not Found' },
          } as MessageEvent<unknown>);
        });
      },
      terminate() {},
    };
    const failingClient = new UciWorkerClient({ wasiWorkerFactory: () => failingWorker });
    await expect(failingClient.init('/wasm/missing.wasm')).rejects.toThrow(/HTTP 404 Not Found/);
    failingClient.dispose();
  });
});

describe('uciWasiHost preview-1 protocol & helpers', () => {
  function encodeLeb(value: number): number[] {
    const out: number[] = [];
    let v = value;
    do {
      let byte = v & 0x7f;
      v >>>= 7;
      if (v !== 0) byte |= 0x80;
      out.push(byte);
    } while (v !== 0);
    return out;
  }

  it('parses uci_over_wasi custom section declarations and checks feature refusals', () => {
    const minimalWasm = new Uint8Array([0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00]);
    expect(parseUciWasiDeclaration(minimalWasm)).toEqual({ profile: 'polls', requires: [] });

    const encoder = new TextEncoder();
    const secName = encoder.encode('uci_over_wasi');
    const secPayload = encoder.encode('profile=deaf\nrequires=threads\n');
    const body = [...encodeLeb(secName.length), ...secName, ...secPayload];
    const customWasm = new Uint8Array([...minimalWasm, 0x00, ...encodeLeb(body.length), ...body]);

    const decl = parseUciWasiDeclaration(customWasm);
    expect(decl).toEqual({ profile: 'deaf', requires: ['threads'] });
    expect(checkUciWasiRefusal(decl, false)).toMatch(/threads/i);
    expect(checkUciWasiRefusal(decl, true)).toBeUndefined();
  });

  it('filters deaf/unbounded UCI commands and streams stdout lines cleanly', () => {
    expect(filterUnheardUciLine('stop', DEAF_UCI_REFUSAL)).toEqual([]);
    expect(filterUnheardUciLine('go infinite', DEAF_UCI_REFUSAL)).toEqual([
      `info string error: go infinite ${DEAF_UCI_REFUSAL}`,
      'bestmove 0000',
    ]);
    expect(filterUnheardUciLine('go depth 18', DEAF_UCI_REFUSAL)).toBeNull();

    const lines: string[] = [];
    const writer = createWasiLineWriter((line) => lines.push(line), undefined, true);
    const enc = new TextEncoder();
    writer(1, enc.encode('id name Replay\r\nuciok\r\ninfo depth 1 score cp 10 pv e2e4\n'));
    expect(lines).toEqual(['info depth 1 score cp 10 pv e2e4']);

    const q = new QueueInput();
    q.push(enc.encode('uci\n'));
    const out = new Uint8Array(4);
    expect(q.read(out, 0, 4)).toBe(4);
    expect(new TextDecoder().decode(out)).toBe('uci\n');
    expect(q.available()).toBe(0);
  });

  it('executes a WASI preview-1 module writing stdout and exiting cleanly via proc_exit', async () => {
    // Minimal WASI module:
    // imports wasi_snapshot_preview1.fd_write(i32,i32,i32,i32)->i32 and proc_exit(i32)->()
    // exports memory (1 page) and _start() which writes "uciok\n" (iov at 0..8, text at 16..22) and calls proc_exit(0).
    const payload = new TextEncoder().encode('uciok\n');
    const typeSecFull = [3, 0x60, 4, 0x7f, 0x7f, 0x7f, 0x7f, 1, 0x7f, 0x60, 1, 0x7f, 0, 0x60, 0, 0];
    const modName = [...new TextEncoder().encode('wasi_snapshot_preview1')];
    const fdWriteName = [...new TextEncoder().encode('fd_write')];
    const procExitName = [...new TextEncoder().encode('proc_exit')];
    const importSec = [
      2,
      modName.length,
      ...modName,
      fdWriteName.length,
      ...fdWriteName,
      0x00,
      0,
      modName.length,
      ...modName,
      procExitName.length,
      ...procExitName,
      0x00,
      1,
    ];
    const funcSec = [1, 2]; // func 2 -> type 2
    const memSec = [1, 0x00, 1]; // 1 page
    const memExpName = [...new TextEncoder().encode('memory')];
    const startExpName = [...new TextEncoder().encode('_start')];
    const exportSec = [
      2,
      memExpName.length,
      ...memExpName,
      0x02,
      0,
      startExpName.length,
      ...startExpName,
      0x00,
      2,
    ];
    // _start body: call fd_write(1, 0, 1, 8); drop; call proc_exit(0); end
    const bodyBytes = [
      0, // 0 locals
      0x41,
      1, // fd = 1
      0x41,
      0, // iovs = 0
      0x41,
      1, // iovs_len = 1
      0x41,
      8, // nwritten = 8
      0x10,
      0, // call fd_write
      0x1a, // drop
      0x41,
      0, // code = 0
      0x10,
      1, // call proc_exit
      0x0b, // end
    ];
    const codeSec = [1, ...encodeLeb(bodyBytes.length), ...bodyBytes];
    // Data segment at offset 0: iov { ptr: 16, len: 6 }, padding 8..16, then "uciok\n" at 16..22
    const memInit = [16, 0, 0, 0, payload.length, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, ...payload];
    const dataSec = [1, 0x00, 0x41, 0x00, 0x0b, ...encodeLeb(memInit.length), ...memInit];

    const section = (id: number, content: number[]) => [
      id,
      ...encodeLeb(content.length),
      ...content,
    ];
    const wasmBytes = new Uint8Array([
      0x00,
      0x61,
      0x73,
      0x6d,
      0x01,
      0x00,
      0x00,
      0x00,
      ...section(1, typeSecFull),
      ...section(2, importSec),
      ...section(3, funcSec),
      ...section(5, memSec),
      ...section(7, exportSec),
      ...section(10, codeSec),
      ...section(11, dataSec),
    ]);

    const mod = await WebAssembly.compile(wasmBytes);
    const outLines: string[] = [];
    const code = runWasiModule(
      mod,
      new ScriptInput(new Uint8Array(0)),
      ['tiny.wasm'],
      createWasiLineWriter((line) => outLines.push(line)),
    );
    expect(code).toBe(0);
    expect(outLines).toEqual(['uciok']);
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

describe('engineTypes UCI score normalization', () => {
  it('normalizes side-to-move UCI scores to White perspective', () => {
    expect(normalizeUciScoreToWhite('w', 120)).toEqual({ scoreCp: 120, scoreMate: null });
    expect(normalizeUciScoreToWhite('b', 120)).toEqual({ scoreCp: -120, scoreMate: null });
    expect(normalizeUciScoreToWhite('b', undefined, 3)).toEqual({ scoreCp: null, scoreMate: -3 });
    expect(normalizeUciScoreToWhite('w', undefined, -2)).toEqual({ scoreCp: null, scoreMate: -2 });
  });

  it('atomically replaces mate scores with centipawn scores without stale mate bleed-through', () => {
    const afterMate = applyUciScoreToSnapshot(EMPTY_UCI_EVAL_SNAPSHOT, 'w', {
      scoreMate: 2,
      depth: 12,
      targetDepth: 18,
      bestMove: 'd1h5',
      isSearching: false,
    });
    expect(afterMate.scoreMate).toBe(2);
    expect(afterMate.scoreCp).toBeNull();

    const afterCp = applyUciScoreToSnapshot(afterMate, 'b', {
      scoreCp: -140,
      depth: 18,
      targetDepth: 18,
      bestMove: 'g8f6',
      isSearching: false,
    });
    expect(afterCp.scoreMate).toBeNull();
    expect(afterCp.scoreCp).toBe(140);
    expect(afterCp.depth).toBe(18);
    expect(afterCp.targetDepth).toBe(18);
  });
});
