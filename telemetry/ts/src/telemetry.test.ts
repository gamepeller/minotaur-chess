import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
import {
  buildPosition,
  getCorpusSlot,
  loadLichessCorpus,
  mirrorFen,
  mirrorOpposition,
  mirrorSide,
  mirrorSq,
  playSanLine,
  resolveFirstExisting,
  sortedMirrorSqs,
  verifyAgainstIndependentOracle,
} from './testOracle.test-helper.js';
import {
  DEFAULT_STARTPOS_FEN,
  isMovePreview,
  isPositionTelemetry,
  isTelemetryError,
  type PositionTelemetry,
  TELEMETRY_FLAG_INCLUDE_MOVES,
  TELEMETRY_FLAG_RAW_MGEG,
  TELEMETRY_SCHEMA_VERSION,
  type TelemetryTermDescriptor,
} from './types.js';
import { instantiateTelemetryWasm, loadTelemetryWasm } from './wasmClient.js';

function loadContractJson<T>(relativePath: string): T {
  const found = resolveFirstExisting([
    `../contracts/${relativePath}`,
    `telemetry/contracts/${relativePath}`,
    `contracts/${relativePath}`,
  ]);
  if (!found) {
    throw new Error(`Could not find contract file ${relativePath} from ${process.cwd()}`);
  }
  return JSON.parse(readFileSync(found, 'utf-8')) as T;
}

function resolveWasmPath(): string {
  const found = resolveFirstExisting([
    'dist/minotaur_telemetry.wasm',
    '../engine/build-wasm/minotaur_telemetry.wasm',
    '../../web/public/wasm/minotaur_telemetry.wasm',
    'public/wasm/minotaur_telemetry.wasm',
    'telemetry/ts/dist/minotaur_telemetry.wasm',
    'telemetry/engine/build-wasm/minotaur_telemetry.wasm',
  ]);
  if (!found) {
    throw new Error(
      `Could not find minotaur_telemetry.wasm from ${process.cwd()}. Run \`just build-wasm\` first.`,
    );
  }
  return found;
}

function pieceTermMap(rep: PositionTelemetry, sq: string): Record<string, number> {
  const p = rep.pieces.find((item) => item.sq === sq);
  if (!p) return {};
  return Object.fromEntries(p.value.terms.map((t) => [t.id, t.cp]));
}

function sideTermMap(rep: PositionTelemetry, side: 'w' | 'b'): Record<string, number> {
  return Object.fromEntries(rep.sides[side].terms.map((t) => [t.id, t.cp]));
}

interface TermRegistryFile {
  schema_version: string;
  terms: TelemetryTermDescriptor[];
}

const ajv = new Ajv2020({ strict: false, allErrors: true });
const positionSchema = loadContractJson<Record<string, unknown>>('telemetry.schema.json');
const previewSchema = loadContractJson<Record<string, unknown>>('preview.schema.json');
const validatePositionSchema = ajv.compile(positionSchema);
const validatePreviewSchema = ajv.compile(previewSchema);

function assertMatchesPositionSchema(payload: unknown, label: string): void {
  const ok = validatePositionSchema(payload);
  expect(ok, `${label}: ${ajv.errorsText(validatePositionSchema.errors)}`).toBe(true);
}

function assertMatchesPreviewSchema(payload: unknown, label: string): void {
  const ok = validatePreviewSchema(payload);
  expect(ok, `${label}: ${ajv.errorsText(validatePreviewSchema.errors)}`).toBe(true);
}

