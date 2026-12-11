import {
  computeFactSalience,
  extractFacts,
  getActiveKingDangerZones,
  getPassedPawnRunways,
  indexFacts,
  projectByDomain,
  projectByHorizon,
  projectByRole,
  type ActiveKingDangerZones,
  type ChessFact,
  type DomainProjection,
  type FactIndex,
  type HorizonProjection,
  type PassedPawnRunways,
} from '@minotaur-chess/ariadne';
import {
  computeIslandGeometry,
  formatSignedCp,
  type BoardOrientation,
  type EvalSnapshot,
  type HudOverlayLine,
  type IslandGeometry,
  type SdfFieldSample,
  type SdfWashMode,
  type SquareBottomMeter,
  type SquareBottomPill,
  type SquareCenterDot,
  type SquareCornerBadge,
  type SquareIslandOverlay,
  type SquareOutlineSpec,
  type SquareOverlayProps,
  type SquareRadialMark,
  type SquareUnderlayProps,
  type TerminalOutcome,
} from '@minotaur-chess/hud';
import type {
  MoveLedgerEntry,
  MovePreview,
  PieceTelemetry,
  PositionTelemetry,
  SideColor,
  SquareTelemetry,
} from '@minotaur-chess/telemetry';

export interface HudLayerSettings {
  enabled: boolean;
  ambientTokens: boolean;
  tileWash: boolean;
  tileHighlights: boolean;
  hoverSightlines: boolean;
  dragDiff: boolean;
}

export const DEFAULT_HUD_LAYER_SETTINGS: HudLayerSettings = {
  enabled: true,
  ambientTokens: true,
  tileWash: true,
  tileHighlights: true,
  hoverSightlines: true,
  dragDiff: true,
};

export type ControlPolarity = 'friendly' | 'enemy' | 'neutral';
export type ControlStrength = 0 | 1 | 2;
export type SolidOutlineKind = 'none' | 'mate' | 'hanging';
export type DashedOutlineKind = 'none' | 'pin-abs' | 'pin-rel' | 'overloaded' | 'exposed';
export type InnerGlowKind = 'none' | 'outpost-friendly' | 'outpost-enemy' | 'hole';
export type RadialMarkKind = 'none' | 'boost' | 'strike';

/** Minimum positive TEV delta (cp above base material) to trigger the `boost` radial mark. */
export const RADIAL_BOOST_TEV_THRESHOLD_CP = 35;

/**
 * Transient solo-preview filter emitted while hovering a layer toggle or visual key item.
 * Overrides resting disabled states and suppresses every non-matching board overlay.
 */
export type HudSoloFilter =
  | { kind: 'layer'; layer: 'tokens' | 'wash' | 'highlights' }
  | { kind: 'control'; polarity: 'friendly' | 'enemy' }
  | { kind: 'structure'; group: 'king-danger' | 'runway' }
  | { kind: 'outline'; group: 'urgent' | 'pin' | 'exposed' | 'all' }
  | { kind: 'glow'; group: 'outpost' | 'hole' }
  | { kind: 'radial-mark'; mark: Exclude<RadialMarkKind, 'none'> };

export interface MinotaurRadialMarkSpec {
  id: Exclude<RadialMarkKind, 'none'>;
  label: string;
  detail: string;
  visual: SquareRadialMark;
}

export const MINOTAUR_RADIAL_MARK_SPECS: Record<
  Exclude<RadialMarkKind, 'none'>,
  MinotaurRadialMarkSpec
> = {
  boost: {
    id: 'boost',
    label: 'Boosted piece',
    detail: 'TEV +35 cp',
    visual: {
      glyph: 'chevron',
      arcColor: '#34d399',
      fillColor: '#34d399',
      strokeColor: '#064e3b',
    },
  },
  strike: {
    id: 'strike',
    label: 'Tactical strike',
    detail: 'SEE / X-ray',
    visual: {
      glyph: 'bolt',
      arcColor: '#fb7185',
      fillColor: '#fda4af',
      strokeColor: '#881337',
    },
  },
};

export const INNER_GLOW_SHADOWS: Record<Exclude<InnerGlowKind, 'none'>, string> = {
  'outpost-friendly': 'inset 0 0 15px 3px rgba(245, 158, 11, 0.44)',
  'outpost-enemy': 'inset 0 0 15px 3px rgba(234, 88, 12, 0.38)',
  hole: 'inset 0 0 15px 3px rgba(139, 92, 246, 0.40)',
};

const CONTROL_FALLBACK_WASH_CLASSES: Record<ControlPolarity, Record<ControlStrength, string>> = {
  neutral: { 0: '', 1: '', 2: '' },
  friendly: { 0: '', 1: 'bg-emerald-500/10', 2: 'bg-emerald-500/18' },
  enemy: { 0: '', 1: 'bg-rose-500/10', 2: 'bg-rose-500/18' },
};

const SOLID_OUTLINE_COLORS: Record<Exclude<SolidOutlineKind, 'none'>, string> = {
  mate: '#ef4444',
  hanging: '#f43f5e',
};

const DASHED_OUTLINE_STYLES: Record<
  Exclude<DashedOutlineKind, 'none'>,
  { color: string; dasharray: string; linecap: 'butt' | 'round' }
