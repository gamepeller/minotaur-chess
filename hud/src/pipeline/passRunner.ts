import { squareToIndex, squareToVisualGrid } from '../board/boardGeometry';
import type { PieceCode } from '../board/fenPlacement';
import { compositePassOutputs } from './compositor';
import {
  evalGridExpr,
  evalWhen,
  findConnectedComponents,
  resolveFlagUniform,
  resolveNumberParam,
  resolveStringParam,
  resolveStringUniform,
} from './fieldOps';
import type {
  CellSpritePassSpec,
  EdgePathItem,
  EdgePathPassSpec,
  EntityModItem,
  EntityModPassSpec,
  FloorSpriteItem,
  GhostEntityItem,
  GridExpr,
  ParamValues,
  PassFrequency,
  PassOutput,
  PassSpec,
  PipelineFrame,
  RegionPolygonItem,
  RegionPolyPassSpec,
  SceneMemory,
  SubpixelExpr,
  TechniqueSpec,
  TokenSpriteItem,
  WhenExpr,
} from './ir';
import { CpuCanvasRasterBackend, type FieldRasterBackend } from './rasterBackend';
import { resolveCellRef } from './stencils';

export interface PassDependencyClass {
  readonly dependsOnHover: boolean;
  readonly dependsOnDrag: boolean;
  readonly dependsOnTime: boolean;
  readonly dependsOnFrame?: boolean;
}

function classifyName(name: string, deps: { hover: boolean; drag: boolean; time: boolean }): void {
  if (
    name.startsWith('hover.') ||
    name.startsWith('select.') ||
    name.startsWith('external.') ||
    name.startsWith('dynamic.')
  ) {
    deps.hover = true;
  }
  if (name.startsWith('drag.')) {
    deps.drag = true;
  }
  if (name === 'time' || name.startsWith('time.')) {
    deps.time = true;
  }
}

function scanWhen(
  expr: WhenExpr | undefined,
  deps: { hover: boolean; drag: boolean; time: boolean },
): void {
  if (!expr) return;
  switch (expr.op) {
    case 'flag':
    case 'uniformEq':
      classifyName(expr.name, deps);
      break;
    case 'not':
      scanWhen(expr.arg, deps);
      break;
    case 'and':
    case 'or':
      for (const a of expr.args) scanWhen(a, deps);
      break;
    default:
      break;
  }
}

function scanGridExpr(
  expr: GridExpr | undefined,
  deps: { hover: boolean; drag: boolean; time: boolean },
): void {
  if (!expr) return;
  switch (expr.op) {
    case 'cell':
    case 'uniform':
      classifyName(expr.name, deps);
      break;
    case 'stencil': {
      const s = expr.spec;
      if ('cell' in s) classifyName(s.cell, deps);
      if ('fromCell' in s) classifyName(s.fromCell, deps);
      if ('toCell' in s) classifyName(s.toCell, deps);
      break;
    }
    case 'unary':
      scanGridExpr(expr.arg, deps);
      break;
    case 'binary':
      scanGridExpr(expr.a, deps);
      scanGridExpr(expr.b, deps);
      break;
    case 'clamp':
    case 'step':
    case 'smoothstep':
    case 'remap':
      scanGridExpr(expr.x, deps);
      break;
    case 'select':
      scanGridExpr(expr.cond, deps);
      scanGridExpr(expr.a, deps);
      scanGridExpr(expr.b, deps);
      break;
    case 'mask':
      scanGridExpr(expr.field, deps);
      scanGridExpr(expr.stencil, deps);
      break;
    case 'orientSign':
      scanGridExpr(expr.field, deps);
      break;
    case 'morph':
      scanGridExpr(expr.mask, deps);
      break;
    default:
      break;
  }
}