function assertAccountingInvariants(
  payload: PositionTelemetry,
  registry: Map<string, TelemetryTermDescriptor>,
  label: string,
): void {
  const wMat = payload.pieces
    .filter((p) => p.color === 'w')
    .reduce((acc, p) => acc + p.value.base_material_cp, 0);
  const bMat = payload.pieces
    .filter((p) => p.color === 'b')
    .reduce((acc, p) => acc + p.value.base_material_cp, 0);
  expect(wMat, `${label} white material`).toBe(payload.sides.w.material_cp);
  expect(bMat, `${label} black material`).toBe(payload.sides.b.material_cp);
  expect(wMat - bMat, `${label} summary material`).toBe(payload.summary.material_cp);

  let posW = 0;
  for (const p of payload.pieces) {
    let tevDelta = 0;
    for (const term of p.value.terms) {
      expect('bucket' in term, `${label} ${p.sq} ${term.id} no bucket`).toBe(false);
      const meta = registry.get(term.id);
      expect(meta, `${label} ${p.sq} unknown term ${term.id}`).toBeDefined();
      expect(meta?.scope, `${label} ${p.sq} ${term.id} scope`).toBe('piece');
      expect(term.in_tev, `${label} ${p.sq} ${term.id} in_tev`).toBe(meta?.in_tev);
      expect(term.in_tev, `${label} ${p.sq} ${term.id} piece in_tev=true`).toBe(true);
      tevDelta += term.cp;
    }
    expect(p.value.base_material_cp + tevDelta, `${label} ${p.sq} TEV`).toBe(
      p.value.true_effective_value_cp,
    );
    posW += p.color === 'w' ? tevDelta : -tevDelta;
  }

  for (const sq of payload.squares) {
    for (const term of sq.terms) {
      expect('bucket' in term, `${label} ${sq.sq} ${term.id} no bucket`).toBe(false);
      const meta = registry.get(term.id);
      expect(meta, `${label} ${sq.sq} unknown term ${term.id}`).toBeDefined();
      expect(meta?.scope, `${label} ${sq.sq} ${term.id} scope`).toBe('square');
      if (term.in_tev) {
        posW += term.side === 'w' ? term.cp : -term.cp;
      }
    }
  }

  for (const color of ['w', 'b'] as const) {
    for (const term of payload.sides[color].terms) {
      expect('bucket' in term, `${label} side ${color} ${term.id} no bucket`).toBe(false);
      const meta = registry.get(term.id);
      expect(meta, `${label} side ${color} unknown term ${term.id}`).toBeDefined();
      expect(meta?.scope, `${label} side ${color} ${term.id} scope`).toBe('side');
      if (term.in_tev) {
        posW += color === 'w' ? term.cp : -term.cp;
      }
    }
  }

  expect(posW, `${label} positional_total_cp`).toBe(payload.summary.positional_total_cp);
  expect(
    payload.sides.w.king.danger_cp - payload.sides.b.king.danger_cp,
    `${label} king_safety_cp`,
  ).toBe(payload.summary.king_safety_cp);
  const stmSign = payload.side_to_move === 'w' ? 1 : -1;
  const expectedTacSee =
    stmSign * (payload.summary.max_see_cp - payload.summary.second_max_threat_cp) + 0;
  expect(expectedTacSee, `${label} tactical_see_adjustment_cp`).toBe(
    payload.summary.tactical_see_adjustment_cp,
  );
  if (payload.summary.endgame_draw_scale === 1) {
    expect(payload.summary.endgame_draw_reason, `${label} scale=1 reason`).toBeNull();
  } else {
    expect(typeof payload.summary.endgame_draw_reason, `${label} scale<1 reason`).toBe('string');
  }
}

function assertMirrorSymmetry(
  actual: PositionTelemetry,
  mirrored: PositionTelemetry,
  label: string,
): void {
  expect(actual.summary.material_cp + mirrored.summary.material_cp, `${label} mirror mat`).toBe(0);
  expect(
    actual.summary.positional_total_cp + mirrored.summary.positional_total_cp,
    `${label} mirror pos`,
  ).toBe(0);
  expect(
    actual.summary.king_safety_cp + mirrored.summary.king_safety_cp,
    `${label} mirror ks`,
  ).toBe(0);
  expect(
    actual.summary.tactical_see_adjustment_cp + mirrored.summary.tactical_see_adjustment_cp,
    `${label} mirror tac`,
  ).toBe(0);
  expect(
    actual.summary.total_1ply_cp + mirrored.summary.total_1ply_cp,
    `${label} mirror total`,
  ).toBe(0);
  expect(actual.summary.endgame_draw_scale, `${label} mirror scale`).toBe(
    mirrored.summary.endgame_draw_scale,
  );
  expect(actual.summary.endgame_draw_reason, `${label} mirror reason`).toBe(
    mirrored.summary.endgame_draw_reason,
  );

  // v0.4.0 mirror symmetry (rank reflection swaps light <-> dark squares)
  expect(actual.sides.w.development.rooks_connected, `${label} mirror rooks_connected w`).toBe(
    mirrored.sides.b.development.rooks_connected,
  );
  expect(actual.sides.b.development.rooks_connected, `${label} mirror rooks_connected b`).toBe(
    mirrored.sides.w.development.rooks_connected,
  );
  expect(sortedMirrorSqs(actual.sides.w.pawns.fixed), `${label} mirror fixed w`).toEqual(
    [...mirrored.sides.b.pawns.fixed].sort(),
  );
  expect(
    sortedMirrorSqs(actual.sides.w.pawns.candidate_passed),
    `${label} mirror candidate_passed w`,
  ).toEqual([...mirrored.sides.b.pawns.candidate_passed].sort());
  expect(
    actual.sides.w.color_complex.light.control_net,
    `${label} mirror cc light->dark ctrl`,
  ).toBe(mirrored.sides.b.color_complex.dark.control_net);
  expect(
    actual.sides.w.color_complex.dark.center_control_net,
    `${label} mirror cc dark->light center`,
  ).toBe(mirrored.sides.b.color_complex.light.center_control_net);
  expect(
    sortedMirrorSqs(actual.sides.w.color_complex.light.holes),
    `${label} mirror cc holes`,
  ).toEqual([...mirrored.sides.b.color_complex.dark.holes].sort());
  expect(
    actual.tactics.masked_batteries
      .map((b) => ({
        side: mirrorSide(b.side),
        slider: mirrorSq(b.slider),
        blocker: mirrorSq(b.blocker),
        target: mirrorSq(b.target),
        targets_king: b.targets_king,
      }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    `${label} mirror masked_batteries`,
  ).toEqual(
    [...mirrored.tactics.masked_batteries].sort((a, b) =>
      JSON.stringify(a).localeCompare(JSON.stringify(b)),
    ),
  );
  expect(
    actual.tactics.skewers
      .map((s) => ({
        side: mirrorSide(s.side),
        attacker: mirrorSq(s.attacker),
        front: mirrorSq(s.front),
        behind: mirrorSq(s.behind),
      }))
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))),
    `${label} mirror skewers`,
  ).toEqual(
    [...mirrored.tactics.skewers].sort((a, b) =>
      JSON.stringify(a).localeCompare(JSON.stringify(b)),
    ),
  );
  expect(mirrored.endgame.opposition, `${label} mirror opposition`).toBe(
    mirrorOpposition(actual.endgame.opposition),
  );
  expect(mirrored.endgame.passed_pawns.length, `${label} mirror passed count`).toBe(
    actual.endgame.passed_pawns.length,
  );
  for (const pp of actual.endgame.passed_pawns) {
    const mpp = mirrored.endgame.passed_pawns.find(
      (item) => item.side === mirrorSide(pp.side) && item.sq === mirrorSq(pp.sq),
    );
    expect(mpp, `${label} mirrored passer ${pp.sq}`).toBeDefined();
    expect(mpp?.steps_to_queen).toBe(pp.steps_to_queen);
    expect(mpp?.blocked).toBe(pp.blocked);
    expect(mpp?.promo_controlled_by_enemy).toBe(pp.promo_controlled_by_enemy);
    expect(mpp?.rule_of_square.enemy_king_in_square).toBe(pp.rule_of_square.enemy_king_in_square);
    expect([...(mpp?.key_squares ?? [])].sort()).toEqual(sortedMirrorSqs(pp.key_squares));
  }
}