> = {
  'pin-abs': { color: '#f59e0b', dasharray: '12 7', linecap: 'butt' },
  overloaded: { color: '#f59e0b', dasharray: '12 7', linecap: 'butt' },
  'pin-rel': { color: '#fbbf24', dasharray: '3.5 6.5', linecap: 'round' },
  exposed: { color: '#fb7185', dasharray: '3.5 6.5', linecap: 'round' },
};

export interface KingDangerIslandModel {
  polarity: 'friendly' | 'enemy';
  severity: 1 | 2;
  geometry: IslandGeometry;
}

export interface PassedPawnRunwayIslandModel {
  polarity: 'friendly' | 'enemy';
  geometry: IslandGeometry;
}

export interface SquareAmbientModel {
  sq: string;
  controlPolarity: ControlPolarity;
  controlStrength: ControlStrength;
  kingDangerIsland: KingDangerIslandModel | null;
  passedPawnRunwayIsland: PassedPawnRunwayIslandModel | null;
  solidOutline: SolidOutlineKind;
  dashedOutline: DashedOutlineKind;
  innerGlow: InnerGlowKind;
  radialMark: RadialMarkKind;
  /** Count (0..3) of salient Ariadne `constraint` liability facts on this piece. */
  constraintCount: number;
  /** Count (0..3) of salient Ariadne incoming `threat`/`alarm` facts on this piece. */
  threatCount: number;
  /** Count (0..3) of salient Ariadne `positional` asset facts on this piece. */
  assetCount: number;
  isHanging: boolean;
  isLoose: boolean;
  isPinnedAbs: boolean;
  isPinnedRel: boolean;
  isOverloaded: boolean;
  kingShelterPips: number | null;
  kingDangerCp: number;
  kingMateIn1: boolean;
}

export interface SquareRenderState {
  showControlWash: boolean;
  showKingDangerIsland: boolean;
  showPassedPawnRunway: boolean;
  solidOutline: SolidOutlineKind;
  dashedOutline: DashedOutlineKind;
  innerGlow: InnerGlowKind;
  radialMark: RadialMarkKind;
  showMateWash: boolean;
  showDragHangWash: boolean;
  showTokens: boolean;
  showDragIndicators: boolean;
}

/**
 * Memoizable per-ply board synthesis computed once via `@minotaur-chess/ariadne`,
 * shared across board square adapters and all telemetry/inspector panels.
 */
export interface MinotaurBoardModel {
  telemetry: PositionTelemetry;
  orientation: BoardOrientation;
  facts: ChessFact[];
  factIndex: FactIndex;
  domainProjection: DomainProjection;
  horizonProjection: HorizonProjection;
  kingDangerZones: ActiveKingDangerZones;
  passedPawnRunways: PassedPawnRunways;
  squares: Map<string, SquareAmbientModel>;
  sdfSamples: SdfFieldSample[];
  pieceBySq: Map<string, PieceTelemetry>;
  squareBySq: Map<string, SquareTelemetry>;
}

function sideToPolarity(side: SideColor, orientation: BoardOrientation): 'friendly' | 'enemy' {
  const friendlySide: SideColor = orientation === 'white' ? 'w' : 'b';
  return side === friendlySide ? 'friendly' : 'enemy';
}

export function deriveSquareControl(
  sq: Pick<SquareTelemetry, 'control'>,
  orientation: BoardOrientation = 'white',
): { polarity: ControlPolarity; strength: ControlStrength } {
  const friendlyControl = orientation === 'white' ? sq.control : -sq.control;
  if (friendlyControl === 0) {
    return { polarity: 'neutral', strength: 0 };
  }
  const polarity: ControlPolarity = friendlyControl > 0 ? 'friendly' : 'enemy';
  const strength: ControlStrength = Math.abs(friendlyControl) >= 2 ? 2 : 1;
  return { polarity, strength };
}

/**
 * Derives the soft inner glow channel strictly from Ariadne static square terrain facts.
 */
export function deriveInnerGlowFromFacts(
  squareFacts: readonly ChessFact[],
  orientation: BoardOrientation = 'white',
): InnerGlowKind {
  const outposts = squareFacts.filter((f) => f.id === 'supported_outpost' && f.side !== null);
  if (outposts.length === 1 && outposts[0].side !== null) {
    return sideToPolarity(outposts[0].side, orientation) === 'friendly'
      ? 'outpost-friendly'
      : 'outpost-enemy';
  }
  if (squareFacts.some((f) => f.id === 'weak_hole')) {
    return 'hole';
  }
  return 'none';
}

/**
 * Derives the sharp 4-way radial mark channel purely from piece tactical/value signals,
 * completely independent of square structural inner glows.
 */
export function deriveRadialMark(
  piece: PieceTelemetry | undefined,
  pieceFacts: readonly ChessFact[],
): RadialMarkKind {
  if (!piece) return 'none';

  const hasStrike = pieceFacts.some((f) => f.id === 'losing_see' || f.id === 'xray_threat');
  if (hasStrike) {
    return 'strike';
  }

  if (piece.type !== 'K') {
    const tevDelta = piece.value.true_effective_value_cp - piece.value.base_material_cp;
    if (tevDelta >= RADIAL_BOOST_TEV_THRESHOLD_CP) {
      return 'boost';
    }
  }

  return 'none';
}

