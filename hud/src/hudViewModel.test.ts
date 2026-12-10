import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  instantiateTelemetryWasm,
  type MovePreview,
  type PositionTelemetry,
  type TelemetryTermDescriptor,
} from '@minotaur-chess/telemetry';
import { computeControlSdfRgba } from './controlSdfWash';
import {
  buildAmbientMap,
  buildCandidateUci,
  buildCombatTally,
  buildDragPreviewLines,
  buildHoverLines,
  buildMovesByFromSquare,
  buildPieceTacticalNotes,
  computeIslandGeometry,
  DEFAULT_HUD_LAYER_SETTINGS,
  deriveSquareControl,
  formatEndgameDrawReason,
  formatTermLabel,
  HUD_TERM_BUCKETS,
  HUD_TERM_LABELS,
  isSameSoloFilter,
  resolveControlWashMode,
  resolveSquareRenderState,
  squareToVisualGrid,
  type HudLayerSettings,
} from './hudViewModel';
import { telemetryToEvalSnapshot } from './OnePlyEvalBar';
import { buildIslandPerimeterPath } from './SquareHudLayer';

function loadContract<T>(relativePath: string): T {
  for (const rel of [
    `../telemetry/contracts/${relativePath}`,
    `telemetry/contracts/${relativePath}`,
    `contracts/${relativePath}`,
  ]) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) {
      return JSON.parse(readFileSync(abs, 'utf-8')) as T;
    }
  }
  throw new Error(`Missing contract ${relativePath}`);
}

