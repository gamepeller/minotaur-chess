import type { ParamValue, PipelineConfigSnapshot, TechniqueSpec } from '@minotaur-chess/hud';
import { COLOR_COMPLEX_TECHNIQUES } from './colorComplex';
import { DYNAMIC_TECHNIQUES } from './dynamic';
import { ENDGAME_TECHNIQUES } from './endgame';
import { STRUCTURE_TECHNIQUES } from './structure';
import { TACTICS_TECHNIQUES } from './tactics';
import { TERRITORY_TECHNIQUES } from './territory';

export type TechniqueGroupId =
  | 'territory'
  | 'tactics'
  | 'structure'
  | 'colorComplex'
  | 'endgame'
  | 'dynamic';

export interface TechniqueGroupSpec {
  readonly id: TechniqueGroupId;
  readonly label: string;
  readonly description: string;
}

export const TECHNIQUE_GROUPS: readonly TechniqueGroupSpec[] = [
  {
    id: 'territory',
    label: 'Territory & Space',
    description: 'Smooth bipolar control diffusion, frontline iso-contour, and space dots',
  },
  {
    id: 'tactics',
    label: 'Tactics & Signals',
    description:
      'Auto-nested urgent/constraint frames, radial marks, 7-anchor tokens, batteries, skewers & blind spots',
  },
  {
    id: 'structure',
    label: 'Structure & Skeleton',
    description:
      'King danger SDF islands, passed runways, outposts, holes, and Pawn Skeleton isolation',
  },
  {
    id: 'colorComplex',
    label: 'Color Complexes & Bishops',
    description:
      'Light/Dark diagonal dominance, Retina 45° weak hatches, clusters & bishop clash/target rays',
  },
  {
    id: 'endgame',
    label: 'Endgame Geometry',
    description: 'Rule of the Square, promotion clocks, opposition, and pawn-endgame key squares',
  },
  {
    id: 'dynamic',
    label: 'Interactive Hover & Drag',
    description: 'Hover sightlines, Knight-hop BFS map, Into-the-Breach drag diffs & Maia arrows',
  },
] as const;

export const MINOTAUR_TECHNIQUES: readonly TechniqueSpec[] = [
  ...TERRITORY_TECHNIQUES,
  ...TACTICS_TECHNIQUES,
  ...STRUCTURE_TECHNIQUES,
  ...COLOR_COMPLEX_TECHNIQUES,
  ...ENDGAME_TECHNIQUES,
  ...DYNAMIC_TECHNIQUES,
];

export const MINOTAUR_TECHNIQUE_IDS: readonly string[] = MINOTAUR_TECHNIQUES.map((t) => t.id);

export const MINOTAUR_TECHNIQUE_BY_ID: Readonly<Record<string, TechniqueSpec>> = Object.fromEntries(
  MINOTAUR_TECHNIQUES.map((t) => [t.id, t]),
);

export interface TechniqueRuntimeState {
  readonly enabled: boolean;
  readonly params: Readonly<Record<string, ParamValue>>;
}

export interface HudPipelineConfig {
  readonly enabled: boolean;
  readonly activePresetId: string;
  readonly techniques: Readonly<Record<string, TechniqueRuntimeState>>;
}

export function buildDefaultParams(tech: TechniqueSpec): Record<string, ParamValue> {
  const out: Record<string, ParamValue> = {};
  for (const p of tech.params) {
    out[p.name] = p.default;
  }
  return out;
}

export function buildEnabledTechniqueMap(
  config: HudPipelineConfig,
): Readonly<Record<string, boolean>> {
  const out: Record<string, boolean> = {};
  for (const tech of MINOTAUR_TECHNIQUES) {
    out[tech.id] = config.techniques[tech.id]?.enabled ?? tech.defaultEnabled;
  }
  return out;
}

export function buildParamOverridesMap(
  config: HudPipelineConfig,
): Readonly<Record<string, Readonly<Record<string, ParamValue>>>> {
  const out: Record<string, Readonly<Record<string, ParamValue>>> = {};
  for (const tech of MINOTAUR_TECHNIQUES) {
    const state = config.techniques[tech.id];
    if (state) {
      out[tech.id] = state.params;
    }
  }
  return out;
}

