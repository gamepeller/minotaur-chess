import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_STARTPOS_FEN,
  ENDGAME_DRAW_REASONS,
  instantiateTelemetryWasm,
  type PositionTelemetry,
  TELEMETRY_SCHEMA_VERSION,
  type TelemetryTermDescriptor,
} from '@minotaur-chess/telemetry';
import { describe, expect, it } from 'vitest';
import {
  ARIADNE_VERSION,
  type ChessFact,
  type CombatTallyEntry,
  computeFactSalience,
  ENDGAME_DRAW_REASON_LABELS,
  extractAtomicFacts,
  extractFacts,
  extractRollupFacts,
  FACT_CATALOG,
  FACT_DOMAINS,
  FACT_ROLES,
  FACT_SALIENCES,
  formatEndgameDrawReason,
  formatFactLabel,
  getActiveKingDangerZones,
  getFactMeta,
  getPassedPawnRunways,
  getSquareCombatTally,
  indexFacts,
  projectByDomain,
  projectByHorizon,
  projectByRole,
  projectBySalience,
  SUPPORTED_TELEMETRY_SCHEMA_VERSION,
  whiteRelativeCp,
} from './index.js';

const SRC_DIR = dirname(fileURLToPath(import.meta.url));

interface LichessCorpusEntry {
  id: string;
  source: string;
  fen: string;
  url: string;
  slots: string[];
}

interface LichessCorpus {
  license: string;
  count: number;
  slots: Record<string, string>;
  positions: LichessCorpusEntry[];
}

function resolveFirstExisting(candidates: string[]): string | null {
  for (const rel of candidates) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) {
      return abs;
    }
  }
  return null;
}

function loadTermsRegistry(): { schema_version: string; terms: TelemetryTermDescriptor[] } {
  const found = resolveFirstExisting([
    '../telemetry/contracts/terms.json',
    'telemetry/contracts/terms.json',
    'contracts/terms.json',
  ]);
  if (!found) {
    throw new Error(`Could not find terms.json from ${process.cwd()}`);
  }
  return JSON.parse(readFileSync(found, 'utf-8')) as {
    schema_version: string;
    terms: TelemetryTermDescriptor[];
  };
}

function loadLichessCorpus(): LichessCorpus {
  const found = resolveFirstExisting([
    '../telemetry/fixtures/lichess_corpus.json',
    'telemetry/fixtures/lichess_corpus.json',
    'fixtures/lichess_corpus.json',
  ]);
  if (!found) {
    throw new Error(`Could not find lichess_corpus.json from ${process.cwd()}`);
  }
  return JSON.parse(readFileSync(found, 'utf-8')) as LichessCorpus;
}

function getCorpusSlot(corpus: LichessCorpus, slot: string): LichessCorpusEntry {
  const id = corpus.slots[slot];
  const entry = corpus.positions.find((p) => p.id === id);
  if (!entry) {
    throw new Error(`Missing slot "${slot}" in lichess_corpus.json`);
  }
  return entry;
}

