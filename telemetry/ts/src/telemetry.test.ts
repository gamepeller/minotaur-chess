import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Ajv2020 from 'ajv/dist/2020';
import { Chess } from 'chess.js';
import { describe, expect, it, vi } from 'vitest';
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

function resolveFirstExisting(candidates: string[]): string | null {
  for (const rel of candidates) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) {
      return abs;
    }
  }
  return null;
}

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

function mirrorSq(sq: string): string {
  return `${sq[0]}${9 - Number(sq[1])}`;
}

function sortedMirrorSqs(sqs: readonly string[]): string[] {
  return sqs.map(mirrorSq).sort();
}

function mirrorSide(side: 'w' | 'b'): 'w' | 'b' {
  return side === 'w' ? 'b' : 'w';
}

function mirrorOpposition(opp: PositionTelemetry['endgame']['opposition']): string {
  switch (opp) {
    case 'direct_w':
      return 'direct_b';
    case 'direct_b':
      return 'direct_w';
    case 'distant_w':
      return 'distant_b';
    case 'distant_b':
      return 'distant_w';
    default:
      return 'none';
  }
}

function mirrorFen(fen: string): string {
  const [board, stm, castling, ep, halfmove, fullmove] = fen.split(' ');
  const mirroredBoard = board
    .split('/')
    .reverse()
    .map((rank) =>
      [...rank]
        .map((ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()))
        .join(''),
    )
    .join('/');
  const mirroredStm = stm === 'w' ? 'b' : 'w';
  const order = 'KQkq';
  const mirroredCastling =
    castling === '-'
      ? '-'
      : [...castling]
          .map((ch) => (ch === ch.toLowerCase() ? ch.toUpperCase() : ch.toLowerCase()))
          .sort((a, b) => order.indexOf(a) - order.indexOf(b))
          .join('');
  const mirroredEp = ep === '-' ? '-' : `${ep[0]}${9 - Number(ep[1])}`;
  return [mirroredBoard, mirroredStm, mirroredCastling, mirroredEp, halfmove, fullmove].join(' ');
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

const TEST_POSITIONS = [
  { id: 'startpos', fen: DEFAULT_STARTPOS_FEN },
  {
    id: 'pinned-piece',
    fen: '2r1k1nr/4pp1p/pqn3p1/8/Q2bP3/3P1P2/1B3P1P/2R1KB1R w Kk - 0 18',
  },
  {
    id: 'hanging-piece',
    fen: '3r3k/ppp3p1/6rp/2P5/1n1P1p2/1Q3P1q/P3R2P/4RN1K w - - 0 32',
  },
  {
    id: 'mate-in-1',
    fen: '8/5k2/Q1b1p1r1/2B2r2/1P3n2/6P1/P4P1P/4RRK1 b - - 2 32',
  },
  {
    id: 'king-attack',
    fen: '6rk/pp3prp/5p2/3B4/1P3P2/P3Q2q/6N1/R4NK1 b - - 0 26',
  },
  {
    id: 'pawn-endgame',
    fen: '8/8/4k1p1/7p/3KPp2/8/6PP/8 w - - 0 37',
  },
  {
    id: 'quiet-middlegame',
    fen: '1rq3k1/1Nnbrpb1/6pp/p1P1P3/8/6PP/PPQ2PB1/3R1RK1 w - - 0 1',
  },
  {
    id: 'material-imbalance',
    fen: '6rk/p1P2Qp1/1p3p1p/1P2q3/5NP1/P4PKP/8/8 w - - 3 43',
  },
  {
    id: 'overloaded-fork',
    fen: 'k6r/P2qb1p1/Pp2p2p/8/2p5/4Q1P1/2Pr1P1P/R3R1K1 w - - 0 30',
  },
  {
    id: 'opposite-bishops-endgame',
    fen: '8/8/5p2/p2BbK2/1p4P1/1P5k/P7/8 w - - 0 81',
  },
  {
    id: 'rook-endgame',
    fen: '8/8/5Pk1/6P1/1r6/1p4K1/5R2/8 b - - 8 73',
  },
  {
    id: 'pawnless-draw-endgame',
    fen: '8/6R1/2N4p/8/8/4k3/7r/4K3 b - - 0 45',
  },
] as const;

const PREVIEW_BROKEN_DEFENSE = {
  fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 4',
  uci: 'f3e5',
} as const;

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

describe('Minotaur telemetry contract & WASM core (v0.4.0)', () => {
  const termRegistry = loadContractJson<TermRegistryFile>('terms.json');
  const registryMap = new Map(termRegistry.terms.map((t) => [t.id, t]));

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

  it('validates compiled standalone minotaur_telemetry.wasm against Draft 2020-12 JSON Schemas, invariants, symmetry, flags, errors, and Arasan rules', async () => {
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
      return rep;
    };

    // Every curated test position is strictly legal, passes schema + invariants, and satisfies exact mirror symmetry
    const analyzed = new Map<string, PositionTelemetry>();
    for (const pos of TEST_POSITIONS) {
      expect(
        () => new Chess(pos.fen),
        `${pos.id} must be strictly legal in chess.js`,
      ).not.toThrow();
      const actual = analyzeChecked(pos.fen, pos.id);
      analyzed.set(pos.id, actual);

      const mirrored = analyzeChecked(mirrorFen(pos.fen), `${pos.id} mirror`);
      expect(
        actual.summary.material_cp + mirrored.summary.material_cp,
        `${pos.id} mirror mat`,
      ).toBe(0);
      expect(
        actual.summary.positional_total_cp + mirrored.summary.positional_total_cp,
        `${pos.id} mirror pos`,
      ).toBe(0);
      expect(
        actual.summary.king_safety_cp + mirrored.summary.king_safety_cp,
        `${pos.id} mirror ks`,
      ).toBe(0);
      expect(
        actual.summary.tactical_see_adjustment_cp + mirrored.summary.tactical_see_adjustment_cp,
        `${pos.id} mirror tac`,
      ).toBe(0);
      expect(
        actual.summary.total_1ply_cp + mirrored.summary.total_1ply_cp,
        `${pos.id} mirror total`,
      ).toBe(0);
      expect(actual.summary.endgame_draw_scale).toBe(mirrored.summary.endgame_draw_scale);
      expect(actual.summary.endgame_draw_reason).toBe(mirrored.summary.endgame_draw_reason);

      // v0.4.0 mirror symmetry checks (note: rank reflection swaps light <-> dark squares!)
      expect(actual.sides.w.development.rooks_connected, `${pos.id} mirror rooks_connected`).toBe(
        mirrored.sides.b.development.rooks_connected,
      );
      expect(actual.sides.b.development.rooks_connected, `${pos.id} mirror rooks_connected b`).toBe(
        mirrored.sides.w.development.rooks_connected,
      );
      expect(sortedMirrorSqs(actual.sides.w.pawns.fixed), `${pos.id} mirror fixed w`).toEqual(
        [...mirrored.sides.b.pawns.fixed].sort(),
      );
      expect(
        sortedMirrorSqs(actual.sides.w.pawns.candidate_passed),
        `${pos.id} mirror cand w`,
      ).toEqual([...mirrored.sides.b.pawns.candidate_passed].sort());
      expect(
        actual.sides.w.color_complex.light.control_net,
        `${pos.id} mirror cc light->dark ctrl`,
      ).toBe(mirrored.sides.b.color_complex.dark.control_net);
      expect(
        actual.sides.w.color_complex.dark.center_control_net,
        `${pos.id} mirror cc dark->light center`,
      ).toBe(mirrored.sides.b.color_complex.light.center_control_net);
      expect(
        sortedMirrorSqs(actual.sides.w.color_complex.light.holes),
        `${pos.id} mirror cc holes`,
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
        `${pos.id} mirror masked_batteries`,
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
        `${pos.id} mirror skewers`,
      ).toEqual(
        [...mirrored.tactics.skewers].sort((a, b) =>
          JSON.stringify(a).localeCompare(JSON.stringify(b)),
        ),
      );
      expect(mirrored.endgame.opposition, `${pos.id} mirror opposition`).toBe(
        mirrorOpposition(actual.endgame.opposition),
      );
      expect(mirrored.endgame.passed_pawns.length, `${pos.id} mirror passed count`).toBe(
        actual.endgame.passed_pawns.length,
      );
      for (const pp of actual.endgame.passed_pawns) {
        const mpp = mirrored.endgame.passed_pawns.find(
          (item) => item.side === mirrorSide(pp.side) && item.sq === mirrorSq(pp.sq),
        );
        expect(mpp, `${pos.id} mirrored passer ${pp.sq}`).toBeDefined();
        expect(mpp?.steps_to_queen).toBe(pp.steps_to_queen);
        expect(mpp?.blocked).toBe(pp.blocked);
        expect(mpp?.promo_controlled_by_enemy).toBe(pp.promo_controlled_by_enemy);
        expect(mpp?.rule_of_square.enemy_king_in_square).toBe(
          pp.rule_of_square.enemy_king_in_square,
        );
        expect([...(mpp?.key_squares ?? [])].sort()).toEqual(sortedMirrorSqs(pp.key_squares));
      }
    }

    // Preview-move broken-defense diff validates against schema and detects broken tether
    expect(() => new Chess(PREVIEW_BROKEN_DEFENSE.fen)).not.toThrow();
    const actualPreview = wasm.previewMove(PREVIEW_BROKEN_DEFENSE.fen, PREVIEW_BROKEN_DEFENSE.uci);
    assertMatchesPreviewSchema(actualPreview, 'live preview');
    expect(isMovePreview(actualPreview)).toBe(true);
    expect(actualPreview.kind).toBe('preview');
    expect(actualPreview.legal).toBe(true);
    expect(actualPreview.broken_defenses).toEqual([{ from: 'f3', to: 'd4' }]);

    // Semantic spot checks across real-game positions
    const startpos = analyzed.get('startpos')!;
    const pinned = analyzed.get('pinned-piece')!;
    const c6 = pinned.pieces.find((p) => p.sq === 'c6');
    const d4 = pinned.pieces.find((p) => p.sq === 'd4');
    expect(c6?.tactics.pin).toEqual({ kind: 'abs', pinner: 'a4', target: 'e8' });
    expect(pieceTermMap(pinned, 'c6').pin_abs).toBeLessThan(0);
    expect(d4?.tactics.pin).toEqual({ kind: 'rel', pinner: 'b2', target: 'h8' });

    const hanging = analyzed.get('hanging-piece')!;
    const b4Knight = hanging.pieces.find((p) => p.sq === 'b4');
    expect(b4Knight?.tactics.is_hanging).toBe(true);
    expect(b4Knight?.tactics.exposure_see_cp).toBeGreaterThan(300);
    expect(hanging.summary.tactical_see_adjustment_cp).toBeGreaterThan(300);

    const mateIn1 = analyzed.get('mate-in-1')!;
    expect(mateIn1.sides.w.king.enemy_mate_in_1).toContain('f4h3');
    const nh3 = mateIn1.moves.find((m) => m.uci === 'f4h3');
    expect(nh3?.mate).toBe(true);
    expect(nh3?.san).toBe('Nh3#');

    const kingAtk = analyzed.get('king-attack')!;
    expect(kingAtk.sides.w.king.danger_attackers.length).toBeGreaterThanOrEqual(3);
    expect(kingAtk.sides.w.king.danger_multiplier).toBeGreaterThan(1.5);
    expect(kingAtk.sides.w.king.danger_cp).toBeLessThan(-30);

    const quiet = analyzed.get('quiet-middlegame')!;
    expect(quiet.summary.tactical_see_adjustment_cp).toBe(0);

    const imbalance = analyzed.get('material-imbalance')!;
    expect(
      sideTermMap(imbalance, 'w').exchange_imbalance ??
        sideTermMap(imbalance, 'b').exchange_imbalance,
    ).toBeDefined();

    const overloaded = analyzed.get('overloaded-fork')!;
    const d7Queen = overloaded.pieces.find((p) => p.sq === 'd7');
    expect(d7Queen?.tactics.overloaded).toBe(true);
    expect(d7Queen?.tactics.sole_defender_of.length).toBeGreaterThanOrEqual(2);
    expect(overloaded.summary.second_max_threat_cp).toBeGreaterThan(0);

    const oppBishops = analyzed.get('opposite-bishops-endgame')!;
    expect(oppBishops.summary.endgame_draw_scale).toBe(0.5);
    expect(oppBishops.summary.endgame_draw_reason).toBe('opposite_colored_bishops');

    const rookEg = analyzed.get('rook-endgame')!;
    expect(
      rookEg.pieces.some((p) => p.value.terms.some((t) => t.id === 'rook_behind_passer')),
    ).toBe(true);

    const pawnlessDraw = analyzed.get('pawnless-draw-endgame')!;
    expect(pawnlessDraw.summary.endgame_draw_scale).toBe(0.25);
    expect(pawnlessDraw.summary.endgame_draw_reason).toBe('pawnless_kr_minor_vs_kr');

    // Arasan v22.3.0 rule & term regressions
    // 1. ADJACENT_PASSER awards bonus to front protected passer (e6), not rear (d5)
    const adjPasser = analyzeChecked('7k/8/4P3/3P4/8/8/8/7K w - - 0 1', 'adjacent_passer');
    expect(pieceTermMap(adjPasser, 'e6').connected_passer).toBeGreaterThan(0);
    expect(pieceTermMap(adjPasser, 'd5').connected_passer).toBeUndefined();

    // 2. PinAbs applies to Knight/Bishop/Rook per Arasan pinOnDiag/pinOnRankOrFile, never pawns
    const pinTypes = analyzeChecked('4r1k1/8/8/8/1b6/2P5/4N3/4K3 w - - 0 1', 'pin_types');
    expect(pinTypes.pieces.find((p) => p.sq === 'c3')?.tactics.pin?.kind).toBe('abs');
    expect(pieceTermMap(pinTypes, 'c3').pin_abs).toBeUndefined();
    expect(pieceTermMap(pinTypes, 'e2').pin_abs).toBeLessThan(0);

    // 3. Storm-only king danger activates without direct piece attackers in kzone
    const storm = analyzeChecked(
      'r1bq1rk1/pppp1p2/2n2n2/6pp/2B1P3/5N2/PPPP1P2/RNBQ1RK1 w - - 0 1',
      'pawn_storm_king_danger',
    );
    expect(storm.sides.w.king.danger_attackers).toEqual([]);
    expect(storm.sides.w.king.danger_cp).toBeLessThan(0);

    // 4. Outpost square flag matches Arasan outpost() without requiring pawn defense
    const outpost = analyzeChecked('4k3/p4p2/8/3N4/8/8/P4P2/4K3 w - - 0 1', 'outpost_unprotected');
    const d5Sq = outpost.squares.find((s) => s.sq === 'd5');
    expect(d5Sq?.flags.outpost_for_w).toBe(true);
    expect(d5Sq?.flags.pawn_attacked_by_w).toBe(false);
    expect(pieceTermMap(outpost, 'd5').outpost).toBeGreaterThan(0);

    // 5. KingEndgameActivity gated on opp_mat <= 23; KingPawnProximity & KingPasserProximity active
    expect(pieceTermMap(startpos, 'e1').king_endgame_activity).toBeUndefined();
    const pawnEg = analyzed.get('pawn-endgame')!;
    expect(pieceTermMap(pawnEg, 'd4').king_endgame_activity).toBeDefined();
    expect(pieceTermMap(pawnEg, 'e6').king_passer_proximity).toBeGreaterThan(0);

    // 6. Pawnless king PST suppressed; backward pawn 2-step scan; threats; bishop pawn placement
    const pawnless = analyzeChecked('7k/8/8/8/4K3/8/8/R7 w - - 0 1', 'pawnless_king_pst');
    expect(pieceTermMap(pawnless, 'e4').pst).toBeUndefined();

    const bw = analyzeChecked('4k3/8/8/3p4/1P6/8/2P5/4K3 w - - 0 1', 'backward_pawn');
    expect(pieceTermMap(bw, 'c2').backward_pawn).toBeLessThan(0);

    const ppt = analyzeChecked('4k3/8/8/5n2/8/4P3/8/4K3 w - - 0 1', 'pawn_push_threat');
    expect(pieceTermMap(ppt, 'f5').pawn_push_threat).toBeLessThan(0);

    const ekt = analyzeChecked('7k/8/8/4p3/3K4/8/8/8 w - - 0 1', 'endgame_king_threat');
    expect(pieceTermMap(ekt, 'e5').endgame_king_threat).toBeLessThan(0);

    const bpp = analyzeChecked('4k3/1p1p1p2/8/8/8/8/2B5/4K3 w - - 0 1', 'bishop_pawn_placement');
    expect(sideTermMap(bpp, 'b').bishop_pawn_placement).toBeLessThan(0);

    // 7. Material imbalances & simplification_bonus
    const exch = analyzeChecked('4k3/ppp5/2n5/8/8/8/PPP5/R3K3 w - - 0 1', 'exchange_imbalance');
    expect(sideTermMap(exch, 'w').exchange_imbalance).toBeGreaterThan(0);
    expect(sideTermMap(exch, 'w').simplification_bonus).toBeGreaterThan(0);

    const rbn = analyzeChecked('4k3/ppp5/2nb4/8/8/8/PPP5/R3K3 w - - 0 1', 'rook_vs_two_minors');
    expect(sideTermMap(rbn, 'w').rook_vs_two_minors).not.toBe(0);

    const qr = analyzeChecked('r3k2r/ppp5/8/8/8/8/PPP5/3QK3 w - - 0 1', 'queen_vs_rooks');
    expect(sideTermMap(qr, 'w').queen_vs_rooks).toBeGreaterThan(0);

    const q3m = analyzeChecked('4k3/ppp5/1nbb4/8/8/8/PPP5/3QK3 w - - 0 1', 'queen_vs_three_minors');
    expect(sideTermMap(q3m, 'w').queen_vs_three_minors).toBeLessThan(0);

    const mp = analyzeChecked('4k3/pppp4/8/8/8/2N5/PP6/4K3 w - - 0 1', 'minor_for_pawns');
    expect(sideTermMap(mp, 'w').minor_for_pawns).toBeGreaterThan(0);

    // 8. Stronger-side-aware endgame_draw_scale & endgame_draw_reason
    const knVsKp = analyzeChecked('4k3/4p3/8/8/4N3/8/8/4K3 w - - 0 1', 'kn_vs_kp');
    expect(knVsKp.summary.endgame_draw_scale).toBe(0);
    expect(knVsKp.summary.endgame_draw_reason).toBe('no_mating_material_minor_only');
    expect(knVsKp.summary.total_1ply_cp).toBe(0);

    const knVs4p = analyzeChecked('4k3/pppp4/8/8/4N3/8/8/4K3 w - - 0 1', 'kn_vs_4p');
    expect(knVs4p.summary.endgame_draw_scale).toBe(1);
    expect(knVs4p.summary.endgame_draw_reason).toBeNull();
    expect(knVs4p.summary.total_1ply_cp).toBeLessThan(0);

    const wbp = analyzeChecked('7k/8/8/8/8/8/2B4P/7K w - - 0 1', 'wrong_bishop_rook_pawn');
    expect(wbp.summary.endgame_draw_scale).toBe(0);
    expect(wbp.summary.endgame_draw_reason).toBe('wrong_bishop_rook_pawn');

    const krn = analyzeChecked('4k3/8/8/8/8/3N4/8/R3K2r w - - 0 1', 'pawnless_kr_minor_vs_kr');
    expect(krn.summary.endgame_draw_scale).toBe(0.25);
    expect(krn.summary.endgame_draw_reason).toBe('pawnless_kr_minor_vs_kr');

    const ocb = analyzeChecked(
      '4k3/4p3/3b4/8/8/8/2B1PP2/4K3 w - - 0 1',
      'opposite_colored_bishops',
    );
    expect(ocb.summary.endgame_draw_scale).toBe(0.5);
    expect(ocb.summary.endgame_draw_reason).toBe('opposite_colored_bishops');

    // 9. v0.4.0 objective 0/1-ply geometry & Category A ray tactics
    // 9a. Connected rooks (rank, file, obstructed)
    const connRank = analyzeChecked('r3k2r/8/8/8/8/8/8/R4RK1 w - - 0 1', 'rooks_connected_rank');
    expect(connRank.sides.w.development.rooks_connected).toBe(true);
    expect(connRank.sides.b.development.rooks_connected).toBe(false);
    const connFile = analyzeChecked('4k3/8/8/8/R7/8/8/R3K3 w - - 0 1', 'rooks_connected_file');
    expect(connFile.sides.w.development.rooks_connected).toBe(true);

    // 9b. French structure: fixed pawns, bad light-squared bishop context, color complex totals
    const french = analyzeChecked(
      'r1b2rk1/pp3ppp/2n1p3/q2pP3/3P4/P1PB1N2/5PPP/R2Q1RK1 w - - 0 14',
      'french_color_complex',
    );
    expect(french.sides.w.pawns.fixed).toEqual(['d4', 'e5']);
    expect(french.sides.b.pawns.fixed).toEqual(['d5', 'e6']);
    expect(french.sides.w.color_complex.light.control_net).toBe(
      -french.sides.b.color_complex.light.control_net,
    );
    expect(french.sides.w.color_complex.dark.control_net).toBe(
      -french.sides.b.color_complex.dark.control_net,
    );
    const c8Bishop = french.pieces.find((p) => p.sq === 'c8');
    expect(c8Bishop?.bishop_context).not.toBeNull();
    expect(c8Bishop?.bishop_context?.complex).toBe('light');
    expect(c8Bishop?.bishop_context?.unopposed).toBe(false); // White has Bd3 (light)
    expect(c8Bishop?.bishop_context?.same_color_fixed_pawns).toEqual(['d5', 'e6']);
    expect(c8Bishop?.bishop_context?.enemy_same_color_pawns).toEqual(['g2']);

    // Long diagonal + unopposed bishop check
    const fianchetto = analyzeChecked(
      '6k1/5ppp/8/8/8/8/1B3PPP/6K1 w - - 0 1',
      'fianchetto_unopposed',
    );
    const b2Bishop = fianchetto.pieces.find((p) => p.sq === 'b2');
    expect(b2Bishop?.bishop_context?.complex).toBe('dark');
    expect(b2Bishop?.bishop_context?.unopposed).toBe(true);
    expect(b2Bishop?.bishop_context?.on_long_diagonal).toBe('a1-h8');
    const nonBishop = fianchetto.pieces.find((p) => p.sq === 'g1');
    expect(nonBishop?.bishop_context).toBeNull();

    // 9c. Candidate passed pawns (2-vs-1 wing majority vs symmetric 2-vs-2)
    const wingMaj = analyzeChecked('4k3/1p6/8/8/8/8/PP6/4K3 w - - 0 1', 'candidate_passer');
    expect(wingMaj.sides.w.pawns.candidate_passed).toEqual(['a2']);
    expect(wingMaj.sides.b.pawns.candidate_passed).toEqual([]);
    expect(startpos.sides.w.pawns.candidate_passed).toEqual([]);

    // 9d. Masked slider batteries (knight blocking bishop aimed at enemy king; doubled rooks ignored)
    const battery = analyzeChecked('8/6k1/8/8/3N4/8/1B6/4K3 w - - 0 1', 'masked_battery');
    expect(battery.tactics.masked_batteries).toEqual([
      { side: 'w', slider: 'b2', blocker: 'd4', target: 'g7', targets_king: true },
    ]);
    const doubledRooks = analyzeChecked(
      '4k3/8/8/4r3/8/4R3/4R3/4K3 w - - 0 1',
      'doubled_rooks_not_masked',
    );
    expect(doubledRooks.tactics.masked_batteries).toEqual([]);

    // 9e. Skewers (K->R and Q->N skewers; B->N equal-tier not flagged as skewer)
    const kSkewer = analyzeChecked('r7/8/8/k7/8/8/8/R3K3 b - - 0 1', 'king_rook_skewer');
    expect(kSkewer.tactics.skewers).toEqual([
      { side: 'w', attacker: 'a1', front: 'a5', behind: 'a8' },
    ]);
    const qSkewer = analyzeChecked('4k3/6n1/8/4q3/8/2B5/8/4K3 w - - 0 1', 'queen_knight_skewer');
    expect(qSkewer.tactics.skewers).toEqual([
      { side: 'w', attacker: 'c3', front: 'e5', behind: 'g7' },
    ]);
    const minorNotSkewer = analyzeChecked(
      '4k3/6n1/8/4b3/8/2R5/8/4K3 w - - 0 1',
      'minor_not_skewer',
    );
    expect(minorNotSkewer.tactics.skewers).toEqual([]);

    // 9f. Endgame geometry: Rule of the Square (tempo & double-push), key squares, opposition
    const sqOut = analyzeChecked('8/8/8/P3k3/8/8/8/4K3 w - - 0 1', 'rule_of_square_out');
    expect(sqOut.endgame.passed_pawns).toHaveLength(1);
    expect(sqOut.endgame.passed_pawns[0]).toMatchObject({
      side: 'w',
      sq: 'a5',
      promo_sq: 'a8',
      steps_to_queen: 3,
      blocked: false,
      promo_controlled_by_enemy: false,
      rule_of_square: { from: 'a5', to: 'd8', enemy_king_in_square: false },
      key_squares: ['b7', 'b8'],
    });
    const sqIn = analyzeChecked('8/8/8/P3k3/8/8/8/4K3 b - - 0 1', 'rule_of_square_in');
    expect(sqIn.endgame.passed_pawns[0].rule_of_square).toEqual({
      from: 'a4',
      to: 'e8',
      enemy_king_in_square: true,
    });
    const doublePush = analyzeChecked('8/8/8/8/8/8/P5k1/4K3 w - - 0 1', 'rule_of_square_2nd_rank');
    expect(doublePush.endgame.passed_pawns[0].steps_to_queen).toBe(5);
    expect(doublePush.endgame.passed_pawns[0].rule_of_square.enemy_king_in_square).toBe(false);

    const directOpp = analyzeChecked('8/8/4k3/8/4K3/4P3/8/8 b - - 0 1', 'direct_opposition');
    expect(directOpp.endgame.opposition).toBe('direct_w');
    expect(directOpp.endgame.passed_pawns[0].key_squares).toEqual(['d5', 'e5', 'f5']);

    const distantOpp = analyzeChecked('8/4k3/8/8/8/8/4P3/4K3 w - - 0 1', 'distant_opposition');
    expect(distantOpp.endgame.opposition).toBe('distant_b');

    // Non-pawn endgame disables opposition & key squares
    const withRook = analyzeChecked('8/8/4k3/8/4K3/4P3/8/r7 b - - 0 1', 'non_pawn_endgame');
    expect(withRook.endgame.opposition).toBe('none');
    expect(withRook.endgame.passed_pawns[0].key_squares).toEqual([]);

    // Flags: bit0=0 omits moves; bit1=1 adds raw mg_cp/eg_cp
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

    // Error objects instead of NULL, plus throwing helper variants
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
