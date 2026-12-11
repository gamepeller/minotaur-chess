import {
  formatSignedCp,
  type BoardOrientation,
  type SdfWashMode,
  type SquareBottomMeter,
  type SquareBottomPill,
  type SquareCenterDot,
  type SquareCornerBadge,
  type SquareOutlineSpec,
  type SquareOverlayProps,
  type SquareUnderlayProps,
} from '@minotaur-chess/hud';
import type { MoveLedgerEntry, MovePreview, PositionTelemetry } from '@minotaur-chess/telemetry';
import {
  buildDragPreviewLines,
  buildHoverLines,
  INNER_GLOW_SHADOWS,
  MINOTAUR_RADIAL_MARK_SPECS,
  type DashedOutlineKind,
  type HudLayerSettings,
  type HudSoloFilter,
  type InnerGlowKind,
  type RadialMarkKind,
  type SolidOutlineKind,
  type SquareAmbientModel,
} from './hudAdapter';

export type HudLayerGroupId = 'wash' | 'structures' | 'outlines' | 'terrain' | 'tokens' | 'dynamic';

export type HudCueId =
  | 'wash.friendly'
  | 'wash.enemy'
  | 'structure.kingDanger'
  | 'structure.passedRunway'
  | 'outline.urgent'
  | 'outline.pin'
  | 'outline.exposed'
  | 'glow.outpost'
  | 'glow.hole'
  | 'radial.boost'
  | 'radial.strike'
  | 'tokens.ambient'
  | 'dynamic.hoverRays'
  | 'dynamic.dragDiff';

export type HudPresetId = '1ply-facts' | 'tactics' | 'positional' | 'clean';

export type HudCueSwatchKind =
  | 'wash-friendly'
  | 'wash-enemy'
  | 'island-king-danger'
  | 'island-runway'
  | 'outline-urgent'
  | 'outline-pin'
  | 'outline-exposed'
  | 'glow-outpost'
  | 'glow-hole'
  | 'radial-boost'
  | 'radial-strike'
  | 'tokens-badges'
  | 'dynamic-rays'
  | 'dynamic-diff';

export interface HudLayerGroupSpec {
  id: HudLayerGroupId;
  label: string;
  description: string;
  soloFilter: HudSoloFilter | null;
}

export interface HudCueSpec {
  id: HudCueId;
  group: HudLayerGroupId;
  label: string;
  detail?: string;
  description: string;
  defaultEnabled: boolean;
  showInLegend: boolean;
  soloFilter: HudSoloFilter | null;
  swatch: HudCueSwatchKind;
}

export type HudCueVisibility = Record<HudCueId, boolean>;

export interface HudPresetSpec {
  id: HudPresetId;
  label: string;
  description: string;
  enabled: boolean;
  cues: HudCueVisibility;
}

export interface HudConfig {
  enabled: boolean;
  activePresetId: HudPresetId | 'custom';
  cues: HudCueVisibility;
}

export const HUD_LAYER_GROUPS: readonly HudLayerGroupSpec[] = [
  {
    id: 'wash',
    label: 'Net Control Wash',
    description: 'SDF-smoothed friendly vs. enemy square control field',
    soloFilter: { kind: 'layer', layer: 'wash' },
  },
  {
    id: 'structures',
    label: 'Multi-Square Islands',
    description: 'King danger zones and passed pawn promotion runways',
    soloFilter: { kind: 'layer', layer: 'highlights' },
  },
  {
    id: 'outlines',
    label: 'Tactical Outlines',
    description: 'Solid urgent alarms (hanging / M1) and nested dashed constraints',
    soloFilter: { kind: 'outline', group: 'all' },
  },
  {
    id: 'terrain',
    label: 'Terrain & Radial Marks',
    description: 'Square structure inner glows and sharp piece/tactical radial marks',
    soloFilter: null,
  },
  {
    id: 'tokens',
    label: 'Corner Tokens',
    description: 'Piece constraint/threat/asset badges and king shelter pips',
    soloFilter: { kind: 'layer', layer: 'tokens' },
  },
  {
    id: 'dynamic',
    label: 'Hover & Drag Overlays',
    description: 'Interactive sightlines on hover and 1-ply SEE/tether diffs while dragging',
    soloFilter: null,
  },
] as const;

