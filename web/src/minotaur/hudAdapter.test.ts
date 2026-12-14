import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  instantiateTelemetryWasm,
  type MovePreview,
  type PositionTelemetry,
} from '@minotaur-chess/telemetry';
import { Chess } from 'chess.js';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildCandidateUci } from '../game/fenUtils';
import {
  buildDragPreviewLines,
  buildHoverLines,
  buildMinotaurBoardModel,
  buildMovesByFromSquare,
  buildSquareOverlayProps,
  buildSquareUnderlayProps,
  DEFAULT_HUD_LAYER_SETTINGS,
  deriveSquareControl,
  type HudLayerSettings,
  isSameSoloFilter,
  resolveSdfWashMode,
  resolveSquareRenderState,
  type SquareAmbientModel,
  telemetryToEvalSnapshot,
} from './hudAdapter';
import { TELEMETRY_PRESET_POSITIONS } from './presetPositions';

interface LichessCorpusEntry {
  id: string;
  fen: string;
  url: string;
  slots: string[];
  preview_uci?: string;
}

interface LichessCorpus {
  slots: Record<string, string>;
  positions: LichessCorpusEntry[];
}

function resolveFirstExisting(candidates: readonly string[]): string {
  for (const rel of candidates) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) {
      return abs;
    }
  }
  throw new Error(`Missing required file from ${process.cwd()}: ${candidates.join(', ')}`);
}

function resolveWasmPath(): string {
  return resolveFirstExisting([
    '../telemetry/ts/dist/minotaur_telemetry.wasm',
    '../telemetry/engine/build-wasm/minotaur_telemetry.wasm',
    'public/wasm/minotaur_telemetry.wasm',
    'web/public/wasm/minotaur_telemetry.wasm',
    'telemetry/ts/dist/minotaur_telemetry.wasm',
  ]);
}

function loadLichessCorpus(): LichessCorpus {
  const path = resolveFirstExisting([
    '../telemetry/fixtures/lichess_corpus.json',
    'telemetry/fixtures/lichess_corpus.json',
    'fixtures/lichess_corpus.json',
  ]);
  return JSON.parse(readFileSync(path, 'utf-8')) as LichessCorpus;
}

function getSlotEntry(corpus: LichessCorpus, slot: string): LichessCorpusEntry {
  const id = corpus.slots[slot];
  const entry = corpus.positions.find((p) => p.id === id);
  if (!entry) {
    throw new Error(`Missing slot "${slot}" in lichess_corpus.json`);
  }
  return entry;
}

