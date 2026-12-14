import { getFactMeta } from './catalog.js';
import type {
  ChessFact,
  DomainProjection,
  FactDomain,
  FactIndex,
  FactRole,
  FactSalience,
  HorizonProjection,
  HorizonSlice,
  RoleProjection,
  SalienceProjection,
} from './types.js';

function emptyDomainRecord(): Record<FactDomain, number> {
  return {
    material: 0,
    activity: 0,
    structure: 0,
    passed_pawns: 0,
    space: 0,
    king_safety: 0,
    threats: 0,
  };
}

function emptyHorizonSlice(): HorizonSlice {
  return {
    facts: [],
    evalCp: 0,
    byDomain: emptyDomainRecord(),
    bySide: { w: 0, b: 0 },
  };
}

/**
 * Converts a fact's real engine centipawn value to White-relative POV.
 * Returns `0` when `fact.cp === null` or `0` (normalizing away `-0`).
 */
export function whiteRelativeCp(fact: Pick<ChessFact, 'cp' | 'side'>): number {
  if (fact.cp === null || fact.cp === 0) return 0;
  return fact.side === 'b' ? -fact.cp : fact.cp;
}

/**
 * Paradigm 1 (Engine HCE Buckets & PV-Sweep):
 * Sums `whiteRelativeCp(f)` across `inEval` facts into the 7 canonical domains,
 * separating full eval (`byDomain`, `rawTotalCp`) from pure HCE (`hceByDomain`, `positionalTotalCp`).
 */
export function projectByDomain(facts: readonly ChessFact[]): DomainProjection {
  const byDomain = emptyDomainRecord();
  const hceByDomain = emptyDomainRecord();
  let rawTotalCp = 0;
  let positionalTotalCp = 0;

  for (const fact of facts) {
    if (!fact.inEval) continue;
    const meta = getFactMeta(fact.id);
    const wcp = whiteRelativeCp(fact);
    byDomain[meta.domain] += wcp;
    rawTotalCp += wcp;
    if (fact.source === 'hce') {
      hceByDomain[meta.domain] += wcp;
      positionalTotalCp += wcp;
    }
  }

  return {
    byDomain,
    hceByDomain,
    rawTotalCp,
    positionalTotalCp,
  };
}

/**
 * Paradigm 2 (Static vs. Dynamic Imbalances):
 * Partitions facts into `static` and `dynamic` slices with exact White-relative eval sums,
 * per-domain breakdowns, and owner-relative per-side totals.
 */
export function projectByHorizon(facts: readonly ChessFact[]): HorizonProjection {
  const out: HorizonProjection = {
    static: emptyHorizonSlice(),
    dynamic: emptyHorizonSlice(),
  };

  for (const fact of facts) {
    const meta = getFactMeta(fact.id);
    const slice = out[meta.horizon];
    slice.facts.push(fact);

    if (fact.inEval) {
      const wcp = whiteRelativeCp(fact);
      slice.evalCp += wcp;
      slice.byDomain[meta.domain] += wcp;
      if (fact.side !== null && fact.cp !== null) {
        slice.bySide[fact.side] += fact.cp;
      }
    }
  }

  return out;
}

/**
 * Paradigm 3 (Typed Concept-Graph):
 * Groups facts by semantic role (`alarm`, `constraint`, `threat`, `positional`, `terrain`, `balance`)
 * alongside incoming/outgoing threat and asset/liability convenience splits.
 */
export function projectByRole(facts: readonly ChessFact[]): RoleProjection {
  const byRole: Record<FactRole, ChessFact[]> = {
    alarm: [],
    constraint: [],
    threat: [],
    positional: [],
    terrain: [],
    balance: [],
  };
  const incomingThreats: ChessFact[] = [];
  const outgoingThreats: ChessFact[] = [];
  const assets: ChessFact[] = [];
  const liabilities: ChessFact[] = [];

  for (const fact of facts) {
    const meta = getFactMeta(fact.id);
    byRole[meta.role].push(fact);

    if (fact.polarity === 'asset') {
      assets.push(fact);
      if (meta.role === 'threat') {
        outgoingThreats.push(fact);
      }
    } else if (fact.polarity === 'liability') {
      liabilities.push(fact);
      if (meta.role === 'alarm' || meta.role === 'threat') {
        incomingThreats.push(fact);
      }
    }
  }

  return {
    byRole,
    incomingThreats,
    outgoingThreats,
    assets,
    liabilities,
  };
}

