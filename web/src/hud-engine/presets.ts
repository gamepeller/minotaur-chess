import type { ParamValue } from '@minotaur-chess/hud';
import {
  buildDefaultParams,
  type HudPipelineConfig,
  MINOTAUR_TECHNIQUES,
  type TechniqueGroupId,
  type TechniqueRuntimeState,
} from './techniques';

export type HudPresetId =
  | 'lab'
  | 'tactics'
  | 'positional'
  | 'color-complex'
  | 'pawn-skeleton'
  | 'endgame'
  | 'active-recall'
  | 'quiet';

export interface HudPresetSpec {
  readonly id: HudPresetId;
  readonly label: string;
  readonly description: string;
  readonly enabled: boolean;
  readonly enabledTechniques: readonly string[];
  readonly paramOverrides?: Readonly<Record<string, Readonly<Record<string, ParamValue>>>>;
}

export const HUD_PRESETS: readonly HudPresetSpec[] = [
  {
    id: 'lab',
    label: 'Lab (Full 1-Ply)',
    description: 'Expressive full 1-ply telemetry, tactics, structure, bishops & dynamic overlays',
    enabled: true,
    enabledTechniques: [
      'territory.control',
      'tactics.urgent',
      'tactics.constraints',
      'tactics.radialMarks',
      'tactics.tokens',
      'tactics.rayMotifs',
      'tactics.blindSpots',
      'structure.kingDanger',
      'structure.passedRunways',
      'structure.terrain',
      'complex.bishops',
      'endgame.ruleOfSquare',
      'endgame.opposition',
      'dynamic.hoverRays',
      'dynamic.knightHops',
      'dynamic.dragDiff',
      'dynamic.maiaArrow',
      'dynamic.externalHighlight',
    ],
  },
  {
    id: 'tactics',
    label: 'Tactics',
    description:
      'Urgent alarms, pins, overload, SEE exposure, masked batteries, skewers & drag diffs',
    enabled: true,
    enabledTechniques: [
      'tactics.urgent',
      'tactics.constraints',
      'tactics.radialMarks',
      'tactics.tokens',
      'tactics.rayMotifs',
      'tactics.blindSpots',
      'structure.kingDanger',
      'dynamic.hoverRays',
      'dynamic.dragDiff',
      'dynamic.maiaArrow',
      'dynamic.externalHighlight',
    ],
  },
  {
    id: 'positional',
    label: 'Positional',
    description:
      'Control heatmap + frontline, space dots, outposts, holes, runways & bishop quality',
    enabled: true,
    enabledTechniques: [
      'territory.control',
      'territory.space',
      'structure.passedRunways',
      'structure.terrain',
      'complex.bishops',
      'dynamic.hoverRays',
      'dynamic.knightHops',
      'dynamic.maiaArrow',
      'dynamic.externalHighlight',
    ],
    paramOverrides: {
      'territory.control': { mode: 'both' },
    },
  },
  {
    id: 'color-complex',
    label: 'Color Complex',
    description: 'Light/Dark diagonal dominance, 45° weak hatches, clusters & Good/Bad Bishop rays',
    enabled: true,
    enabledTechniques: [
      'complex.colorComplex',
      'complex.bishops',
      'dynamic.hoverRays',
      'dynamic.dragDiff',
      'dynamic.maiaArrow',
      'dynamic.externalHighlight',
    ],
  },
  {
    id: 'pawn-skeleton',
    label: 'Pawn Skeleton',
    description: 'Dims non-pawns to isolate chains, weak pawns, passed runways & outposts/holes',
    enabled: true,
    enabledTechniques: [
      'structure.pawnSkeleton',
      'structure.passedRunways',
      'structure.terrain',
      'dynamic.hoverRays',
      'dynamic.maiaArrow',
      'dynamic.externalHighlight',
    ],
  },
  {
    id: 'endgame',
    label: 'Endgame',
    description:
      'Rule of the Square, promotion clocks, unstoppable passers, opposition & key squares',
    enabled: true,
    enabledTechniques: [
      'endgame.ruleOfSquare',
      'endgame.opposition',
      'structure.passedRunways',
      'tactics.urgent',
      'dynamic.hoverRays',
      'dynamic.dragDiff',
      'dynamic.maiaArrow',
      'dynamic.externalHighlight',
    ],
  },
  {
    id: 'active-recall',
    label: 'Active Recall',
    description: 'Minimal board at rest so you read the position first — hold Tab/C/P/L/E to peek!',
    enabled: true,
    enabledTechniques: ['dynamic.maiaArrow', 'dynamic.externalHighlight'],
  },
  {
    id: 'quiet',
    label: 'Quiet Play',
    description: 'Clean resting board (hover-to-solo in Shader Lab / Visual Key still works)',
    enabled: false,
    enabledTechniques: [],
  },
] as const;