function scanSubpixelExpr(
  expr: SubpixelExpr,
  deps: { hover: boolean; drag: boolean; time: boolean },
): void {
  switch (expr.op) {
    case 'lift':
      scanGridExpr(expr.lift.source, deps);
      break;
    case 'unary':
      scanSubpixelExpr(expr.arg, deps);
      break;
    case 'binary':
      scanSubpixelExpr(expr.a, deps);
      scanSubpixelExpr(expr.b, deps);
      break;
    case 'clamp':
    case 'step':
    case 'smoothstep':
    case 'remap':
      scanSubpixelExpr(expr.x, deps);
      break;
    case 'mask':
      scanSubpixelExpr(expr.field, deps);
      scanGridExpr(expr.stencil, deps);
      break;
    case 'isoContour':
      scanSubpixelExpr(expr.field, deps);
      break;
    default:
      break;
  }
}

/**
 * Statically inspects a `PassSpec` + its parent technique's `when` to classify whether it
 * depends on hover, drag, or time — enabling 0 ms static raster work on 144 Hz hover!
 */
export function analyzePassDependencies(
  pass: PassSpec,
  techniqueWhen?: WhenExpr,
  techniqueFrequency?: PassFrequency,
): PassDependencyClass {
  const deps = { hover: false, drag: false, time: false };
  const explicitFreq = pass.frequency ?? techniqueFrequency;
  if (explicitFreq === 'hover') deps.hover = true;
  if (explicitFreq === 'drag') deps.drag = true;

  scanWhen(techniqueWhen, deps);
  scanWhen(pass.when, deps);

  switch (pass.draw) {
    case 'RASTER_FIELD':
      scanSubpixelExpr(pass.field, deps);
      break;
    case 'REGION_POLY':
      if (pass.source.kind === 'components' || pass.source.kind === 'cells') {
        scanGridExpr(pass.source.mask, deps);
      } else {
        classifyName(pass.source.fromCell, deps);
        classifyName(pass.source.toCell, deps);
      }
      if (pass.material.colorByFlag) {
        classifyName(pass.material.colorByFlag.flag, deps);
      }
      break;
    case 'CELL_SPRITE':
      scanGridExpr(pass.where, deps);
      scanGridExpr(pass.valueExpr, deps);
      break;
    case 'ENTITY_MOD':
      if (pass.entityBuffer) classifyName(pass.entityBuffer, deps);
      if (pass.filter?.cellMask) scanGridExpr(pass.filter.cellMask, deps);
      if (pass.material.spawnGhost) {
        classifyName(pass.material.spawnGhost.cellUniform, deps);
        classifyName(pass.material.spawnGhost.spriteUniform, deps);
      }
      break;
    case 'EDGE_PATH':
      classifyName(pass.edgeBuffer, deps);
      if (pass.filter?.fromUniform) classifyName(pass.filter.fromUniform, deps);
      if (pass.filter?.toUniform) classifyName(pass.filter.toUniform, deps);
      if (pass.filter?.incidentUniform) classifyName(pass.filter.incidentUniform, deps);
      break;
  }

  return {
    dependsOnHover: deps.hover,
    dependsOnDrag: deps.drag,
    dependsOnTime: deps.time,
    ...(explicitFreq === 'frame' ? { dependsOnFrame: true } : {}),
  };
}

function formatSpriteValue(
  value: number,
  format: 'int' | 'signedInt' | 'raw' | undefined,
  suffix?: string,
): string {
  let base: string;
  switch (format) {
    case 'signedInt': {
      const r = Math.round(value);
      base = r > 0 ? `+${r}` : String(r);
      break;
    }
    case 'raw':
      base = String(value);
      break;
    default:
      base = String(Math.round(value));
      break;
  }
  return suffix ? `${base}${suffix}` : base;
}