export const HUD_CUES: readonly HudCueSpec[] = [
  {
    id: 'wash.friendly',
    group: 'wash',
    label: 'Friendly control',
    description: 'Squares controlled by the bottom player side',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'control', polarity: 'friendly' },
    swatch: 'wash-friendly',
  },
  {
    id: 'wash.enemy',
    group: 'wash',
    label: 'Enemy control',
    description: 'Squares controlled by the opposing side',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'control', polarity: 'enemy' },
    swatch: 'wash-enemy',
  },
  {
    id: 'structure.kingDanger',
    group: 'structures',
    label: 'King danger zone',
    description: 'Active multi-square perimeter around an attacked king ring',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'structure', group: 'king-danger' },
    swatch: 'island-king-danger',
  },
  {
    id: 'structure.passedRunway',
    group: 'structures',
    label: 'Passed pawn runway',
    detail: 'Sky / Orange',
    description: 'Promotion path ahead of passed pawns',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'structure', group: 'runway' },
    swatch: 'island-runway',
  },
  {
    id: 'outline.urgent',
    group: 'outlines',
    label: 'Hanging / M1',
    description: 'Solid red/rose outline for undefended hanging pieces and mate-in-1 alarms',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'outline', group: 'urgent' },
    swatch: 'outline-urgent',
  },
  {
    id: 'outline.pin',
    group: 'outlines',
    label: 'Pin / Overloaded',
    description: 'Dashed amber outline for absolute/relative pins and overloaded defenders',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'outline', group: 'pin' },
    swatch: 'outline-pin',
  },
  {
    id: 'outline.exposed',
    group: 'outlines',
    label: 'Exposed SEE',
    description: 'Dotted rose outline for defended pieces with negative static exchange exposure',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'outline', group: 'exposed' },
    swatch: 'outline-exposed',
  },
  {
    id: 'glow.outpost',
    group: 'terrain',
    label: 'Supported outpost',
    description: 'Soft amber/orange inner glow on pawn-supported outpost squares',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'glow', group: 'outpost' },
    swatch: 'glow-outpost',
  },
  {
    id: 'glow.hole',
    group: 'terrain',
    label: 'Weak hole',
    description: 'Soft violet inner glow on structural pawn holes',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'glow', group: 'hole' },
    swatch: 'glow-hole',
  },
  {
    id: 'radial.boost',
    group: 'terrain',
    label: MINOTAUR_RADIAL_MARK_SPECS.boost.label,
    detail: MINOTAUR_RADIAL_MARK_SPECS.boost.detail,
    description: '4-way emerald chevron mark on pieces well above base material value',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'radial-mark', mark: 'boost' },
    swatch: 'radial-boost',
  },
  {
    id: 'radial.strike',
    group: 'terrain',
    label: MINOTAUR_RADIAL_MARK_SPECS.strike.label,
    detail: MINOTAUR_RADIAL_MARK_SPECS.strike.detail,
    description: '4-way rose bolt mark on pieces facing losing SEE or X-ray strikes',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'radial-mark', mark: 'strike' },
    swatch: 'radial-strike',
  },
  {
    id: 'tokens.ambient',
    group: 'tokens',
    label: 'Piece tokens & shelter',
    detail: 'Lock / Sword / Star',
    description: 'Corner counts for Ariadne constraints, threats, assets, and king shelter pips',
    defaultEnabled: true,
    showInLegend: true,
    soloFilter: { kind: 'layer', layer: 'tokens' },
    swatch: 'tokens-badges',
  },
  {
    id: 'dynamic.hoverRays',
    group: 'dynamic',
    label: 'Hover sightlines',
    description: 'Direct attacks, defenses, pins, and X-ray rays on the hovered square',
    defaultEnabled: true,
    showInLegend: false,
    soloFilter: null,
    swatch: 'dynamic-rays',
  },
  {
    id: 'dynamic.dragDiff',
    group: 'dynamic',
    label: 'Drag preview diff',
    description: 'Destination SEE, broken defense tethers, and newly hanging pieces mid-drag',
    defaultEnabled: true,
    showInLegend: false,
    soloFilter: null,
    swatch: 'dynamic-diff',
  },
] as const;

export const HUD_CUE_IDS: readonly HudCueId[] = HUD_CUES.map((c) => c.id);

export const HUD_CUE_BY_ID: Readonly<Record<HudCueId, HudCueSpec>> = Object.fromEntries(
  HUD_CUES.map((c) => [c.id, c]),
) as Record<HudCueId, HudCueSpec>;

function makeCueMap(enabledIds: readonly HudCueId[]): HudCueVisibility {
  const set = new Set<HudCueId>(enabledIds);
  const out = {} as HudCueVisibility;
  for (const cue of HUD_CUES) {
    out[cue.id] = set.has(cue.id);
  }
  return out;
}

