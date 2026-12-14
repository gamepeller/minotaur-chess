import type {
  PieceTelemetry,
  PositionTelemetry,
  SideColor,
  TelemetryTerm,
} from '@minotaur-chess/telemetry';
import { formatFactLabel, isFactId } from './catalog.js';
import { analyzeColorComplexes } from './colorComplex.js';
import { analyzeEndgameGeometry } from './endgameGeometry.js';
import { computeMacroMetrics } from './macroMetrics.js';
import type {
  ChessFact,
  ColorComplexAnalysis,
  EndgameGeometrySummary,
  EntityRef,
  FactId,
  FactPolarity,
  MacroMetrics,
} from './types.js';

export interface ExtractFactContext {
  colorComplex?: ColorComplexAnalysis;
  macroMetrics?: MacroMetrics;
  endgameGeometry?: EndgameGeometrySummary;
}

function isRimSquare(sq: string): boolean {
  const file = sq[0];
  const rank = sq[1];
  return file === 'a' || file === 'h' || rank === '1' || rank === '8';
}

function polarityFromCp(cp: number): FactPolarity {
  if (cp > 0) return 'asset';
  if (cp < 0) return 'liability';
  return 'neutral';
}

function termRefs(term: Pick<TelemetryTerm, 'ref' | 'ref2'>): string[] {
  if (term.ref !== null && term.ref2 !== null) return [term.ref, term.ref2];
  if (term.ref !== null) return [term.ref];
  if (term.ref2 !== null) return [term.ref2];
  return [];
}

function createKeyBuilder() {
  const seen = new Map<string, number>();
  return (id: FactId, subjectKey: string, refs: readonly string[]): string => {
    const refsSuffix = refs.length > 0 ? `(${refs.join(',')})` : '';
    const base = `${id}@${subjectKey}${refsSuffix}`;
    const count = (seen.get(base) ?? 0) + 1;
    seen.set(base, count);
    return count === 1 ? base : `${base}#${count}`;
  };
}

/**
 * Extracts all atomic single-position facts:
 * - All active pure HCE terms across pieces, squares, and sides (`source: 'hce'`, `inEval: term.in_tev`)
 * - All 28 non-eval 0/1-ply tactical, king-safety, square-terrain, color-complex, and endgame facts (`inEval: false`)
 * - Deduplicates `pin_abs` so a piece never receives both an HCE and a fallback tactical `pin_abs`
 *
 * Excludes the 3 summary/rollup facts (`material_balance`, `king_danger`, `tactical_see_balance`).
 * Compose with `extractRollupFacts(telemetry)` or call `extractFacts(telemetry)` for full 1-ply accounting.
 */