function resolveWasmPath(): string {
  for (const rel of [
    '../telemetry/ts/dist/minotaur_telemetry.wasm',
    '../telemetry/engine/build-wasm/minotaur_telemetry.wasm',
    '../web/public/wasm/minotaur_telemetry.wasm',
    'public/wasm/minotaur_telemetry.wasm',
    'telemetry/ts/dist/minotaur_telemetry.wasm',
    'web/public/wasm/minotaur_telemetry.wasm',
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

describe('hudViewModel', () => {
  const registry = loadContract<{ terms: TelemetryTermDescriptor[] }>('terms.json');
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

  it('maps every term in the closed 39-term registry to a frontend HUD bucket and label', () => {
    expect(registry.terms).toHaveLength(39);
    for (const term of registry.terms) {
      expect(HUD_TERM_BUCKETS[term.id], `missing bucket for ${term.id}`).toBeDefined();
      expect(HUD_TERM_LABELS[term.id], `missing label for ${term.id}`).toBeDefined();
    }
  });

  it('formats parameterized term labels and draw reasons cleanly', () => {
    expect(formatTermLabel({ id: 'pin_abs', ref: 'b5', ref2: 'e8' })).toBe('Pinned to e8 by b5');
    expect(formatTermLabel({ id: 'pawn_push_threat', ref: 'g7', ref2: null })).toBe(
      'Pawn-push threat from g7',
    );
    expect(formatEndgameDrawReason('opposite_colored_bishops')).toBe('Opposite-colored bishops');
    expect(formatEndgameDrawReason(null)).toBeNull();
  });

  it('synthesizes non-HCE tactical receipt notes from structured piece.tactics and king danger', () => {
    const d4 = pinned.pieces.find((p) => p.sq === 'd4');
    expect(d4).toBeDefined();
    const d4Notes = buildPieceTacticalNotes(pinned, d4!);
    expect(d4Notes.some((n) => n.id === 'pin_rel' && n.label.includes('h8'))).toBe(true);

    const b4 = hanging.pieces.find((p) => p.sq === 'b4');
    expect(b4).toBeDefined();
    const b4Notes = buildPieceTacticalNotes(hanging, b4!);
    expect(b4Notes.some((n) => n.id === 'hanging' && n.detail?.includes('SEE'))).toBe(true);

    // h2 pawn in hanging-piece is absolutely pinned (no HCE pin_abs) -> tactical note explains it
    const h2 = hanging.pieces.find((p) => p.sq === 'h2');
    expect(h2).toBeDefined();
    expect(h2!.value.terms.some((t) => t.id === 'pin_abs')).toBe(false);
    expect(buildPieceTacticalNotes(hanging, h2!).some((n) => n.id === 'pin_abs_tactical')).toBe(
      true,
    );

    // h3 queen pressures White's king zone -> synthesized king_ring_attack note
    const h3 = kingAttack.pieces.find((p) => p.sq === 'h3');
    expect(h3).toBeDefined();
    expect(buildPieceTacticalNotes(kingAttack, h3!).some((n) => n.id === 'king_ring_attack')).toBe(
      true,
    );
  });

  it('derives ambient padlock, sword, hanging, and king armor models from telemetry', () => {
    const pinnedAmbient = buildAmbientMap(pinned);
    expect(pinnedAmbient.get('c6')?.isPinnedAbs).toBe(true);
    expect(pinnedAmbient.get('c6')?.padlocks).toBeGreaterThanOrEqual(1);
    expect(pinnedAmbient.get('d4')?.isPinnedRel).toBe(true);
    expect(pinnedAmbient.get('d4')?.padlocks).toBeGreaterThanOrEqual(1);

    const hangingAmbient = buildAmbientMap(hanging);
    expect(hangingAmbient.get('b4')?.isHanging).toBe(true);
    expect(hangingAmbient.get('b4')?.swords).toBeGreaterThanOrEqual(1);

    const mateAmbient = buildAmbientMap(mateIn1);
    expect(mateAmbient.get('g1')?.kingMateIn1).toBe(true);

    const kingAtkAmbient = buildAmbientMap(kingAttack);
    expect(kingAtkAmbient.get('g1')?.kingShelterPips).toBeGreaterThanOrEqual(0);
    expect(kingAtkAmbient.get('g1')?.kingShelterPips).toBeLessThanOrEqual(3);
    expect(kingAtkAmbient.get('g1')?.kingDangerCp).toBeLessThan(-30);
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

  it('computes outer-perimeter-only island masks with concave corner joins and orientation mirroring', () => {
    // 1x1 isolated square has all 4 edges exposed and no concave corners
    const single = computeIslandGeometry('e4', new Set(['e4']), 'white');
    expect(single).toEqual({
      edges: { top: true, right: true, bottom: true, left: true },
      concaveCorners: { topLeft: false, topRight: false, bottomRight: false, bottomLeft: false },
    });

    // 2x2 block has zero shared interior edges
    const block = new Set(['d4', 'e4', 'd5', 'e5']);
    expect(computeIslandGeometry('d5', block, 'white')?.edges).toEqual({
      top: true,
      right: false,
      bottom: false,
      left: true,
    });
    expect(computeIslandGeometry('e4', block, 'white')?.edges).toEqual({
      top: false,
      right: true,
      bottom: true,
      left: false,
    });
    // Flipping to black rotates visual edges 180 degrees
    expect(computeIslandGeometry('d5', block, 'black')?.edges).toEqual({
      top: false,
      right: true,
      bottom: true,
      left: false,
    });

    // L-shaped island {d4, e4, d5} produces a concave top-right join on d4 (white view)
    const lShape = new Set(['d4', 'e4', 'd5']);
    const d4Geom = computeIslandGeometry('d4', lShape, 'white')!;
    expect(d4Geom.edges).toEqual({ top: false, right: false, bottom: true, left: true });
    expect(d4Geom.concaveCorners).toEqual({
      topLeft: false,
      topRight: true,
      bottomRight: false,
      bottomLeft: false,
    });
    expect(buildIslandPerimeterPath(d4Geom)).toContain('L 98.4 1.6 L 100 1.6');
  });

  it('decouples soft inner glows (square structure) from sharp radial marks (piece & tactical cues)', () => {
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
    const unsupported = buildAmbientMap(cloned, 'white').get('d5')!;
    expect(unsupported.controlPolarity).toBe('neutral');
    expect(unsupported.innerGlow).toBe('none');
    expect(unsupported.radialMark).toBe('none');

    // Pawn-supported empty outpost -> soft inner glow ONLY (no sharp radial mark)
    d5.flags.pawn_attacked_by_w = true;
    const whiteView = buildAmbientMap(cloned, 'white').get('d5')!;
    expect(whiteView.controlPolarity).toBe('neutral');
    expect(whiteView.innerGlow).toBe('outpost-friendly');
    expect(whiteView.radialMark).toBe('none');

    const blackView = buildAmbientMap(cloned, 'black').get('d5')!;
    expect(blackView.innerGlow).toBe('outpost-enemy');
    expect(blackView.radialMark).toBe('none');

    // Weak empty hole -> violet inner glow ONLY (no sharp radial mark)
    d5.flags.outpost_for_w = false;
    d5.flags.hole_for_b = true;
    const holeView = buildAmbientMap(cloned, 'white').get('d5')!;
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
    samplePiece.value.true_effective_value_cp = 370; // +50 cp >= 35 cp boost threshold
    cloned.pieces = cloned.pieces.filter((p) => p.sq !== 'd5');
    cloned.pieces.push(samplePiece);

    const composed = buildAmbientMap(cloned, 'white').get('d5')!;
    expect(composed.innerGlow).toBe('outpost-friendly');
    expect(composed.radialMark).toBe('boost');

    // Same boosted piece on a neutral square -> radialMark 'boost' ONLY (no inner glow)
    d5.flags.outpost_for_w = false;
    const boostOnly = buildAmbientMap(cloned, 'white').get('d5')!;
    expect(boostOnly.innerGlow).toBe('none');
    expect(boostOnly.radialMark).toBe('boost');
  });

  it('composes solid + dashed tile outlines, strike marks without fake inner glow, and king danger islands', () => {
    // Hanging + pinned simultaneously preserves both solidOutline and dashedOutline
    const dual = structuredClone(hanging);
    const b4 = dual.pieces.find((p) => p.sq === 'b4')!;
    const b4Sq = dual.squares.find((s) => s.sq === 'b4')!;
    b4Sq.flags.outpost_for_w = false;
    b4Sq.flags.outpost_for_b = false;
    b4Sq.flags.hole_for_w = false;
    b4Sq.flags.hole_for_b = false;
    b4.tactics.is_hanging = true;
    b4.tactics.pin = { kind: 'abs', pinner: 'b1', target: 'b8' };
    const dualAmbient = buildAmbientMap(dual, 'white').get('b4')!;
    expect(dualAmbient.solidOutline).toBe('hanging');
    expect(dualAmbient.dashedOutline).toBe('pin-abs');

    // Defended piece with positive SEE exposure -> dotted exposed outline + radial strike mark,
    // while keeping structural innerGlow completely independent ('none' on neutral square)
    b4.tactics.is_hanging = false;
    b4.tactics.pin = null;
    b4.tactics.exposure_see_cp = 120;
    const exposedAmbient = buildAmbientMap(dual, 'white').get('b4')!;
    expect(exposedAmbient.solidOutline).toBe('none');
    expect(exposedAmbient.dashedOutline).toBe('exposed');
    expect(exposedAmbient.innerGlow).toBe('none');
    expect(exposedAmbient.radialMark).toBe('strike');

    // King attack position lights up White's king zone as a multi-square danger island
    const kingAtkMap = buildAmbientMap(kingAttack, 'white');
    const g1 = kingAtkMap.get('g1')!;
    expect(g1.kingDangerIsland).not.toBeNull();
    expect(g1.kingDangerIsland?.polarity).toBe('friendly');
    const kingZoneSquares = [...kingAtkMap.values()].filter((m) => m.kingDangerIsland !== null);
    expect(kingZoneSquares.length).toBeGreaterThan(1);
    expect(
      kingZoneSquares.some(
        (m) =>
          !m.kingDangerIsland!.geometry.edges.top ||
          !m.kingDangerIsland!.geometry.edges.bottom ||
          !m.kingDangerIsland!.geometry.edges.left ||
          !m.kingDangerIsland!.geometry.edges.right,
      ),
    ).toBe(true);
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

    // Build a rich square that has every channel active simultaneously
    const cloned = structuredClone(hanging);
    const b4 = cloned.pieces.find((p) => p.sq === 'b4')!;
    const b4Sq = cloned.squares.find((s) => s.sq === 'b4')!;
    b4Sq.control = 2; // friendly control (white)
    b4Sq.flags.outpost_for_w = true;
    b4Sq.flags.pawn_attacked_by_w = true;
    b4Sq.flags.hole_for_w = false;
    b4Sq.flags.hole_for_b = false;
    b4.tactics.is_hanging = true;
    b4.tactics.pin = { kind: 'abs', pinner: 'b1', target: 'b8' };
    b4.tactics.xray_attackers = [];
    b4.value.base_material_cp = 320;
    b4.value.true_effective_value_cp = 380; // boosted (+60 cp)
    const richSquare = buildAmbientMap(cloned, 'white').get('b4')!;

    // At rest with HUD disabled, nothing renders
    const resting = resolveSquareRenderState(richSquare, allDisabled, null, false);
    expect(resting.showControlWash).toBe(false);
    expect(resting.solidOutline).toBe('none');
    expect(resting.dashedOutline).toBe('none');
    expect(resting.innerGlow).toBe('none');
    expect(resting.radialMark).toBe('none');
    expect(resting.showTokens).toBe(false);

    // Soloing friendly control renders ONLY control wash even while disabled at rest
    const soloFriendly = resolveSquareRenderState(
      richSquare,
      allDisabled,
      { kind: 'control', polarity: 'friendly' },
      false,
    );
    expect(soloFriendly.showControlWash).toBe(true);
    expect(soloFriendly.solidOutline).toBe('none');
    expect(soloFriendly.dashedOutline).toBe('none');
    expect(soloFriendly.innerGlow).toBe('none');
    expect(soloFriendly.radialMark).toBe('none');
    expect(soloFriendly.showTokens).toBe(false);

    // Soloing enemy control hides friendly squares
    expect(
      resolveSquareRenderState(
        richSquare,
        DEFAULT_HUD_LAYER_SETTINGS,
        { kind: 'control', polarity: 'enemy' },
        false,
      ).showControlWash,
    ).toBe(false);

    // Soloing pin outline hides solid hanging outline, glow, mark, wash, and tokens
    const soloPin = resolveSquareRenderState(
      richSquare,
      allDisabled,
      { kind: 'outline', group: 'pin' },
      false,
    );
    expect(soloPin.dashedOutline).toBe('pin-abs');
    expect(soloPin.solidOutline).toBe('none');
    expect(soloPin.innerGlow).toBe('none');
    expect(soloPin.radialMark).toBe('none');

    // Soloing outpost glow hides boost radial mark; soloing boost radial mark hides outpost glow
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

    // Soloing Tokens layer hides all underlays while showing tokens even if disabled at rest
    const soloTokens = resolveSquareRenderState(
      richSquare,
      allDisabled,
      { kind: 'layer', layer: 'tokens' },
      false,
    );
    expect(soloTokens.showTokens).toBe(true);
    expect(soloTokens.showControlWash).toBe(false);
    expect(soloTokens.innerGlow).toBe('none');
    expect(soloTokens.radialMark).toBe('none');

    // Soloing passed pawn runway structure isolates ONLY runway islands even while disabled at rest
    const rookMap = buildAmbientMap(rookEndgame, 'white');
    const f7 = rookMap.get('f7')!;
    expect(f7.passedPawnRunwayIsland).not.toBeNull();
    const soloRunway = resolveSquareRenderState(
      f7,
      allDisabled,
      { kind: 'structure', group: 'runway' },
      false,
    );
    expect(soloRunway.showPassedPawnRunway).toBe(true);
    expect(soloRunway.showControlWash).toBe(false);
    expect(soloRunway.showKingDangerIsland).toBe(false);

    // Control wash mode resolver stays in sync with resting settings and solo filters
    expect(resolveControlWashMode(DEFAULT_HUD_LAYER_SETTINGS, null)).toBe('both');
    expect(resolveControlWashMode(allDisabled, null)).toBe('none');
    expect(resolveControlWashMode(allDisabled, { kind: 'layer', layer: 'wash' })).toBe('both');
    expect(resolveControlWashMode(allDisabled, { kind: 'control', polarity: 'friendly' })).toBe(
      'friendly',
    );
    expect(resolveControlWashMode(allDisabled, { kind: 'control', polarity: 'enemy' })).toBe(
      'enemy',
    );
    expect(
      resolveControlWashMode(DEFAULT_HUD_LAYER_SETTINGS, { kind: 'structure', group: 'runway' }),
    ).toBe('none');

    // Solo filter equality helper
    expect(
      isSameSoloFilter({ kind: 'radial-mark', mark: 'boost' }, { kind: 'radial-mark', mark: 'boost' }),
    ).toBe(true);
    expect(
      isSameSoloFilter({ kind: 'radial-mark', mark: 'boost' }, { kind: 'radial-mark', mark: 'strike' }),
    ).toBe(false);
    expect(
      isSameSoloFilter({ kind: 'structure', group: 'runway' }, { kind: 'structure', group: 'runway' }),
    ).toBe(true);
    expect(
      isSameSoloFilter(
        { kind: 'structure', group: 'runway' },
        { kind: 'structure', group: 'king-danger' },
      ),
    ).toBe(false);

    // Newly-hanging drag highlights obey settings.dragDiff strictly (even when tileHighlights is on)
    const quietSquare = [...rookMap.values()].find(
      (sq) => sq.solidOutline === 'none' && sq.radialMark === 'none',
    )!;
    expect(quietSquare).toBeDefined();
    const dragDiffOff = resolveSquareRenderState(
      quietSquare,
      { ...DEFAULT_HUD_LAYER_SETTINGS, dragDiff: false, tileHighlights: true },
      null,
      true,
    );
    expect(dragDiffOff.solidOutline).toBe('none');
    expect(dragDiffOff.radialMark).toBe('none');
    expect(dragDiffOff.showDragHangWash).toBe(false);
    expect(dragDiffOff.showDragIndicators).toBe(false);

    const dragDiffOn = resolveSquareRenderState(
      quietSquare,
      { ...DEFAULT_HUD_LAYER_SETTINGS, dragDiff: true, tileHighlights: false },
      null,
      true,
    );
    expect(dragDiffOn.solidOutline).toBe('hanging');
    expect(dragDiffOn.radialMark).toBe('strike');
    expect(dragDiffOn.showDragHangWash).toBe(true);
    expect(dragDiffOn.showDragIndicators).toBe(true);
  });

  it('merges connected passed pawn runways into outer-perimeter-only multi-square islands', () => {
    const whiteView = buildAmbientMap(rookEndgame, 'white');

    // White's connected passers on f6 + g5 merge into one outer-perimeter island {f6..f8, g5..g8}
    const f7 = whiteView.get('f7')!;
    const g6 = whiteView.get('g6')!;
    const f5 = whiteView.get('f5')!;
    expect(f7.passedPawnRunwayIsland?.polarity).toBe('friendly');
    expect(f7.passedPawnRunwayIsland?.geometry.edges).toEqual({
      top: false,
      right: false,
      bottom: false,
      left: true,
    });
    // Concave inner L-corner on g6 where f6 (left) and g5 (bottom) are members, while f5 is not
    expect(g6.passedPawnRunwayIsland?.geometry.concaveCorners.bottomLeft).toBe(true);
    expect(f5.passedPawnRunwayIsland).toBeNull();

    // Black's passer on b3 produces an enemy runway {b3, b2, b1} that flips to friendly on Black view
    expect(whiteView.get('b1')?.passedPawnRunwayIsland?.polarity).toBe('enemy');
    expect(whiteView.get('b2')?.passedPawnRunwayIsland?.geometry.edges).toEqual({
      top: false,
      right: true,
      bottom: false,
      left: true,
    });

    const blackView = buildAmbientMap(rookEndgame, 'black');
    expect(blackView.get('b1')?.passedPawnRunwayIsland?.polarity).toBe('friendly');
    expect(blackView.get('f7')?.passedPawnRunwayIsland?.polarity).toBe('enemy');
  });

  it('generates an SDF-smoothed control wash with rounded convex corners, concave fillets, and solo polarity filtering', () => {
    const synthetic: PositionTelemetry = structuredClone(pinned);
    for (const sq of synthetic.squares) {
      sq.control = 0;
    }
    // Build an L-shaped friendly island {d4, e4, d5} and an isolated enemy square {h7}
    for (const sqName of ['d4', 'e4', 'd5']) {
      synthetic.squares.find((s) => s.sq === sqName)!.control = 2;
    }
    synthetic.squares.find((s) => s.sq === 'h7')!.control = -2;

    const pps = 20;
    const tex = computeControlSdfRgba(synthetic, 'white', 'both', pps)!;
    expect(tex).not.toBeNull();
    expect(tex.size).toBe(pps * 8);

    const pixelAt = (col: number, row: number, ox: number, oy: number) => {
      const px = col * pps + ox;
      const py = row * pps + oy;
      const idx = (py * tex.size + px) * 4;
      return {
        r: tex.rgba[idx],
        g: tex.rgba[idx + 1],
        b: tex.rgba[idx + 2],
        a: tex.rgba[idx + 3],
      };
    };

    const d5Grid = squareToVisualGrid('d5', 'white')!;
    const e5Grid = squareToVisualGrid('e5', 'white')!;
    const d4Grid = squareToVisualGrid('d4', 'white')!;
    const h7Grid = squareToVisualGrid('h7', 'white')!;

    // Center of friendly d5 is emerald with full interior alpha; outer convex top-left corner is rounded to alpha 0
    const d5Center = pixelAt(d5Grid.col, d5Grid.row, 10, 10);
    const d5OuterCorner = pixelAt(d5Grid.col, d5Grid.row, 0, 0);
    expect(d5Center.g).toBeGreaterThan(d5Center.r);
    expect(d5Center.a).toBeGreaterThan(35);
    expect(d5OuterCorner.a).toBe(0);

    // Shared internal border between d5 and d4 stays seamlessly filled with zero seam
    const d5BottomSeam = pixelAt(d5Grid.col, d5Grid.row, 10, pps - 1);
    const d4TopSeam = pixelAt(d4Grid.col, d4Grid.row, 10, 0);
    expect(d5BottomSeam.a).toBeGreaterThan(35);
    expect(d4TopSeam.a).toBeGreaterThan(35);

    // Neutral e5 sits in the concave inner pocket of {d4, e4, d5}: its bottom-left pixel gets an SDF concave fillet!
    const e5ConcaveFillet = pixelAt(e5Grid.col, e5Grid.row, 0, pps - 1);
    const e5FarCorner = pixelAt(e5Grid.col, e5Grid.row, pps - 1, 0);
    expect(e5ConcaveFillet.g).toBeGreaterThan(e5ConcaveFillet.r);
    expect(e5ConcaveFillet.a).toBeGreaterThan(0);
    expect(e5FarCorner.a).toBe(0);

    // Enemy h7 renders rose in 'both' mode, disappears in 'friendly' solo mode, and stays in 'enemy' solo mode
    const h7Both = pixelAt(h7Grid.col, h7Grid.row, 10, 10);
    expect(h7Both.r).toBeGreaterThan(h7Both.g);
    expect(h7Both.a).toBeGreaterThan(35);

    const friendlyOnly = computeControlSdfRgba(synthetic, 'white', 'friendly', pps)!;
    const h7FriendlyIdx = ((h7Grid.row * pps + 10) * friendlyOnly.size + (h7Grid.col * pps + 10)) * 4;
    expect(friendlyOnly.rgba[h7FriendlyIdx + 3]).toBe(0);

    const enemyOnly = computeControlSdfRgba(synthetic, 'white', 'enemy', pps)!;
    const d5EnemyIdx = ((d5Grid.row * pps + 10) * enemyOnly.size + (d5Grid.col * pps + 10)) * 4;
    expect(enemyOnly.rgba[d5EnemyIdx + 3]).toBe(0);
    expect(computeControlSdfRgba(synthetic, 'white', 'none', pps)).toBeNull();
  });

  it('builds hover sightlines for attackers, defenders, pin rays, and orientation-aligned empty squares', () => {
    const lines = buildHoverLines(pinned, 'c6', DEFAULT_HUD_LAYER_SETTINGS, 'white');
    expect(lines.some((l) => l.from === 'a4' && l.to === 'c6')).toBe(true);
    expect(lines.some((l) => l.from === 'a4' && l.to === 'e8')).toBe(true);

    const disabledLines = buildHoverLines(pinned, 'c6', {
      ...DEFAULT_HUD_LAYER_SETTINGS,
      hoverSightlines: false,
    });
    expect(disabledLines).toHaveLength(0);

    // Empty square controlled by White and Black flips ray colors with board orientation
    const contestedEmpty = pinned.squares.find(
      (s) => s.piece === null && s.attackers.w.length > 0 && s.attackers.b.length > 0,
    );
    expect(contestedEmpty).toBeDefined();
    const whiteRays = buildHoverLines(
      pinned,
      contestedEmpty!.sq,
      DEFAULT_HUD_LAYER_SETTINGS,
      'white',
    );
    const blackRays = buildHoverLines(
      pinned,
      contestedEmpty!.sq,
      DEFAULT_HUD_LAYER_SETTINGS,
      'black',
    );
    expect(whiteRays.find((l) => l.id.startsWith('hover-sq-w-'))?.color).toBe('#34d399');
    expect(blackRays.find((l) => l.id.startsWith('hover-sq-w-'))?.color).toBe('#fb7185');
  });

  it('builds drag preview broken-defense red dashed tethers and green attack arrows', () => {
    const lines = buildDragPreviewLines('f3', 'e5', preview, DEFAULT_HUD_LAYER_SETTINGS);
    const brokenTether = lines.find((l) => l.id === 'diff-broken-f3-d4');
    expect(brokenTether).toBeDefined();
    expect(brokenTether?.dashed).toBe(true);
    expect(lines.some((l) => l.id === 'diff-new-atk-e5-f7' && l.kind === 'arrow')).toBe(true);
  });

  it('builds sorted combat tallies, legal move lookup, and promotion candidate UCI', () => {
    const tally = buildCombatTally(pinned, 'c6');
    expect(tally.white.some((e) => e.sq === 'a4' && e.type === 'Q')).toBe(true);
    expect(tally.black.some((e) => e.sq === 'b6' && e.type === 'Q')).toBe(true);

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