/**
 * Builds the unified Ariadne-backed board model for a single `PositionTelemetry` snapshot
 * and board orientation. Replaces legacy synthetic cp-weight badge blending with transparent
 * Ariadne role + salience counts.
 */
export function buildMinotaurBoardModel(
  telemetry: PositionTelemetry | null,
  orientation: BoardOrientation = 'white',
): MinotaurBoardModel | null {
  if (!telemetry) return null;

  const facts = extractFacts(telemetry);
  const factIndex = indexFacts(facts);
  const domainProjection = projectByDomain(facts);
  const horizonProjection = projectByHorizon(facts);
  const kingDangerZones = getActiveKingDangerZones(telemetry);
  const passedPawnRunways = getPassedPawnRunways(telemetry);

  const pieceBySq = new Map<string, PieceTelemetry>(telemetry.pieces.map((p) => [p.sq, p]));
  const squareBySq = new Map<string, SquareTelemetry>(telemetry.squares.map((s) => [s.sq, s]));

  const whiteKingZoneSet = new Set<string>(
    kingDangerZones.w.active ? kingDangerZones.w.squares : [],
  );
  const blackKingZoneSet = new Set<string>(
    kingDangerZones.b.active ? kingDangerZones.b.squares : [],
  );
  const whiteRunwaySet = new Set<string>(passedPawnRunways.w);
  const blackRunwaySet = new Set<string>(passedPawnRunways.b);

  const squares = new Map<string, SquareAmbientModel>();
  const sdfSamples: SdfFieldSample[] = [];

  for (const sqData of telemetry.squares) {
    const ctrl = deriveSquareControl(sqData, orientation);
    if (ctrl.polarity !== 'neutral' && ctrl.strength > 0) {
      sdfSamples.push({
        sq: sqData.sq,
        channel: ctrl.polarity === 'friendly' ? 'positive' : 'negative',
        intensity: ctrl.strength >= 2 ? 1.0 : 0.55,
      });
    }

    // Multi-square island 1: Threatened king zone
    let kingDangerIsland: KingDangerIslandModel | null = null;
    const inWhiteDanger = whiteKingZoneSet.has(sqData.sq);
    const inBlackDanger = blackKingZoneSet.has(sqData.sq);
    if (inWhiteDanger || inBlackDanger) {
      const pickWhite =
        inWhiteDanger &&
        (!inBlackDanger || kingDangerZones.w.dangerCp <= kingDangerZones.b.dangerCp);
      const zone = pickWhite ? kingDangerZones.w : kingDangerZones.b;
      const targetSet = pickWhite ? whiteKingZoneSet : blackKingZoneSet;
      const geom = computeIslandGeometry(sqData.sq, targetSet, orientation);
      if (geom && zone.severity !== 0) {
        kingDangerIsland = {
          polarity: sideToPolarity(zone.side, orientation),
          severity: zone.severity,
          geometry: geom,
        };
      }
    }

    // Multi-square island 2: Passed pawn promotion runway
    let passedPawnRunwayIsland: PassedPawnRunwayIslandModel | null = null;
    const inWhiteRunway = whiteRunwaySet.has(sqData.sq);
    const inBlackRunway = blackRunwaySet.has(sqData.sq);
    if (inWhiteRunway || inBlackRunway) {
      const pickWhite = inWhiteRunway && (!inBlackRunway || orientation === 'white');
      const targetSide: SideColor = pickWhite ? 'w' : 'b';
      const targetSet = pickWhite ? whiteRunwaySet : blackRunwaySet;
      const geom = computeIslandGeometry(sqData.sq, targetSet, orientation);
      if (geom) {
        passedPawnRunwayIsland = {
          polarity: sideToPolarity(targetSide, orientation),
          geometry: geom,
        };
      }
    }

    const piece = pieceBySq.get(sqData.sq);
    const pieceFacts = piece ? (factIndex.byPiece[sqData.sq] ?? []) : [];
    const squareFacts = factIndex.bySquare[sqData.sq] ?? [];

    let constraintCount = 0;
    let threatCount = 0;
    let assetCount = 0;
    let isHanging = false;
    let isLoose = false;
    let isPinnedAbs = false;
    let isPinnedRel = false;
    let isOverloaded = false;
    let hasLosingSee = false;
    let kingShelterPips: number | null = null;
    let kingDangerCp = 0;
    let kingMateIn1 = false;

    if (piece) {
      const roles = projectByRole(pieceFacts);

      // Transparent Ariadne role + salience counts (zero synthetic cp weights)
      constraintCount = Math.min(
        3,
        roles.byRole.constraint.filter(
          (f) => f.polarity === 'liability' && computeFactSalience(f) !== 'low',
        ).length,
      );
      threatCount = Math.min(
        3,
        roles.incomingThreats.filter(
          (f) => f.id !== 'king_danger' && computeFactSalience(f) !== 'low',
        ).length,
      );
      assetCount = Math.min(
        3,
        roles.byRole.positional.filter(
          (f) => f.polarity === 'asset' && f.id !== 'pst' && computeFactSalience(f) !== 'low',
        ).length,
      );

      isHanging = pieceFacts.some((f) => f.id === 'hanging');
      hasLosingSee = pieceFacts.some((f) => f.id === 'losing_see');
      isLoose = pieceFacts.some((f) => f.id === 'loose_piece');
      isPinnedAbs = pieceFacts.some((f) => f.id === 'pin_abs');
      isPinnedRel = pieceFacts.some((f) => f.id === 'pin_rel');
      isOverloaded = pieceFacts.some((f) => f.id === 'overloaded');

      if (piece.type === 'K') {
        const kingData = telemetry.sides[piece.color].king;
        kingShelterPips = kingData.shelter_pips;
        kingDangerCp = kingData.danger_cp;
        kingMateIn1 = pieceFacts.some((f) => f.id === 'mate_in_1');
      }
    }

    let solidOutline: SolidOutlineKind = 'none';
    if (kingMateIn1) {
      solidOutline = 'mate';
    } else if (isHanging) {
      solidOutline = 'hanging';
    }

    let dashedOutline: DashedOutlineKind = 'none';
    if (isPinnedAbs) {
      dashedOutline = 'pin-abs';
    } else if (isOverloaded) {
      dashedOutline = 'overloaded';
    } else if (isPinnedRel) {
      dashedOutline = 'pin-rel';
    } else if (!isHanging && hasLosingSee) {
      dashedOutline = 'exposed';
    }

    const innerGlow = deriveInnerGlowFromFacts(squareFacts, orientation);
    const radialMark = deriveRadialMark(piece, pieceFacts);

    squares.set(sqData.sq, {
      sq: sqData.sq,
      controlPolarity: ctrl.polarity,
      controlStrength: ctrl.strength,
      kingDangerIsland,
      passedPawnRunwayIsland,
      solidOutline,
      dashedOutline,
      innerGlow,
      radialMark,
      constraintCount,
      threatCount,
      assetCount,
      isHanging,
      isLoose,
      isPinnedAbs,
      isPinnedRel,
      isOverloaded,
      kingShelterPips,
      kingDangerCp,
      kingMateIn1,
    });
  }

  return {
    telemetry,
    orientation,
    facts,
    factIndex,
    domainProjection,
    horizonProjection,
    kingDangerZones,
    passedPawnRunways,
    squares,
    sdfSamples,
    pieceBySq,
    squareBySq,
  };
}

