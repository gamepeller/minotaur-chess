import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PipelineEngine, squareToIndex } from '@minotaur-chess/hud';
import {
  instantiateTelemetryWasm,
  type MovePreview,
  type TelemetryWasmInstance,
} from '@minotaur-chess/telemetry';
import { beforeAll, describe, expect, it } from 'vitest';
import { TELEMETRY_PRESET_POSITIONS } from '../minotaur/presetPositions';
import {
  ariadneToBuffers,
  buildStaticPositionBuffers,
  computeKnightHopGrid,
} from './ariadneToBuffers';
import { buildMinotaurBoardModel } from './boardModel';
import { findPeekHotkeyByEvent, PEEK_HOTKEYS } from './peekHotkeys';
import { createHudConfigFromPreset, HUD_PRESETS } from './presets';
import {
  buildEnabledTechniqueMap,
  buildParamOverridesMap,
  MINOTAUR_TECHNIQUES,
  parseHudPipelineConfigJson,
  serializeHudPipelineConfig,
} from './techniques';

interface CorpusEntry {
  readonly id: string;
  readonly fen: string;
  readonly source: string;
  readonly url: string;
  readonly slots: readonly string[];
}

interface LichessCorpus {
  readonly slots: Readonly<Record<string, string>>;
  readonly positions: readonly CorpusEntry[];
}

function resolveFirstExisting(candidates: readonly string[]): string {
  for (const rel of candidates) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) return abs;
  }
  throw new Error(`Could not locate required file from ${process.cwd()}: ${candidates.join(', ')}`);
}