function executeRegionPass(
  pass: RegionPolyPassSpec,
  techniqueId: string,
  scene: SceneMemory,
  params: ParamValues,
): PassOutput | null {
  const mat = pass.material;
  const flagOverride = mat.colorByFlag
    ? resolveFlagUniform(mat.colorByFlag.flag, scene.uniforms)
    : null;

  const stroke =
    flagOverride !== null && mat.colorByFlag
      ? flagOverride
        ? mat.colorByFlag.trueStroke
        : mat.colorByFlag.falseStroke
      : mat.stroke
        ? resolveStringParam(mat.stroke, params)
        : undefined;

  const fill =
    flagOverride !== null && mat.colorByFlag
      ? flagOverride
        ? mat.colorByFlag.trueFill
        : mat.colorByFlag.falseFill
      : mat.fill
        ? resolveStringParam(mat.fill, params)
        : undefined;

  const fillOpacity = resolveNumberParam(mat.fillOpacity, params, 1);
  const pattern = mat.pattern
    ? {
        kind: mat.pattern.kind,
        color: resolveStringParam(mat.pattern.color, params, '#f59e0b'),
        pitch: mat.pattern.pitch ?? 14,
        width: mat.pattern.width ?? 2.4,
        opacity: resolveNumberParam(mat.pattern.opacity, params, 0.55),
      }
    : undefined;
  const innerGlow = mat.innerGlow
    ? {
        color: resolveStringParam(mat.innerGlow.color, params, stroke ?? '#ffffff'),
        width: mat.innerGlow.width ?? 8,
        opacity: resolveNumberParam(mat.innerGlow.opacity, params, 0.4),
      }
    : undefined;

  const regions: RegionPolygonItem[] = [];

  if (pass.source.kind === 'rect') {
    const a = resolveCellRef(pass.source.fromCell, scene.uniforms);
    const b = resolveCellRef(pass.source.toCell, scene.uniforms);
    if (!a || !b) return null;
    const ga = squareToVisualGrid(a, scene.uniforms.orientation);
    const gb = squareToVisualGrid(b, scene.uniforms.orientation);
    if (!ga || !gb) return null;
    const minCol = Math.min(ga.col, gb.col);
    const maxCol = Math.max(ga.col, gb.col);
    const minRow = Math.min(ga.row, gb.row);
    const maxRow = Math.max(ga.row, gb.row);
    regions.push({
      id: `${pass.id}:rect`,
      passId: pass.id,
      cells: [],
      kind: 'rect',
      connectivity: 'ortho',
      rectBounds: { minCol, minRow, maxCol, maxRow },
      fill,
      fillOpacity,
      pattern,
      stroke,
      strokeWidth: mat.strokeWidth ?? 2.4,
      dasharray: mat.dasharray,
      cornerRadius: mat.cornerRadius ?? 8,
      inset: mat.inset ?? 4,
      innerGlow,
      animation: mat.animation ?? 'none',
    });
  } else if (pass.source.kind === 'components') {
    const mask = evalGridExpr(pass.source.mask, scene, params);
    const comps = findConnectedComponents(mask, pass.source.connectivity, pass.source.minSize ?? 1);
    for (let i = 0; i < comps.length; i += 1) {
      regions.push({
        id: `${pass.id}:c${i}`,
        passId: pass.id,
        cells: comps[i],
        kind: 'island',
        connectivity: pass.source.connectivity,
        fill,
        fillOpacity,
        pattern,
        stroke,
        strokeWidth: mat.strokeWidth ?? 2.4,
        dasharray: mat.dasharray,
        cornerRadius: mat.cornerRadius ?? 8,
        inset: mat.inset ?? 3,
        innerGlow,
        animation: mat.animation ?? 'none',
      });
    }
  } else {
    const mask = evalGridExpr(pass.source.mask, scene, params);
    const cells: number[] = [];
    for (let i = 0; i < 64; i += 1) {
      if (mask[i] > 0.5) cells.push(i);
    }
    if (cells.length > 0) {
      regions.push({
        id: `${pass.id}:cells`,
        passId: pass.id,
        cells,
        kind: 'cells',
        connectivity: 'ortho',
        fill,
        fillOpacity,
        pattern,
        stroke,
        strokeWidth: mat.strokeWidth ?? 0,
        dasharray: mat.dasharray,
        cornerRadius: mat.cornerRadius ?? 0,
        inset: mat.inset ?? 0,
        innerGlow,
        animation: mat.animation ?? 'none',
      });
    }
  }

  if (regions.length === 0) return null;

  return {
    passId: pass.id,
    techniqueId,
    zPass: 'Z1_REGION',
    priority: pass.priority ?? 0,
    regions,
  };
}