export function isSameSoloFilter(a: HudSoloFilter | null, b: HudSoloFilter | null): boolean {
  if (a === b) return true;
  if (!a || !b || a.kind !== b.kind) return false;
  switch (a.kind) {
    case 'layer':
      return b.kind === 'layer' && a.layer === b.layer;
    case 'control':
      return b.kind === 'control' && a.polarity === b.polarity;
    case 'structure':
      return b.kind === 'structure' && a.group === b.group;
    case 'outline':
      return b.kind === 'outline' && a.group === b.group;
    case 'glow':
      return b.kind === 'glow' && a.group === b.group;
    case 'radial-mark':
      return b.kind === 'radial-mark' && a.mark === b.mark;
  }
}

export function resolveSdfWashMode(
  settings: HudLayerSettings,
  soloFilter: HudSoloFilter | null,
): SdfWashMode {
  if (soloFilter !== null) {
    if (soloFilter.kind === 'layer' && soloFilter.layer === 'wash') {
      return 'both';
    }
    if (soloFilter.kind === 'control') {
      return soloFilter.polarity === 'friendly' ? 'positive' : 'negative';
    }
    return 'none';
  }
  return settings.enabled && settings.tileWash ? 'both' : 'none';
}

const EMPTY_RENDER_STATE: SquareRenderState = {
  showControlWash: false,
  showKingDangerIsland: false,
  showPassedPawnRunway: false,
  solidOutline: 'none',
  dashedOutline: 'none',
  innerGlow: 'none',
  radialMark: 'none',
  showMateWash: false,
  showDragHangWash: false,
  showTokens: false,
  showDragIndicators: false,
};