const ALL_CUES_ENABLED: HudCueVisibility = makeCueMap(HUD_CUE_IDS);

export const HUD_PRESETS: readonly HudPresetSpec[] = [
  {
    id: '1ply-facts',
    label: '1-Ply Facts',
    description: 'Full 1-ply tactical, structural, and territory telemetry HUD',
    enabled: true,
    cues: ALL_CUES_ENABLED,
  },
  {
    id: 'tactics',
    label: 'Tactics',
    description: 'Hanging, pins, SEE exposure, king danger, strike marks, rays, and drag diffs',
    enabled: true,
    cues: makeCueMap([
      'structure.kingDanger',
      'outline.urgent',
      'outline.pin',
      'outline.exposed',
      'radial.strike',
      'tokens.ambient',
      'dynamic.hoverRays',
      'dynamic.dragDiff',
    ]),
  },
  {
    id: 'positional',
    label: 'Positional',
    description: 'Territory wash, passed pawn runways, outposts, holes, boosted pieces, and rays',
    enabled: true,
    cues: makeCueMap([
      'wash.friendly',
      'wash.enemy',
      'structure.passedRunway',
      'glow.outpost',
      'glow.hole',
      'radial.boost',
      'dynamic.hoverRays',
    ]),
  },
  {
    id: 'clean',
    label: 'Clean Board',
    description: 'Bare board at rest (hover-to-solo in Visual Key still works)',
    enabled: false,
    cues: ALL_CUES_ENABLED,
  },
] as const;

export const HUD_PRESET_BY_ID: Readonly<Record<HudPresetId, HudPresetSpec>> = Object.fromEntries(
  HUD_PRESETS.map((p) => [p.id, p]),
) as Record<HudPresetId, HudPresetSpec>;

export function createHudConfigFromPreset(presetId: HudPresetId = '1ply-facts'): HudConfig {
  const preset = HUD_PRESET_BY_ID[presetId] ?? HUD_PRESET_BY_ID['1ply-facts'];
  return {
    enabled: preset.enabled,
    activePresetId: preset.id,
    cues: { ...preset.cues },
  };
}

export const DEFAULT_HUD_CONFIG: HudConfig = createHudConfigFromPreset('1ply-facts');

export function deriveActivePresetId(enabled: boolean, cues: HudCueVisibility): HudPresetId | 'custom' {
  if (!enabled) {
    return 'clean';
  }
  for (const preset of HUD_PRESETS) {
    if (!preset.enabled) continue;
    if (HUD_CUE_IDS.every((id) => cues[id] === preset.cues[id])) {
      return preset.id;
    }
  }
  return 'custom';
}

export function setHudEnabled(config: HudConfig, enabled: boolean): HudConfig {
  return {
    enabled,
    cues: { ...config.cues },
    activePresetId: deriveActivePresetId(enabled, config.cues),
  };
}

export function toggleHudCue(config: HudConfig, cueId: HudCueId): HudConfig {
  const cues: HudCueVisibility = {
    ...config.cues,
    [cueId]: !config.cues[cueId],
  };
  return {
    enabled: config.enabled,
    cues,
    activePresetId: deriveActivePresetId(config.enabled, cues),
  };
}

export function setHudGroupEnabled(
  config: HudConfig,
  groupId: HudLayerGroupId,
  enabled: boolean,
): HudConfig {
  const cues: HudCueVisibility = { ...config.cues };
  for (const cue of HUD_CUES) {
    if (cue.group === groupId) {
      cues[cue.id] = enabled;
    }
  }
  return {
    enabled: config.enabled,
    cues,
    activePresetId: deriveActivePresetId(config.enabled, cues),
  };
}

export function getHudGroupState(
  config: HudConfig,
  groupId: HudLayerGroupId,
): 'all' | 'some' | 'none' {
  const groupCues = HUD_CUES.filter((c) => c.group === groupId);
  const onCount = groupCues.filter((c) => config.cues[c.id]).length;
  if (onCount === 0) return 'none';
  if (onCount === groupCues.length) return 'all';
  return 'some';
}

export function sanitizeHudConfig(raw: unknown): HudConfig {
  if (!raw || typeof raw !== 'object') {
    return createHudConfigFromPreset('1ply-facts');
  }
  const obj = raw as Record<string, unknown>;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;
  const rawCues = (obj.cues && typeof obj.cues === 'object'
    ? obj.cues
    : {}) as Record<string, unknown>;
  const cues = {} as HudCueVisibility;
  for (const cue of HUD_CUES) {
    const val = rawCues[cue.id];
    cues[cue.id] = typeof val === 'boolean' ? val : cue.defaultEnabled;
  }
  return {
    enabled,
    cues,
    activePresetId: deriveActivePresetId(enabled, cues),
  };
}