export function getTechniqueGroupState(
  config: HudPipelineConfig,
  groupId: TechniqueGroupId,
): 'all' | 'some' | 'none' {
  const items = MINOTAUR_TECHNIQUES.filter((t) => t.group === groupId);
  const onCount = items.filter((t) => config.techniques[t.id]?.enabled ?? t.defaultEnabled).length;
  if (onCount === 0) return 'none';
  if (onCount === items.length) return 'all';
  return 'some';
}

export function serializeHudPipelineConfig(config: HudPipelineConfig): string {
  const snapshot: PipelineConfigSnapshot = {
    schemaVersion: 1,
    masterEnabled: config.enabled,
    activePresetId: config.activePresetId,
    techniques: Object.fromEntries(
      MINOTAUR_TECHNIQUES.map((tech) => {
        const cur = config.techniques[tech.id];
        return [
          tech.id,
          {
            enabled: cur?.enabled ?? tech.defaultEnabled,
            ...(tech.params.length > 0 ? { params: cur?.params ?? buildDefaultParams(tech) } : {}),
          },
        ];
      }),
    ),
  };
  return JSON.stringify(snapshot, null, 2);
}

export function sanitizeHudPipelineConfig(raw: unknown): HudPipelineConfig {
  const fallback = (): HudPipelineConfig => ({
    enabled: true,
    activePresetId: 'lab',
    techniques: Object.fromEntries(
      MINOTAUR_TECHNIQUES.map((t) => [
        t.id,
        { enabled: t.defaultEnabled, params: buildDefaultParams(t) },
      ]),
    ),
  });

  if (!raw || typeof raw !== 'object') return fallback();
  const obj = raw as Record<string, unknown>;
  const enabled =
    typeof obj.masterEnabled === 'boolean'
      ? obj.masterEnabled
      : typeof obj.enabled === 'boolean'
        ? obj.enabled
        : true;
  const rawTechs = (
    obj.techniques && typeof obj.techniques === 'object' ? obj.techniques : {}
  ) as Record<string, unknown>;

  const techniques: Record<string, TechniqueRuntimeState> = {};
  for (const tech of MINOTAUR_TECHNIQUES) {
    const entry = rawTechs[tech.id];
    const entryObj = entry && typeof entry === 'object' ? (entry as Record<string, unknown>) : null;
    const techEnabled =
      entryObj && typeof entryObj.enabled === 'boolean' ? entryObj.enabled : tech.defaultEnabled;

    const params = buildDefaultParams(tech);
    const rawParams =
      entryObj?.params && typeof entryObj.params === 'object'
        ? (entryObj.params as Record<string, unknown>)
        : null;
    if (rawParams) {
      for (const schema of tech.params) {
        const val = rawParams[schema.name];
        if (schema.kind === 'bool' && typeof val === 'boolean') {
          params[schema.name] = val;
        } else if (schema.kind === 'range' && typeof val === 'number' && Number.isFinite(val)) {
          params[schema.name] = Math.min(schema.max, Math.max(schema.min, val));
        } else if (
          schema.kind === 'enum' &&
          typeof val === 'string' &&
          schema.options.some((o) => o.value === val)
        ) {
          params[schema.name] = val;
        } else if (schema.kind === 'color' && typeof val === 'string' && val.length > 0) {
          params[schema.name] = val;
        }
      }
    }

    techniques[tech.id] = { enabled: techEnabled, params };
  }

  return {
    enabled,
    activePresetId: typeof obj.activePresetId === 'string' ? obj.activePresetId : 'custom',
    techniques,
  };
}

export function parseHudPipelineConfigJson(
  jsonText: string,
): { ok: true; config: HudPipelineConfig } | { ok: false; error: string } {
  try {
    const parsed: unknown = JSON.parse(jsonText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Shader preset JSON must be an object.' };
    }
    const obj = parsed as Record<string, unknown>;
    if (!obj.techniques || typeof obj.techniques !== 'object') {
      return { ok: false, error: 'Missing "techniques" map in shader preset JSON.' };
    }
    const sanitized = sanitizeHudPipelineConfig(parsed);
    return { ok: true, config: { ...sanitized, activePresetId: 'custom' } };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Invalid JSON syntax.',
    };
  }
}