function executeCellSpritePass(
  pass: CellSpritePassSpec,
  techniqueId: string,
  scene: SceneMemory,
  params: ParamValues,
): PassOutput | null {
  const where = evalGridExpr(pass.where, scene, params);
  const values = pass.valueExpr ? evalGridExpr(pass.valueExpr, scene, params) : null;
  const mat = pass.material;
  const opacity = resolveNumberParam(mat.opacity, params, 1);

  if (pass.zPass === 'Z2_FLOOR') {
    const floorSprites: FloorSpriteItem[] = [];
    const shape =
      mat.shape === 'frame' ||
      mat.shape === 'fill' ||
      mat.shape === 'corners' ||
      mat.shape === 'ring' ||
      mat.shape === 'vignette' ||
      mat.shape === 'radial'
        ? mat.shape
        : 'frame';

    const stroke = mat.stroke ? resolveStringParam(mat.stroke, params) : undefined;
    const fill = mat.fill ? resolveStringParam(mat.fill, params) : undefined;

    for (let i = 0; i < 64; i += 1) {
      if (where[i] <= 0.5) continue;
      floorSprites.push({
        id: `${pass.id}:${i}`,
        passId: pass.id,
        cellIndex: i,
        priority: pass.priority ?? 0,
        shape,
        stroke,
        strokeWidth: mat.strokeWidth ?? 3.6,
        dasharray: mat.dasharray,
        linecap: mat.linecap ?? 'butt',
        radius: mat.radius ?? 5,
        inset: mat.inset ?? 3,
        cornerLength: mat.cornerLength ?? 18,
        backingColor: mat.backingColor,
        backingOpacity: mat.backingOpacity ?? 0.45,
        fill,
        opacity,
        glowSpread: mat.glowSpread ?? 14,
        glyph: mat.glyph,
        glyphStroke: mat.glyphStroke,
        animation: mat.animation ?? 'none',
      });
    }

    if (floorSprites.length === 0) return null;
    return {
      passId: pass.id,
      techniqueId,
      zPass: 'Z2_FLOOR',
      priority: pass.priority ?? 0,
      floorSprites,
    };
  }

  // Z4_TOKEN
  const tokens: TokenSpriteItem[] = [];
  const shape =
    mat.shape === 'badge' || mat.shape === 'pips' || mat.shape === 'dot' || mat.shape === 'pill'
      ? mat.shape
      : 'badge';

  for (let i = 0; i < 64; i += 1) {
    if (where[i] <= 0.5) continue;
    const val = values ? values[i] : undefined;

    let bg = mat.bg ? resolveStringParam(mat.bg, params) : undefined;
    let fg = mat.fg ? resolveStringParam(mat.fg, params) : undefined;
    if (mat.colorBySign && val !== undefined) {
      if (val > 0) {
        bg = mat.colorBySign.posBg;
        fg = mat.colorBySign.posFg ?? fg;
      } else if (val < 0) {
        bg = mat.colorBySign.negBg;
        fg = mat.colorBySign.negFg ?? fg;
      } else {
        bg = mat.colorBySign.zeroBg;
        fg = mat.colorBySign.zeroFg ?? fg;
      }
    }

    let text = mat.text;
    if (
      text === undefined &&
      val !== undefined &&
      (shape !== 'pips' || mat.textFormat !== undefined)
    ) {
      const minVal = mat.minTextValue ?? Number.NEGATIVE_INFINITY;
      if (val >= minVal) {
        text = formatSpriteValue(val, mat.textFormat, mat.textSuffix);
      }
    }

    tokens.push({
      id: `${pass.id}:${i}`,
      passId: pass.id,
      cellIndex: i,
      priority: pass.priority ?? 0,
      shape,
      anchor: mat.anchor ?? 'ne',
      slotPolicy: mat.slotPolicy ?? 'auto-flow',
      icon: mat.icon,
      text,
      bg,
      fg,
      border: mat.border ? resolveStringParam(mat.border, params) : undefined,
      pipsFilled: shape === 'pips' && val !== undefined ? Math.max(0, Math.round(val)) : undefined,
      pipsTotal: mat.pipsTotal ?? 3,
      pipsColor: mat.pipsColor,
      pipsEmptyColor: mat.pipsEmptyColor,
      dotRadius: mat.dotRadius ?? 14,
      opacity,
      animation: mat.animation ?? 'none',
    });
  }

  if (tokens.length === 0) return null;
  return {
    passId: pass.id,
    techniqueId,
    zPass: 'Z4_TOKEN',
    priority: pass.priority ?? 0,
    tokens,
  };
}