export function extractAtomicFacts(
  telemetry: PositionTelemetry,
  context?: ExtractFactContext,
): ChessFact[] {
  const facts: ChessFact[] = [];
  const makeKey = createKeyBuilder();

  const colorComplex = context?.colorComplex ?? analyzeColorComplexes(telemetry);
  const macroMetrics = context?.macroMetrics ?? computeMacroMetrics(telemetry);
  const endgameGeometry = context?.endgameGeometry ?? analyzeEndgameGeometry(telemetry);

  const pieceBySq = new Map<string, PieceTelemetry>(
    telemetry.pieces.map((piece) => [piece.sq, piece]),
  );

  const candidatePasserSet: Record<SideColor, ReadonlySet<string>> = {
    w: new Set(telemetry.sides.w.pawns.candidate_passed),
    b: new Set(telemetry.sides.b.pawns.candidate_passed),
  };

  const kingPressureByAttackerSq = new Map<string, { enemyKingSq: string; baseCp: number }>();
  for (const defSide of ['w', 'b'] as const) {
    const enemyKing = telemetry.sides[defSide].king;
    for (const entry of enemyKing.danger_attackers) {
      kingPressureByAttackerSq.set(entry.attacker, {
        enemyKingSq: enemyKing.sq,
        baseCp: entry.base_cp,
      });
    }
  }

  // 1. Piece-scoped facts (HCE terms, 1-ply tactics, king alarms/pressure)
  for (const piece of telemetry.pieces) {
    const subject: EntityRef = {
      kind: 'piece',
      sq: piece.sq,
      side: piece.color,
      piece: piece.type,
    };
    const subjectKey = piece.sq;
    let hasHcePinAbs = false;

    for (const term of piece.value.terms) {
      if (!isFactId(term.id)) continue;
      const refs = termRefs(term);
      if (term.id === 'pin_abs') {
        hasHcePinAbs = true;
      }
      facts.push({
        key: makeKey(term.id, subjectKey, refs),
        id: term.id,
        source: 'hce',
        subject,
        side: piece.color,
        polarity: polarityFromCp(term.cp),
        cp: term.cp,
        inEval: term.in_tev,
        seeCp: null,
        refs,
        label: formatFactLabel(term.id, refs),
      });
    }

    const { tactics } = piece;

    if (tactics.is_hanging) {
      const refs = [...tactics.attackers];
      facts.push({
        key: makeKey('hanging', subjectKey, refs),
        id: 'hanging',
        source: 'tactics',
        subject,
        side: piece.color,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: tactics.exposure_see_cp,
        refs,
        label: formatFactLabel('hanging', refs),
      });
    } else if (tactics.exposure_see_cp > 0) {
      const refs = [...tactics.attackers];
      facts.push({
        key: makeKey('losing_see', subjectKey, refs),
        id: 'losing_see',
        source: 'tactics',
        subject,
        side: piece.color,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: tactics.exposure_see_cp,
        refs,
        label: formatFactLabel('losing_see', refs),
      });
    }

    if (tactics.is_loose && !tactics.is_hanging) {
      facts.push({
        key: makeKey('loose_piece', subjectKey, []),
        id: 'loose_piece',
        source: 'tactics',
        subject,
        side: piece.color,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: null,
        refs: [],
        label: formatFactLabel('loose_piece'),
      });
    }

    if (tactics.pin !== null) {
      const refs = [tactics.pin.pinner, tactics.pin.target];
      if (tactics.pin.kind === 'abs') {
        if (!hasHcePinAbs) {
          facts.push({
            key: makeKey('pin_abs', subjectKey, refs),
            id: 'pin_abs',
            source: 'tactics',
            subject,
            side: piece.color,
            polarity: 'liability',
            cp: null,
            inEval: false,
            seeCp: null,
            refs,
            label: formatFactLabel('pin_abs', refs),
          });
        }
      } else {
        facts.push({
          key: makeKey('pin_rel', subjectKey, refs),
          id: 'pin_rel',
          source: 'tactics',
          subject,
          side: piece.color,
          polarity: 'liability',
          cp: null,
          inEval: false,
          seeCp: null,
          refs,
          label: formatFactLabel('pin_rel', refs),
        });
      }
    }

    const attackedSoleTargets = tactics.sole_defender_of.filter((targetSq) => {
      const target = pieceBySq.get(targetSq);
      return target !== undefined && target.tactics.attackers.length > 0;
    });

    if (tactics.overloaded) {
      facts.push({
        key: makeKey('overloaded', subjectKey, attackedSoleTargets),
        id: 'overloaded',
        source: 'tactics',
        subject,
        side: piece.color,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: null,
        refs: attackedSoleTargets,
        label: formatFactLabel('overloaded', attackedSoleTargets),
      });
    }

    for (const targetSq of attackedSoleTargets) {
      const refs = [targetSq];
      facts.push({
        key: makeKey('sole_defender', subjectKey, refs),
        id: 'sole_defender',
        source: 'tactics',
        subject,
        side: piece.color,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: null,
        refs,
        label: formatFactLabel('sole_defender', refs),
      });
    }

    for (const xraySq of tactics.xray_attackers) {
      const refs = [xraySq];
      facts.push({
        key: makeKey('xray_threat', subjectKey, refs),
        id: 'xray_threat',
        source: 'tactics',
        subject,
        side: piece.color,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: null,
        refs,
        label: formatFactLabel('xray_threat', refs),
      });
    }

    if (tactics.best_capture_see_cp > 0) {
      facts.push({
        key: makeKey('best_capture_see', subjectKey, []),
        id: 'best_capture_see',
        source: 'tactics',
        subject,
        side: piece.color,
        polarity: 'asset',
        cp: null,
        inEval: false,
        seeCp: tactics.best_capture_see_cp,
        refs: [],
        label: formatFactLabel('best_capture_see'),
      });
    }

    if (piece.type === 'K') {
      const sideData = telemetry.sides[piece.color];
      const king = sideData.king;
      if (king.enemy_mate_in_1.length > 0) {
        const refs = [...king.enemy_mate_in_1];
        facts.push({
          key: makeKey('mate_in_1', subjectKey, refs),
          id: 'mate_in_1',
          source: 'king',
          subject,
          side: piece.color,
          polarity: 'liability',
          cp: null,
          inEval: false,
          seeCp: null,
          refs,
          label: formatFactLabel('mate_in_1', refs),
        });
      }
      if (king.enemy_safe_checks.length > 0) {
        const refs = [...king.enemy_safe_checks];
        facts.push({
          key: makeKey('safe_checks', subjectKey, refs),
          id: 'safe_checks',
          source: 'king',
          subject,
          side: piece.color,
          polarity: 'liability',
          cp: null,
          inEval: false,
          seeCp: null,
          refs,
          label: formatFactLabel('safe_checks', refs),
        });
      }

      const kingInCheck = piece.color === telemetry.side_to_move && telemetry.in_check;
      const kingUnderPressure =
        kingInCheck ||
        king.enemy_mate_in_1.length > 0 ||
        king.enemy_safe_checks.length > 0 ||
        king.danger_cp <= -25 ||
        king.danger_attackers.length >= 2;

      if (king.flight_squares.length === 0 && kingUnderPressure) {
        facts.push({
          key: makeKey('zero_flight_king', subjectKey, []),
          id: 'zero_flight_king',
          source: 'king',
          subject,
          side: piece.color,
          polarity: 'liability',
          cp: null,
          inEval: false,
          seeCp: null,
          refs: [],
          label: formatFactLabel('zero_flight_king'),
        });
      }
    }

    const pieceSideInCheck = piece.color === telemetry.side_to_move && telemetry.in_check;
    if (
      piece.type === 'N' &&
      isRimSquare(piece.sq) &&
      tactics.safe_move_count === 0 &&
      !pieceSideInCheck &&
      tactics.pin?.kind !== 'abs'
    ) {
      facts.push({
        key: makeKey('trapped_rim_knight', subjectKey, []),
        id: 'trapped_rim_knight',
        source: 'tactics',
        subject,
        side: piece.color,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: null,
        refs: [],
        label: formatFactLabel('trapped_rim_knight'),
      });
    }

    if (piece.type === 'P' && candidatePasserSet[piece.color].has(piece.sq)) {
      facts.push({
        key: makeKey('candidate_passed_pawn', subjectKey, []),
        id: 'candidate_passed_pawn',
        source: 'terrain',
        subject,
        side: piece.color,
        polarity: 'asset',
        cp: null,
        inEval: false,
        seeCp: null,
        refs: [],
        label: formatFactLabel('candidate_passed_pawn'),
      });
    }

    const pressure = kingPressureByAttackerSq.get(piece.sq);
    if (pressure !== undefined) {
      const refs = [pressure.enemyKingSq];
      const soloCp = pressure.baseCp === 0 ? 0 : -pressure.baseCp;
      facts.push({
        key: makeKey('king_zone_pressure', subjectKey, refs),
        id: 'king_zone_pressure',
        source: 'king',
        subject,
        side: piece.color,
        polarity: 'asset',
        cp: soloCp,
        inEval: false,
        seeCp: null,
        refs,
        label: formatFactLabel('king_zone_pressure', refs),
      });
    }
  }

  // 2. Square-scoped facts (HCE square terms + static terrain)
  for (const square of telemetry.squares) {
    const subject: EntityRef = { kind: 'square', sq: square.sq };

    for (const term of square.terms) {
      if (!isFactId(term.id)) continue;
      const refs = termRefs(term);
      const subjectKey = `${square.sq}:${term.side}`;
      facts.push({
        key: makeKey(term.id, subjectKey, refs),
        id: term.id,
        source: 'hce',
        subject,
        side: term.side,
        polarity: polarityFromCp(term.cp),
        cp: term.cp,
        inEval: term.in_tev,
        seeCp: null,
        refs,
        label: formatFactLabel(term.id, refs),
      });
    }

    if (square.flags.outpost_for_w && square.flags.pawn_attacked_by_w) {
      facts.push({
        key: makeKey('supported_outpost', `${square.sq}:w`, []),
        id: 'supported_outpost',
        source: 'terrain',
        subject,
        side: 'w',
        polarity: 'asset',
        cp: null,
        inEval: false,
        seeCp: null,
        refs: [],
        label: formatFactLabel('supported_outpost'),
      });
    }

    if (square.flags.outpost_for_b && square.flags.pawn_attacked_by_b) {
      facts.push({
        key: makeKey('supported_outpost', `${square.sq}:b`, []),
        id: 'supported_outpost',
        source: 'terrain',
        subject,
        side: 'b',
        polarity: 'asset',
        cp: null,
        inEval: false,
        seeCp: null,
        refs: [],
        label: formatFactLabel('supported_outpost'),
      });
    }

    if (square.flags.hole_for_w !== square.flags.hole_for_b) {
      const holeSide: SideColor = square.flags.hole_for_w ? 'w' : 'b';
      facts.push({
        key: makeKey('weak_hole', `${square.sq}:${holeSide}`, []),
        id: 'weak_hole',
        source: 'terrain',
        subject,
        side: holeSide,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: null,
        refs: [],
        label: formatFactLabel('weak_hole'),
      });
    }
  }

  // 3. Side-scoped HCE terms
  for (const side of ['w', 'b'] as const) {
    const subject: EntityRef = { kind: 'side', side };
    const subjectKey = `side:${side}`;
    for (const term of telemetry.sides[side].terms) {
      if (!isFactId(term.id)) continue;
      const refs = termRefs(term);
      facts.push({
        key: makeKey(term.id, subjectKey, refs),
        id: term.id,
        source: 'hce',
        subject,
        side,
        polarity: polarityFromCp(term.cp),
        cp: term.cp,
        inEval: term.in_tev,
        seeCp: null,
        refs,
        label: formatFactLabel(term.id, refs),
      });
    }
  }

  // 4. Bishop quality & color-complex facts (`source: 'color_complex'`, `inEval: false`)
  for (const bp of colorComplex.bishops) {
    const subject: EntityRef = { kind: 'piece', sq: bp.sq, side: bp.side, piece: 'B' };
    const refs = [bp.complex];

    if (bp.quality === 'dominant') {
      facts.push({
        key: makeKey('dominant_bishop', bp.sq, refs),
        id: 'dominant_bishop',
        source: 'color_complex',
        subject,
        side: bp.side,
        polarity: 'asset',
        cp: null,
        inEval: false,
        seeCp: null,
        refs,
        label: formatFactLabel('dominant_bishop', refs),
      });
    } else if (bp.quality === 'good') {
      facts.push({
        key: makeKey('good_bishop', bp.sq, refs),
        id: 'good_bishop',
        source: 'color_complex',
        subject,
        side: bp.side,
        polarity: 'asset',
        cp: null,
        inEval: false,
        seeCp: null,
        refs,
        label: formatFactLabel('good_bishop', refs),
      });
    } else if (bp.quality === 'restricted') {
      facts.push({
        key: makeKey('restricted_bishop', bp.sq, refs),
        id: 'restricted_bishop',
        source: 'color_complex',
        subject,
        side: bp.side,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: null,
        refs,
        label: formatFactLabel('restricted_bishop', refs),
      });
    } else if (bp.quality === 'bad') {
      facts.push({
        key: makeKey('bad_bishop_structural', bp.sq, refs),
        id: 'bad_bishop_structural',
        source: 'color_complex',
        subject,
        side: bp.side,
        polarity: 'liability',
        cp: null,
        inEval: false,
        seeCp: null,
        refs,
        label: formatFactLabel('bad_bishop_structural', refs),
      });
    }

    const pieceObj = pieceBySq.get(bp.sq);
    const isTrappedBishop = pieceObj?.value.terms.some((t) => t.id === 'trapped_bishop') ?? false;
    if (bp.unopposed && bp.quality !== 'bad' && !isTrappedBishop) {
      facts.push({
        key: makeKey('unopposed_bishop', bp.sq, refs),
        id: 'unopposed_bishop',
        source: 'color_complex',
        subject,
        side: bp.side,
        polarity: 'asset',
        cp: null,
        inEval: false,
        seeCp: null,
        refs,
        label: formatFactLabel('unopposed_bishop', refs),
      });
    }
  }

  for (const profile of [colorComplex.light, colorComplex.dark]) {
    for (const side of ['w', 'b'] as const) {
      if (profile.isWeak[side]) {
        const refs = [profile.complex, ...profile.weakSquares[side]];
        facts.push({
          key: makeKey('color_complex_weakness', `side:${side}`, refs),
          id: 'color_complex_weakness',
          source: 'color_complex',
          subject: { kind: 'side', side },
          side,
          polarity: 'liability',
          cp: null,
          inEval: false,
          seeCp: null,
          refs,
          label: formatFactLabel('color_complex_weakness', refs),
        });
      }
    }

    if (profile.dominance.side !== null && profile.dominance.severity >= 1) {
      const domSide = profile.dominance.side;
      const refs = [profile.complex];
      facts.push({
        key: makeKey('color_complex_dominance', `side:${domSide}`, refs),
        id: 'color_complex_dominance',
        source: 'color_complex',
        subject: { kind: 'side', side: domSide },
        side: domSide,
        polarity: 'asset',
        cp: null,
        inEval: false,
        seeCp: null,
        refs,
        label: formatFactLabel('color_complex_dominance', refs),
      });
    }
  }

  // 5. Category A 0-ply ray tactics & mutual tension (`source: 'tactics'`, `inEval: false`)
  for (const battery of telemetry.tactics.masked_batteries) {
    const slider = pieceBySq.get(battery.slider);
    if (!slider) continue;
    const refs = [battery.blocker, battery.target];
    facts.push({
      key: makeKey('masked_battery', slider.sq, refs),
      id: 'masked_battery',
      source: 'tactics',
      subject: { kind: 'piece', sq: slider.sq, side: slider.color, piece: slider.type },
      side: battery.side,
      polarity: 'asset',
      cp: null,
      inEval: false,
      seeCp: null,
      refs,
      label: battery.targets_king
        ? `Discovered check battery on ${battery.target} (blocker ${battery.blocker})`
        : formatFactLabel('masked_battery', refs),
      ...(battery.targets_king ? { targetsKing: true } : {}),
    });
  }

  for (const skewer of telemetry.tactics.skewers) {
    const attacker = pieceBySq.get(skewer.attacker);
    if (!attacker) continue;
    const refs = [skewer.front, skewer.behind];
    facts.push({
      key: makeKey('skewer', attacker.sq, refs),
      id: 'skewer',
      source: 'tactics',
      subject: { kind: 'piece', sq: attacker.sq, side: attacker.color, piece: attacker.type },
      side: skewer.side,
      polarity: 'asset',
      cp: null,
      inEval: false,
      seeCp: null,
      refs,
      label: formatFactLabel('skewer', refs),
    });
  }

  if (macroMetrics.tension.bothSidesSevereExposure) {
    const refs = [
      ...macroMetrics.tension.w.severeExposedPieceSquares,
      ...macroMetrics.tension.b.severeExposedPieceSquares,
    ];
    facts.push({
      key: makeKey('mutual_tactical_tension', 'position', refs),
      id: 'mutual_tactical_tension',
      source: 'tactics',
      subject: { kind: 'position' },
      side: null,
      polarity: 'neutral',
      cp: null,
      inEval: false,
      seeCp: Math.min(
        macroMetrics.tension.w.maxExposureSeeCp,
        macroMetrics.tension.b.maxExposureSeeCp,
      ),
      refs,
      label: formatFactLabel('mutual_tactical_tension', refs),
    });
  }

  // 6. Endgame geometry facts (`source: 'endgame'`, `inEval: false`)
  for (const pp of endgameGeometry.passedPawns) {
    if (!pp.isUnstoppable) continue;
    const pawn = pieceBySq.get(pp.sq);
    if (!pawn) continue;
    const refs = [pp.promoSq];
    facts.push({
      key: makeKey('passed_pawn_outside_square', pawn.sq, refs),
      id: 'passed_pawn_outside_square',
      source: 'endgame',
      subject: { kind: 'piece', sq: pawn.sq, side: pawn.color, piece: pawn.type },
      side: pp.side,
      polarity: 'asset',
      cp: null,
      inEval: false,
      seeCp: null,
      refs,
      label: formatFactLabel('passed_pawn_outside_square', refs),
    });
  }

  if (endgameGeometry.opposition.active && endgameGeometry.opposition.holder !== null) {
    const holder = endgameGeometry.opposition.holder;
    const kingSq = telemetry.sides[holder].king.sq;
    const refs = [endgameGeometry.opposition.type];
    facts.push({
      key: makeKey('king_opposition', kingSq, refs),
      id: 'king_opposition',
      source: 'endgame',
      subject: { kind: 'piece', sq: kingSq, side: holder, piece: 'K' },
      side: holder,
      polarity: 'asset',
      cp: null,
      inEval: false,
      seeCp: null,
      refs,
      label: formatFactLabel('king_opposition', refs),
    });
  }

  return facts;
}

