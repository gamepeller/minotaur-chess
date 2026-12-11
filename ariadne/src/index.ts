export const ARIADNE_VERSION = '0.1.0' as const;
export const SUPPORTED_TELEMETRY_SCHEMA_VERSION = '0.3.0' as const;

export type {
  ActiveKingDangerZones,
  ChessFact,
  CombatTally,
  CombatTallyEntry,
  DomainProjection,
  EndgameDrawReason,
  EntityRef,
  FactDomain,
  FactHorizon,
  FactId,
  FactIndex,
  FactMeta,
  FactPolarity,
  FactRole,
  FactSalience,
  FactScope,
  FactSource,
  HceFactId,
  HorizonProjection,
  HorizonSlice,
  KingDangerSeverity,
  KingDangerZone,
  MovePreview,
  NonEvalFactId,
  PassedPawnRunway,
  PassedPawnRunways,
  PieceLetter,
  PositionTelemetry,
  RoleProjection,
  RollupFactId,
  SalienceProjection,
  SideColor,
} from './types.js';

export {
  ENDGAME_DRAW_REASON_LABELS,
  FACT_CATALOG,
  FACT_DOMAINS,
  FACT_HORIZONS,
  FACT_ROLES,
  FACT_SALIENCES,
  formatEndgameDrawReason,
  formatFactLabel,
  getFactMeta,
  isFactId,
  lookupFactMeta,
} from './catalog.js';

export { extractAtomicFacts, extractFacts, extractRollupFacts } from './extract.js';

export {
  computeFactSalience,
  indexFacts,
  projectByDomain,
  projectByHorizon,
  projectByRole,
  projectBySalience,
  whiteRelativeCp,
} from './projections.js';

export {
  getActiveKingDangerZones,
  getPassedPawnRunways,
  getSquareCombatTally,
} from './geometry.js';