export function resolveSquareRenderState(
  ambient: SquareAmbientModel | undefined,
  settings: HudLayerSettings,
  soloFilter: HudSoloFilter | null,
  isNewlyHangingInDrag = false,
): SquareRenderState {
  if (!ambient) {
    return EMPTY_RENDER_STATE;
  }

  if (soloFilter !== null) {
    switch (soloFilter.kind) {
      case 'layer':
        if (soloFilter.layer === 'tokens') {
          return { ...EMPTY_RENDER_STATE, showTokens: true };
        }
        if (soloFilter.layer === 'wash') {
          return {
            ...EMPTY_RENDER_STATE,
            showControlWash: ambient.controlPolarity !== 'neutral',
          };
        }
        return {
          ...EMPTY_RENDER_STATE,
          showKingDangerIsland: ambient.kingDangerIsland !== null,
          showPassedPawnRunway: ambient.passedPawnRunwayIsland !== null,
          solidOutline: ambient.solidOutline,
          dashedOutline: ambient.dashedOutline,
          innerGlow: ambient.innerGlow,
          radialMark: ambient.radialMark,
          showMateWash: ambient.solidOutline === 'mate',
        };

      case 'control':
        return {
          ...EMPTY_RENDER_STATE,
          showControlWash: ambient.controlPolarity === soloFilter.polarity,
        };

      case 'structure':
        if (soloFilter.group === 'king-danger') {
          return {
            ...EMPTY_RENDER_STATE,
            showKingDangerIsland: ambient.kingDangerIsland !== null,
          };
        }
        return {
          ...EMPTY_RENDER_STATE,
          showPassedPawnRunway: ambient.passedPawnRunwayIsland !== null,
        };

      case 'outline': {
        if (soloFilter.group === 'urgent') {
          return {
            ...EMPTY_RENDER_STATE,
            solidOutline: ambient.solidOutline,
            showMateWash: ambient.solidOutline === 'mate',
          };
        }
        if (soloFilter.group === 'pin') {
          const isPinOrOverload =
            ambient.dashedOutline === 'pin-abs' ||
            ambient.dashedOutline === 'pin-rel' ||
            ambient.dashedOutline === 'overloaded';
          return {
            ...EMPTY_RENDER_STATE,
            dashedOutline: isPinOrOverload ? ambient.dashedOutline : 'none',
          };
        }
        if (soloFilter.group === 'exposed') {
          return {
            ...EMPTY_RENDER_STATE,
            dashedOutline: ambient.dashedOutline === 'exposed' ? 'exposed' : 'none',
          };
        }
        return {
          ...EMPTY_RENDER_STATE,
          solidOutline: ambient.solidOutline,
          dashedOutline: ambient.dashedOutline,
          showMateWash: ambient.solidOutline === 'mate',
        };
      }

      case 'glow': {
        if (soloFilter.group === 'outpost') {
          const isOutpost =
            ambient.innerGlow === 'outpost-friendly' || ambient.innerGlow === 'outpost-enemy';
          return {
            ...EMPTY_RENDER_STATE,
            innerGlow: isOutpost ? ambient.innerGlow : 'none',
          };
        }
        return {
          ...EMPTY_RENDER_STATE,
          innerGlow: ambient.innerGlow === 'hole' ? 'hole' : 'none',
        };
      }

      case 'radial-mark':
        return {
          ...EMPTY_RENDER_STATE,
          radialMark: ambient.radialMark === soloFilter.mark ? soloFilter.mark : 'none',
        };
    }
  }

  if (!settings.enabled) {
    return EMPTY_RENDER_STATE;
  }

  const dragHighlightActive = isNewlyHangingInDrag && settings.dragDiff;
  const solidOutline: SolidOutlineKind =
    settings.tileHighlights && ambient.solidOutline === 'mate'
      ? 'mate'
      : dragHighlightActive
        ? 'hanging'
        : settings.tileHighlights
          ? ambient.solidOutline
          : 'none';
  const dashedOutline: DashedOutlineKind = settings.tileHighlights
    ? ambient.dashedOutline
    : 'none';
  const innerGlow: InnerGlowKind = settings.tileHighlights ? ambient.innerGlow : 'none';
  const radialMark: RadialMarkKind = dragHighlightActive
    ? 'strike'
    : settings.tileHighlights
      ? ambient.radialMark
      : 'none';

  return {
    showControlWash: settings.tileWash && ambient.controlPolarity !== 'neutral',
    showKingDangerIsland: settings.tileHighlights && ambient.kingDangerIsland !== null,
    showPassedPawnRunway: settings.tileHighlights && ambient.passedPawnRunwayIsland !== null,
    solidOutline,
    dashedOutline,
    innerGlow,
    radialMark,
    showMateWash: solidOutline === 'mate',
    showDragHangWash: dragHighlightActive && solidOutline !== 'mate',
    showTokens: settings.ambientTokens,
    showDragIndicators: settings.dragDiff,
  };
}

/**
 * Translates Minotaur board state for a single square into pure `@minotaur-chess/hud`
 * `SquareUnderlayProps`.
 */