export function hudConfigToLegacySettings(config: HudConfig): HudLayerSettings {
  return {
    enabled: config.enabled,
    ambientTokens: config.cues['tokens.ambient'],
    tileWash: config.cues['wash.friendly'] || config.cues['wash.enemy'],
    tileHighlights:
      config.cues['structure.kingDanger'] ||
      config.cues['structure.passedRunway'] ||
      config.cues['outline.urgent'] ||
      config.cues['outline.pin'] ||
      config.cues['outline.exposed'] ||
      config.cues['glow.outpost'] ||
      config.cues['glow.hole'] ||
      config.cues['radial.boost'] ||
      config.cues['radial.strike'],
    hoverSightlines: config.cues['dynamic.hoverRays'],
    dragDiff: config.cues['dynamic.dragDiff'],
  };
}

export function resolveSdfWashModeFromConfig(
  config: HudConfig,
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
  if (!config.enabled) {
    return 'none';
  }
  const friendly = config.cues['wash.friendly'];
  const enemy = config.cues['wash.enemy'];
  if (friendly && enemy) return 'both';
  if (friendly) return 'positive';
  if (enemy) return 'negative';
  return 'none';
}

const CONTROL_FALLBACK_WASH_CLASSES = {
  neutral: { 0: '', 1: '', 2: '' },
  friendly: { 0: '', 1: 'bg-emerald-500/10', 2: 'bg-emerald-500/18' },
  enemy: { 0: '', 1: 'bg-rose-500/10', 2: 'bg-rose-500/18' },
} as const;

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