describe('Minotaur telemetry contract & WASM core (v0.4.0)', () => {
  const termRegistry = loadContractJson<TermRegistryFile>('terms.json');
  const registryMap = new Map(termRegistry.terms.map((t) => [t.id, t]));
  const corpus = loadLichessCorpus();

  it('rejects malformed payloads via type guards', () => {
    expect(isPositionTelemetry(null)).toBe(false);
    expect(isPositionTelemetry({ schema_version: '9.9.9' })).toBe(false);
    expect(isPositionTelemetry({ schema_version: '0.3.0' })).toBe(false);
    expect(isMovePreview({ schema_version: '0.4.0', kind: 'wrong' })).toBe(false);
    expect(
      isTelemetryError({
        schema_version: '0.4.0',
        error: { code: 'invalid_fen', message: 'bad' },
      }),
    ).toBe(true);
  });

  it('verifies provenance-tracked Lichess corpus across Draft 2020-12 schema, accounting invariants, mirror symmetry, and independent chess.js geometric oracle', async () => {
    expect(corpus.license).toBe('CC0-1.0');
    expect(corpus.positions.length).toBeGreaterThanOrEqual(80);
    expect(corpus.count).toBe(corpus.positions.length);

    const wasmBytes = readFileSync(resolveWasmPath());
    const wasm = await instantiateTelemetryWasm(wasmBytes);
    expect(wasm.version()).toBe(TELEMETRY_SCHEMA_VERSION);

    // 1:1 closed term registry match between C++ enum and terms.json
    const wasmTerms = wasm.termIds();
    expect(wasmTerms).toHaveLength(39);
    const expectedTerms = termRegistry.terms.map(({ id, scope, in_tev, provenance }) => ({
      id,
      scope,
      in_tev,
      provenance,
    }));
    expect(wasmTerms).toEqual(expectedTerms);

    const analyzeChecked = (fen: string, label: string): PositionTelemetry => {
      const rep = wasm.analyzeFen(fen);
      assertMatchesPositionSchema(rep, label);
      expect(isPositionTelemetry(rep), label).toBe(true);
      expect(rep.schema_version, label).toBe(TELEMETRY_SCHEMA_VERSION);
      expect(rep.engine.core, label).toBe('minotaur_telemetry');
      expect(rep.engine.hce, label).toBe('arasan@v22.3.0-port');
      expect(rep.squares, label).toHaveLength(64);
      assertAccountingInvariants(rep, registryMap, label);
      verifyAgainstIndependentOracle(fen, rep, label);
      return rep;
    };

    // Startpos baseline
    const startpos = analyzeChecked(DEFAULT_STARTPOS_FEN, 'startpos');
    expect(startpos.sides.w.pawns.candidate_passed).toEqual([]);
    expect(pieceTermMap(startpos, 'e1').king_endgame_activity).toBeUndefined();

    // Every real Lichess position in the corpus + its color mirror
    const analyzedById = new Map<string, PositionTelemetry>();
    for (const entry of corpus.positions) {
      expect(entry.url, `${entry.id} must record provenance URL`).toMatch(/^https:\/\//);
      expect(
        () => new Chess(entry.fen),
        `${entry.id} (${entry.url}) must be strictly legal in chess.js`,
      ).not.toThrow();

      const actual = analyzeChecked(entry.fen, entry.id);
      analyzedById.set(entry.id, actual);

      const mFen = mirrorFen(entry.fen);
      const mirrored = analyzeChecked(mFen, `${entry.id} mirror`);
      assertMirrorSymmetry(actual, mirrored, entry.id);
    }

    // Verify every real Lichess feature slot exercises real non-trivial behavior (not empty vacuous passes)
    const slotRep = (slot: string): PositionTelemetry =>
      analyzedById.get(getCorpusSlot(corpus, slot).id)!;

    // Pins (abs + rel, pinned piece HCE vs pinned pawn exclusion)
    const pinsBoth = slotRep('pins_abs_and_rel');
    expect(pinsBoth.pieces.some((p) => p.tactics.pin?.kind === 'abs')).toBe(true);
    expect(pinsBoth.pieces.some((p) => p.tactics.pin?.kind === 'rel')).toBe(true);

    const pinnedPawnRep = slotRep('pinned_pawn');
    const pinnedPawns = pinnedPawnRep.pieces.filter(
      (p) => p.type === 'P' && p.tactics.pin?.kind === 'abs',
    );
    expect(pinnedPawns.length).toBeGreaterThanOrEqual(1);
    for (const pp of pinnedPawns) {
      expect(pieceTermMap(pinnedPawnRep, pp.sq).pin_abs).toBeUndefined();
    }

    const pinnedPieceRep = slotRep('pinned_piece_hce');
    const hcePinned = pinnedPieceRep.pieces.filter(
      (p) => ['N', 'B', 'R'].includes(p.type) && p.tactics.pin?.kind === 'abs',
    );
    expect(hcePinned.length).toBeGreaterThanOrEqual(1);
    expect(hcePinned.some((p) => (pieceTermMap(pinnedPieceRep, p.sq).pin_abs ?? 0) < 0)).toBe(true);

    // Hanging piece, Mate-in-1, King attack, Overloaded multi-threat
    const hanging = slotRep('hanging_piece');
    expect(
      hanging.pieces.some((p) => p.tactics.is_hanging && p.tactics.exposure_see_cp >= 300),
    ).toBe(true);
    expect(Math.abs(hanging.summary.tactical_see_adjustment_cp)).toBeGreaterThanOrEqual(300);

    const mateIn1 = slotRep('mate_in_1');
    expect(
      mateIn1.sides.w.king.enemy_mate_in_1.length + mateIn1.sides.b.king.enemy_mate_in_1.length,
    ).toBeGreaterThanOrEqual(1);
    expect(mateIn1.moves.some((m) => m.mate && m.san.endsWith('#'))).toBe(true);

    const kingAtk = slotRep('king_attack');
    expect(
      (['w', 'b'] as const).some(
        (c) =>
          kingAtk.sides[c].king.danger_attackers.length >= 3 &&
          kingAtk.sides[c].king.danger_cp < -30,
      ),
    ).toBe(true);

    const overloaded = slotRep('overloaded_multi_threat');
    expect(
      overloaded.pieces.some((p) => p.tactics.overloaded && p.tactics.sole_defender_of.length >= 2),
    ).toBe(true);
    expect(overloaded.summary.second_max_threat_cp).toBeGreaterThan(0);

    // Real Lichess masked batteries & skewers
    const batteryKing = slotRep('masked_battery_king');
    expect(batteryKing.tactics.masked_batteries.some((b) => b.targets_king)).toBe(true);

    const skewerRep = slotRep('skewer');
    expect(skewerRep.tactics.skewers.length).toBeGreaterThanOrEqual(1);

    // Real Lichess French Defense bad bishop, fianchetto unopposed bishop, candidate passer, connected rooks
    const french = slotRep('french_bad_bishop');
    expect(
      french.sides.w.pawns.fixed.length + french.sides.b.pawns.fixed.length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      french.pieces.some((p) => (p.bishop_context?.same_color_fixed_pawns.length ?? 0) >= 2),
    ).toBe(true);

    const fianchetto = slotRep('fianchetto_unopposed_bishop');
    expect(
      fianchetto.pieces.some(
        (p) => p.bishop_context?.unopposed && p.bishop_context.on_long_diagonal !== null,
      ),
    ).toBe(true);

    const candPasser = slotRep('candidate_passed_pawn');
    expect(
      candPasser.sides.w.pawns.candidate_passed.length +
        candPasser.sides.b.pawns.candidate_passed.length,
    ).toBeGreaterThanOrEqual(1);

    const connRooks = slotRep('connected_rooks_asymmetric');
    expect(connRooks.sides.w.development.rooks_connected).not.toBe(
      connRooks.sides.b.development.rooks_connected,
    );

    // Real Lichess quiet middlegame, exchange imbalance, opposite bishops, rook passer, pawn endgames
    const quiet = slotRep('quiet_middlegame');
    expect(quiet.summary.tactical_see_adjustment_cp).toBe(0);

    const imbalance = slotRep('material_imbalance_exchange');
    expect(
      sideTermMap(imbalance, 'w').exchange_imbalance ??
        sideTermMap(imbalance, 'b').exchange_imbalance,
    ).toBeDefined();

    const oppBishops = slotRep('opposite_bishops_endgame');
    expect(oppBishops.summary.endgame_draw_scale).toBe(0.5);
    expect(oppBishops.summary.endgame_draw_reason).toBe('opposite_colored_bishops');

    const rookEg = slotRep('rook_endgame_passer');
    expect(
      rookEg.pieces.some((p) => p.value.terms.some((t) => t.id === 'rook_behind_passer')),
    ).toBe(true);

    const outsideSq = slotRep('pawn_endgame_outside_square');
    expect(
      outsideSq.endgame.passed_pawns.some(
        (pp) => !pp.rule_of_square.enemy_king_in_square && pp.key_squares.length > 0,
      ),
    ).toBe(true);

    const insideSq = slotRep('pawn_endgame_inside_square');
    expect(
      insideSq.endgame.passed_pawns.some(
        (pp) => pp.rule_of_square.enemy_king_in_square && pp.key_squares.length > 0,
      ),
    ).toBe(true);

    const oppEg = slotRep('pawn_endgame_opposition');
    expect(oppEg.endgame.opposition).not.toBe('none');

    const pawnlessDraw = slotRep('pawnless_draw_endgame');
    expect(pawnlessDraw.summary.endgame_draw_scale).toBeLessThan(1);
    expect(pawnlessDraw.summary.endgame_draw_reason).not.toBeNull();

    // Real Lichess previewMove broken-defense & new-attacks diff
    const brokenSlot = getCorpusSlot(corpus, 'broken_defense_preview');
    expect(brokenSlot.preview_uci).toBeTruthy();
    const realPreview = wasm.previewMove(brokenSlot.fen, brokenSlot.preview_uci!);
    assertMatchesPreviewSchema(realPreview, `preview ${brokenSlot.id}`);
    expect(isMovePreview(realPreview)).toBe(true);
    expect(realPreview.kind).toBe('preview');
    expect(realPreview.legal).toBe(true);
    expect(realPreview.broken_defenses.length).toBeGreaterThanOrEqual(1);
    expect(realPreview.new_attacks.length).toBeGreaterThanOrEqual(1);

    // Programmatic real-opening preview (Scotch Game 1.e4 e5 2.Nf3 Nc6 3.d4 Nf6 -> 4.Nxe5 drops d4 defense)
    const scotchFen = playSanLine(['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'Nf6']);
    const scotchPreview = wasm.previewMove(scotchFen, 'f3e5');
    assertMatchesPreviewSchema(scotchPreview, 'scotch preview');
    expect(scotchPreview.legal).toBe(true);
    expect(scotchPreview.broken_defenses).toEqual([{ from: 'f3', to: 'd4' }]);
  });

  it('verifies isolated Arasan HCE, endgame draw-scale, and boundary disambiguation rules via programmatic board builders', async () => {
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));

    const analyzeBuilt = (fen: string, label: string): PositionTelemetry => {
      const rep = wasm.analyzeFen(fen);
      assertMatchesPositionSchema(rep, label);
      assertAccountingInvariants(rep, registryMap, label);
      verifyAgainstIndependentOracle(fen, rep, label);
      return rep;
    };

    // 1. ADJACENT_PASSER awards bonus to front protected passer (e6), not rear (d5)
    const adjPasser = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'h1', P: ['d5', 'e6'] }, b: { K: 'h8' } }),
      'adjacent_passer',
    );
    expect(pieceTermMap(adjPasser, 'e6').connected_passer).toBeGreaterThan(0);
    expect(pieceTermMap(adjPasser, 'd5').connected_passer).toBeUndefined();

    // 2. Storm-only king danger activates without direct piece attackers in kzone (real opening line with g5/h5 pawn storm)
    const stormFen = playSanLine([
      'e4',
      'e5',
      'Nf3',
      'Nc6',
      'Bc4',
      'Nf6',
      'O-O',
      'Be7',
      'Re1',
      'O-O',
      'Nc3',
      'd6',
      'd3',
      'g5',
      'a3',
      'h5',
      'Rb1',
      'g4',
      'Nd2',
      'h4',
    ]);
    const storm = analyzeBuilt(stormFen, 'pawn_storm_king_danger');
    expect(storm.sides.w.king.danger_attackers).toEqual([]);
    expect(storm.sides.w.king.danger_cp).toBeLessThan(0);

    // 3. Outpost square flag matches Arasan outpost() without requiring pawn defense
    const outpost = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'e1', N: 'd5', P: ['a2', 'f2'] },
        b: { K: 'e8', P: ['a7', 'f7'] },
      }),
      'outpost_unprotected',
    );
    const d5Sq = outpost.squares.find((s) => s.sq === 'd5');
    expect(d5Sq?.flags.outpost_for_w).toBe(true);
    expect(d5Sq?.flags.pawn_attacked_by_w).toBe(false);
    expect(pieceTermMap(outpost, 'd5').outpost).toBeGreaterThan(0);

    // 4. Pawnless king PST suppressed; backward pawn; pawn push threat; endgame king threat; bishop pawn placement
    const pawnless = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e4', R: 'a1' }, b: { K: 'h8' } }),
      'pawnless_king_pst',
    );
    expect(pieceTermMap(pawnless, 'e4').pst).toBeUndefined();

    const bw = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', P: ['b4', 'c2'] }, b: { K: 'e8', P: 'd5' } }),
      'backward_pawn',
    );
    expect(pieceTermMap(bw, 'c2').backward_pawn).toBeLessThan(0);

    const ppt = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', P: 'e3' }, b: { K: 'e8', N: 'f5' } }),
      'pawn_push_threat',
    );
    expect(pieceTermMap(ppt, 'f5').pawn_push_threat).toBeLessThan(0);

    const ekt = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'd4' }, b: { K: 'h8', P: 'e5' } }),
      'endgame_king_threat',
    );
    expect(pieceTermMap(ekt, 'e5').endgame_king_threat).toBeLessThan(0);

    const bpp = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', B: 'c2' }, b: { K: 'e8', P: ['b7', 'd7', 'f7'] } }),
      'bishop_pawn_placement',
    );
    expect(sideTermMap(bpp, 'b').bishop_pawn_placement).toBeLessThan(0);

    // 5. Material imbalances & simplification_bonus
    const exch = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'e1', R: 'a1', P: ['a2', 'b2', 'c2'] },
        b: { K: 'e8', N: 'c6', P: ['a7', 'b7', 'c7'] },
      }),
      'exchange_imbalance',
    );
    expect(sideTermMap(exch, 'w').exchange_imbalance).toBeGreaterThan(0);
    expect(sideTermMap(exch, 'w').simplification_bonus).toBeGreaterThan(0);

    const rbn = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'e1', R: 'a1', P: ['a2', 'b2', 'c2'] },
        b: { K: 'e8', N: 'c6', B: 'd6', P: ['a7', 'b7', 'c7'] },
      }),
      'rook_vs_two_minors',
    );
    expect(sideTermMap(rbn, 'w').rook_vs_two_minors).not.toBe(0);

    const qr = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'e1', Q: 'd1', P: ['a2', 'b2', 'c2'] },
        b: { K: 'e8', R: ['a8', 'h8'], P: ['a7', 'b7', 'c7'] },
      }),
      'queen_vs_rooks',
    );
    expect(sideTermMap(qr, 'w').queen_vs_rooks).toBeGreaterThan(0);

    const q3m = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'e1', Q: 'd1', P: ['a2', 'b2', 'c2'] },
        b: { K: 'e8', N: 'b6', B: ['c6', 'd6'], P: ['a7', 'b7', 'c7'] },
      }),
      'queen_vs_three_minors',
    );
    expect(sideTermMap(q3m, 'w').queen_vs_three_minors).toBeLessThan(0);

    const mp = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'e1', N: 'c3', P: ['a2', 'b2'] },
        b: { K: 'e8', P: ['a7', 'b7', 'c7', 'd7'] },
      }),
      'minor_for_pawns',
    );
    expect(sideTermMap(mp, 'w').minor_for_pawns).toBeGreaterThan(0);

    // 6. Stronger-side-aware endgame_draw_scale & endgame_draw_reason boundaries
    const knVsKp = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', N: 'e4' }, b: { K: 'e8', P: 'e7' } }),
      'kn_vs_kp',
    );
    expect(knVsKp.summary.endgame_draw_scale).toBe(0);
    expect(knVsKp.summary.endgame_draw_reason).toBe('no_mating_material_minor_only');
    expect(knVsKp.summary.total_1ply_cp).toBe(0);

    const knVs4p = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'e1', N: 'e4' },
        b: { K: 'e8', P: ['a7', 'b7', 'c7', 'd7'] },
      }),
      'kn_vs_4p',
    );
    expect(knVs4p.summary.endgame_draw_scale).toBe(1);
    expect(knVs4p.summary.endgame_draw_reason).toBeNull();
    expect(knVs4p.summary.total_1ply_cp).toBeLessThan(0);

    const wbp = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'h1', B: 'c2', P: 'h2' }, b: { K: 'h8' } }),
      'wrong_bishop_rook_pawn',
    );
    expect(wbp.summary.endgame_draw_scale).toBe(0);
    expect(wbp.summary.endgame_draw_reason).toBe('wrong_bishop_rook_pawn');

    const krn = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', R: 'a1', N: 'd3' }, b: { K: 'e8', R: 'h1' } }),
      'pawnless_kr_minor_vs_kr',
    );
    expect(krn.summary.endgame_draw_scale).toBe(0.25);
    expect(krn.summary.endgame_draw_reason).toBe('pawnless_kr_minor_vs_kr');

    // 7. Boundary exclusions & tempo-sensitive geometry (verified by oracle as well)
    // Doubled rooks on same file are aligned batteries, NOT masked batteries
    const doubledRooks = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', R: ['e2', 'e3'] }, b: { K: 'e8', R: 'e5' } }),
      'doubled_rooks_not_masked',
    );
    expect(doubledRooks.tactics.masked_batteries).toEqual([]);

    // Equal-tier B -> N is NOT a skewer (use an actual Bishop on the c3-e5-g7 diagonal!)
    const minorNotSkewer = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', B: 'c3' }, b: { K: 'e8', B: 'e5', N: 'g7' } }),
      'minor_not_skewer',
    );
    expect(minorNotSkewer.tactics.skewers).toEqual([]);

    // Forced equal-tier skewer (B -> R -> R) IS a skewer; toothless Q -> defended Q -> B is NOT
    const forcedEqualSkewer = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', B: 'a1' }, b: { K: 'a8', R: ['d4', 'g7'] } }),
      'forced_equal_skewer',
    );
    expect(forcedEqualSkewer.tactics.skewers).toEqual([
      { side: 'w', attacker: 'a1', front: 'd4', behind: 'g7' },
    ]);
    const toothlessQueenRay = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'a1', Q: 'h2' },
        b: { K: 'a8', Q: 'e2', B: 'b2', P: 'd3' },
      }),
      'toothless_queen_skewer',
    );
    expect(toothlessQueenRay.tactics.skewers).toEqual([]);

    // TrappedBishop requires ALL pawns in the trap mask (open Ba3 vs only d2 is NOT trapped; Ba7 vs b6+c7 IS)
    const freeBa3 = analyzeBuilt(playSanLine(['b3', 'e6', 'Bb2', 'Ba3']), 'free_ba3_not_trapped');
    expect(pieceTermMap(freeBa3, 'a3').trapped_bishop).toBeUndefined();
    const trappedBa7 = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', B: 'a7' }, b: { K: 'e8', P: ['b6', 'c7'] } }),
      'trapped_ba7',
    );
    expect(pieceTermMap(trappedBa7, 'a7').trapped_bishop).toBeLessThan(0);

    // King flight squares exclude X-ray-shadowed squares behind an in-check king
    const xrayFlight = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'e2', P: ['d2', 'd3', 'f2', 'f3'], N: ['d1', 'f1'] },
        b: { K: 'h8', R: 'e8' },
      }),
      'king_flight_xray',
    );
    expect(xrayFlight.sides.w.king.flight_squares).toEqual([]);

    // Illegal opponent king capture into a pinned defender must not inflate exposure_see_cp
    const pinnedKingCapture = analyzeBuilt(
      buildPosition({ turn: 'b', w: { K: 'a4', R: 'e4', N: 'e5' }, b: { K: 'f6', R: 'h4' } }),
      'exposure_see_king_into_pinned_defender',
    );
    expect(pinnedKingCapture.pieces.find((p) => p.sq === 'e5')?.tactics.exposure_see_cp).toBe(0);

    // Candidate passed pawn rejects rammed (S-1)-rank pawns as helpers
    const rammedNotCandidate = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', P: ['a2', 'b4'] }, b: { K: 'e8', P: 'b5' } }),
      'rammed_not_candidate_passer',
    );
    expect(rammedNotCandidate.sides.w.pawns.candidate_passed).toEqual([]);

    // Same-file friendly pawn without a diagonal capture cannot form a masked battery
    const immobilePawnBattery = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', R: 'a1', P: 'a2' }, b: { K: 'e8', R: 'a7' } }),
      'immobile_pawn_not_battery',
    );
    expect(immobilePawnBattery.tactics.masked_batteries).toEqual([]);

    // Rule of the Square respects blocked 2nd-rank double-push & in-check tempo loss + diagonal opposition
    const blockedDoublePush = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'a4', P: 'a2' }, b: { K: 'g8' } }),
      'rule_of_square_blocked_double_push',
    );
    expect(blockedDoublePush.endgame.passed_pawns[0].steps_to_queen).toBe(6);
    expect(blockedDoublePush.endgame.passed_pawns[0].rule_of_square.enemy_king_in_square).toBe(
      true,
    );
    const inCheckTempo = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e4', P: 'a7' }, b: { K: 'c6', P: 'd5' } }),
      'rule_of_square_in_check_tempo',
    );
    expect(inCheckTempo.endgame.passed_pawns[0].rule_of_square.enemy_king_in_square).toBe(true);
    const diagOpp = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e4', P: 'a2' }, b: { K: 'g6' } }),
      'diagonal_opposition',
    );
    expect(diagOpp.endgame.opposition).toBe('diagonal_b');

    // Two bishops on the same square color do NOT count as bishop_pair
    const sameColorBishops = analyzeBuilt(
      buildPosition({
        turn: 'w',
        w: { K: 'e1', B: ['c1', 'a3'], P: 'h2' },
        b: { K: 'e8', P: 'h7' },
      }),
      'same_color_bishops_not_pair',
    );
    expect(sameColorBishops.sides.w.bishop_pair).toBe(false);

    // Rule of the Square tempo flip (same board, w vs b to move) + 2nd-rank double-push + distant opposition
    const tempoW = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', P: 'a5' }, b: { K: 'e5' } }),
      'rule_of_square_tempo_w',
    );
    const tempoB = analyzeBuilt(
      buildPosition({ turn: 'b', w: { K: 'e1', P: 'a5' }, b: { K: 'e5' } }),
      'rule_of_square_tempo_b',
    );
    expect(tempoW.endgame.passed_pawns[0].rule_of_square.enemy_king_in_square).toBe(false);
    expect(tempoB.endgame.passed_pawns[0].rule_of_square.enemy_king_in_square).toBe(true);
    expect(tempoW.endgame.opposition).toBe('distant_b');
    expect(tempoB.endgame.opposition).toBe('distant_w');

    const doublePush = analyzeBuilt(
      buildPosition({ turn: 'w', w: { K: 'e1', P: 'a2' }, b: { K: 'g2' } }),
      'rule_of_square_2nd_rank',
    );
    expect(doublePush.endgame.passed_pawns[0].steps_to_queen).toBe(5);
    expect(doublePush.endgame.passed_pawns[0].rule_of_square.enemy_king_in_square).toBe(false);

    // Non-pawn endgame disables opposition & key squares
    const withRook = analyzeBuilt(
      buildPosition({ turn: 'b', w: { K: 'e4', P: 'e3' }, b: { K: 'e6', R: 'a1' } }),
      'non_pawn_endgame',
    );
    expect(withRook.endgame.opposition).toBe('none');
    expect(withRook.endgame.passed_pawns[0].key_squares).toEqual([]);

    // 8. Flags & Error objects
    const noMoves = wasm.analyzeFen(DEFAULT_STARTPOS_FEN, 0);
    assertMatchesPositionSchema(noMoves, 'flags=0');
    expect(noMoves.moves).toHaveLength(0);

    const rawMgeg = wasm.analyzeFen(
      DEFAULT_STARTPOS_FEN,
      TELEMETRY_FLAG_INCLUDE_MOVES | TELEMETRY_FLAG_RAW_MGEG,
    );
    assertMatchesPositionSchema(rawMgeg, 'flags=RAW_MGEG');
    const g1 = rawMgeg.pieces.find((p) => p.sq === 'g1');
    expect(g1?.value.terms.length).toBeGreaterThan(0);
    for (const term of g1?.value.terms ?? []) {
      expect(typeof term.mg_cp).toBe('number');
      expect(typeof term.eg_cp).toBe('number');
    }

    const badFen = wasm.analyzeRaw('invalid fen string');
    assertMatchesPositionSchema(badFen, 'invalid_fen');
    expect(isTelemetryError(badFen)).toBe(true);
    if (isTelemetryError(badFen)) {
      expect(badFen.error.code).toBe('invalid_fen');
    }
    expect(() => wasm.analyzeFen('invalid fen string')).toThrow(/invalid_fen/);

    const badUci = wasm.previewMoveRaw(DEFAULT_STARTPOS_FEN, 'zzzz');
    assertMatchesPreviewSchema(badUci, 'invalid_uci');
    expect(isTelemetryError(badUci)).toBe(true);
    if (isTelemetryError(badUci)) {
      expect(badUci.error.code).toBe('invalid_uci');
    }
    expect(() => wasm.previewMove(DEFAULT_STARTPOS_FEN, 'zzzz')).toThrow(/invalid_uci/);

    const illegal = wasm.previewMove(DEFAULT_STARTPOS_FEN, 'e2e5');
    assertMatchesPreviewSchema(illegal, 'illegal_move');
    expect(illegal.legal).toBe(false);
    expect(illegal.fen_after).toBeNull();
  });

  it('supports loadTelemetryWasm from raw bytes and URL fetch', async () => {
    const wasmBytes = readFileSync(resolveWasmPath());

    const fromBytes = await loadTelemetryWasm(wasmBytes);
    expect(fromBytes.version()).toBe(TELEMETRY_SCHEMA_VERSION);

    const fetchMock = vi.fn<typeof fetch>(
      async () =>
        new Response(wasmBytes, { status: 200, headers: { 'content-type': 'application/wasm' } }),
    );
    vi.stubGlobal('fetch', fetchMock);
    try {
      const fromUrl = await loadTelemetryWasm('https://example.test/minotaur_telemetry.wasm');
      expect(fetchMock).toHaveBeenCalledWith('https://example.test/minotaur_telemetry.wasm');
      expect(fromUrl.analyzeFen(DEFAULT_STARTPOS_FEN).engine.core).toBe('minotaur_telemetry');
    } finally {
      vi.unstubAllGlobals();
    }

    const failFetch = vi.fn<typeof fetch>(async () => new Response(null, { status: 404 }));
    vi.stubGlobal('fetch', failFetch);
    try {
      await expect(loadTelemetryWasm('https://example.test/missing.wasm')).rejects.toThrow(
        /HTTP 404/,
      );
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