describe('minotaur hudAdapter (ariadne -> hud translation)', () => {
  let corpus: LichessCorpus;
  let analyzedCorpus: PositionTelemetry[];
  let pinned: PositionTelemetry;
  let hanging: PositionTelemetry;
  let mateIn1: PositionTelemetry;
  let kingAttack: PositionTelemetry;
  let rookEndgame: PositionTelemetry;
  let realPreview: MovePreview;
  let realPreviewFrom: string;
  let realPreviewTo: string;
  let scotchPreview: MovePreview;

  beforeAll(async () => {
    corpus = loadLichessCorpus();
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));
    analyzedCorpus = corpus.positions.map((entry) => wasm.analyzeFen(entry.fen));

    const bySlot = (slot: string) => {
      const entry = getSlotEntry(corpus, slot);
      return wasm.analyzeFen(entry.fen);
    };

    pinned = bySlot('pins_abs_and_rel');
    hanging = bySlot('hanging_piece');
    mateIn1 = bySlot('mate_in_1');
    kingAttack = bySlot('king_attack');
    rookEndgame = bySlot('rook_endgame_passer');

    const brokenEntry = getSlotEntry(corpus, 'broken_defense_preview');
    const previewUci = brokenEntry.preview_uci!;
    realPreviewFrom = previewUci.slice(0, 2);
    realPreviewTo = previewUci.slice(2, 4);
    realPreview = wasm.previewMove(brokenEntry.fen, previewUci);

    // Programmatic Scotch Game sequence from startpos (1.e4 e5 2.Nf3 Nc6 3.d4 Nf6 -> 4.Nxe5 drops d4 defense)
    const scotch = new Chess();
    for (const san of ['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'Nf6']) {
      scotch.move(san);
    }
    scotchPreview = wasm.previewMove(scotch.fen(), 'f3e5');
  });

  it('keeps every non-startpos preset in TELEMETRY_PRESET_POSITIONS synced 1:1 with real Lichess corpus provenance', () => {
    for (const preset of TELEMETRY_PRESET_POSITIONS) {
      if (preset.id === 'startpos') continue;
      expect(preset.corpusSlot, `${preset.id} must declare corpusSlot`).toBeTruthy();
      expect(preset.sourceUrl, `${preset.id} must declare sourceUrl`).toMatch(/^https:\/\//);
      const entry = getSlotEntry(corpus, preset.corpusSlot!);
      expect(preset.fen, `${preset.id} FEN matches lichess_corpus.json`).toBe(entry.fen);
      expect(preset.sourceUrl, `${preset.id} URL matches lichess_corpus.json`).toBe(entry.url);
    }
  });

  it('derives Ariadne-backed constraint, threat, hanging, and king armor models on real Lichess positions', () => {
    const pinnedModel = buildMinotaurBoardModel(pinned, 'white')!;
    const absPinnedSq = pinned.pieces.find((p) => p.tactics.pin?.kind === 'abs')!.sq;
    const relPinnedSq = pinned.pieces.find((p) => p.tactics.pin?.kind === 'rel')!.sq;
    expect(pinnedModel.squares.get(absPinnedSq)?.isPinnedAbs).toBe(true);
    expect(pinnedModel.squares.get(absPinnedSq)?.constraintCount).toBeGreaterThanOrEqual(1);
    expect(pinnedModel.squares.get(relPinnedSq)?.isPinnedRel).toBe(true);
    expect(pinnedModel.squares.get(relPinnedSq)?.constraintCount).toBeGreaterThanOrEqual(1);

    const hangingModel = buildMinotaurBoardModel(hanging, 'white')!;
    const hangingSq = hanging.pieces.find((p) => p.tactics.is_hanging)!.sq;
    expect(hangingModel.squares.get(hangingSq)?.isHanging).toBe(true);
    expect(hangingModel.squares.get(hangingSq)?.threatCount).toBeGreaterThanOrEqual(1);

    const mateModel = buildMinotaurBoardModel(mateIn1, 'white')!;
    const matedSide = mateIn1.sides.w.king.enemy_mate_in_1.length > 0 ? 'w' : 'b';
    const matedKingSq = mateIn1.pieces.find((p) => p.color === matedSide && p.type === 'K')!.sq;
    expect(mateModel.squares.get(matedKingSq)?.kingMateIn1).toBe(true);

    const kingAtkModel = buildMinotaurBoardModel(kingAttack, 'white')!;
    const dangerSide =
      kingAttack.sides.w.king.danger_cp < kingAttack.sides.b.king.danger_cp ? 'w' : 'b';
    const dangerKingSq = kingAttack.pieces.find(
      (p) => p.color === dangerSide && p.type === 'K',
    )!.sq;
    expect(kingAtkModel.squares.get(dangerKingSq)?.kingShelterPips).toBeGreaterThanOrEqual(0);
    expect(kingAtkModel.squares.get(dangerKingSq)?.kingShelterPips).toBeLessThanOrEqual(3);
    expect(kingAtkModel.squares.get(dangerKingSq)?.kingDangerCp).toBeLessThan(-30);
  });

  it('derives single-concept Friendly vs Enemy net square control that adapts on board flip', () => {
    expect(deriveSquareControl({ control: 0 }, 'white')).toEqual({
      polarity: 'neutral',
      strength: 0,
    });
    expect(deriveSquareControl({ control: 1 }, 'white')).toEqual({
      polarity: 'friendly',
      strength: 1,
    });
    expect(deriveSquareControl({ control: 3 }, 'white')).toEqual({
      polarity: 'friendly',
      strength: 2,
    });
    expect(deriveSquareControl({ control: 3 }, 'black')).toEqual({
      polarity: 'enemy',
      strength: 2,
    });
    expect(deriveSquareControl({ control: -2 }, 'black')).toEqual({
      polarity: 'friendly',
      strength: 2,
    });
  });

  it('decouples soft inner glows (Ariadne terrain) from sharp radial marks (piece/tactical cues) across real Lichess positions', () => {
    // 1. Real Lichess supported outpost adapts polarity across white/black board flip
    const outpostPos = analyzedCorpus.find((rep) =>
      rep.squares.some((s) => s.flags.outpost_for_w && s.flags.pawn_attacked_by_w),
    )!;
    expect(outpostPos).toBeDefined();
    const outpostSq = outpostPos.squares.find(
      (s) => s.flags.outpost_for_w && s.flags.pawn_attacked_by_w,
    )!.sq;
    expect(buildMinotaurBoardModel(outpostPos, 'white')!.squares.get(outpostSq)?.innerGlow).toBe(
      'outpost-friendly',
    );
    expect(buildMinotaurBoardModel(outpostPos, 'black')!.squares.get(outpostSq)?.innerGlow).toBe(
      'outpost-enemy',
    );

    // 2. Real Lichess weak hole (without overlapping supported outpost) emits 'hole' inner glow
    const holePos = analyzedCorpus.find((rep) =>
      rep.squares.some(
        (s) =>
          (s.flags.hole_for_w || s.flags.hole_for_b) &&
          !(s.flags.outpost_for_w && s.flags.pawn_attacked_by_w) &&
          !(s.flags.outpost_for_b && s.flags.pawn_attacked_by_b),
      ),
    )!;
    expect(holePos).toBeDefined();
    const holeSq = holePos.squares.find(
      (s) =>
        (s.flags.hole_for_w || s.flags.hole_for_b) &&
        !(s.flags.outpost_for_w && s.flags.pawn_attacked_by_w) &&
        !(s.flags.outpost_for_b && s.flags.pawn_attacked_by_b),
    )!.sq;
    expect(buildMinotaurBoardModel(holePos, 'white')!.squares.get(holeSq)?.innerGlow).toBe('hole');

    // 3. Real Lichess boosted non-king piece (TEV delta >= 35, non-strike) emits radialMark 'boost'
    const boostPos = analyzedCorpus.find((rep) =>
      rep.pieces.some(
        (p) =>
          p.type !== 'K' &&
          !p.tactics.is_hanging &&
          p.tactics.exposure_see_cp === 0 &&
          p.tactics.xray_attackers.length === 0 &&
          p.value.true_effective_value_cp - p.value.base_material_cp >= 35,
      ),
    )!;
    expect(boostPos).toBeDefined();
    const boostPiece = boostPos.pieces.find(
      (p) =>
        p.type !== 'K' &&
        !p.tactics.is_hanging &&
        p.tactics.exposure_see_cp === 0 &&
        p.tactics.xray_attackers.length === 0 &&
        p.value.true_effective_value_cp - p.value.base_material_cp >= 35,
    )!;
    expect(buildMinotaurBoardModel(boostPos, 'white')!.squares.get(boostPiece.sq)?.radialMark).toBe(
      'boost',
    );

    // 4. Real Lichess defended piece with losing SEE exposure emits dashed 'exposed' outline + 'strike' radial mark
    const exposedPos = analyzedCorpus.find((rep) =>
      rep.pieces.some(
        (p) =>
          !p.tactics.is_hanging &&
          p.tactics.pin === null &&
          !p.tactics.overloaded &&
          p.tactics.exposure_see_cp > 0,
      ),
    )!;
    expect(exposedPos).toBeDefined();
    const exposedPiece = exposedPos.pieces.find(
      (p) =>
        !p.tactics.is_hanging &&
        p.tactics.pin === null &&
        !p.tactics.overloaded &&
        p.tactics.exposure_see_cp > 0,
    )!;
    const exposedModel = buildMinotaurBoardModel(exposedPos, 'white')!.squares.get(
      exposedPiece.sq,
    )!;
    expect(exposedModel.solidOutline).toBe('none');
    expect(exposedModel.dashedOutline).toBe('exposed');
    expect(exposedModel.radialMark).toBe('strike');
  });

  it('composes declarative underlay/overlay props, king danger islands, and passed-pawn runway islands', () => {
    // King attack position lights up endangered king zone as a multi-square danger island
    const kingAtkModel = buildMinotaurBoardModel(kingAttack, 'white')!;
    const dangerSide =
      kingAttack.sides.w.king.danger_cp < kingAttack.sides.b.king.danger_cp ? 'w' : 'b';
    const dangerKingSq = kingAttack.pieces.find(
      (p) => p.color === dangerSide && p.type === 'K',
    )!.sq;
    const dangerKingModel = kingAtkModel.squares.get(dangerKingSq)!;
    expect(dangerKingModel.kingDangerIsland).not.toBeNull();
    expect(dangerKingModel.kingDangerIsland?.polarity).toBe(
      dangerSide === 'w' ? 'friendly' : 'enemy',
    );
    const kingZoneSquares = [...kingAtkModel.squares.values()].filter(
      (m) => m.kingDangerIsland !== null,
    );
    expect(kingZoneSquares.length).toBeGreaterThan(1);

    // Passed pawn runways merge connected squares into multi-square island geometries & flip polarity
    const whiteModel = buildMinotaurBoardModel(rookEndgame, 'white')!;
    const blackModel = buildMinotaurBoardModel(rookEndgame, 'black')!;
    const runwayEntries = [...whiteModel.squares.values()].filter(
      (m) => m.passedPawnRunwayIsland !== null,
    );
    expect(runwayEntries.length).toBeGreaterThan(1);
    for (const entry of runwayEntries) {
      const flipped = blackModel.squares.get(entry.sq)!;
      expect(flipped.passedPawnRunwayIsland).not.toBeNull();
      expect(flipped.passedPawnRunwayIsland?.polarity).toBe(
        entry.passedPawnRunwayIsland?.polarity === 'friendly' ? 'enemy' : 'friendly',
      );
    }

    // Pure typed unit check for dual solid + dashed outline nesting and badge placement
    const dualSquare: SquareAmbientModel = {
      sq: 'b4',
      controlPolarity: 'neutral',
      controlStrength: 0,
      solidOutline: 'hanging',
      dashedOutline: 'pin-abs',
      innerGlow: 'none',
      radialMark: 'none',
      passedPawnRunwayIsland: null,
      kingDangerIsland: null,
      isHanging: true,
      isPinnedAbs: true,
      isPinnedRel: false,
      isOverloaded: false,
      isLoose: true,
      constraintCount: 1,
      threatCount: 1,
      assetCount: 0,
      kingShelterPips: null,
      kingMateIn1: false,
      kingDangerCp: 0,
    };

    const underlayProps = buildSquareUnderlayProps({
      square: 'b4',
      ambient: dualSquare,
      settings: DEFAULT_HUD_LAYER_SETTINGS,
      soloFilter: null,
      isHovered: true,
      isNewlyHangingInDrag: false,
    });
    expect(underlayProps.outlines).toHaveLength(2);
    expect(underlayProps.outlines?.[0].id).toBe('solid-hanging');
    expect(underlayProps.outlines?.[1].id).toBe('dashed-pin-abs');
    expect(underlayProps.outlines?.[1].inset).toBe(6.8);
    expect(underlayProps.hoverFrameColor).toBe('#7dd3fc');

    const overlayProps = buildSquareOverlayProps({
      ambient: dualSquare,
      settings: DEFAULT_HUD_LAYER_SETTINGS,
      soloFilter: null,
      legalMoveTarget: undefined,
      isDragHoveredTarget: false,
      dragPreview: null,
    });
    expect(overlayProps.badges?.some((b) => b.corner === 'top-left' && b.icon === 'lock')).toBe(
      true,
    );
    expect(overlayProps.badges?.some((b) => b.corner === 'top-right' && b.icon === 'sword')).toBe(
      true,
    );
  });

  it('isolates hovered overlays in solo-preview even when HUD or individual layers are disabled at rest', () => {
    const allDisabled: HudLayerSettings = {
      enabled: false,
      ambientTokens: false,
      tileWash: false,
      tileHighlights: false,
      hoverSightlines: false,
      dragDiff: false,
    };

    // Pure typed SquareAmbientModel unit input (no corrupted telemetry mutation)
    const richSquare: SquareAmbientModel = {
      sq: 'b4',
      controlPolarity: 'friendly',
      controlStrength: 2,
      solidOutline: 'hanging',
      dashedOutline: 'pin-abs',
      innerGlow: 'outpost-friendly',
      radialMark: 'boost',
      passedPawnRunwayIsland: null,
      kingDangerIsland: null,
      isHanging: true,
      isPinnedAbs: true,
      isPinnedRel: false,
      isOverloaded: false,
      isLoose: true,
      constraintCount: 1,
      threatCount: 1,
      assetCount: 1,
      kingShelterPips: null,
      kingMateIn1: false,
      kingDangerCp: 0,
    };

    const resting = resolveSquareRenderState(richSquare, allDisabled, null, false);
    expect(resting.showControlWash).toBe(false);
    expect(resting.solidOutline).toBe('none');
    expect(resting.dashedOutline).toBe('none');
    expect(resting.innerGlow).toBe('none');
    expect(resting.radialMark).toBe('none');
    expect(resting.showTokens).toBe(false);

    const soloFriendly = resolveSquareRenderState(
      richSquare,
      allDisabled,
      { kind: 'control', polarity: 'friendly' },
      false,
    );
    expect(soloFriendly.showControlWash).toBe(true);
    expect(soloFriendly.solidOutline).toBe('none');
    expect(soloFriendly.innerGlow).toBe('none');

    const soloPin = resolveSquareRenderState(
      richSquare,
      allDisabled,
      { kind: 'outline', group: 'pin' },
      false,
    );
    expect(soloPin.dashedOutline).toBe('pin-abs');
    expect(soloPin.solidOutline).toBe('none');

    const soloOutpost = resolveSquareRenderState(
      richSquare,
      allDisabled,
      { kind: 'glow', group: 'outpost' },
      false,
    );
    expect(soloOutpost.innerGlow).toBe('outpost-friendly');
    expect(soloOutpost.radialMark).toBe('none');

    const soloBoost = resolveSquareRenderState(
      richSquare,
      allDisabled,
      { kind: 'radial-mark', mark: 'boost' },
      false,
    );
    expect(soloBoost.radialMark).toBe('boost');
    expect(soloBoost.innerGlow).toBe('none');

    expect(resolveSdfWashMode(DEFAULT_HUD_LAYER_SETTINGS, null)).toBe('both');
    expect(resolveSdfWashMode(allDisabled, null)).toBe('none');
    expect(resolveSdfWashMode(allDisabled, { kind: 'layer', layer: 'wash' })).toBe('both');
    expect(resolveSdfWashMode(allDisabled, { kind: 'control', polarity: 'friendly' })).toBe(
      'positive',
    );
    expect(resolveSdfWashMode(allDisabled, { kind: 'control', polarity: 'enemy' })).toBe(
      'negative',
    );
    expect(
      resolveSdfWashMode(DEFAULT_HUD_LAYER_SETTINGS, { kind: 'structure', group: 'runway' }),
    ).toBe('none');

    expect(
      isSameSoloFilter(
        { kind: 'radial-mark', mark: 'boost' },
        { kind: 'radial-mark', mark: 'boost' },
      ),
    ).toBe(true);
    expect(
      isSameSoloFilter(
        { kind: 'radial-mark', mark: 'boost' },
        { kind: 'radial-mark', mark: 'strike' },
      ),
    ).toBe(false);
  });

  it('builds hover sightlines, drag-diff tethers, move lookup, candidate UCI, and eval snapshots on real positions', () => {
    const absPinnedPiece = pinned.pieces.find((p) => p.tactics.pin?.kind === 'abs')!;
    const pin = absPinnedPiece.tactics.pin!;
    const hoverLines = buildHoverLines(
      pinned,
      absPinnedPiece.sq,
      DEFAULT_HUD_LAYER_SETTINGS,
      'white',
    );
    expect(hoverLines.some((l) => l.from === pin.pinner && l.to === absPinnedPiece.sq)).toBe(true);
    expect(hoverLines.some((l) => l.from === pin.pinner && l.to === pin.target)).toBe(true);

    const disabledLines = buildHoverLines(pinned, absPinnedPiece.sq, {
      ...DEFAULT_HUD_LAYER_SETTINGS,
      hoverSightlines: false,
    });
    expect(disabledLines).toHaveLength(0);

    const contestedEmpty = pinned.squares.find(
      (s) => s.piece === null && s.attackers.w.length > 0 && s.attackers.b.length > 0,
    )!;
    const whiteRays = buildHoverLines(
      pinned,
      contestedEmpty.sq,
      DEFAULT_HUD_LAYER_SETTINGS,
      'white',
    );
    const blackRays = buildHoverLines(
      pinned,
      contestedEmpty.sq,
      DEFAULT_HUD_LAYER_SETTINGS,
      'black',
    );
    expect(whiteRays.find((l) => l.id.startsWith('hover-sq-w-'))?.color).toBe('#34d399');
    expect(blackRays.find((l) => l.id.startsWith('hover-sq-w-'))?.color).toBe('#fb7185');

    // Real Lichess drag-diff tethers
    const realDragLines = buildDragPreviewLines(
      realPreviewFrom,
      realPreviewTo,
      realPreview,
      DEFAULT_HUD_LAYER_SETTINGS,
    );
    expect(realDragLines.some((l) => l.id.startsWith('diff-broken-') && l.dashed)).toBe(true);
    expect(realDragLines.some((l) => l.id.startsWith('diff-new-atk-') && l.kind === 'arrow')).toBe(
      true,
    );

    // Programmatic Scotch Game drag-diff tether
    const scotchDragLines = buildDragPreviewLines(
      'f3',
      'e5',
      scotchPreview,
      DEFAULT_HUD_LAYER_SETTINGS,
    );
    const brokenTether = scotchDragLines.find((l) => l.id === 'diff-broken-f3-d4');
    expect(brokenTether?.dashed).toBe(true);
    expect(scotchDragLines.some((l) => l.id === 'diff-new-atk-e5-f7' && l.kind === 'arrow')).toBe(
      true,
    );

    // Move lookup on real mate-in-1 puzzle
    const mateMove = mateIn1.moves.find((m) => m.mate)!;
    const moves = buildMovesByFromSquare(mateIn1);
    expect(moves.get(mateMove.uci.slice(0, 2))?.get(mateMove.uci.slice(2, 4))?.mate).toBe(true);

    const sampleMove = pinned.moves[0];
    expect(buildCandidateUci(pinned, sampleMove.uci.slice(0, 2), sampleMove.uci.slice(2, 4))).toBe(
      sampleMove.uci,
    );

    expect(telemetryToEvalSnapshot(kingAttack)).toEqual({
      scoreCp: kingAttack.summary.total_1ply_cp,
      scoreMate: null,
      terminalOutcome: null,
    });
    expect(telemetryToEvalSnapshot(kingAttack, -250)).toEqual({
      scoreCp: -250,
      scoreMate: null,
      terminalOutcome: null,
    });
  });
});