export interface GranularSquareRenderState {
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

const EMPTY_GRANULAR_STATE: GranularSquareRenderState = {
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

export function resolveGranularSquareRenderState(
  ambient: SquareAmbientModel | undefined,
  config: HudConfig,
  soloFilter: HudSoloFilter | null,
  isNewlyHangingInDrag = false,
): GranularSquareRenderState {
  if (!ambient) {
    return EMPTY_GRANULAR_STATE;
  }

  if (soloFilter !== null) {
    switch (soloFilter.kind) {
      case 'layer':
        if (soloFilter.layer === 'tokens') {
          return { ...EMPTY_GRANULAR_STATE, showTokens: true };
        }
        if (soloFilter.layer === 'wash') {
          return {
            ...EMPTY_GRANULAR_STATE,
            showControlWash: ambient.controlPolarity !== 'neutral',
          };
        }
        return {
          ...EMPTY_GRANULAR_STATE,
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
          ...EMPTY_GRANULAR_STATE,
          showControlWash: ambient.controlPolarity === soloFilter.polarity,
        };
      case 'structure':
        return soloFilter.group === 'king-danger'
          ? { ...EMPTY_GRANULAR_STATE, showKingDangerIsland: ambient.kingDangerIsland !== null }
          : {
              ...EMPTY_GRANULAR_STATE,
              showPassedPawnRunway: ambient.passedPawnRunwayIsland !== null,
            };
      case 'outline': {
        if (soloFilter.group === 'urgent') {
          return {
            ...EMPTY_GRANULAR_STATE,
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
            ...EMPTY_GRANULAR_STATE,
            dashedOutline: isPinOrOverload ? ambient.dashedOutline : 'none',
          };
        }
        if (soloFilter.group === 'exposed') {
          return {
            ...EMPTY_GRANULAR_STATE,
            dashedOutline: ambient.dashedOutline === 'exposed' ? 'exposed' : 'none',
          };
        }
        return {
          ...EMPTY_GRANULAR_STATE,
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
            ...EMPTY_GRANULAR_STATE,
            innerGlow: isOutpost ? ambient.innerGlow : 'none',
          };
        }
        return {
          ...EMPTY_GRANULAR_STATE,
          innerGlow: ambient.innerGlow === 'hole' ? 'hole' : 'none',
        };
      }
      case 'radial-mark':
        return {
          ...EMPTY_GRANULAR_STATE,
          radialMark: ambient.radialMark === soloFilter.mark ? soloFilter.mark : 'none',
        };
    }
  }

  if (!config.enabled) {
    return EMPTY_GRANULAR_STATE;
  }

  const { cues } = config;
  const dragHighlightActive = isNewlyHangingInDrag && cues['dynamic.dragDiff'];

  const showControlWash =
    (ambient.controlPolarity === 'friendly' && cues['wash.friendly']) ||
    (ambient.controlPolarity === 'enemy' && cues['wash.enemy']);

  const solidOutline: SolidOutlineKind =
    cues['outline.urgent'] && ambient.solidOutline === 'mate'
      ? 'mate'
      : dragHighlightActive
        ? 'hanging'
        : cues['outline.urgent']
          ? ambient.solidOutline
          : 'none';

  let dashedOutline: DashedOutlineKind = 'none';
  if (ambient.dashedOutline === 'exposed') {
    dashedOutline = cues['outline.exposed'] ? 'exposed' : 'none';
  } else if (ambient.dashedOutline !== 'none') {
    dashedOutline = cues['outline.pin'] ? ambient.dashedOutline : 'none';
  }

  let innerGlow: InnerGlowKind = 'none';
  if (ambient.innerGlow === 'hole') {
    innerGlow = cues['glow.hole'] ? 'hole' : 'none';
  } else if (ambient.innerGlow !== 'none') {
    innerGlow = cues['glow.outpost'] ? ambient.innerGlow : 'none';
  }

  let radialMark: RadialMarkKind = 'none';
  if (dragHighlightActive) {
    radialMark = 'strike';
  } else if (ambient.radialMark === 'boost' && cues['radial.boost']) {
    radialMark = 'boost';
  } else if (ambient.radialMark === 'strike' && cues['radial.strike']) {
    radialMark = 'strike';
  }

  return {
    showControlWash,
    showKingDangerIsland: cues['structure.kingDanger'] && ambient.kingDangerIsland !== null,
    showPassedPawnRunway: cues['structure.passedRunway'] && ambient.passedPawnRunwayIsland !== null,
    solidOutline,
    dashedOutline,
    innerGlow,
    radialMark,
    showMateWash: solidOutline === 'mate',
    showDragHangWash: dragHighlightActive && solidOutline !== 'mate',
    showTokens: cues['tokens.ambient'],
    showDragIndicators: cues['dynamic.dragDiff'],
  };
}

export function buildSquareUnderlayPropsFromConfig(params: {
  square: string;
  boardOrientation: BoardOrientation;
  sdfWashUrl: string | null;
  hasBoardWideSdfWash?: boolean;
  ambient: SquareAmbientModel | undefined;
  config: HudConfig;
  soloFilter: HudSoloFilter | null;
  isHovered: boolean;
  isNewlyHangingInDrag: boolean;
}): SquareUnderlayProps {
  const {
    square,
    boardOrientation,
    sdfWashUrl,
    hasBoardWideSdfWash = false,
    ambient,
    config,
    soloFilter,
    isHovered,
    isNewlyHangingInDrag,
  } = params;

  const render = resolveGranularSquareRenderState(ambient, config, soloFilter, isNewlyHangingInDrag);

  const fallbackWashClassName =
    render.showControlWash && ambient && !hasBoardWideSdfWash
      ? CONTROL_FALLBACK_WASH_CLASSES[ambient.controlPolarity][ambient.controlStrength]
      : '';

  const islands = [];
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
    hoverFrameColor: isHovered && soloFilter === null && config.enabled ? '#7dd3fc' : null,
  };
}

export function buildSquareOverlayPropsFromConfig(params: {
  ambient: SquareAmbientModel | undefined;
  config: HudConfig;
  soloFilter: HudSoloFilter | null;
  legalMoveTarget: MoveLedgerEntry | undefined;
  isDragHoveredTarget: boolean;
  dragPreview: MovePreview | null;
}): SquareOverlayProps {
  const { ambient, config, soloFilter, legalMoveTarget, isDragHoveredTarget, dragPreview } = params;
  const render = resolveGranularSquareRenderState(ambient, config, soloFilter, false);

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

export function buildHoverLinesFromConfig(
  telemetry: PositionTelemetry | null,
  hoveredSquare: string | null,
  config: HudConfig,
  boardOrientation: BoardOrientation = 'white',
) {
  return buildHoverLines(
    telemetry,
    hoveredSquare,
    hudConfigToLegacySettings(config),
    boardOrientation,
  );
}

export function buildDragPreviewLinesFromConfig(
  dragFrom: string,
  hoveredSquare: string,
  dragPreview: MovePreview | null,
  config: HudConfig,
) {
  return buildDragPreviewLines(
    dragFrom,
    hoveredSquare,
    dragPreview,
    hudConfigToLegacySettings(config),
  );
}
