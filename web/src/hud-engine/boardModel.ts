import {
  type ActiveKingDangerZones,
  analyzeColorComplexes,
  analyzeEndgameGeometry,
  type ChessFact,
  type ColorComplexAnalysis,
  computeMacroMetrics,
  type DomainProjection,
  type EndgameGeometrySummary,
  extractFacts,
  type FactIndex,
  getActiveKingDangerZones,
  getPassedPawnRunways,
  type HorizonProjection,
  indexFacts,
  type MacroMetrics,
  type PassedPawnRunways,
  projectByDomain,
  projectByHorizon,
} from '@minotaur-chess/ariadne';
import type { BoardOrientation } from '@minotaur-chess/hud';
import type { PieceTelemetry, PositionTelemetry, SquareTelemetry } from '@minotaur-chess/telemetry';
import type { EvalSnapshot, TerminalOutcome } from '../engines/evalMath';

export type ControlPolarity = 'friendly' | 'enemy' | 'neutral';

/**
 * Orientation-independent per-ply Ariadne synthesis bundle computed ONCE per FEN
 * and shared across the `hud-engine` buffer binder and all inspector/telemetry panels.
 */
export interface MinotaurBoardModel {
  readonly telemetry: PositionTelemetry;
  readonly facts: readonly ChessFact[];
  readonly factIndex: FactIndex;
  readonly domainProjection: DomainProjection;
  readonly horizonProjection: HorizonProjection;
  readonly kingDangerZones: ActiveKingDangerZones;
  readonly passedPawnRunways: PassedPawnRunways;
  readonly colorComplex: ColorComplexAnalysis;
  readonly macroMetrics: MacroMetrics;
  readonly endgame: EndgameGeometrySummary;
  readonly pieceBySq: ReadonlyMap<string, PieceTelemetry>;
  readonly squareBySq: ReadonlyMap<string, SquareTelemetry>;
}

export function buildMinotaurBoardModel(
  telemetry: PositionTelemetry | null,
): MinotaurBoardModel | null {
  if (!telemetry) return null;

  const colorComplex = analyzeColorComplexes(telemetry);
  const macroMetrics = computeMacroMetrics(telemetry);
  const endgame = analyzeEndgameGeometry(telemetry);

  const facts = extractFacts(telemetry, { colorComplex, macroMetrics, endgameGeometry: endgame });
  const factIndex = indexFacts(facts);
  const domainProjection = projectByDomain(facts);
  const horizonProjection = projectByHorizon(facts);
  const kingDangerZones = getActiveKingDangerZones(telemetry);
  const passedPawnRunways = getPassedPawnRunways(telemetry);

  const pieceBySq = new Map<string, PieceTelemetry>(telemetry.pieces.map((p) => [p.sq, p]));
  const squareBySq = new Map<string, SquareTelemetry>(telemetry.squares.map((s) => [s.sq, s]));

  return {
    telemetry,
    facts,
    factIndex,
    domainProjection,
    horizonProjection,
    kingDangerZones,
    passedPawnRunways,
    colorComplex,
    macroMetrics,
    endgame,
    pieceBySq,
    squareBySq,
  };
}

export function deriveSquareControl(
  sq: Pick<SquareTelemetry, 'control'>,
  orientation: BoardOrientation = 'white',
): { polarity: ControlPolarity; friendlyControl: number } {
  const friendlyControl = orientation === 'white' ? sq.control : -sq.control;
  if (friendlyControl === 0) {
    return { polarity: 'neutral', friendlyControl: 0 };
  }
  return {
    polarity: friendlyControl > 0 ? 'friendly' : 'enemy',
    friendlyControl,
  };
}

export function telemetryToEvalSnapshot(
  telemetry: PositionTelemetry,
  overrideScoreCp?: number,
): EvalSnapshot {
  let terminalOutcome: TerminalOutcome = null;
  if (telemetry.status === 'checkmate') {
    terminalOutcome = telemetry.side_to_move === 'w' ? 'black-mate' : 'white-mate';
  } else if (
    telemetry.status === 'stalemate' ||
    telemetry.status === 'insufficient' ||
    telemetry.status === 'fifty_move'
  ) {
    terminalOutcome = 'draw';
  }

  return {
    scoreCp: overrideScoreCp ?? telemetry.summary.total_1ply_cp,
    scoreMate: null,
    terminalOutcome,
  };
}