export const HUD_PRESET_BY_ID: Readonly<Record<HudPresetId, HudPresetSpec>> = Object.fromEntries(
  HUD_PRESETS.map((p) => [p.id, p]),
) as Record<HudPresetId, HudPresetSpec>;

export function createHudConfigFromPreset(presetId: HudPresetId = 'lab'): HudPipelineConfig {
  const preset = HUD_PRESET_BY_ID[presetId] ?? HUD_PRESET_BY_ID.lab;
  const enabledSet = new Set(preset.enabledTechniques);
  const techniques: Record<string, TechniqueRuntimeState> = {};

  for (const tech of MINOTAUR_TECHNIQUES) {
    const params = buildDefaultParams(tech);
    const overrides = preset.paramOverrides?.[tech.id];
    if (overrides) {
      Object.assign(params, overrides);
    }
    techniques[tech.id] = {
      enabled: enabledSet.has(tech.id),
      params,
    };
  }

  return {
    enabled: preset.enabled,
    activePresetId: preset.id,
    techniques,
  };
}

export const DEFAULT_HUD_PIPELINE_CONFIG: HudPipelineConfig = createHudConfigFromPreset('lab');

export function deriveActivePresetId(config: HudPipelineConfig): HudPresetId | 'custom' {
  if (!config.enabled) return 'quiet';
  for (const preset of HUD_PRESETS) {
    if (!preset.enabled) continue;
    const enabledSet = new Set(preset.enabledTechniques);
    const match = MINOTAUR_TECHNIQUES.every((tech) => {
      const state = config.techniques[tech.id];
      if (!state) return false;
      if (state.enabled !== enabledSet.has(tech.id)) return false;
      const expectedParams = {
        ...buildDefaultParams(tech),
        ...(preset.paramOverrides?.[tech.id] ?? {}),
      };
      return tech.params.every((p) => state.params[p.name] === expectedParams[p.name]);
    });
    if (match) return preset.id;
  }
  return 'custom';
}

export function setHudMasterEnabledInConfig(
  config: HudPipelineConfig,
  enabled: boolean,
): HudPipelineConfig {
  const next: HudPipelineConfig = { ...config, enabled };
  return { ...next, activePresetId: deriveActivePresetId(next) };
}

export function toggleTechniqueInConfig(
  config: HudPipelineConfig,
  techniqueId: string,
): HudPipelineConfig {
  const prev = config.techniques[techniqueId];
  if (!prev) return config;
  const next: HudPipelineConfig = {
    ...config,
    techniques: {
      ...config.techniques,
      [techniqueId]: { ...prev, enabled: !prev.enabled },
    },
  };
  return { ...next, activePresetId: deriveActivePresetId(next) };
}

export function setTechniqueGroupEnabledInConfig(
  config: HudPipelineConfig,
  groupId: TechniqueGroupId,
  enabled: boolean,
): HudPipelineConfig {
  const nextTechs: Record<string, TechniqueRuntimeState> = { ...config.techniques };
  for (const tech of MINOTAUR_TECHNIQUES) {
    if (tech.group === groupId) {
      const prev = nextTechs[tech.id] ?? {
        enabled: tech.defaultEnabled,
        params: buildDefaultParams(tech),
      };
      nextTechs[tech.id] = { ...prev, enabled };
    }
  }
  const next: HudPipelineConfig = { ...config, techniques: nextTechs };
  return { ...next, activePresetId: deriveActivePresetId(next) };
}

export function setTechniqueParamInConfig(
  config: HudPipelineConfig,
  techniqueId: string,
  paramName: string,
  value: ParamValue,
): HudPipelineConfig {
  const prev = config.techniques[techniqueId];
  if (!prev) return config;
  const next: HudPipelineConfig = {
    ...config,
    techniques: {
      ...config.techniques,
      [techniqueId]: {
        ...prev,
        params: { ...prev.params, [paramName]: value },
      },
    },
  };
  return { ...next, activePresetId: deriveActivePresetId(next) };
}
