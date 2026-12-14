import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { instantiateTelemetryWasm, type PositionTelemetry } from '@minotaur-chess/telemetry';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { EMPTY_EVAL_SNAPSHOT } from '../engines/evalMath';
import { buildDisagreementAxisModel } from './evalAdapters';

interface CorpusFixture {
  slots: Record<string, string>;
  positions: Array<{ id: string; fen: string; slots: string[] }>;
}

function resolveWasmPath(): string {
  for (const rel of [
    '../telemetry/wasm/minotaur_telemetry.wasm',
    'telemetry/wasm/minotaur_telemetry.wasm',
    'public/wasm/minotaur_telemetry.wasm',
    '../telemetry/ts/dist/minotaur_telemetry.wasm',
    '../telemetry/engine/build-wasm/minotaur_telemetry.wasm',
    'web/public/wasm/minotaur_telemetry.wasm',
    'telemetry/ts/dist/minotaur_telemetry.wasm',
  ]) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) return abs;
  }
  throw new Error(`Missing minotaur_telemetry.wasm from ${process.cwd()}.`);
}

function loadCorpusFixture(): CorpusFixture {
  for (const rel of [
    '../telemetry/fixtures/lichess_corpus.json',
    'telemetry/fixtures/lichess_corpus.json',
    'fixtures/lichess_corpus.json',
  ]) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) {
      return JSON.parse(readFileSync(abs, 'utf-8')) as CorpusFixture;
    }
  }
  throw new Error(`Missing telemetry/fixtures/lichess_corpus.json from ${process.cwd()}.`);
}