describe('web/src/hud-engine (real CC0 Lichess corpus end-to-end shader pipeline)', () => {
  let wasm: TelemetryWasmInstance;
  let corpus: LichessCorpus;

  beforeAll(async () => {
    const wasmPath = resolveFirstExisting([
      '../telemetry/wasm/minotaur_telemetry.wasm',
      'telemetry/wasm/minotaur_telemetry.wasm',
      'public/wasm/minotaur_telemetry.wasm',
      '../telemetry/ts/dist/minotaur_telemetry.wasm',
      '../telemetry/engine/build-wasm/minotaur_telemetry.wasm',
      'web/public/wasm/minotaur_telemetry.wasm',
      'telemetry/ts/dist/minotaur_telemetry.wasm',
    ]);
    wasm = await instantiateTelemetryWasm(readFileSync(wasmPath));

    const corpusPath = resolveFirstExisting([
      '../telemetry/fixtures/lichess_corpus.json',
      'fixtures/lichess_corpus.json',
      'telemetry/fixtures/lichess_corpus.json',
    ]);
    corpus = JSON.parse(readFileSync(corpusPath, 'utf-8')) as LichessCorpus;
  });

  function findSlotEntry(slot: string): CorpusEntry {
    const id = corpus.slots[slot];
    const found =
      (id ? corpus.positions.find((e) => e.id === id) : undefined) ??
      corpus.positions.find((e) => e.slots.includes(slot));
    expect(found, `Expected real Lichess corpus entry for slot "${slot}"`).toBeDefined();
    return found!;
  }

  function runPipelineForFen(
    fen: string,
    opts: {
      presetId?: Parameters<typeof createHudConfigFromPreset>[0];
      orientation?: 'white' | 'black';
      hoveredSquare?: string | null;
      dragFrom?: string | null;
      dragPreview?: MovePreview | null;
      soloPass?: string | null;
      engine?: PipelineEngine;
      versions?: { position: number; hover: number; drag: number };
    } = {},
  ) {
    const tel = wasm.analyzeFen(fen);
    const model = buildMinotaurBoardModel(tel)!;
    const orientation = opts.orientation ?? 'white';
    const staticBuffers = buildStaticPositionBuffers(model, orientation);
    const config = createHudConfigFromPreset(opts.presetId ?? 'lab');
    const engine = opts.engine ?? new PipelineEngine();

    const scene = ariadneToBuffers({
      boardModel: model,
      staticBuffers,
      orientation,
      hoveredSquare: opts.hoveredSquare ?? null,
      selectedSquare: null,
      dragFrom: opts.dragFrom ?? null,
      dragPreview: opts.dragPreview ?? null,
      hoveredMaiaMove: null,
      showEngineHints: false,
      peekGroup: null,
      soloPass: opts.soloPass ?? null,
      versions: opts.versions ?? { position: 1, hover: 1, drag: 1 },
    });

    const frame = engine.run(MINOTAUR_TECHNIQUES, scene, {
      masterEnabled: config.enabled,
      enabledTechniques: buildEnabledTechniqueMap(config),
      paramOverrides: buildParamOverridesMap(config),
      soloTarget: opts.soloPass ?? null,
      rasterResolution: 64,
    });
    return { tel, model, staticBuffers, scene, frame };
  }

  it('keeps every curated TELEMETRY_PRESET_POSITIONS showcase FEN synced 1:1 with lichess_corpus.json', () => {
    const corpusByFen = new Map(corpus.positions.map((e) => [e.fen, e]));
    for (const preset of TELEMETRY_PRESET_POSITIONS) {
      if (!preset.corpusSlot) continue;
      const entry = corpusByFen.get(preset.fen);
      expect(
        entry,
        `Preset "${preset.id}" must exist verbatim in lichess_corpus.json`,
      ).toBeDefined();
      expect(entry!.slots).toContain(preset.corpusSlot);
      if (preset.sourceUrl) {
        expect(entry!.url).toBe(preset.sourceUrl);
      }
    }
  });

  it('emits continuous bipolar control heatmap, urgent/pin frames, and multi-leg masked battery / skewer rays on real games', () => {
    const batteryEntry = findSlotEntry('masked_battery_king');
    const batteryRun = runPipelineForFen(batteryEntry.fen, { presetId: 'lab' });
    expect(batteryRun.tel.tactics.masked_batteries.length).toBeGreaterThan(0);
    expect(batteryRun.frame.raster).not.toBeNull();
    expect(
      batteryRun.frame.edges.some(
        (e) => e.passId === 'rays.maskedBatteries' && (e.via?.length ?? 0) === 1,
      ),
    ).toBe(true);

    const skewerEntry = findSlotEntry('skewer');
    const skewerRun = runPipelineForFen(skewerEntry.fen, { presetId: 'lab' });
    expect(skewerRun.tel.tactics.skewers.length).toBeGreaterThan(0);
    expect(
      skewerRun.frame.edges.some((e) => e.passId === 'rays.skewers' && (e.via?.length ?? 0) === 1),
    ).toBe(true);

    const mateEntry = findSlotEntry('mate_in_1');
    const mateRun = runPipelineForFen(mateEntry.fen, { presetId: 'tactics' });
    expect(mateRun.frame.floorSprites.some((s) => s.passId === 'urgent.mateFrame')).toBe(true);
    expect(
      mateRun.frame.tokens.some((t) => t.passId === 'urgent.mateBadge' && t.text === 'M1'),
    ).toBe(true);
  });

  it('renders Color Complex dominance, weak hatches, bishop badges, and hover clash/target rays on real French Bad Bishop game', () => {
    const entry = findSlotEntry('french_bad_bishop');
    const initial = runPipelineForFen(entry.fen, { presetId: 'color-complex' });
    const badBishop = initial.model.colorComplex.bishops.find((b) => b.quality === 'bad');
    expect(badBishop).toBeDefined();

    // Non-bishop/non-pawn pieces are dimmed via Z3 ENTITY_MOD
    expect(initial.frame.entityMods.size).toBeGreaterThan(0);
    expect(initial.frame.tokens.some((t) => t.passId === 'bishop.badMarker')).toBe(true);

    // Hovering the bad bishop highlights its own blocking pawns with floor corner brackets (not arrows!)
    const hovered = runPipelineForFen(entry.fen, {
      presetId: 'color-complex',
      hoveredSquare: badBishop!.sq,
    });
    expect(
      hovered.frame.floorSprites.some(
        (s) => s.passId === 'bishop.hoverClashes' && s.shape === 'corners',
      ),
    ).toBe(true);
    expect(
      hovered.frame.edges.some(
        (e) => e.passId === 'bishop.hoverClashes' || e.passId === 'bishop.hoverTargets',
      ),
    ).toBe(false);
  });

  it('renders Endgame Rule of the Square hover rect, promotion clock pills, and Opposition ring on real endgame positions', () => {
    const sqEntry = findSlotEntry('pawn_endgame_outside_square');
    const init = runPipelineForFen(sqEntry.fen, { presetId: 'endgame' });
    const passer = init.model.endgame.passedPawns[0];
    expect(passer).toBeDefined();
    expect(init.frame.tokens.some((t) => t.passId === 'endgame.passerClockPills')).toBe(true);

    const hoverPasser = runPipelineForFen(sqEntry.fen, {
      presetId: 'endgame',
      hoveredSquare: passer.sq,
    });
    expect(
      hoverPasser.frame.regions.some(
        (r) => r.passId === 'endgame.ruleOfSquareRect' && r.kind === 'rect',
      ),
    ).toBe(true);

    const oppEntry = findSlotEntry('pawn_endgame_opposition');
    const oppRun = runPipelineForFen(oppEntry.fen, { presetId: 'endgame' });
    expect(oppRun.model.endgame.opposition.active).toBe(true);
    expect(oppRun.frame.floorSprites.some((s) => s.passId === 'endgame.oppositionRing')).toBe(true);
  });

  it('computes exact Knight-hop BFS distances and executes Into-the-Breach drag diff with ghost piece & broken defenses', () => {
    // Programmatic BFS invariant: a1 knight reaches b3/c2 in 1 hop, h8 in 6 hops
    const hops = computeKnightHopGrid('a1');
    expect(hops[squareToIndex('a1')]).toBe(0);
    expect(hops[squareToIndex('b3')]).toBe(1);
    expect(hops[squareToIndex('c2')]).toBe(1);
    expect(hops[squareToIndex('h8')]).toBe(6);

    // Real Lichess broken-defense drag preview position
    const tetherEntry = findSlotEntry('broken_defense_preview');
    const tel = wasm.analyzeFen(tetherEntry.fen);
    const breakingMove = tel.moves.find((m) => m.breaks_defense_of.length > 0);
    expect(breakingMove).toBeDefined();

    const from = breakingMove!.uci.slice(0, 2);
    const to = breakingMove!.uci.slice(2, 4);
    const preview = wasm.previewMove(tetherEntry.fen, breakingMove!.uci);
    expect(preview.legal).toBe(true);
    expect(preview.broken_defenses.length).toBeGreaterThan(0);

    const dragRun = runPipelineForFen(tetherEntry.fen, {
      presetId: 'lab',
      dragFrom: from,
      hoveredSquare: to,
      dragPreview: preview,
    });
    expect(dragRun.frame.ghosts).toHaveLength(1);
    expect(dragRun.frame.ghosts[0].cell).toBe(to);
    expect(dragRun.frame.edges.some((e) => e.passId === 'drag.brokenDefenses')).toBe(true);
    expect(dragRun.frame.tokens.some((t) => t.passId === 'drag.destSeePill')).toBe(true);
  });

  it('preserves 0 static raster recomputes during hover transitions and round-trips every Shader Preset cleanly via JSON', () => {
    const entry = findSlotEntry('pins_abs_and_rel');
    const engine = new PipelineEngine();
    const tel = wasm.analyzeFen(entry.fen);
    const model = buildMinotaurBoardModel(tel)!;
    const staticBuffers = buildStaticPositionBuffers(model, 'white');
    const config = createHudConfigFromPreset('lab');

    const runFrame = (hoverSq: string | null, hoverVer: number) => {
      const scene = ariadneToBuffers({
        boardModel: model,
        staticBuffers,
        orientation: 'white',
        hoveredSquare: hoverSq,
        selectedSquare: null,
        dragFrom: null,
        dragPreview: null,
        hoveredMaiaMove: null,
        showEngineHints: false,
        peekGroup: null,
        soloPass: null,
        versions: { position: 1, hover: hoverVer, drag: 0 },
      });
      return engine.run(MINOTAUR_TECHNIQUES, scene, {
        masterEnabled: config.enabled,
        enabledTechniques: buildEnabledTechniqueMap(config),
        paramOverrides: buildParamOverridesMap(config),
        rasterResolution: 64,
      });
    };

    const first = runFrame('d5', 1);
    expect(first.stats.rasterRecomputes).toBeGreaterThan(0);

    const second = runFrame('f4', 2);
    expect(second.stats.rasterRecomputes).toBe(0);
    expect(second.stats.cacheHits).toBeGreaterThan(0);

    // Every preset + Hold-to-Peek hotkey references valid registered techniques & round-trips JSON
    const techIdSet = new Set(MINOTAUR_TECHNIQUES.map((t) => t.id));
    for (const preset of HUD_PRESETS) {
      for (const tid of preset.enabledTechniques) {
        expect(
          techIdSet.has(tid),
          `Preset "${preset.id}" references unknown technique "${tid}"`,
        ).toBe(true);
      }
      const cfg = createHudConfigFromPreset(preset.id);
      const serialized = serializeHudPipelineConfig(cfg);
      const parsed = parseHudPipelineConfigJson(serialized);
      expect(parsed.ok).toBe(true);
    }

    for (const hk of PEEK_HOTKEYS) {
      for (const tid of hk.techniqueIds) {
        expect(techIdSet.has(tid)).toBe(true);
      }
      expect(findPeekHotkeyByEvent({ key: hk.key, code: hk.code })?.peekGroupId).toBe(
        hk.peekGroupId,
      );
      // Modifier keys must not hijack browser shortcuts (Ctrl+C, Ctrl+P, etc.)
      expect(findPeekHotkeyByEvent({ key: hk.key, code: hk.code, ctrlKey: true })).toBeNull();
    }
  });
});