/**
 * Extracts the 3 non-zero eval-rollup facts (`source: 'rollup'`, `inEval: true`):
 * - `king_danger` (per side when `king.danger_cp !== 0`, attached to that side's king piece)
 * - `material_balance` (when `summary.material_cp !== 0`, position-scoped)
 * - `tactical_see_balance` (when `summary.tactical_see_adjustment_cp !== 0`, position-scoped)
 */
export function extractRollupFacts(telemetry: PositionTelemetry): ChessFact[] {
  const facts: ChessFact[] = [];
  const makeKey = createKeyBuilder();

  for (const side of ['w', 'b'] as const) {
    const king = telemetry.sides[side].king;
    if (king.danger_cp !== 0) {
      const refs = king.danger_attackers.map((entry) => entry.attacker);
      const subject: EntityRef = { kind: 'piece', sq: king.sq, side, piece: 'K' };
      facts.push({
        key: makeKey('king_danger', king.sq, refs),
        id: 'king_danger',
        source: 'rollup',
        subject,
        side,
        polarity: polarityFromCp(king.danger_cp),
        cp: king.danger_cp,
        inEval: true,
        seeCp: null,
        refs,
        label: formatFactLabel('king_danger', refs),
      });
    }
  }

  if (telemetry.summary.material_cp !== 0) {
    facts.push({
      key: makeKey('material_balance', 'position', []),
      id: 'material_balance',
      source: 'rollup',
      subject: { kind: 'position' },
      side: null,
      polarity: 'neutral',
      cp: telemetry.summary.material_cp,
      inEval: true,
      seeCp: null,
      refs: [],
      label: formatFactLabel('material_balance'),
    });
  }

  if (telemetry.summary.tactical_see_adjustment_cp !== 0) {
    const tacCp = telemetry.summary.tactical_see_adjustment_cp;
    facts.push({
      key: makeKey('tactical_see_balance', 'position', []),
      id: 'tactical_see_balance',
      source: 'rollup',
      subject: { kind: 'position' },
      side: null,
      polarity: 'neutral',
      cp: tacCp,
      inEval: true,
      seeCp: Math.abs(tacCp),
      refs: [],
      label: formatFactLabel('tactical_see_balance'),
    });
  }

  return facts;
}

/**
 * Composes `extractAtomicFacts(telemetry)` and `extractRollupFacts(telemetry)` into one
 * lossless single-position `ChessFact[]` stream whose `inEval` terms sum exactly to `rawTotalCp`.
 */
export function extractFacts(
  telemetry: PositionTelemetry,
  context?: ExtractFactContext,
): ChessFact[] {
  return [...extractAtomicFacts(telemetry, context), ...extractRollupFacts(telemetry)];
}
