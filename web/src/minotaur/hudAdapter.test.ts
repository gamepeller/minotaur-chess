import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  instantiateTelemetryWasm,
  type MovePreview,
  type PositionTelemetry,
} from '@minotaur-chess/telemetry';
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
  telemetryToEvalSnapshot,
} from './hudAdapter';

function resolveWasmPath(): string {
  for (const rel of [
    '../telemetry/ts/dist/minotaur_telemetry.wasm',
    '../telemetry/engine/build-wasm/minotaur_telemetry.wasm',
    'public/wasm/minotaur_telemetry.wasm',
    'web/public/wasm/minotaur_telemetry.wasm',
    'telemetry/ts/dist/minotaur_telemetry.wasm',
  ]) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) {
      return abs;
    }
  }
  throw new Error(
    `Missing minotaur_telemetry.wasm from ${process.cwd()}. Run \`just build-wasm\` first.`,
  );
}

describe('minotaur hudAdapter (ariadne -> hud translation)', () => {
  let pinned: PositionTelemetry;
  let hanging: PositionTelemetry;
  let mateIn1: PositionTelemetry;
  let kingAttack: PositionTelemetry;
  let rookEndgame: PositionTelemetry;
  let preview: MovePreview;

  beforeAll(async () => {
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));
    pinned = wasm.analyzeFen('2r1k1nr/4pp1p/pqn3p1/8/Q2bP3/3P1P2/1B3P1P/2R1KB1R w Kk - 0 18');
    hanging = wasm.analyzeFen('3r3k/ppp3p1/6rp/2P5/1n1P1p2/1Q3P1q/P3R2P/4RN1K w - - 0 32');
    mateIn1 = wasm.analyzeFen('8/5k2/Q1b1p1r1/2B2r2/1P3n2/6P1/P4P1P/4RRK1 b - - 2 32');
    kingAttack = wasm.analyzeFen('6rk/pp3prp/5p2/3B4/1P3P2/P3Q2q/6N1/R4NK1 b - - 0 26');
    rookEndgame = wasm.analyzeFen('8/8/5Pk1/6P1/1r6/1p4K1/5R2/8 b - - 8 73');
    preview = wasm.previewMove(
      'r1bqkb1r/pppp1ppp/2n2n2/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 4',
      'f3e5',
    );
  });

  it('derives Ariadne-backed constraint, threat, hanging, and king armor models without synthetic cp blending', () => {
    const pinnedModel = buildMinotaurBoardModel(pinned, 'white')!;
    expect(pinnedModel.squares.get('c6')?.isPinnedAbs).toBe(true);
    expect(pinnedModel.squares.get('c6')?.constraintCount).toBeGreaterThanOrEqual(1);
    expect(pinnedModel.squares.get('d4')?.isPinnedRel).toBe(true);
    expect(pinnedModel.squares.get('d4')?.constraintCount).toBeGreaterThanOrEqual(1);

    const hangingModel = buildMinotaurBoardModel(hanging, 'white')!;
    expect(hangingModel.squares.get('b4')?.isHanging).toBe(true);
    expect(hangingModel.squares.get('b4')?.threatCount).toBeGreaterThanOrEqual(1);

    const mateModel = buildMinotaurBoardModel(mateIn1, 'white')!;
    expect(mateModel.squares.get('g1')?.kingMateIn1).toBe(true);

    const kingAtkModel = buildMinotaurBoardModel(kingAttack, 'white')!;
    expect(kingAtkModel.squares.get('g1')?.kingShelterPips).toBeGreaterThanOrEqual(0);
    expect(kingAtkModel.squares.get('g1')?.kingShelterPips).toBeLessThanOrEqual(3);
    expect(kingAtkModel.squares.get('g1')?.kingDangerCp).toBeLessThan(-30);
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

  it('decouples soft inner glows (Ariadne square terrain) from sharp radial marks (piece & tactical cues)', () => {
    const cloned: PositionTelemetry = structuredClone(pinned);
    const d5 = cloned.squares.find((s) => s.sq === 'd5')!;
    d5.flags.outpost_for_w = true;
    d5.flags.outpost_for_b = false;
    d5.flags.pawn_attacked_by_w = false;
    d5.flags.space_w = false;
    d5.flags.space_b = false;
    d5.flags.hole_for_w = false;
    d5.flags.hole_for_b = false;
    d5.control = 0;

    // Unsupported empty outpost stays quiet on both channels
    const unsupported = buildMinotaurBoardModel(cloned, 'white')!.squares.get('d5')!;
    expect(unsupported.controlPolarity).toBe('neutral');
    expect(unsupported.innerGlow).toBe('none');
    expect(unsupported.radialMark).toBe('none');

    // Pawn-supported empty outpost -> soft inner glow ONLY
    d5.flags.pawn_attacked_by_w = true;
    const whiteView = buildMinotaurBoardModel(cloned, 'white')!.squares.get('d5')!;
    expect(whiteView.innerGlow).toBe('outpost-friendly');
    expect(whiteView.radialMark).toBe('none');

    const blackView = buildMinotaurBoardModel(cloned, 'black')!.squares.get('d5')!;
    expect(blackView.innerGlow).toBe('outpost-enemy');
    expect(blackView.radialMark).toBe('none');

    // Weak empty hole -> violet inner glow ONLY
    d5.flags.outpost_for_w = false;
    d5.flags.hole_for_b = true;
    const holeView = buildMinotaurBoardModel(cloned, 'white')!.squares.get('d5')!;
    expect(holeView.innerGlow).toBe('hole');
    expect(holeView.radialMark).toBe('none');

    // Boosted non-king piece on a supported outpost composes BOTH channels independently
    d5.flags.outpost_for_w = true;
    d5.flags.pawn_attacked_by_w = true;
    d5.flags.hole_for_b = false;
    const samplePiece = structuredClone(cloned.pieces.find((p) => p.type === 'N')!);
    samplePiece.sq = 'd5';
    samplePiece.color = 'w';
    samplePiece.tactics.is_hanging = false;
    samplePiece.tactics.exposure_see_cp = 0;
    samplePiece.tactics.xray_attackers = [];
    samplePiece.value.base_material_cp = 320;
    samplePiece.value.true_effective_value_cp = 370;
    cloned.pieces = cloned.pieces.filter((p) => p.sq !== 'd5');
    cloned.pieces.push(samplePiece);

    const composed = buildMinotaurBoardModel(cloned, 'white')!.squares.get('d5')!;
    expect(composed.innerGlow).toBe('outpost-friendly');
    expect(composed.radialMark).toBe('boost');

    // Same boosted piece on a neutral square -> radialMark 'boost' ONLY
    d5.flags.outpost_for_w = false;
    const boostOnly = buildMinotaurBoardModel(cloned, 'white')!.squares.get('d5')!;
    expect(boostOnly.innerGlow).toBe('none');
    expect(boostOnly.radialMark).toBe('boost');
  });

  it('composes solid + dashed tile outlines, strike marks, king danger islands, and declarative hud props', () => {
    const dual = structuredClone(hanging);
    const b4 = dual.pieces.find((p) => p.sq === 'b4')!;
    const b4Sq = dual.squares.find((s) => s.sq === 'b4')!;
    b4Sq.flags.outpost_for_w = false;
    b4Sq.flags.outpost_for_b = false;
    b4Sq.flags.hole_for_w = false;
    b4Sq.flags.hole_for_b = false;
    b4.tactics.is_hanging = true;
    b4.tactics.pin = { kind: 'abs', pinner: 'b1', target: 'b8' };

    const dualAmbient = buildMinotaurBoardModel(dual, 'white')!.squares.get('b4')!;
    expect(dualAmbient.solidOutline).toBe('hanging');
    expect(dualAmbient.dashedOutline).toBe('pin-abs');

    const underlayProps = buildSquareUnderlayProps({
      square: 'b4',
      ambient: dualAmbient,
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
      ambient: dualAmbient,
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

    // Defended piece with positive SEE exposure -> dotted exposed outline + bolt strike mark
    b4.tactics.is_hanging = false;
    b4.tactics.pin = null;
    b4.tactics.exposure_see_cp = 120;
    const exposedAmbient = buildMinotaurBoardModel(dual, 'white')!.squares.get('b4')!;
    expect(exposedAmbient.solidOutline).toBe('none');
    expect(exposedAmbient.dashedOutline).toBe('exposed');
    expect(exposedAmbient.innerGlow).toBe('none');
    expect(exposedAmbient.radialMark).toBe('strike');

    // King attack position lights up White's king zone as a multi-square danger island
    const kingAtkModel = buildMinotaurBoardModel(kingAttack, 'white')!;
    const g1 = kingAtkModel.squares.get('g1')!;
    expect(g1.kingDangerIsland).not.toBeNull();
    expect(g1.kingDangerIsland?.polarity).toBe('friendly');
    const kingZoneSquares = [...kingAtkModel.squares.values()].filter(
      (m) => m.kingDangerIsland !== null,
    );
    expect(kingZoneSquares.length).toBeGreaterThan(1);
  });

  it('merges connected passed pawn runways from Ariadne into multi-square island geometries', () => {
    const whiteModel = buildMinotaurBoardModel(rookEndgame, 'white')!;
    const f7 = whiteModel.squares.get('f7')!;
    const g6 = whiteModel.squares.get('g6')!;
    const f5 = whiteModel.squares.get('f5')!;
    expect(f7.passedPawnRunwayIsland?.polarity).toBe('friendly');
    expect(f7.passedPawnRunwayIsland?.geometry.edges).toEqual({
      top: false,
      right: false,
      bottom: false,
      left: true,
    });
    expect(g6.passedPawnRunwayIsland?.geometry.concaveCorners.bottomLeft).toBe(true);
    expect(f5.passedPawnRunwayIsland).toBeNull();

    expect(whiteModel.squares.get('b1')?.passedPawnRunwayIsland?.polarity).toBe('enemy');
    const blackModel = buildMinotaurBoardModel(rookEndgame, 'black')!;
    expect(blackModel.squares.get('b1')?.passedPawnRunwayIsland?.polarity).toBe('friendly');
    expect(blackModel.squares.get('f7')?.passedPawnRunwayIsland?.polarity).toBe('enemy');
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

    const cloned = structuredClone(hanging);
    const b4 = cloned.pieces.find((p) => p.sq === 'b4')!;
    const b4Sq = cloned.squares.find((s) => s.sq === 'b4')!;
    b4Sq.control = 2;
    b4Sq.flags.outpost_for_w = true;
    b4Sq.flags.pawn_attacked_by_w = true;
    b4Sq.flags.hole_for_w = false;
    b4Sq.flags.hole_for_b = false;
    b4.tactics.is_hanging = true;
    b4.tactics.pin = { kind: 'abs', pinner: 'b1', target: 'b8' };
    b4.tactics.xray_attackers = [];
    b4.value.base_material_cp = 320;
    b4.value.true_effective_value_cp = 380;
    const richSquare = buildMinotaurBoardModel(cloned, 'white')!.squares.get('b4')!;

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

  it('builds hover sightlines, drag-diff tethers, move lookup, candidate UCI, and eval snapshots', () => {
    const hoverLines = buildHoverLines(pinned, 'c6', DEFAULT_HUD_LAYER_SETTINGS, 'white');
    expect(hoverLines.some((l) => l.from === 'a4' && l.to === 'c6')).toBe(true);
    expect(hoverLines.some((l) => l.from === 'a4' && l.to === 'e8')).toBe(true);

    const disabledLines = buildHoverLines(pinned, 'c6', {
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

    const dragLines = buildDragPreviewLines('f3', 'e5', preview, DEFAULT_HUD_LAYER_SETTINGS);
    const brokenTether = dragLines.find((l) => l.id === 'diff-broken-f3-d4');
    expect(brokenTether?.dashed).toBe(true);
    expect(dragLines.some((l) => l.id === 'diff-new-atk-e5-f7' && l.kind === 'arrow')).toBe(true);

    const moves = buildMovesByFromSquare(mateIn1);
    expect(moves.get('f4')?.get('h3')?.mate).toBe(true);
    expect(buildCandidateUci(pinned, 'a4', 'c6')).toBe('a4c6');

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