function resolveWasmPath(): string {
  const found = resolveFirstExisting([
    '../telemetry/ts/dist/minotaur_telemetry.wasm',
    '../web/public/wasm/minotaur_telemetry.wasm',
    '../telemetry/engine/build-wasm/minotaur_telemetry.wasm',
    'telemetry/ts/dist/minotaur_telemetry.wasm',
    'web/public/wasm/minotaur_telemetry.wasm',
    'public/wasm/minotaur_telemetry.wasm',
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
  const mirroredEp = ep === '-' ? '-' : mirrorSq(ep);
  return [mirroredBoard, mirroredStm, mirroredCastling, mirroredEp, halfmove, fullmove].join(' ');
}

/** Matches C++ `std::lround` (halfway values round away from zero). */
function cLround(value: number): number {
  if (value === 0) return 0;
  return Math.sign(value) * Math.round(Math.abs(value));
}

function normalizeTallyEntries(entries: readonly CombatTallyEntry[]): string[] {
  return entries
    .map((entry) => `${entry.xray ? 'X' : 'D'}:${entry.color}:${entry.type}:${entry.sq}`)
    .sort();
}

function mirrorTallyEntries(entries: readonly CombatTallyEntry[]): string[] {
  return entries
    .map(
      (entry) =>
        `${entry.xray ? 'X' : 'D'}:${entry.color === 'w' ? 'b' : 'w'}:${entry.type}:${mirrorSq(entry.sq)}`,
    )
    .sort();
}

const PIECE_ORDER: Record<CombatTallyEntry['type'], number> = {
  P: 0,
  N: 1,
  B: 2,
  R: 3,
  Q: 4,
  K: 5,
};

describe('@minotaur-chess/ariadne', () => {
  const corpus = loadLichessCorpus();

  it('tracks the telemetry schema version and maintains 1:1 contract parity with terms.json', () => {
    expect(ARIADNE_VERSION).toBe('0.1.0');
    expect(SUPPORTED_TELEMETRY_SCHEMA_VERSION).toBe(TELEMETRY_SCHEMA_VERSION);

    const catalogEntries = Object.values(FACT_CATALOG);
    expect(catalogEntries).toHaveLength(55);

    const hceEntries = catalogEntries.filter((entry) => entry.source === 'hce');
    const rollupEntries = catalogEntries.filter((entry) => entry.source === 'rollup');
    const nonEvalEntries = catalogEntries.filter(
      (entry) =>
        entry.source === 'king' || entry.source === 'tactics' || entry.source === 'terrain',
    );
    expect(hceEntries).toHaveLength(39);
    expect(rollupEntries).toHaveLength(3);
    expect(nonEvalEntries).toHaveLength(13);

    const registry = loadTermsRegistry();
    expect(registry.schema_version).toBe(SUPPORTED_TELEMETRY_SCHEMA_VERSION);
    expect(registry.terms).toHaveLength(39);

    const registryIds = new Set(registry.terms.map((t) => t.id));
    for (const hce of hceEntries) {
      expect(registryIds.has(hce.id), `extra HCE catalog entry: ${hce.id}`).toBe(true);
    }

    for (const term of registry.terms) {
      const meta = FACT_CATALOG[term.id as keyof typeof FACT_CATALOG];
      expect(meta, `missing catalog entry for ${term.id}`).toBeDefined();
      expect(meta.id).toBe(term.id);
      expect(meta.source).toBe('hce');
      expect(meta.scope).toBe(term.scope);
      expect(meta.labelTemplate).toBe(term.label_template);
      expect(FACT_DOMAINS).toContain(meta.domain);
      expect(FACT_ROLES).toContain(meta.role);
    }

    for (const reason of ENDGAME_DRAW_REASONS) {
      expect(ENDGAME_DRAW_REASON_LABELS[reason]).toBeTruthy();
      expect(formatEndgameDrawReason(reason)).toBe(ENDGAME_DRAW_REASON_LABELS[reason]);
    }
    expect(formatEndgameDrawReason(null)).toBeNull();

    expect(formatFactLabel('pin_abs', ['b5', 'e2'])).toBe('Pinned to e2 by b5');
    expect(formatFactLabel('hanging', ['f6', 'd5'])).toBe('Hanging piece (attacked by f6, d5)');
    expect(formatFactLabel('unknown_future_term')).toBe('unknown future term');
  });

  it('satisfies exact lossless accounting invariants, composition, and deduplication across startpos and the entire real Lichess corpus', async () => {
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));

    const verifyPosition = (rep: PositionTelemetry, label: string) => {
      const atomic = extractAtomicFacts(rep);
      const rollups = extractRollupFacts(rep);
      const facts = extractFacts(rep);

      // Composable extraction invariant
      expect(facts, `${label} extractFacts composes atomic + rollups`).toEqual([
        ...atomic,
        ...rollups,
      ]);
      expect(
        atomic.some((f) => f.source === 'rollup'),
        `${label} atomic contains zero rollups`,
      ).toBe(false);
      expect(
        rollups.every((f) => f.source === 'rollup' && f.inEval),
        `${label} rollups are all source=rollup inEval=true`,
      ).toBe(true);

      // Deterministic unique keys
      const keys = new Set(facts.map((f) => f.key));
      expect(keys.size, `${label} unique fact keys`).toBe(facts.length);

      // Zero duplicate pin_abs on any piece
      const pinAbsPerPiece = new Map<string, number>();
      for (const fact of facts) {
        if (fact.id === 'pin_abs' && fact.subject.kind === 'piece') {
          pinAbsPerPiece.set(fact.subject.sq, (pinAbsPerPiece.get(fact.subject.sq) ?? 0) + 1);
        }
      }
      for (const [sq, count] of pinAbsPerPiece) {
        expect(count, `${label} single pin_abs on ${sq}`).toBe(1);
      }

      // Exact lossless domain accounting
      const atomicDomain = projectByDomain(atomic);
      expect(atomicDomain.positionalTotalCp, `${label} atomic positionalTotalCp`).toBe(
        rep.summary.positional_total_cp,
      );
      expect(atomicDomain.rawTotalCp, `${label} atomic rawTotalCp`).toBe(
        rep.summary.positional_total_cp,
      );

      const expectedRawTotalCp =
        rep.summary.material_cp +
        rep.summary.positional_total_cp +
        rep.summary.king_safety_cp +
        rep.summary.tactical_see_adjustment_cp;

      const domain = projectByDomain(facts);
      expect(domain.positionalTotalCp, `${label} full positionalTotalCp`).toBe(
        rep.summary.positional_total_cp,
      );
      expect(domain.rawTotalCp, `${label} full rawTotalCp`).toBe(expectedRawTotalCp);

      const domainSum = FACT_DOMAINS.reduce((acc, d) => acc + domain.byDomain[d], 0);
      const hceDomainSum = FACT_DOMAINS.reduce((acc, d) => acc + domain.hceByDomain[d], 0);
      expect(domainSum, `${label} sum(byDomain)`).toBe(expectedRawTotalCp);
      expect(hceDomainSum, `${label} sum(hceByDomain)`).toBe(rep.summary.positional_total_cp);

      if (rep.status !== 'checkmate') {
        expect(
          cLround(domain.rawTotalCp * rep.summary.endgame_draw_scale),
          `${label} scaled total_1ply_cp`,
        ).toBe(rep.summary.total_1ply_cp);
      }

      // Exact horizon partition
      const horizon = projectByHorizon(facts);
      expect(
        horizon.static.facts.length + horizon.dynamic.facts.length,
        `${label} horizon count`,
      ).toBe(facts.length);
      expect(horizon.static.evalCp + horizon.dynamic.evalCp, `${label} horizon evalCp sum`).toBe(
        expectedRawTotalCp,
      );
      for (const slice of [horizon.static, horizon.dynamic]) {
        const sliceDomainSum = FACT_DOMAINS.reduce((acc, d) => acc + slice.byDomain[d], 0);
        expect(sliceDomainSum, `${label} horizon slice domain sum`).toBe(slice.evalCp);
      }

      // Non-eval facts never pollute eval sums
      const evalOnlyFacts = facts.filter((f) => f.inEval);
      expect(projectByDomain(evalOnlyFacts), `${label} non-eval zero eval impact`).toEqual(domain);

      // Role, salience, and entity index partitions preserve every fact
      const roles = projectByRole(facts);
      const roleTotal = FACT_ROLES.reduce((acc, role) => acc + roles.byRole[role].length, 0);
      expect(roleTotal, `${label} role partition count`).toBe(facts.length);
      for (const threat of roles.incomingThreats) {
        expect(threat.polarity).toBe('liability');
        expect(['alarm', 'threat']).toContain(getFactMeta(threat.id).role);
      }
      for (const threat of roles.outgoingThreats) {
        expect(threat.polarity).toBe('asset');
        expect(getFactMeta(threat.id).role).toBe('threat');
      }

      const salience = projectBySalience(facts);
      const salienceTotal = FACT_SALIENCES.reduce((acc, tier) => acc + salience[tier].length, 0);
      expect(salienceTotal, `${label} salience partition count`).toBe(facts.length);

      const indexed = indexFacts(facts);
      const pieceCount = Object.values(indexed.byPiece).reduce((acc, list) => acc + list.length, 0);
      const squareCount = Object.values(indexed.bySquare).reduce(
        (acc, list) => acc + list.length,
        0,
      );
      expect(
        pieceCount +
          squareCount +
          indexed.bySide.w.length +
          indexed.bySide.b.length +
          indexed.position.length,
        `${label} indexFacts total`,
      ).toBe(facts.length);
    };

    verifyPosition(wasm.analyzeFen(DEFAULT_STARTPOS_FEN), 'startpos');
    for (const pos of corpus.positions) {
      verifyPosition(wasm.analyzeFen(pos.fen), pos.id);
    }

    // Programmatically reach Fool's Mate from startpos (no raw checkmate FEN literal)
    let mateFen: string = DEFAULT_STARTPOS_FEN;
    for (const uci of ['f2f3', 'e7e5', 'g2g4', 'd8h4']) {
      const step = wasm.previewMove(mateFen, uci);
      expect(step.legal).toBe(true);
      mateFen = step.fen_after!;
    }
    const foolsMate = wasm.analyzeFen(mateFen);
    expect(foolsMate.status).toBe('checkmate');
    verifyPosition(foolsMate, 'fools-mate');
  });

  it('extracts expected tactical, king-safety, pin_abs fallback, and geometry facts on real Lichess positions', async () => {
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));

    // 1. Pinned pawn fallback on a real Lichess position (Arasan HCE omits pinned pawns -> tactics fallback pin_abs)
    const pinnedPawnRep = wasm.analyzeFen(getCorpusSlot(corpus, 'pinned_pawn').fen);
    const pinnedPawn = pinnedPawnRep.pieces.find(
      (p) => p.type === 'P' && p.tactics.pin?.kind === 'abs',
    )!;
    expect(pinnedPawn).toBeDefined();
    const pinnedPawnFacts = extractFacts(pinnedPawnRep);
    const pawnPins = pinnedPawnFacts.filter(
      (f) => f.id === 'pin_abs' && f.subject.kind === 'piece' && f.subject.sq === pinnedPawn.sq,
    );
    expect(pawnPins).toHaveLength(1);
    expect(pawnPins[0]).toMatchObject({
      id: 'pin_abs',
      source: 'tactics',
      side: pinnedPawn.color,
      polarity: 'liability',
      cp: null,
      inEval: false,
      refs: [pinnedPawn.tactics.pin!.pinner, pinnedPawn.tactics.pin!.target],
    });
    expect(computeFactSalience(pawnPins[0])).toBe('high');

    // 2. Mate-in-1 alarm & critical king danger zone on a real Lichess mate-in-1 puzzle
    const mateRep = wasm.analyzeFen(getCorpusSlot(corpus, 'mate_in_1').fen);
    const mateFacts = extractFacts(mateRep);
    const mateAlarm = mateFacts.find((f) => f.id === 'mate_in_1');
    expect(mateAlarm).toBeDefined();
    expect(mateAlarm?.inEval).toBe(false);
    expect(computeFactSalience(mateAlarm!)).toBe('critical');
    const mateTargetSide = mateAlarm!.side!;
    const mateZones = getActiveKingDangerZones(mateRep);
    expect(mateZones[mateTargetSide].active).toBe(true);
    expect(mateZones[mateTargetSide].severity).toBe(2);
    expect(mateZones[mateTargetSide].squares.length).toBeGreaterThan(0);

    // 3. King-attack pile-up emits king_danger rollup + king_zone_pressure attacker assets
    const kingAttackRep = wasm.analyzeFen(getCorpusSlot(corpus, 'king_attack').fen);
    const attackedSide =
      kingAttackRep.sides.w.king.danger_cp < kingAttackRep.sides.b.king.danger_cp ? 'w' : 'b';
    const attackerSide = attackedSide === 'w' ? 'b' : 'w';
    const kingAttackFacts = extractFacts(kingAttackRep);
    const kingDanger = kingAttackFacts.find(
      (f) => f.id === 'king_danger' && f.side === attackedSide,
    );
    expect(kingDanger).toBeDefined();
    expect(kingDanger?.source).toBe('rollup');
    expect(kingDanger?.inEval).toBe(true);
    expect(kingDanger?.cp).toBeLessThan(0);
    const pressureFacts = kingAttackFacts.filter(
      (f) => f.id === 'king_zone_pressure' && f.side === attackerSide,
    );
    expect(pressureFacts.length).toBeGreaterThan(0);
    expect(
      pressureFacts.every((f) => f.inEval === false && f.polarity === 'asset' && (f.cp ?? -1) >= 0),
    ).toBe(true);

    // 4. Hanging piece -> critical alarm in incomingThreats
    const hangingRep = wasm.analyzeFen(getCorpusSlot(corpus, 'hanging_piece').fen);
    const hangingFacts = extractFacts(hangingRep);
    const hangingList = hangingFacts.filter((f) => f.id === 'hanging');
    expect(hangingList.length).toBeGreaterThan(0);
    expect(hangingList.some((f) => computeFactSalience(f) === 'critical')).toBe(true);
    const hangingRoles = projectByRole(hangingFacts);
    for (const h of hangingList) {
      expect(hangingRoles.incomingThreats).toContain(h);
    }

    // 5. Passed pawn runways on a real Lichess rook endgame
    const rookEndgameRep = wasm.analyzeFen(getCorpusSlot(corpus, 'rook_endgame_passer').fen);
    const runways = getPassedPawnRunways(rookEndgameRep);
    expect(runways.runways.length).toBeGreaterThan(0);
    for (const r of runways.runways) {
      expect(r.squares[0]).toBe(r.pawnSq);
      expect(r.squares[r.squares.length - 1]).toBe(r.promotionSq);
      expect(r.promotionSq).toBe(`${r.pawnSq[0]}${r.side === 'w' ? 8 : 1}`);
    }
    expect(new Set(runways.w).size).toBe(runways.w.length);
    expect(new Set(runways.b).size).toBe(runways.b.length);

    // 6. Combat tally sorts direct before x-ray and P < N < B < R < Q < K across real Lichess x-ray positions
    const xrayRep = wasm.analyzeFen(getCorpusSlot(corpus, 'xray_threat').fen);
    const xrayPiece = xrayRep.pieces.find((p) => p.tactics.xray_attackers.length > 0)!;
    expect(xrayPiece).toBeDefined();
    const tallyByStr = getSquareCombatTally(xrayRep, xrayPiece.sq);
    const sqObj = xrayRep.squares.find((s) => s.sq === xrayPiece.sq)!;
    const tallyByObj = getSquareCombatTally(xrayRep, sqObj);
    expect(tallyByStr).toEqual(tallyByObj);
    const attackerEntries = xrayPiece.color === 'w' ? tallyByStr.b : tallyByStr.w;
    expect(attackerEntries.some((e) => e.xray)).toBe(true);
    for (let i = 1; i < attackerEntries.length; i++) {
      const prev = attackerEntries[i - 1];
      const curr = attackerEntries[i];
      if (prev.xray !== curr.xray) {
        expect(prev.xray).toBe(false);
        expect(curr.xray).toBe(true);
      } else {
        expect(PIECE_ORDER[prev.type]).toBeLessThanOrEqual(PIECE_ORDER[curr.type]);
      }
    }
    expect(getSquareCombatTally(xrayRep, 'z9')).toEqual({ w: [], b: [] });
  });

  it('preserves exact color-mirror symmetry across projections and geometry helpers on all real Lichess positions', async () => {
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));

    for (const pos of corpus.positions) {
      const orig = wasm.analyzeFen(pos.fen);
      const mirr = wasm.analyzeFen(mirrorFen(pos.fen));

      const origFacts = extractFacts(orig);
      const mirrFacts = extractFacts(mirr);
      expect(origFacts.length, `${pos.id} mirror fact count`).toBe(mirrFacts.length);

      // Domain projection symmetry
      const dOrig = projectByDomain(origFacts);
      const dMirr = projectByDomain(mirrFacts);
      expect(dOrig.rawTotalCp + dMirr.rawTotalCp, `${pos.id} mirror rawTotalCp`).toBe(0);
      expect(
        dOrig.positionalTotalCp + dMirr.positionalTotalCp,
        `${pos.id} mirror positionalTotalCp`,
      ).toBe(0);
      for (const domain of FACT_DOMAINS) {
        expect(dOrig.byDomain[domain] + dMirr.byDomain[domain], `${pos.id} mirror ${domain}`).toBe(
          0,
        );
        expect(
          dOrig.hceByDomain[domain] + dMirr.hceByDomain[domain],
          `${pos.id} mirror hce ${domain}`,
        ).toBe(0);
      }

      // Horizon projection symmetry
      const hOrig = projectByHorizon(origFacts);
      const hMirr = projectByHorizon(mirrFacts);
      for (const h of ['static', 'dynamic'] as const) {
        expect(hOrig[h].facts.length, `${pos.id} mirror ${h} count`).toBe(hMirr[h].facts.length);
        expect(hOrig[h].evalCp + hMirr[h].evalCp, `${pos.id} mirror ${h} evalCp`).toBe(0);
        expect(hOrig[h].bySide.w, `${pos.id} mirror ${h} bySide w->b`).toBe(hMirr[h].bySide.b);
        expect(hOrig[h].bySide.b, `${pos.id} mirror ${h} bySide b->w`).toBe(hMirr[h].bySide.w);
        for (const domain of FACT_DOMAINS) {
          expect(
            hOrig[h].byDomain[domain] + hMirr[h].byDomain[domain],
            `${pos.id} mirror ${h}.${domain}`,
          ).toBe(0);
        }
      }

      // Passed pawn runways symmetry
      const rOrig = getPassedPawnRunways(orig);
      const rMirr = getPassedPawnRunways(mirr);
      expect(rOrig.w.map(mirrorSq).sort(), `${pos.id} mirror runways w->b`).toEqual(
        [...rMirr.b].sort(),
      );
      expect(rOrig.b.map(mirrorSq).sort(), `${pos.id} mirror runways b->w`).toEqual(
        [...rMirr.w].sort(),
      );

      // Active king danger zones symmetry
      const kOrig = getActiveKingDangerZones(orig);
      const kMirr = getActiveKingDangerZones(mirr);
      expect(kOrig.w.active).toBe(kMirr.b.active);
      expect(kOrig.w.severity).toBe(kMirr.b.severity);
      expect(kOrig.w.dangerCp).toBe(kMirr.b.dangerCp);
      expect(kOrig.w.attackUnits).toBe(kMirr.b.attackUnits);
      expect(mirrorSq(kOrig.w.kingSq)).toBe(kMirr.b.kingSq);
      expect(kOrig.w.attackerSquares.map(mirrorSq).sort()).toEqual(
        [...kMirr.b.attackerSquares].sort(),
      );
      expect(kOrig.w.squares.map(mirrorSq).sort()).toEqual([...kMirr.b.squares].sort());

      expect(kOrig.b.active).toBe(kMirr.w.active);
      expect(kOrig.b.severity).toBe(kMirr.w.severity);
      expect(kOrig.b.dangerCp).toBe(kMirr.w.dangerCp);
      expect(mirrorSq(kOrig.b.kingSq)).toBe(kMirr.w.kingSq);

      // Square combat tally symmetry (every square on the board)
      const origPieces = new Map(orig.pieces.map((p) => [p.sq, p]));
      const mirrPieces = new Map(mirr.pieces.map((p) => [p.sq, p]));
      for (const sq of orig.squares) {
        const tOrig = getSquareCombatTally(orig, sq, origPieces);
        const tMirr = getSquareCombatTally(mirr, mirrorSq(sq.sq), mirrPieces);
        expect(mirrorTallyEntries(tOrig.w), `${pos.id} mirror tally ${sq.sq} w->b`).toEqual(
          normalizeTallyEntries(tMirr.b),
        );
        expect(mirrorTallyEntries(tOrig.b), `${pos.id} mirror tally ${sq.sq} b->w`).toEqual(
          normalizeTallyEntries(tMirr.w),
        );
      }
    }
  });

  it('applies exact salience thresholds and whiteRelativeCp sign rules', () => {
    const baseFact = (overrides: Partial<ChessFact>): ChessFact => ({
      key: 'test',
      id: 'pst',
      source: 'hce',
      subject: { kind: 'piece', sq: 'e4', side: 'w', piece: 'N' },
      side: 'w',
      polarity: 'asset',
      cp: 0,
      inEval: true,
      seeCp: null,
      refs: [],
      label: 'test',
      ...overrides,
    });

    // whiteRelativeCp sign & -0 normalization
    expect(whiteRelativeCp({ cp: 40, side: 'w' })).toBe(40);
    expect(whiteRelativeCp({ cp: 40, side: 'b' })).toBe(-40);
    expect(whiteRelativeCp({ cp: -25, side: 'b' })).toBe(25);
    expect(whiteRelativeCp({ cp: 100, side: null })).toBe(100);
    expect(whiteRelativeCp({ cp: null, side: 'b' })).toBe(0);
    expect(Object.is(whiteRelativeCp({ cp: 0, side: 'b' }), 0)).toBe(true);

    // Critical thresholds
    expect(computeFactSalience(baseFact({ id: 'mate_in_1', source: 'king', cp: null }))).toBe(
      'critical',
    );
    expect(
      computeFactSalience(baseFact({ id: 'hanging', source: 'tactics', cp: null, seeCp: 100 })),
    ).toBe('critical');
    expect(
      computeFactSalience(baseFact({ id: 'hanging', source: 'tactics', cp: null, seeCp: 0 })),
    ).toBe('low');
    expect(computeFactSalience(baseFact({ id: 'king_danger', source: 'rollup', cp: -90 }))).toBe(
      'critical',
    );
    expect(computeFactSalience(baseFact({ id: 'king_danger', source: 'rollup', cp: -89 }))).toBe(
      'high',
    );
    expect(
      computeFactSalience(baseFact({ id: 'losing_see', source: 'tactics', cp: null, seeCp: 250 })),
    ).toBe('critical');
    expect(
      computeFactSalience(baseFact({ id: 'losing_see', source: 'tactics', cp: null, seeCp: 249 })),
    ).toBe('high');

    // High thresholds
    expect(computeFactSalience(baseFact({ id: 'pin_abs', source: 'tactics', cp: null }))).toBe(
      'high',
    );
    expect(computeFactSalience(baseFact({ id: 'overloaded', source: 'tactics', cp: null }))).toBe(
      'high',
    );
    expect(computeFactSalience(baseFact({ id: 'trapped_bishop', cp: -10 }))).toBe('high');
    expect(computeFactSalience(baseFact({ id: 'trapped_rook', cp: -10 }))).toBe('high');
    expect(computeFactSalience(baseFact({ id: 'king_danger', source: 'rollup', cp: -25 }))).toBe(
      'high',
    );
    expect(computeFactSalience(baseFact({ id: 'king_danger', source: 'rollup', cp: -24 }))).toBe(
      'low',
    );
    expect(computeFactSalience(baseFact({ id: 'safe_checks', source: 'king', cp: null }))).toBe(
      'high',
    );
    expect(
      computeFactSalience(
        baseFact({ id: 'best_capture_see', source: 'tactics', cp: null, seeCp: 100 }),
      ),
    ).toBe('high');
    expect(computeFactSalience(baseFact({ id: 'pst', source: 'hce', cp: 50 }))).toBe('high');
    expect(computeFactSalience(baseFact({ id: 'pst', source: 'hce', cp: -50 }))).toBe('high');

    // Medium thresholds
    expect(
      computeFactSalience(
        baseFact({ id: 'best_capture_see', source: 'tactics', cp: null, seeCp: 99 }),
      ),
    ).toBe('medium');
    expect(computeFactSalience(baseFact({ id: 'pin_rel', source: 'tactics', cp: null }))).toBe(
      'medium',
    );
    expect(
      computeFactSalience(baseFact({ id: 'sole_defender', source: 'tactics', cp: null })),
    ).toBe('medium');
    expect(computeFactSalience(baseFact({ id: 'xray_threat', source: 'tactics', cp: null }))).toBe(
      'medium',
    );
    expect(
      computeFactSalience(baseFact({ id: 'king_zone_pressure', source: 'king', cp: 12 })),
    ).toBe('medium');
    expect(
      computeFactSalience(baseFact({ id: 'supported_outpost', source: 'terrain', cp: null })),
    ).toBe('medium');
    expect(computeFactSalience(baseFact({ id: 'weak_hole', source: 'terrain', cp: null }))).toBe(
      'medium',
    );
    expect(computeFactSalience(baseFact({ id: 'loose_piece', source: 'tactics', cp: null }))).toBe(
      'medium',
    );
    expect(computeFactSalience(baseFact({ id: 'pst', source: 'hce', cp: 20 }))).toBe('medium');
    expect(computeFactSalience(baseFact({ id: 'pst', source: 'hce', cp: -20 }))).toBe('medium');

    // Low fallback
    expect(computeFactSalience(baseFact({ id: 'pst', source: 'hce', cp: 19 }))).toBe('low');
    expect(
      computeFactSalience(baseFact({ id: 'material_balance', source: 'rollup', cp: 300 })),
    ).toBe('low');
  });

  it('maintains strict static isolation (zero runtime telemetry, React, or DOM coupling in source files)', () => {
    const sourceFiles = readdirSync(SRC_DIR).filter(
      (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
    );
    expect(sourceFiles.length).toBeGreaterThanOrEqual(5);

    const runtimeTelemetryImport =
      /^\s*import\s+(?!type\b)[^;]*['"]@minotaur-chess\/telemetry['"]/m;
    const forbiddenPackages =
      /from\s+['"](react|react-dom|@minotaur-chess\/hud|@minotaur-chess\/web)['"]/;
    const forbiddenDomGlobals = /\b(window|document|HTMLElement|localStorage)\b/;

    for (const file of sourceFiles) {
      const content = readFileSync(resolve(SRC_DIR, file), 'utf-8');
      expect(
        runtimeTelemetryImport.test(content),
        `${file} must not runtime-import telemetry`,
      ).toBe(false);
      expect(forbiddenPackages.test(content), `${file} must not import React/HUD/web`).toBe(false);
      expect(forbiddenDomGlobals.test(content), `${file} must not reference DOM globals`).toBe(
        false,
      );
    }
  });
});