function executeEntityModPass(
  pass: EntityModPassSpec,
  techniqueId: string,
  scene: SceneMemory,
  params: ParamValues,
): PassOutput | null {
  const mat = pass.material;
  const entityMods: EntityModItem[] = [];
  const ghosts: GhostEntityItem[] = [];

  if (mat.spawnGhost) {
    const cell = resolveCellRef(mat.spawnGhost.cellUniform, scene.uniforms);
    const spriteStr = resolveStringUniform(mat.spawnGhost.spriteUniform, scene.uniforms);
    if (cell && spriteStr && squareToIndex(cell) >= 0) {
      ghosts.push({
        id: `${pass.id}:ghost:${cell}`,
        passId: pass.id,
        cell,
        sprite: spriteStr as PieceCode,
        opacity: resolveNumberParam(mat.spawnGhost.opacity, params, 0.52),
      });
    }
  } else {
    const bufferName = pass.entityBuffer ?? 'board.pieces';
    const entities = scene.entities[bufferName] ?? [];
    const mask = pass.filter?.cellMask ? evalGridExpr(pass.filter.cellMask, scene, params) : null;

    const opacity =
      mat.opacity !== undefined ? resolveNumberParam(mat.opacity, params, 1) : undefined;
    const saturate =
      mat.saturate !== undefined ? resolveNumberParam(mat.saturate, params, 1) : undefined;
    const scale = mat.scale !== undefined ? resolveNumberParam(mat.scale, params, 1) : undefined;
    const tint = mat.tint !== undefined ? resolveStringParam(mat.tint, params) : undefined;
    const halo = mat.halo
      ? {
          color: resolveStringParam(mat.halo.color, params, '#10b981'),
          radius: mat.halo.radius ?? 10,
          opacity: resolveNumberParam(mat.halo.opacity, params, 0.65),
        }
      : undefined;

    for (const ent of entities) {
      const idx = squareToIndex(ent.cell);
      if (idx < 0) continue;
      if (pass.filter) {
        if (pass.filter.types && !pass.filter.types.includes(ent.type)) continue;
        if (pass.filter.excludeTypes?.includes(ent.type)) continue;
        if (pass.filter.colors && !pass.filter.colors.includes(ent.color)) continue;
        if (mask && mask[idx] <= 0.5) continue;
        if (pass.filter.attrEquals) {
          let ok = true;
          for (const [k, expected] of Object.entries(pass.filter.attrEquals)) {
            if (ent.attrs?.[k] !== expected) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
        }
        if (pass.filter.attrIn) {
          let ok = true;
          for (const [k, allowed] of Object.entries(pass.filter.attrIn)) {
            const actual = ent.attrs?.[k];
            if (actual === undefined || actual === null || !allowed.includes(actual)) {
              ok = false;
              break;
            }
          }
          if (!ok) continue;
        }
      }

      entityMods.push({
        passId: pass.id,
        cellIndex: idx,
        priority: mat.priority ?? pass.priority ?? 0,
        opacity,
        saturate,
        scale,
        tint,
        halo,
      });
    }
  }

  if (entityMods.length === 0 && ghosts.length === 0) return null;
  return {
    passId: pass.id,
    techniqueId,
    zPass: 'Z3_PIECE',
    priority: pass.priority ?? 0,
    entityMods,
    ghosts,
  };
}

function executeEdgePathPass(
  pass: EdgePathPassSpec,
  techniqueId: string,
  scene: SceneMemory,
  params: ParamValues,
): PassOutput | null {
  const rawEdges = scene.edges[pass.edgeBuffer] ?? [];
  if (rawEdges.length === 0) return null;

  const filter = pass.filter;
  const wantFrom = filter?.fromUniform ? resolveCellRef(filter.fromUniform, scene.uniforms) : null;
  const wantTo = filter?.toUniform ? resolveCellRef(filter.toUniform, scene.uniforms) : null;
  const wantIncident = filter?.incidentUniform
    ? resolveCellRef(filter.incidentUniform, scene.uniforms)
    : null;

  if (filter?.fromUniform && !wantFrom) return null;
  if (filter?.toUniform && !wantTo) return null;
  if (filter?.incidentUniform && !wantIncident) return null;

  const mat = pass.material;
  const stroke = resolveStringParam(mat.stroke, params, '#38bdf8');
  const opacity = resolveNumberParam(mat.opacity, params, 0.88);
  const baseWidth = mat.width ?? 8;

  const resolvedSegmentRules = mat.segmentRules?.map((rule) => ({
    leg: rule.leg,
    stroke: rule.stroke ? resolveStringParam(rule.stroke, params) : undefined,
    width: rule.width,
    opacity:
      rule.opacity !== undefined ? resolveNumberParam(rule.opacity, params, opacity) : undefined,
    dasharray: rule.dasharray,
  }));

  const edges: EdgePathItem[] = [];
  for (let i = 0; i < rawEdges.length; i += 1) {
    const e = rawEdges[i];
    if (wantFrom && e.from !== wantFrom) continue;
    if (wantTo && e.to !== wantTo) continue;
    if (
      wantIncident &&
      e.from !== wantIncident &&
      e.to !== wantIncident &&
      !e.via?.includes(wantIncident)
    ) {
      continue;
    }
    if (filter?.hasTag && !e.tags?.includes(filter.hasTag)) continue;
    if (filter?.minWeight !== undefined && (e.weight ?? 0) < filter.minWeight) continue;

    let width = baseWidth;
    if (mat.scaleWidthByWeight && e.weight !== undefined) {
      const t = Math.min(1, Math.max(0, e.weight));
      width =
        mat.scaleWidthByWeight.minWidth +
        t * (mat.scaleWidthByWeight.maxWidth - mat.scaleWidthByWeight.minWidth);
    }

    edges.push({
      id: e.id ?? `${pass.id}:${e.from}:${e.to}:${i}`,
      passId: pass.id,
      from: e.from,
      to: e.to,
      via: e.via,
      routing: mat.routing ?? 'auto',
      arcCurve: mat.arcCurve ?? 26,
      stroke,
      width,
      opacity,
      dasharray: mat.dasharray,
      linecap: mat.linecap ?? 'round',
      halo: mat.halo,
      haloWidth: mat.haloWidth ?? width + 4,
      head: mat.head ?? 'arrow',
      tail: mat.tail ?? 'none',
      midStamp: mat.midStamp
        ? {
            kind: mat.midStamp.kind,
            color: mat.midStamp.color ?? stroke,
            size: mat.midStamp.size ?? 14,
            bg: mat.midStamp.bg,
            fg: mat.midStamp.fg,
            text: e.label,
          }
        : undefined,
      segmentRules: resolvedSegmentRules,
      animation: mat.animation ?? 'none',
    });
  }

  if (edges.length === 0) return null;
  return {
    passId: pass.id,
    techniqueId,
    zPass: 'Z5_VECTOR',
    priority: pass.priority ?? 0,
    edges,
  };
}

export function resolveTechniqueParams(
  tech: TechniqueSpec,
  overrides?: Readonly<Record<string, number | boolean | string>>,
): ParamValues {
  const out: Record<string, number | boolean | string> = {};
  for (const schema of tech.params) {
    const candidate = overrides?.[schema.name];
    if (candidate !== undefined && typeof candidate === typeof schema.default) {
      out[schema.name] = candidate;
    } else {
      out[schema.name] = schema.default;
    }
  }
  return out;
}

function serializeParamsKey(params: ParamValues): string {
  const keys = Object.keys(params).sort();
  if (keys.length === 0) return '';
  return keys.map((k) => `${k}=${String(params[k])}`).join(';');
}

export interface PipelineRunConfig {
  readonly masterEnabled: boolean;
  readonly enabledTechniques: Readonly<Record<string, boolean>>;
  readonly paramOverrides?: Readonly<
    Record<string, Readonly<Record<string, number | boolean | string>>>
  >;
  /** Optional solo filter matching either a specific `pass.id` OR a `technique.id` (bypasses enabled gates). */
  readonly soloTarget?: string | null;
  /** Optional transient technique IDs enabled by hold-to-peek (replaces normal enabled set while active). */
  readonly peekTechniqueIds?: readonly string[] | null;
  readonly rasterResolution?: number;
}

interface CachedPassEntry {
  readonly key: string;
  readonly output: PassOutput | null;
}

/**
 * Stateful, frequency-partitioned fixed-function pipeline executor.
 * Caches every pass's isolated `PassOutput` keyed strictly by the scene frequencies it actually reads
 * (`position` vs `hover` vs `drag` vs `time`), ensuring `0 ms` static raster recomputation on 144 Hz hover
 * and zero cross-pass recomputation when toggling or soloing passes!
 */
export class PipelineEngine {
  private readonly backend: FieldRasterBackend;
  private readonly cache = new Map<string, CachedPassEntry>();
  private readonly depCache = new WeakMap<PassSpec, PassDependencyClass>();
  private sceneCounter = 0;

  constructor(backend: FieldRasterBackend = new CpuCanvasRasterBackend()) {
    this.backend = backend;
  }

  clearCache(): void {
    this.cache.clear();
  }

  private getDeps(
    pass: PassSpec,
    techWhen?: WhenExpr,
    techFrequency?: PassFrequency,
  ): PassDependencyClass {
    let cached = this.depCache.get(pass);
    if (!cached) {
      cached = analyzePassDependencies(pass, techWhen, techFrequency);
      this.depCache.set(pass, cached);
    }
    return cached;
  }

  private buildCacheKey(
    pass: PassSpec,
    deps: PassDependencyClass,
    scene: SceneMemory,
    paramsKey: string,
    resolution: number,
  ): string {
    const v = scene.versions;
    if (!v || deps.dependsOnFrame) {
      this.sceneCounter += 1;
      return `uncached:${this.sceneCounter}`;
    }
    const parts = [`p:${v.position}`, `o:${scene.uniforms.orientation}`, `k:${paramsKey}`];
    if (pass.draw === 'RASTER_FIELD') {
      parts.push(`r:${resolution}`);
    }
    if (deps.dependsOnHover) {
      parts.push(`h:${v.hover}`);
    }
    if (deps.dependsOnDrag) {
      parts.push(`d:${v.drag}`);
    }
    if (deps.dependsOnTime) {
      parts.push(`t:${v.time ?? scene.uniforms.time ?? 0}`);
    }
    return parts.join('|');
  }

  run(
    techniques: readonly TechniqueSpec[],
    scene: SceneMemory,
    config: PipelineRunConfig,
  ): PipelineFrame {
    const resolution = config.rasterResolution ?? 192;
    const soloTarget = config.soloTarget ?? scene.uniforms.soloPass ?? null;
    const isSoloMode = soloTarget !== null;
    const peekSet =
      config.peekTechniqueIds && config.peekTechniqueIds.length > 0
        ? new Set(config.peekTechniqueIds)
        : null;

    const outputs: PassOutput[] = [];
    let cacheHits = 0;
    let rasterRecomputes = 0;

    if (!isSoloMode && !peekSet && !config.masterEnabled) {
      return compositePassOutputs(outputs, scene.uniforms.orientation, this.backend, {
        isSoloed: false,
        cacheHits: 0,
        rasterRecomputes: 0,
      });
    }

    for (const tech of techniques) {
      const techniqueMatchedSolo = isSoloMode && soloTarget === tech.id;
      const hasMatchingSoloPass = isSoloMode && tech.passes.some((p) => p.id === soloTarget);

      if (isSoloMode) {
        if (!techniqueMatchedSolo && !hasMatchingSoloPass) continue;
      } else if (peekSet) {
        if (!peekSet.has(tech.id)) continue;
      } else {
        const enabled = config.enabledTechniques[tech.id] ?? tech.defaultEnabled;
        if (!enabled) continue;
      }

      const params = resolveTechniqueParams(tech, config.paramOverrides?.[tech.id]);

      // In solo mode, ignore technique-level `when` only if the user explicitly soloed this technique/pass
      // and it isn't strictly an interactive hover/drag pass.
      if (!isSoloMode && !evalWhen(tech.when, scene.uniforms, params)) {
        continue;
      }

      const paramsKey = serializeParamsKey(params);

      for (const pass of tech.passes) {
        const passMatchedSolo = isSoloMode && pass.id === soloTarget;
        if (isSoloMode && !techniqueMatchedSolo && !passMatchedSolo) {
          continue;
        }
        // Always honor pass-level `when` (e.g. mutually exclusive param modes & toggles)
        // unless the caller explicitly soloed this exact individual pass ID.
        if (!passMatchedSolo && !evalWhen(pass.when, scene.uniforms, params)) {
          continue;
        }

        const deps = this.getDeps(pass, tech.when, tech.frequency);
        const cacheKey = this.buildCacheKey(pass, deps, scene, paramsKey, resolution);
        const cached = this.cache.get(pass.id);

        if (cached && cached.key === cacheKey) {
          cacheHits += 1;
          if (cached.output) outputs.push(cached.output);
          continue;
        }

        let output: PassOutput | null = null;
        switch (pass.draw) {
          case 'RASTER_FIELD': {
            rasterRecomputes += 1;
            const raster = this.backend.rasterizePass(pass, scene, params, { resolution });
            if (raster) {
              output = {
                passId: pass.id,
                techniqueId: tech.id,
                zPass: 'Z0_FIELD',
                priority: pass.priority ?? 0,
                raster,
              };
            }
            break;
          }
          case 'REGION_POLY':
            output = executeRegionPass(pass, tech.id, scene, params);
            break;
          case 'CELL_SPRITE':
            output = executeCellSpritePass(pass, tech.id, scene, params);
            break;
          case 'ENTITY_MOD':
            output = executeEntityModPass(pass, tech.id, scene, params);
            break;
          case 'EDGE_PATH':
            output = executeEdgePathPass(pass, tech.id, scene, params);
            break;
        }

        this.cache.set(pass.id, { key: cacheKey, output });
        if (output) outputs.push(output);
      }
    }

    return compositePassOutputs(outputs, scene.uniforms.orientation, this.backend, {
      isSoloed: isSoloMode,
      cacheHits,
      rasterRecomputes,
    });
  }
}