describe('evalAdapters — Combined UCI vs. 1-Ply Disagreement Eval Bar (real Lichess corpus)', () => {
  let wasm: Awaited<ReturnType<typeof instantiateTelemetryWasm>>;
  let corpus: CorpusFixture;
  let tacticalTelemetry: PositionTelemetry;

  beforeAll(async () => {
    wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));
    corpus = loadCorpusFixture();
    const slotId = corpus.slots.pins_abs_and_rel;
    const entry =
      (slotId ? corpus.positions.find((p) => p.id === slotId) : undefined) ??
      corpus.positions.find((p) => p.slots.includes('pins_abs_and_rel'));
    if (!entry) {
      throw new Error('Missing pins_abs_and_rel slot in lichess_corpus.json');
    }
    tacticalTelemetry = wasm.analyzeFen(entry.fen);
  });

  it('partitions agreement and hatched horizon-disagreement spans cleanly for both hidden White and hidden Black edges', () => {
    const base1Ply = tacticalTelemetry.summary.total_1ply_cp;

    // Hidden White edge: deep UCI sees +240 cp higher than 1-ply
    const whiteEdge = buildDisagreementAxisModel({
      uciEval: { scoreCp: base1Ply + 240, scoreMate: null, terminalOutcome: null, depth: 18 },
      uciStatus: 'ready',
      telemetry: tacticalTelemetry,
    });

    expect(whiteEdge.hasUci).toBe(true);
    expect(whiteEdge.hiddenAdvantageSide).toBe('w');
    expect(whiteEdge.disagreementCp).toBe(240);
    expect(whiteEdge.pUci).toBeGreaterThan(whiteEdge.p1Ply);
    expect(whiteEdge.deltaText).toBe('Δ+2.4');

    const gapSpan = whiteEdge.spans.find((s) => s.id === 'disagreement-gap');
    expect(gapSpan).toBeDefined();
    expect(gapSpan?.pattern).toBe('hatch');
    expect(gapSpan?.from).toBeCloseTo(whiteEdge.p1Ply, 6);
    expect(gapSpan?.to).toBeCloseTo(whiteEdge.pUci, 6);

    // Contiguous invariant across the full [0..1] bar
    expect(whiteEdge.spans[0].from).toBe(0);
    expect(whiteEdge.spans[whiteEdge.spans.length - 1].to).toBe(1);
    for (let i = 1; i < whiteEdge.spans.length; i += 1) {
      expect(whiteEdge.spans[i].from).toBeCloseTo(whiteEdge.spans[i - 1].to, 6);
    }

    // Hidden Black edge: deep UCI sees -280 cp lower than 1-ply
    const blackEdge = buildDisagreementAxisModel({
      uciEval: { scoreCp: base1Ply - 280, scoreMate: null, terminalOutcome: null, depth: 18 },
      uciStatus: 'ready',
      telemetry: tacticalTelemetry,
    });

    expect(blackEdge.hiddenAdvantageSide).toBe('b');
    expect(blackEdge.disagreementCp).toBe(-280);
    expect(blackEdge.deltaText).toBe('Δ-2.8');
    const blackGap = blackEdge.spans.find((s) => s.id === 'disagreement-gap');
    expect(blackGap?.pattern).toBe('hatch-reverse');
    expect(blackGap?.from).toBeCloseTo(blackEdge.pUci, 6);
    expect(blackGap?.to).toBeCloseTo(blackEdge.p1Ply, 6);
  });

  it('supports Phase 2 PV-Sweep color-coded compensation sub-spans and hover spotlight callbacks cleanly', () => {
    const base1Ply = tacticalTelemetry.summary.total_1ply_cp;
    const onHoverSquares = vi.fn();

    const sliced = buildDisagreementAxisModel({
      uciEval: { scoreCp: base1Ply + 300, scoreMate: null, terminalOutcome: null, depth: 20 },
      uciStatus: 'ready',
      telemetry: tacticalTelemetry,
      onHoverSquares,
      pvCompensationSlices: [
        {
          id: 'king-attack',
          label: 'King Attack',
          weight: 2,
          color: '#f43f5e',
          squares: ['g7', 'h7'],
        },
        {
          id: 'passed-pawn',
          label: 'Passed Pawn',
          weight: 1,
          color: '#38bdf8',
          squares: ['d6', 'd7', 'd8'],
        },
      ],
    });

    const pvSpans = sliced.spans.filter((s) => s.id.startsWith('pv-slice-'));
    expect(pvSpans).toHaveLength(2);
    const totalGap = sliced.pUci - sliced.p1Ply;
    expect(pvSpans[0].to - pvSpans[0].from).toBeCloseTo((2 / 3) * totalGap, 5);
    expect(pvSpans[1].to - pvSpans[1].from).toBeCloseTo((1 / 3) * totalGap, 5);
    expect(pvSpans[0].from).toBeCloseTo(sliced.p1Ply, 5);
    expect(pvSpans[1].to).toBeCloseTo(sliced.pUci, 5);

    pvSpans[0].onHoverStart?.();
    expect(onHoverSquares).toHaveBeenLastCalledWith(['g7', 'h7']);
    pvSpans[0].onHoverEnd?.();
    expect(onHoverSquares).toHaveBeenLastCalledWith(null);
  });

  it('falls back cleanly to live 1-Ply + interactive +UCI action when UCI is idle or hints are hidden', () => {
    const onLoad = vi.fn();
    const idleModel = buildDisagreementAxisModel({
      uciEval: EMPTY_EVAL_SNAPSHOT,
      uciStatus: 'idle',
      telemetry: tacticalTelemetry,
      onRequestLoadUci: onLoad,
    });

    expect(idleModel.hasUci).toBe(false);
    expect(idleModel.hiddenAdvantageSide).toBeNull();
    expect(idleModel.statusOverlay.status).toBe('ready');
    const loadCallout = idleModel.callouts.find((c) => c.id === 'load-uci-action');
    expect(loadCallout?.text).toBe('+UCI');
    loadCallout?.onClick?.();
    expect(onLoad).toHaveBeenCalledTimes(1);

    // Legal drag preview adds an amber preview tick and centered delta badge
    const legalMove = tacticalTelemetry.moves[0];
    expect(legalMove).toBeDefined();
    const preview = wasm.previewMove(tacticalTelemetry.fen, legalMove.uci);
    const dragModel = buildDisagreementAxisModel({
      uciEval: {
        scoreCp: tacticalTelemetry.summary.total_1ply_cp + 180,
        scoreMate: null,
        terminalOutcome: null,
      },
      uciStatus: 'ready',
      telemetry: tacticalTelemetry,
      dragPreview: preview,
    });
    expect(dragModel.ticks.some((t) => t.id === 'drag-preview')).toBe(true);
    expect(dragModel.callouts.some((c) => c.id === 'drag-delta')).toBe(true);

    // Mismatched-FEN UCI eval must never blend with a different position's 1-Ply telemetry
    const staleUciModel = buildDisagreementAxisModel({
      uciEval: {
        fen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
        scoreCp: 500,
        scoreMate: null,
        terminalOutcome: null,
      },
      uciStatus: 'ready',
      telemetry: tacticalTelemetry,
    });
    expect(staleUciModel.hasUci).toBe(false);

    // Mate-0 delta formats cleanly as 'Δ#' (not 'Δ-M')
    const mateZeroModel = buildDisagreementAxisModel({
      uciEval: {
        fen: tacticalTelemetry.fen,
        scoreCp: null,
        scoreMate: 0,
        terminalOutcome: null,
      },
      uciStatus: 'ready',
      telemetry: tacticalTelemetry,
    });
    expect(mateZeroModel.deltaText).toBe('Δ#');
  });
});