export function buildSquareUnderlayProps(params: {
  square: string;
  boardOrientation: BoardOrientation;
  sdfWashUrl: string | null;
  ambient: SquareAmbientModel | undefined;
  settings: HudLayerSettings;
  soloFilter: HudSoloFilter | null;
  isHovered: boolean;
  isNewlyHangingInDrag: boolean;
}): SquareUnderlayProps {
  const {
    square,
    boardOrientation,
    sdfWashUrl,
    ambient,
    settings,
    soloFilter,
    isHovered,
    isNewlyHangingInDrag,
  } = params;

  const render = resolveSquareRenderState(ambient, settings, soloFilter, isNewlyHangingInDrag);

  const fallbackWashClassName =
    render.showControlWash && ambient
      ? CONTROL_FALLBACK_WASH_CLASSES[ambient.controlPolarity][ambient.controlStrength]
      : '';

  const islands: SquareIslandOverlay[] = [];
  if (render.showPassedPawnRunway && ambient?.passedPawnRunwayIsland) {
    const isFriendly = ambient.passedPawnRunwayIsland.polarity === 'friendly';
    islands.push({
      id: 'passed-pawn-runway',
      geometry: ambient.passedPawnRunwayIsland.geometry,
      strokeColor: isFriendly ? 'rgba(56, 189, 248, 0.80)' : 'rgba(251, 146, 60, 0.80)',
      strokeWidth: 2.3,
      glowColor: isFriendly ? 'rgba(56, 189, 248, 0.34)' : 'rgba(251, 146, 60, 0.34)',
      inset: 2.2,
      cornerRadius: 8,
    });
  }
  if (render.showKingDangerIsland && ambient?.kingDangerIsland) {
    const highSeverity = ambient.kingDangerIsland.severity === 2;
    islands.push({
      id: 'king-danger',
      geometry: ambient.kingDangerIsland.geometry,
      strokeColor: highSeverity ? 'rgba(239, 68, 68, 0.74)' : 'rgba(248, 113, 113, 0.58)',
      strokeWidth: 2.4,
      strokeDasharray: '7 5',
      glowColor: highSeverity ? 'rgba(239, 68, 68, 0.56)' : 'rgba(239, 68, 68, 0.36)',
      inset: 2.2,
      cornerRadius: 8,
    });
  }

  const tints: string[] = [];
  if (render.showMateWash) tints.push('bg-red-600/18');
  if (render.showDragHangWash) tints.push('bg-rose-500/18');

  const outlines: SquareOutlineSpec[] = [];
  if (render.solidOutline !== 'none') {
    outlines.push({
      id: `solid-${render.solidOutline}`,
      color: SOLID_OUTLINE_COLORS[render.solidOutline],
      inset: 2,
      radius: 4,
      strokeWidth: 3.8,
    });
  }
  if (render.dashedOutline !== 'none') {
    const dashed = DASHED_OUTLINE_STYLES[render.dashedOutline];
    const nested = render.solidOutline !== 'none';
    outlines.push({
      id: `dashed-${render.dashedOutline}`,
      color: dashed.color,
      inset: nested ? 6.8 : 2.4,
      radius: nested ? 3 : 4,
      strokeWidth: 3.1,
      dasharray: dashed.dasharray,
      linecap: dashed.linecap,
      backingColor: '#171717',
      backingOpacity: 0.42,
      backingWidth: 4.6,
    });
  }

  return {
    square,
    boardOrientation,
    sdfWashUrl,
    fallbackWashClassName,
    islands,
    innerGlow: render.innerGlow !== 'none' ? INNER_GLOW_SHADOWS[render.innerGlow] : null,
    tints,
    radialMark:
      render.radialMark !== 'none' ? MINOTAUR_RADIAL_MARK_SPECS[render.radialMark].visual : null,
    outlines,
    hoverFrameColor: isHovered && soloFilter === null && settings.enabled ? '#7dd3fc' : null,
  };
}

/**
 * Translates Minotaur square badges, king shelter meter, and drag-preview SEE cues
 * into pure `@minotaur-chess/hud` `SquareOverlayProps`.
 */
export function buildSquareOverlayProps(params: {
  ambient: SquareAmbientModel | undefined;
  settings: HudLayerSettings;
  soloFilter: HudSoloFilter | null;
  legalMoveTarget: MoveLedgerEntry | undefined;
  isDragHoveredTarget: boolean;
  dragPreview: MovePreview | null;
}): SquareOverlayProps {
  const { ambient, settings, soloFilter, legalMoveTarget, isDragHoveredTarget, dragPreview } =
    params;
  const render = resolveSquareRenderState(ambient, settings, soloFilter, false);

  const badges: SquareCornerBadge[] = [];
  let bottomMeter: SquareBottomMeter | null = null;
  let centerDot: SquareCenterDot | null = null;
  let bottomPill: SquareBottomPill | null = null;

  if (render.showTokens && ambient) {
    if (ambient.constraintCount > 0) {
      badges.push({
        id: 'constraints',
        corner: 'top-left',
        icon: 'lock',
        text: ambient.constraintCount > 1 ? String(ambient.constraintCount) : undefined,
        className:
          'flex items-center gap-0.5 rounded bg-amber-950/90 px-1 py-0.5 text-[9px] font-bold leading-none text-amber-300 shadow ring-1 ring-amber-400/50',
        title: 'Tactical / positional constraint',
      });
    }

    if (ambient.kingMateIn1) {
      badges.push({
        id: 'mate-in-1',
        corner: 'top-right',
        text: 'M1',
        className:
          'rounded bg-red-600 px-1 py-0.5 font-mono text-[9px] font-extrabold leading-none text-white shadow',
        title: 'Enemy mate in 1 threat',
      });
    } else if (ambient.threatCount > 0) {
      badges.push({
        id: 'threats',
        corner: 'top-right',
        icon: 'sword',
        text: ambient.threatCount > 1 ? String(ambient.threatCount) : undefined,
        className:
          'flex items-center gap-0.5 rounded bg-rose-950/90 px-1 py-0.5 text-[9px] font-bold leading-none text-rose-300 shadow ring-1 ring-rose-400/60',
        title: 'Incoming tactical threat / exposure',
      });
    }

    if (ambient.assetCount > 0 && ambient.kingShelterPips === null) {
      badges.push({
        id: 'assets',
        corner: 'bottom-left',
        icon: 'shield',
        text: ambient.assetCount > 1 ? String(ambient.assetCount) : undefined,
        className:
          'flex items-center gap-0.5 rounded bg-emerald-950/88 px-1 py-0.5 text-[9px] font-bold leading-none text-emerald-300 shadow ring-1 ring-emerald-400/50',
        title: 'Positional asset / activity',
      });
    }

    if (ambient.kingShelterPips !== null) {
      bottomMeter = {
        filled: ambient.kingShelterPips,
        total: 3,
        label: ambient.kingDangerCp <= -20 ? String(ambient.kingDangerCp) : undefined,
        title: `King shelter ${ambient.kingShelterPips}/3`,
      };
    }
  }

  if (render.showDragIndicators && legalMoveTarget && !isDragHoveredTarget) {
    centerDot = {
      className: `rounded-full shadow ${
        legalMoveTarget.mate
          ? 'h-4 w-4 bg-amber-400/85 ring-2 ring-amber-100'
          : legalMoveTarget.dest_see_cp < 0
            ? 'h-3 w-3 bg-rose-500/75 ring-2 ring-rose-950/70'
            : legalMoveTarget.capture
              ? 'h-4 w-4 bg-emerald-400/75 ring-2 ring-emerald-950/70'
              : 'h-2.5 w-2.5 bg-emerald-300/65'
      }`,
    };
  }

  if (render.showDragIndicators && isDragHoveredTarget && dragPreview?.legal) {
    bottomPill = {
      text: legalMoveTarget?.mate
        ? 'MATE!'
        : dragPreview.dest_see_cp === 0
          ? 'SAFE'
          : `${formatSignedCp(dragPreview.dest_see_cp)} cp`,
      className: `rounded px-1.5 py-0.5 font-mono text-[9px] font-bold leading-none shadow ${
        legalMoveTarget?.mate
          ? 'bg-amber-500 text-neutral-950'
          : dragPreview.dest_see_cp < 0
            ? 'bg-rose-600 text-white'
            : dragPreview.dest_see_cp > 0
              ? 'bg-emerald-600 text-white'
              : 'bg-neutral-900/90 text-neutral-100 ring-1 ring-neutral-600'
      }`,
    };
  }

  return { badges, bottomMeter, centerDot, bottomPill };
}

