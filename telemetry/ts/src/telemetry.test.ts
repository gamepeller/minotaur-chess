import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { Chess } from 'chess.js';
import { beforeAll, describe, expect, it, vi } from 'vitest';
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
  isStabilityLevel,
  isTelemetryError,
  type PositionTelemetry,
  STABILITY_LEVELS,
  type StabilityLevel,
  TELEMETRY_FLAG_INCLUDE_MOVES,
  TELEMETRY_FLAG_RAW_MGEG,
  TELEMETRY_SCHEMA_VERSION,
  type TelemetryTermDescriptor,
} from './types.js';
import {
  instantiateTelemetryWasm,
  loadTelemetryWasm,
  type TelemetryWasmInstance,
} from './wasmClient.js';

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
    '../wasm/minotaur_telemetry.wasm',
    'telemetry/wasm/minotaur_telemetry.wasm',
    'public/wasm/minotaur_telemetry.wasm',
    'dist/minotaur_telemetry.wasm',
    '../engine/build-wasm/minotaur_telemetry.wasm',
    '../../web/public/wasm/minotaur_telemetry.wasm',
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
  stability_levels?: readonly StabilityLevel[];
  terms: TelemetryTermDescriptor[];
}

function collectSchemaPropertyStabilities(
  root: Record<string, unknown>,
): Array<{ path: string; stability: unknown }> {
  const results: Array<{ path: string; stability: unknown }> = [];

  const walk = (node: unknown, path: string): void => {
    if (!node || typeof node !== 'object' || Array.isArray(node)) {
      return;
    }
    const obj = node as Record<string, unknown>;
    if (obj.properties && typeof obj.properties === 'object' && !Array.isArray(obj.properties)) {
      for (const [key, propSchema] of Object.entries(obj.properties as Record<string, unknown>)) {
        const propPath = `${path}/${key}`;
        const stability =
          propSchema && typeof propSchema === 'object' && !Array.isArray(propSchema)
            ? (propSchema as Record<string, unknown>)['x-stability']
            : undefined;
        results.push({ path: propPath, stability });
        walk(propSchema, propPath);
      }
    }
    for (const mapKey of ['$defs', 'patternProperties'] as const) {
      const map = obj[mapKey];
      if (map && typeof map === 'object' && !Array.isArray(map)) {
        for (const [subKey, subVal] of Object.entries(map as Record<string, unknown>)) {
          walk(subVal, `${path}/${mapKey}/${subKey}`);
        }
      }
    }
    if (obj.items) {
      walk(obj.items, `${path}/items`);
    }
    for (const listKey of ['oneOf', 'anyOf', 'allOf', 'prefixItems'] as const) {
      const list = obj[listKey];
      if (Array.isArray(list)) {
        list.forEach((entry, index) => {
          walk(entry, `${path}/${listKey}[${index}]`);
        });
      }
    }
  };

  walk(root, '#');
  return results;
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

function assertPositionEnvelope(payload: PositionTelemetry, label: string): void {
  assertMatchesPositionSchema(payload, label);
  expect(isPositionTelemetry(payload), label).toBe(true);
  expect(payload.schema_version, label).toBe(TELEMETRY_SCHEMA_VERSION);
  expect(payload.engine.core, label).toBe('minotaur_telemetry');
  expect(payload.engine.hce, label).toBe('arasan@v22.3.0-port');
  expect(payload.squares, label).toHaveLength(64);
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

  let wasmBytes: Uint8Array<ArrayBuffer>;
  let wasm: TelemetryWasmInstance;
  const analysisCache = new Map<string, PositionTelemetry>();

  function analyzeCached(fen: string): PositionTelemetry {
    let rep = analysisCache.get(fen);
    if (!rep) {
      rep = wasm.analyzeFen(fen);
      analysisCache.set(fen, rep);
    }
    return rep;
  }

  function slotRep(slot: string): PositionTelemetry {
    return analyzeCached(getCorpusSlot(corpus, slot).fen);
  }

  function analyzeBuilt(fen: string, label: string): PositionTelemetry {
    const rep = analyzeCached(fen);
    assertMatchesPositionSchema(rep, label);
    assertAccountingInvariants(rep, registryMap, label);
    verifyAgainstIndependentOracle(fen, rep, label);
    return rep;
  }

  beforeAll(async () => {
    wasmBytes = readFileSync(resolveWasmPath());
    wasm = await instantiateTelemetryWasm(wasmBytes);
  });

  describe('contract, type guards, and WASM registry', () => {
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

    it('verifies Lichess corpus metadata and CC0-1.0 provenance', () => {
      expect(corpus.license).toBe('CC0-1.0');
      expect(corpus.positions.length).toBeGreaterThanOrEqual(80);
      expect(corpus.count).toBe(corpus.positions.length);
    });

    it('matches WASM schema version and 1:1 closed term registry with terms.json', () => {
      expect(wasm.version()).toBe(TELEMETRY_SCHEMA_VERSION);
      const wasmTerms = wasm.termIds();
      expect(wasmTerms).toHaveLength(39);
      const expectedTerms = termRegistry.terms.map(({ id, scope, in_tev, provenance }) => ({
        id,
        scope,
        in_tev,
        provenance,
      }));
      expect(wasmTerms).toEqual(expectedTerms);
    });

    it('declares explicit stability on every term in terms.json', () => {
      expect(termRegistry.stability_levels).toEqual([...STABILITY_LEVELS]);
      const invalid = termRegistry.terms
        .filter((term) => !isStabilityLevel(term.stability))
        .map((term) => `${term.id}: ${String(term.stability)}`);
      expect(invalid, 'every term in terms.json must declare a valid stability').toEqual([]);

      const unstableArasan = termRegistry.terms
        .filter((term) => term.provenance === 'arasan_v22_3' && term.stability !== 'stable')
        .map((term) => `${term.id}: ${String(term.stability)}`);
      expect(unstableArasan, 'every Arasan v22.3 HCE term must be tagged stable').toEqual([]);
    });

    it.each([
      ['telemetry.schema.json', positionSchema],
      ['preview.schema.json', previewSchema],
    ] as const)('declares explicit x-stability on every property in %s', (name, schema) => {
      const fields = collectSchemaPropertyStabilities(schema);
      expect(fields.length, `${name} should contain schema properties`).toBeGreaterThan(0);
      const invalid = fields
        .filter((entry) => !isStabilityLevel(entry.stability))
        .map((entry) => `${entry.path}: ${String(entry.stability)}`);
      expect(invalid, `${name} properties missing valid x-stability`).toEqual([]);
    });

    it('satisfies schema, accounting, oracle, and baseline invariants on startpos', () => {
      const startpos = analyzeCached(DEFAULT_STARTPOS_FEN);
      assertPositionEnvelope(startpos, 'startpos');
      assertAccountingInvariants(startpos, registryMap, 'startpos');
      verifyAgainstIndependentOracle(DEFAULT_STARTPOS_FEN, startpos, 'startpos');
      expect(startpos.sides.w.pawns.candidate_passed).toEqual([]);
      expect(pieceTermMap(startpos, 'e1').king_endgame_activity).toBeUndefined();
    });
  });

  describe('Lichess corpus invariants', () => {
    describe('provenance, legality, and Draft 2020-12 schema', () => {
      it.each(corpus.positions)('$id', (entry) => {
        expect(entry.url, `${entry.id} must record provenance URL`).toMatch(/^https:\/\//);
        expect(
          () => new Chess(entry.fen),
          `${entry.id} (${entry.url}) must be strictly legal in chess.js`,
        ).not.toThrow();

        assertPositionEnvelope(analyzeCached(entry.fen), entry.id);
        assertPositionEnvelope(analyzeCached(mirrorFen(entry.fen)), `${entry.id} mirror`);
      });
    });

    describe('lossless accounting invariants', () => {
      it.each(corpus.positions)('$id', (entry) => {
        assertAccountingInvariants(analyzeCached(entry.fen), registryMap, entry.id);
        assertAccountingInvariants(
          analyzeCached(mirrorFen(entry.fen)),
          registryMap,
          `${entry.id} mirror`,
        );
      });
    });

    describe('independent chess.js geometric oracle', () => {
      it.each(corpus.positions)('$id', (entry) => {
        verifyAgainstIndependentOracle(entry.fen, analyzeCached(entry.fen), entry.id);
        const mFen = mirrorFen(entry.fen);
        verifyAgainstIndependentOracle(mFen, analyzeCached(mFen), `${entry.id} mirror`);
      });
    });

    describe('color-mirror symmetry', () => {
      it.each(corpus.positions)('$id', (entry) => {
        assertMirrorSymmetry(
          analyzeCached(entry.fen),
          analyzeCached(mirrorFen(entry.fen)),
          entry.id,
        );
      });
    });
  });

  describe('Lichess feature slots (non-vacuous behavior)', () => {
    it('detects both absolute and relative pins (pins_abs_and_rel)', () => {
      const pinsBoth = slotRep('pins_abs_and_rel');
      expect(pinsBoth.pieces.some((p) => p.tactics.pin?.kind === 'abs')).toBe(true);
      expect(pinsBoth.pieces.some((p) => p.tactics.pin?.kind === 'rel')).toBe(true);
    });

    it('excludes pinned pawns from HCE pin_abs penalty (pinned_pawn)', () => {
      const pinnedPawnRep = slotRep('pinned_pawn');
      const pinnedPawns = pinnedPawnRep.pieces.filter(
        (p) => p.type === 'P' && p.tactics.pin?.kind === 'abs',
      );
      expect(pinnedPawns.length).toBeGreaterThanOrEqual(1);
      for (const pp of pinnedPawns) {
        expect(pieceTermMap(pinnedPawnRep, pp.sq).pin_abs).toBeUndefined();
      }
    });

    it('applies HCE pin_abs penalty to pinned minor/major pieces (pinned_piece_hce)', () => {
      const pinnedPieceRep = slotRep('pinned_piece_hce');
      const hcePinned = pinnedPieceRep.pieces.filter(
        (p) => ['N', 'B', 'R'].includes(p.type) && p.tactics.pin?.kind === 'abs',
      );
      expect(hcePinned.length).toBeGreaterThanOrEqual(1);
      expect(hcePinned.some((p) => (pieceTermMap(pinnedPieceRep, p.sq).pin_abs ?? 0) < 0)).toBe(
        true,
      );
    });

    it('flags hanging pieces and large tactical SEE adjustment (hanging_piece)', () => {
      const hanging = slotRep('hanging_piece');
      expect(
        hanging.pieces.some((p) => p.tactics.is_hanging && p.tactics.exposure_see_cp >= 300),
      ).toBe(true);
      expect(Math.abs(hanging.summary.tactical_see_adjustment_cp)).toBeGreaterThanOrEqual(300);
    });

    it('detects mate-in-1 threats and checkmate SAN (mate_in_1)', () => {
      const mateIn1 = slotRep('mate_in_1');
      expect(
        mateIn1.sides.w.king.enemy_mate_in_1.length + mateIn1.sides.b.king.enemy_mate_in_1.length,
      ).toBeGreaterThanOrEqual(1);
      expect(mateIn1.moves.some((m) => m.mate && m.san.endsWith('#'))).toBe(true);
    });

    it('scores multi-attacker king danger (king_attack)', () => {
      const kingAtk = slotRep('king_attack');
      expect(
        (['w', 'b'] as const).some(
          (c) =>
            kingAtk.sides[c].king.danger_attackers.length >= 3 &&
            kingAtk.sides[c].king.danger_cp < -30,
        ),
      ).toBe(true);
    });

    it('flags overloaded sole defenders and second-max threat (overloaded_multi_threat)', () => {
      const overloaded = slotRep('overloaded_multi_threat');
      expect(
        overloaded.pieces.some(
          (p) => p.tactics.overloaded && p.tactics.sole_defender_of.length >= 2,
        ),
      ).toBe(true);
      expect(overloaded.summary.second_max_threat_cp).toBeGreaterThan(0);
    });

    it('detects masked batteries targeting the king (masked_battery_king)', () => {
      const batteryKing = slotRep('masked_battery_king');
      expect(batteryKing.tactics.masked_batteries.some((b) => b.targets_king)).toBe(true);
    });

    it('detects tactical skewers (skewer)', () => {
      const skewerRep = slotRep('skewer');
      expect(skewerRep.tactics.skewers.length).toBeGreaterThanOrEqual(1);
    });

    it('tracks fixed pawns and same-color bad-bishop context (french_bad_bishop)', () => {
      const french = slotRep('french_bad_bishop');
      expect(
        french.sides.w.pawns.fixed.length + french.sides.b.pawns.fixed.length,
      ).toBeGreaterThanOrEqual(2);
      expect(
        french.pieces.some((p) => (p.bishop_context?.same_color_fixed_pawns.length ?? 0) >= 2),
      ).toBe(true);
    });

    it('detects unopposed fianchettoed long-diagonal bishop (fianchetto_unopposed_bishop)', () => {
      const fianchetto = slotRep('fianchetto_unopposed_bishop');
      expect(
        fianchetto.pieces.some(
          (p) => p.bishop_context?.unopposed && p.bishop_context.on_long_diagonal !== null,
        ),
      ).toBe(true);
    });

    it('detects candidate passed pawns (candidate_passed_pawn)', () => {
      const candPasser = slotRep('candidate_passed_pawn');
      expect(
        candPasser.sides.w.pawns.candidate_passed.length +
          candPasser.sides.b.pawns.candidate_passed.length,
      ).toBeGreaterThanOrEqual(1);
    });

    it('detects asymmetric connected rooks (connected_rooks_asymmetric)', () => {
      const connRooks = slotRep('connected_rooks_asymmetric');
      expect(connRooks.sides.w.development.rooks_connected).not.toBe(
        connRooks.sides.b.development.rooks_connected,
      );
    });

    it('produces zero tactical SEE adjustment in quiet middlegames (quiet_middlegame)', () => {
      const quiet = slotRep('quiet_middlegame');
      expect(quiet.summary.tactical_see_adjustment_cp).toBe(0);
    });

    it('emits exchange_imbalance side term (material_imbalance_exchange)', () => {
      const imbalance = slotRep('material_imbalance_exchange');
      expect(
        sideTermMap(imbalance, 'w').exchange_imbalance ??
          sideTermMap(imbalance, 'b').exchange_imbalance,
      ).toBeDefined();
    });

    it('scales opposite-colored bishops endgames by 0.5 (opposite_bishops_endgame)', () => {
      const oppBishops = slotRep('opposite_bishops_endgame');
      expect(oppBishops.summary.endgame_draw_scale).toBe(0.5);
      expect(oppBishops.summary.endgame_draw_reason).toBe('opposite_colored_bishops');
    });

    it('awards rook_behind_passer in rook endgames (rook_endgame_passer)', () => {
      const rookEg = slotRep('rook_endgame_passer');
      expect(
        rookEg.pieces.some((p) => p.value.terms.some((t) => t.id === 'rook_behind_passer')),
      ).toBe(true);
    });

    it('flags unstoppable passers outside the Rule of the Square (pawn_endgame_outside_square)', () => {
      const outsideSq = slotRep('pawn_endgame_outside_square');
      expect(
        outsideSq.endgame.passed_pawns.some(
          (pp) => !pp.rule_of_square.enemy_king_in_square && pp.key_squares.length > 0,
        ),
      ).toBe(true);
    });

    it('detects enemy king inside the Rule of the Square (pawn_endgame_inside_square)', () => {
      const insideSq = slotRep('pawn_endgame_inside_square');
      expect(
        insideSq.endgame.passed_pawns.some(
          (pp) => pp.rule_of_square.enemy_king_in_square && pp.key_squares.length > 0,
        ),
      ).toBe(true);
    });

    it('detects king opposition in pawn endgames (pawn_endgame_opposition)', () => {
      const oppEg = slotRep('pawn_endgame_opposition');
      expect(oppEg.endgame.opposition).not.toBe('none');
    });

    it('applies endgame draw scaling to pawnless drawn endgames (pawnless_draw_endgame)', () => {
      const pawnlessDraw = slotRep('pawnless_draw_endgame');
      expect(pawnlessDraw.summary.endgame_draw_scale).toBeLessThan(1);
      expect(pawnlessDraw.summary.endgame_draw_reason).not.toBeNull();
    });
  });

  describe('move preview diffs', () => {
    it('reports broken defenses and new attacks on real Lichess preview slot (broken_defense_preview)', () => {
      const brokenSlot = getCorpusSlot(corpus, 'broken_defense_preview');
      expect(brokenSlot.preview_uci).toBeTruthy();
      const realPreview = wasm.previewMove(brokenSlot.fen, brokenSlot.preview_uci!);
      assertMatchesPreviewSchema(realPreview, `preview ${brokenSlot.id}`);
      expect(isMovePreview(realPreview)).toBe(true);
      expect(realPreview.kind).toBe('preview');
      expect(realPreview.legal).toBe(true);
      expect(realPreview.broken_defenses.length).toBeGreaterThanOrEqual(1);
      expect(realPreview.new_attacks.length).toBeGreaterThanOrEqual(1);
    });

    it('reports exact broken defense on Scotch Game 4.Nxe5', () => {
      // Programmatic real-opening preview (Scotch Game 1.e4 e5 2.Nf3 Nc6 3.d4 Nf6 -> 4.Nxe5 drops d4 defense)
      const scotchFen = playSanLine(['e4', 'e5', 'Nf3', 'Nc6', 'd4', 'Nf6']);
      const scotchPreview = wasm.previewMove(scotchFen, 'f3e5');
      assertMatchesPreviewSchema(scotchPreview, 'scotch preview');
      expect(scotchPreview.legal).toBe(true);
      expect(scotchPreview.broken_defenses).toEqual([{ from: 'f3', to: 'd4' }]);
    });
  });

  describe('isolated Arasan HCE terms (programmatic positions)', () => {
    it('awards connected_passer only to the front protected passer (ADJACENT_PASSER)', () => {
      const adjPasser = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'h1', P: ['d5', 'e6'] }, b: { K: 'h8' } }),
        'adjacent_passer',
      );
      expect(pieceTermMap(adjPasser, 'e6').connected_passer).toBeGreaterThan(0);
      expect(pieceTermMap(adjPasser, 'd5').connected_passer).toBeUndefined();
    });

    it('activates storm-only king danger without direct kzone attackers', () => {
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
    });

    it('flags outpost square and scores outpost term without requiring pawn defense', () => {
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
    });

    it('suppresses king PST in pawnless endgames', () => {
      const pawnless = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e4', R: 'a1' }, b: { K: 'h8' } }),
        'pawnless_king_pst',
      );
      expect(pieceTermMap(pawnless, 'e4').pst).toBeUndefined();
    });

    it('penalizes backward_pawn', () => {
      const bw = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', P: ['b4', 'c2'] }, b: { K: 'e8', P: 'd5' } }),
        'backward_pawn',
      );
      expect(pieceTermMap(bw, 'c2').backward_pawn).toBeLessThan(0);
    });

    it('penalizes pawn_push_threat against enemy piece', () => {
      const ppt = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', P: 'e3' }, b: { K: 'e8', N: 'f5' } }),
        'pawn_push_threat',
      );
      expect(pieceTermMap(ppt, 'f5').pawn_push_threat).toBeLessThan(0);
    });

    it('penalizes endgame_king_threat against attacked enemy pawn', () => {
      const ekt = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'd4' }, b: { K: 'h8', P: 'e5' } }),
        'endgame_king_threat',
      );
      expect(pieceTermMap(ekt, 'e5').endgame_king_threat).toBeLessThan(0);
    });

    it('penalizes bishop_pawn_placement on same-color enemy pawns', () => {
      const bpp = analyzeBuilt(
        buildPosition({
          turn: 'w',
          w: { K: 'e1', B: 'c2' },
          b: { K: 'e8', P: ['b7', 'd7', 'f7'] },
        }),
        'bishop_pawn_placement',
      );
      expect(sideTermMap(bpp, 'b').bishop_pawn_placement).toBeLessThan(0);
    });

    it('scores exchange_imbalance and simplification_bonus', () => {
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
    });

    it('scores rook_vs_two_minors imbalance', () => {
      const rbn = analyzeBuilt(
        buildPosition({
          turn: 'w',
          w: { K: 'e1', R: 'a1', P: ['a2', 'b2', 'c2'] },
          b: { K: 'e8', N: 'c6', B: 'd6', P: ['a7', 'b7', 'c7'] },
        }),
        'rook_vs_two_minors',
      );
      expect(sideTermMap(rbn, 'w').rook_vs_two_minors).not.toBe(0);
    });

    it('scores queen_vs_rooks imbalance', () => {
      const qr = analyzeBuilt(
        buildPosition({
          turn: 'w',
          w: { K: 'e1', Q: 'd1', P: ['a2', 'b2', 'c2'] },
          b: { K: 'e8', R: ['a8', 'h8'], P: ['a7', 'b7', 'c7'] },
        }),
        'queen_vs_rooks',
      );
      expect(sideTermMap(qr, 'w').queen_vs_rooks).toBeGreaterThan(0);
    });

    it('scores queen_vs_three_minors imbalance', () => {
      const q3m = analyzeBuilt(
        buildPosition({
          turn: 'w',
          w: { K: 'e1', Q: 'd1', P: ['a2', 'b2', 'c2'] },
          b: { K: 'e8', N: 'b6', B: ['c6', 'd6'], P: ['a7', 'b7', 'c7'] },
        }),
        'queen_vs_three_minors',
      );
      expect(sideTermMap(q3m, 'w').queen_vs_three_minors).toBeLessThan(0);
    });

    it('scores minor_for_pawns imbalance', () => {
      const mp = analyzeBuilt(
        buildPosition({
          turn: 'w',
          w: { K: 'e1', N: 'c3', P: ['a2', 'b2'] },
          b: { K: 'e8', P: ['a7', 'b7', 'c7', 'd7'] },
        }),
        'minor_for_pawns',
      );
      expect(sideTermMap(mp, 'w').minor_for_pawns).toBeGreaterThan(0);
    });
  });

  describe('endgame draw-scale boundaries', () => {
    it('scales KN vs KP to 0 with no_mating_material_minor_only', () => {
      const knVsKp = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', N: 'e4' }, b: { K: 'e8', P: 'e7' } }),
        'kn_vs_kp',
      );
      expect(knVsKp.summary.endgame_draw_scale).toBe(0);
      expect(knVsKp.summary.endgame_draw_reason).toBe('no_mating_material_minor_only');
      expect(knVsKp.summary.total_1ply_cp).toBe(0);
    });

    it('keeps KN vs 4P unscaled (1.0) because the stronger side has mating material', () => {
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
    });

    it('scales wrong-colored bishop with rook pawn to 0', () => {
      const wbp = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'h1', B: 'c2', P: 'h2' }, b: { K: 'h8' } }),
        'wrong_bishop_rook_pawn',
      );
      expect(wbp.summary.endgame_draw_scale).toBe(0);
      expect(wbp.summary.endgame_draw_reason).toBe('wrong_bishop_rook_pawn');
    });

    it('scales pawnless KR+minor vs KR to 0.25', () => {
      const krn = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', R: 'a1', N: 'd3' }, b: { K: 'e8', R: 'h1' } }),
        'pawnless_kr_minor_vs_kr',
      );
      expect(krn.summary.endgame_draw_scale).toBe(0.25);
      expect(krn.summary.endgame_draw_reason).toBe('pawnless_kr_minor_vs_kr');
    });
  });

  describe('geometric and tactical boundary disambiguation', () => {
    it('excludes aligned doubled rooks from masked_batteries', () => {
      const doubledRooks = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', R: ['e2', 'e3'] }, b: { K: 'e8', R: 'e5' } }),
        'doubled_rooks_not_masked',
      );
      expect(doubledRooks.tactics.masked_batteries).toEqual([]);
    });

    it('excludes equal-tier B -> B -> N ray from skewers', () => {
      const minorNotSkewer = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', B: 'c3' }, b: { K: 'e8', B: 'e5', N: 'g7' } }),
        'minor_not_skewer',
      );
      expect(minorNotSkewer.tactics.skewers).toEqual([]);
    });

    it('detects forced equal-tier B -> R -> R skewer', () => {
      const forcedEqualSkewer = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', B: 'a1' }, b: { K: 'a8', R: ['d4', 'g7'] } }),
        'forced_equal_skewer',
      );
      expect(forcedEqualSkewer.tactics.skewers).toEqual([
        { side: 'w', attacker: 'a1', front: 'd4', behind: 'g7' },
      ]);
    });

    it('excludes toothless Q -> defended Q -> B ray from skewers', () => {
      const toothlessQueenRay = analyzeBuilt(
        buildPosition({
          turn: 'w',
          w: { K: 'a1', Q: 'h2' },
          b: { K: 'a8', Q: 'e2', B: 'b2', P: 'd3' },
        }),
        'toothless_queen_skewer',
      );
      expect(toothlessQueenRay.tactics.skewers).toEqual([]);
    });

    it('requires all trap-mask pawns for trapped_bishop (open Ba3 free vs Ba7 trapped)', () => {
      const freeBa3 = analyzeBuilt(playSanLine(['b3', 'e6', 'Bb2', 'Ba3']), 'free_ba3_not_trapped');
      expect(pieceTermMap(freeBa3, 'a3').trapped_bishop).toBeUndefined();
      const trappedBa7 = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', B: 'a7' }, b: { K: 'e8', P: ['b6', 'c7'] } }),
        'trapped_ba7',
      );
      expect(pieceTermMap(trappedBa7, 'a7').trapped_bishop).toBeLessThan(0);
    });

    it('excludes X-ray-shadowed squares behind an in-check king from flight_squares', () => {
      const xrayFlight = analyzeBuilt(
        buildPosition({
          turn: 'w',
          w: { K: 'e2', P: ['d2', 'd3', 'f2', 'f3'], N: ['d1', 'f1'] },
          b: { K: 'h8', R: 'e8' },
        }),
        'king_flight_xray',
      );
      expect(xrayFlight.sides.w.king.flight_squares).toEqual([]);
    });

    it('excludes illegal opponent king capture into a pinned defender from exposure_see_cp', () => {
      const pinnedKingCapture = analyzeBuilt(
        buildPosition({ turn: 'b', w: { K: 'a4', R: 'e4', N: 'e5' }, b: { K: 'f6', R: 'h4' } }),
        'exposure_see_king_into_pinned_defender',
      );
      expect(pinnedKingCapture.pieces.find((p) => p.sq === 'e5')?.tactics.exposure_see_cp).toBe(0);
    });

    it('rejects rammed (S-1)-rank pawns as helpers for candidate_passed', () => {
      const rammedNotCandidate = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', P: ['a2', 'b4'] }, b: { K: 'e8', P: 'b5' } }),
        'rammed_not_candidate_passer',
      );
      expect(rammedNotCandidate.sides.w.pawns.candidate_passed).toEqual([]);
    });

    it('excludes same-file friendly pawns without a diagonal capture from masked_batteries', () => {
      const immobilePawnBattery = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', R: 'a1', P: 'a2' }, b: { K: 'e8', R: 'a7' } }),
        'immobile_pawn_not_battery',
      );
      expect(immobilePawnBattery.tactics.masked_batteries).toEqual([]);
    });

    it('respects blocked 2nd-rank double-push in Rule of the Square', () => {
      const blockedDoublePush = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'a4', P: 'a2' }, b: { K: 'g8' } }),
        'rule_of_square_blocked_double_push',
      );
      expect(blockedDoublePush.endgame.passed_pawns[0].steps_to_queen).toBe(6);
      expect(blockedDoublePush.endgame.passed_pawns[0].rule_of_square.enemy_king_in_square).toBe(
        true,
      );
    });

    it('respects in-check tempo loss in Rule of the Square', () => {
      const inCheckTempo = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e4', P: 'a7' }, b: { K: 'c6', P: 'd5' } }),
        'rule_of_square_in_check_tempo',
      );
      expect(inCheckTempo.endgame.passed_pawns[0].rule_of_square.enemy_king_in_square).toBe(true);
    });

    it('detects diagonal opposition', () => {
      const diagOpp = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e4', P: 'a2' }, b: { K: 'g6' } }),
        'diagonal_opposition',
      );
      expect(diagOpp.endgame.opposition).toBe('diagonal_b');
    });

    it('does not count two same-colored bishops as bishop_pair', () => {
      const sameColorBishops = analyzeBuilt(
        buildPosition({
          turn: 'w',
          w: { K: 'e1', B: ['c1', 'a3'], P: 'h2' },
          b: { K: 'e8', P: 'h7' },
        }),
        'same_color_bishops_not_pair',
      );
      expect(sameColorBishops.sides.w.bishop_pair).toBe(false);
    });

    it('flips Rule of the Square and distant opposition with side to move', () => {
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
    });

    it('counts 2nd-rank double-push in Rule of the Square steps_to_queen', () => {
      const doublePush = analyzeBuilt(
        buildPosition({ turn: 'w', w: { K: 'e1', P: 'a2' }, b: { K: 'g2' } }),
        'rule_of_square_2nd_rank',
      );
      expect(doublePush.endgame.passed_pawns[0].steps_to_queen).toBe(5);
      expect(doublePush.endgame.passed_pawns[0].rule_of_square.enemy_king_in_square).toBe(false);
    });

    it('disables opposition and key squares in non-pawn endgames', () => {
      const withRook = analyzeBuilt(
        buildPosition({ turn: 'b', w: { K: 'e4', P: 'e3' }, b: { K: 'e6', R: 'a1' } }),
        'non_pawn_endgame',
      );
      expect(withRook.endgame.opposition).toBe('none');
      expect(withRook.endgame.passed_pawns[0].key_squares).toEqual([]);
    });
  });

  describe('flags, errors, and WASM loader', () => {
    it('omits moves when TELEMETRY_FLAG_INCLUDE_MOVES is unset', () => {
      const noMoves = wasm.analyzeFen(DEFAULT_STARTPOS_FEN, 0);
      assertMatchesPositionSchema(noMoves, 'flags=0');
      expect(noMoves.moves).toHaveLength(0);
    });

    it('includes raw mg_cp and eg_cp terms when TELEMETRY_FLAG_RAW_MGEG is set', () => {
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
    });

    it('returns structured invalid_fen error via analyzeRaw and throws via analyzeFen', () => {
      const badFen = wasm.analyzeRaw('invalid fen string');
      assertMatchesPositionSchema(badFen, 'invalid_fen');
      expect(isTelemetryError(badFen)).toBe(true);
      if (isTelemetryError(badFen)) {
        expect(badFen.error.code).toBe('invalid_fen');
      }
      expect(() => wasm.analyzeFen('invalid fen string')).toThrow(/invalid_fen/);
    });

    it('returns structured invalid_uci error via previewMoveRaw and throws via previewMove', () => {
      const badUci = wasm.previewMoveRaw(DEFAULT_STARTPOS_FEN, 'zzzz');
      assertMatchesPreviewSchema(badUci, 'invalid_uci');
      expect(isTelemetryError(badUci)).toBe(true);
      if (isTelemetryError(badUci)) {
        expect(badUci.error.code).toBe('invalid_uci');
      }
      expect(() => wasm.previewMove(DEFAULT_STARTPOS_FEN, 'zzzz')).toThrow(/invalid_uci/);
    });

    it('marks illegal previewMove as legal=false with fen_after=null', () => {
      const illegal = wasm.previewMove(DEFAULT_STARTPOS_FEN, 'e2e5');
      assertMatchesPreviewSchema(illegal, 'illegal_move');
      expect(illegal.legal).toBe(false);
      expect(illegal.fen_after).toBeNull();
    });

    it('loads WASM from raw bytes', async () => {
      const fromBytes = await loadTelemetryWasm(wasmBytes);
      expect(fromBytes.version()).toBe(TELEMETRY_SCHEMA_VERSION);
    });

    it('loads WASM via URL fetch', async () => {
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
    });

    it('rejects with HTTP status when URL fetch fails', async () => {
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
});