/**
 * Paradigm 4 (Tactics-Game Urgency):
 * Transparent default salience tiering over raw `cp` and `seeCp` with zero blended synthetic weights.
 */
export function computeFactSalience(fact: ChessFact): FactSalience {
  // Critical
  if (
    fact.id === 'mate_in_1' ||
    fact.id === 'mutual_tactical_tension' ||
    (fact.id === 'hanging' && (fact.seeCp ?? 0) > 0) ||
    (fact.id === 'king_danger' && fact.cp !== null && fact.cp <= -90) ||
    (fact.id === 'losing_see' && (fact.seeCp ?? 0) >= 250)
  ) {
    return 'critical';
  }

  // High
  if (
    (fact.id === 'losing_see' && (fact.seeCp ?? 0) > 0) ||
    fact.id === 'pin_abs' ||
    fact.id === 'overloaded' ||
    fact.id === 'skewer' ||
    (fact.id === 'masked_battery' && fact.targetsKing === true) ||
    fact.id === 'zero_flight_king' ||
    fact.id === 'trapped_bishop' ||
    fact.id === 'trapped_rook' ||
    fact.id === 'trapped_rim_knight' ||
    fact.id === 'dominant_bishop' ||
    fact.id === 'bad_bishop_structural' ||
    fact.id === 'color_complex_dominance' ||
    (fact.id === 'color_complex_weakness' && fact.refs.length >= 6) ||
    fact.id === 'passed_pawn_outside_square' ||
    fact.id === 'king_opposition' ||
    (fact.id === 'king_danger' && fact.cp !== null && fact.cp <= -25) ||
    fact.id === 'safe_checks' ||
    (fact.id === 'best_capture_see' && (fact.seeCp ?? 0) >= 100) ||
    (fact.source === 'hce' && fact.cp !== null && Math.abs(fact.cp) >= 50)
  ) {
    return 'high';
  }

  // Medium
  if (
    fact.id === 'pin_rel' ||
    fact.id === 'sole_defender' ||
    fact.id === 'xray_threat' ||
    fact.id === 'masked_battery' ||
    fact.id === 'good_bishop' ||
    fact.id === 'restricted_bishop' ||
    fact.id === 'unopposed_bishop' ||
    fact.id === 'color_complex_weakness' ||
    fact.id === 'king_zone_pressure' ||
    fact.id === 'supported_outpost' ||
    fact.id === 'weak_hole' ||
    (fact.id === 'best_capture_see' && (fact.seeCp ?? 0) > 0) ||
    fact.id === 'loose_piece' ||
    (fact.source === 'hce' && fact.cp !== null && Math.abs(fact.cp) >= 20)
  ) {
    return 'medium';
  }

  return 'low';
}

/**
 * Groups facts into urgency tiers (`critical`, `high`, `medium`, `low`) using `computeFactSalience`
 * (or a caller-supplied classifier).
 */
export function projectBySalience(
  facts: readonly ChessFact[],
  classify: (fact: ChessFact) => FactSalience = computeFactSalience,
): SalienceProjection {
  const out: SalienceProjection = {
    critical: [],
    high: [],
    medium: [],
    low: [],
  };

  for (const fact of facts) {
    out[classify(fact)].push(fact);
  }

  return out;
}

/**
 * Pre-indexes a fact stream by entity subject for O(1) lookup by piece square, board square, side, or position.
 */
export function indexFacts(facts: readonly ChessFact[]): FactIndex {
  const byPiece: Record<string, ChessFact[]> = {};
  const bySquare: Record<string, ChessFact[]> = {};
  const bySide: Record<'w' | 'b', ChessFact[]> = { w: [], b: [] };
  const position: ChessFact[] = [];

  for (const fact of facts) {
    switch (fact.subject.kind) {
      case 'piece': {
        const list = byPiece[fact.subject.sq];
        if (list) list.push(fact);
        else byPiece[fact.subject.sq] = [fact];
        break;
      }
      case 'square': {
        const list = bySquare[fact.subject.sq];
        if (list) list.push(fact);
        else bySquare[fact.subject.sq] = [fact];
        break;
      }
      case 'side': {
        bySide[fact.subject.side].push(fact);
        break;
      }
      case 'position': {
        position.push(fact);
        break;
      }
    }
  }

  return { byPiece, bySquare, bySide, position };
}