export function telemetryToEvalSnapshot(
  telemetry: PositionTelemetry,
  overrideTotalCp?: number,
): EvalSnapshot {
  if (overrideTotalCp === undefined) {
    if (telemetry.status === 'checkmate') {
      const terminalOutcome: TerminalOutcome =
        telemetry.side_to_move === 'w' ? 'black-mate' : 'white-mate';
      return { scoreCp: null, scoreMate: null, terminalOutcome };
    }
    if (
      telemetry.status === 'stalemate' ||
      telemetry.status === 'insufficient' ||
      telemetry.status === 'fifty_move'
    ) {
      return { scoreCp: 0, scoreMate: null, terminalOutcome: 'draw' };
    }
  }

  return {
    scoreCp: overrideTotalCp ?? telemetry.summary.total_1ply_cp,
    scoreMate: null,
    terminalOutcome: null,
  };
}

export function buildMovesByFromSquare(
  telemetry: PositionTelemetry | null,
): Map<string, Map<string, MoveLedgerEntry>> {
  const byFrom = new Map<string, Map<string, MoveLedgerEntry>>();
  if (!telemetry) return byFrom;
  for (const mv of telemetry.moves) {
    const from = mv.uci.slice(0, 2);
    const to = mv.uci.slice(2, 4);
    let destMap = byFrom.get(from);
    if (!destMap) {
      destMap = new Map<string, MoveLedgerEntry>();
      byFrom.set(from, destMap);
    }
    const existing = destMap.get(to);
    if (!existing || mv.promotion === 'Q') {
      destMap.set(to, mv);
    }
  }
  return byFrom;
}

export function buildCandidateUci(
  telemetry: PositionTelemetry | null,
  from: string,
  to: string,
): string {
  const piece = telemetry?.pieces.find((p) => p.sq === from);
  if (piece?.type === 'P') {
    const destRank = to[1];
    if ((piece.color === 'w' && destRank === '8') || (piece.color === 'b' && destRank === '1')) {
      return `${from}${to}q`;
    }
  }
  return `${from}${to}`;
}

export function buildHoverLines(
  telemetry: PositionTelemetry | null,
  hoveredSquare: string | null,
  settings: HudLayerSettings,
  orientation: BoardOrientation = 'white',
): HudOverlayLine[] {
  if (!telemetry || !hoveredSquare || !settings.enabled || !settings.hoverSightlines) {
    return [];
  }

  const lines: HudOverlayLine[] = [];
  const piece = telemetry.pieces.find((p) => p.sq === hoveredSquare);
  const sqData = telemetry.squares.find((s) => s.sq === hoveredSquare);

  if (piece) {
    for (const atk of piece.tactics.attackers) {
      lines.push({
        id: `hover-atk-${atk}-${hoveredSquare}`,
        from: atk,
        to: hoveredSquare,
        color: '#f43f5e',
        kind: 'arrow',
        opacity: 0.88,
        strokeWidth: 10,
      });
    }
    for (const def of piece.tactics.defenders) {
      lines.push({
        id: `hover-def-${def}-${hoveredSquare}`,
        from: def,
        to: hoveredSquare,
        color: '#10b981',
        kind: 'line',
        opacity: 0.72,
        strokeWidth: 7,
      });
    }
    for (const xatk of piece.tactics.xray_attackers) {
      lines.push({
        id: `hover-xatk-${xatk}-${hoveredSquare}`,
        from: xatk,
        to: hoveredSquare,
        color: '#fb7185',
        kind: 'line',
        dashed: true,
        opacity: 0.55,
        strokeWidth: 6,
      });
    }
    for (const xdef of piece.tactics.xray_defenders) {
      lines.push({
        id: `hover-xdef-${xdef}-${hoveredSquare}`,
        from: xdef,
        to: hoveredSquare,
        color: '#34d399',
        kind: 'line',
        dashed: true,
        opacity: 0.5,
        strokeWidth: 5,
      });
    }
    if (piece.tactics.pin) {
      lines.push({
        id: `hover-pin-${piece.tactics.pin.pinner}-${piece.tactics.pin.target}`,
        from: piece.tactics.pin.pinner,
        to: piece.tactics.pin.target,
        color: '#f59e0b',
        kind: 'line',
        dashed: piece.tactics.pin.kind === 'rel',
        opacity: 0.88,
        strokeWidth: 9,
      });
    }
    for (const target of piece.tactics.sole_defender_of) {
      lines.push({
        id: `hover-sole-${hoveredSquare}-${target}`,
        from: hoveredSquare,
        to: target,
        color: '#fbbf24',
        kind: 'line',
        dashed: true,
        opacity: 0.85,
        strokeWidth: 7,
      });
    }
  } else if (sqData) {
    const whiteColor = orientation === 'white' ? '#34d399' : '#fb7185';
    const blackColor = orientation === 'white' ? '#fb7185' : '#34d399';
    for (const wAtk of sqData.attackers.w) {
      lines.push({
        id: `hover-sq-w-${wAtk}-${hoveredSquare}`,
        from: wAtk,
        to: hoveredSquare,
        color: whiteColor,
        kind: 'line',
        opacity: 0.65,
        strokeWidth: 6,
      });
    }
    for (const bAtk of sqData.attackers.b) {
      lines.push({
        id: `hover-sq-b-${bAtk}-${hoveredSquare}`,
        from: bAtk,
        to: hoveredSquare,
        color: blackColor,
        kind: 'line',
        opacity: 0.65,
        strokeWidth: 6,
      });
    }
  }

  return lines;
}

export function buildDragPreviewLines(
  dragFrom: string | null,
  hoveredSquare: string | null,
  preview: MovePreview | null,
  settings: HudLayerSettings,
): HudOverlayLine[] {
  if (!dragFrom || !hoveredSquare || dragFrom === hoveredSquare) {
    return [];
  }
  if (!settings.enabled || !settings.dragDiff) {
    return [
      {
        id: `drag-guide-${dragFrom}-${hoveredSquare}`,
        from: dragFrom,
        to: hoveredSquare,
        color: '#22c55e',
        kind: 'line',
        dashed: true,
        opacity: 0.65,
        strokeWidth: 6,
      },
    ];
  }

  const lines: HudOverlayLine[] = [];

  if (!preview || !preview.legal) {
    lines.push({
      id: `drag-guide-${dragFrom}-${hoveredSquare}`,
      from: dragFrom,
      to: hoveredSquare,
      color: '#737373',
      kind: 'line',
      dashed: true,
      opacity: 0.45,
      strokeWidth: 5,
    });
    return lines;
  }

  lines.push({
    id: `drag-move-${dragFrom}-${hoveredSquare}`,
    from: dragFrom,
    to: hoveredSquare,
    color: preview.dest_see_cp < 0 ? '#f43f5e' : '#22c55e',
    kind: 'line',
    dashed: true,
    opacity: 0.78,
    strokeWidth: 7,
  });

  for (const bd of preview.broken_defenses) {
    lines.push({
      id: `diff-broken-${bd.from}-${bd.to}`,
      from: bd.from,
      to: bd.to,
      color: '#ef4444',
      kind: 'line',
      dashed: true,
      opacity: 0.92,
      strokeWidth: 10,
    });
  }

  for (const na of preview.new_attacks) {
    lines.push({
      id: `diff-new-atk-${na.from}-${na.to}`,
      from: na.from,
      to: na.to,
      color: '#22c55e',
      kind: 'arrow',
      opacity: 0.85,
      strokeWidth: 10,
    });
  }

  for (const nd of preview.new_defenses) {
    lines.push({
      id: `diff-new-def-${nd.from}-${nd.to}`,
      from: nd.from,
      to: nd.to,
      color: '#14b8a6',
      kind: 'line',
      dashed: true,
      opacity: 0.7,
      strokeWidth: 6,
    });
  }

  for (const ul of preview.uncovered_lines) {
    lines.push({
      id: `diff-uncovered-${ul.slider}-${ul.to}`,
      from: ul.slider,
      to: ul.to,
      color: '#f59e0b',
      kind: 'arrow',
      opacity: 0.9,
      strokeWidth: 11,
    });
  }

  return lines;
}
