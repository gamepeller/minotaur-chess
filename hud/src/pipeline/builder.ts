import type {
  CellSpriteMaterial,
  CellSpritePassSpec,
  DistMetric,
  EdgeFilterSpec,
  EdgePathMaterial,
  EdgePathPassSpec,
  EntityFilterSpec,
  EntityModMaterial,
  EntityModPassSpec,
  GridExpr,
  LiftOp,
  MorphConnectivity,
  NumberOrParam,
  ParamRef,
  ParamSchema,
  PassFrequency,
  PassSpec,
  RasterFieldMaterial,
  RasterFieldPassSpec,
  RegionPolyMaterial,
  RegionPolyPassSpec,
  RegionSourceSpec,
  SubpixelExpr,
  SwatchProbeSpec,
  TechniqueSpec,
  WhenExpr,
} from './ir';

/** Creates a typed parameter reference (`{ $param: name }`) usable in numbers, colors, and expressions. */
export function paramRef(name: string): ParamRef {
  return { $param: name };
}

/** Fluent parameter schema builders. */
export const param = {
  bool(name: string, label: string, def: boolean): ParamSchema {
    return { name, label, kind: 'bool', default: def };
  },
  range(
    name: string,
    label: string,
    min: number,
    max: number,
    step: number,
    def: number,
  ): ParamSchema {
    return { name, label, kind: 'range', min, max, step, default: def };
  },
  enum(
    name: string,
    label: string,
    options: readonly { readonly value: string; readonly label: string }[],
    def: string,
  ): ParamSchema {
    return { name, label, kind: 'enum', options, default: def };
  },
  color(name: string, label: string, def: string): ParamSchema {
    return { name, label, kind: 'color', default: def };
  },
} as const;

/** Fluent condition AST (`WhenExpr`) builders. */
export const when = {
  always(): WhenExpr {
    return { op: 'always' };
  },
  paramTruthy(name: string): WhenExpr {
    return { op: 'paramTruthy', name };
  },
  paramEq(name: string, value: number | boolean | string): WhenExpr {
    return { op: 'paramEq', name, value };
  },
  paramIn(name: string, values: readonly (number | boolean | string)[]): WhenExpr {
    return { op: 'paramIn', name, values };
  },
  paramLt(name: string, value: number): WhenExpr {
    return { op: 'paramLt', name, value };
  },
  paramGt(name: string, value: number): WhenExpr {
    return { op: 'paramGt', name, value };
  },
  flag(name: string): WhenExpr {
    return { op: 'flag', name };
  },
  uniformEq(name: string, value: string | null): WhenExpr {
    return { op: 'uniformEq', name, value };
  },
  not(arg: WhenExpr): WhenExpr {
    return { op: 'not', arg };
  },
  and(...args: WhenExpr[]): WhenExpr {
    return { op: 'and', args };
  },
  or(...args: WhenExpr[]): WhenExpr {
    return { op: 'or', args };
  },
} as const;

/** Stage 1: Fluent 8×8 Grid Expression (`GridExpr`) builders. */
export const grid = {
  constant(value: number): GridExpr {
    return { op: 'const', value };
  },
  param(name: string): GridExpr {
    return { op: 'param', name };
  },
  uniform(name: string): GridExpr {
    return { op: 'uniform', name };
  },
  cell(name: string): GridExpr {
    return { op: 'cell', name };
  },
  lightSquares(): GridExpr {
    return { op: 'stencil', spec: { kind: 'LIGHT_SQUARES' } };
  },
  darkSquares(): GridExpr {
    return { op: 'stencil', spec: { kind: 'DARK_SQUARES' } };
  },
  boardRim(): GridExpr {
    return { op: 'stencil', spec: { kind: 'BOARD_RIM' } };
  },
  center4(): GridExpr {
    return { op: 'stencil', spec: { kind: 'CENTER_4' } };
  },
  extendedCenter(): GridExpr {
    return { op: 'stencil', spec: { kind: 'EXTENDED_CENTER' } };
  },
  square(cell: string): GridExpr {
    return { op: 'stencil', spec: { kind: 'SQUARE', cell } };
  },
  rect(fromCell: string, toCell: string): GridExpr {
    return { op: 'stencil', spec: { kind: 'RECT', fromCell, toCell } };
  },
  fileOf(cell: string): GridExpr {
    return { op: 'stencil', spec: { kind: 'FILE_OF', cell } };
  },
  rankOf(cell: string): GridExpr {
    return { op: 'stencil', spec: { kind: 'RANK_OF', cell } };
  },
  diagsOf(cell: string): GridExpr {
    return { op: 'stencil', spec: { kind: 'DIAGS_OF', cell } };
  },
  dist(cell: string, metric: DistMetric = 'chebyshev'): GridExpr {
    return { op: 'stencil', spec: { kind: 'DIST', cell, metric } };
  },
  abs(arg: GridExpr): GridExpr {
    return { op: 'unary', fn: 'abs', arg };
  },
  neg(arg: GridExpr): GridExpr {
    return { op: 'unary', fn: 'neg', arg };
  },
  not(arg: GridExpr): GridExpr {
    return { op: 'unary', fn: 'not', arg };
  },
  tanh(arg: GridExpr): GridExpr {
    return { op: 'unary', fn: 'tanh', arg };
  },
  exp(arg: GridExpr): GridExpr {
    return { op: 'unary', fn: 'exp', arg };
  },
  sign(arg: GridExpr): GridExpr {
    return { op: 'unary', fn: 'sign', arg };
  },
  add(a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'binary', fn: 'add', a, b };
  },
  sub(a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'binary', fn: 'sub', a, b };
  },
  mul(a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'binary', fn: 'mul', a, b };
  },
  min(a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'binary', fn: 'min', a, b };
  },
  max(a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'binary', fn: 'max', a, b };
  },
  and(a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'binary', fn: 'and', a, b };
  },
  or(a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'binary', fn: 'or', a, b };
  },
  orAll(...exprs: GridExpr[]): GridExpr {
    if (exprs.length === 0) return { op: 'const', value: 0 };
    return exprs.reduce((acc, cur) => ({ op: 'binary', fn: 'or', a: acc, b: cur }));
  },
  gt(a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'binary', fn: 'gt', a, b };
  },
  lt(a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'binary', fn: 'lt', a, b };
  },
  clamp(x: GridExpr, lo: NumberOrParam, hi: NumberOrParam): GridExpr {
    return { op: 'clamp', x, lo, hi };
  },
  step(edge: NumberOrParam, x: GridExpr): GridExpr {
    return { op: 'step', edge, x };
  },
  smoothstep(e0: NumberOrParam, e1: NumberOrParam, x: GridExpr): GridExpr {
    return { op: 'smoothstep', e0, e1, x };
  },
  remap(
    x: GridExpr,
    inMin: NumberOrParam,
    inMax: NumberOrParam,
    outMin: NumberOrParam,
    outMax: NumberOrParam,
  ): GridExpr {
    return { op: 'remap', x, inMin, inMax, outMin, outMax };
  },
  select(cond: GridExpr, a: GridExpr, b: GridExpr): GridExpr {
    return { op: 'select', cond, a, b };
  },
  mask(field: GridExpr, stencil: GridExpr): GridExpr {
    return { op: 'mask', field, stencil };
  },
  orientSign(field: GridExpr): GridExpr {
    return { op: 'orientSign', field };
  },
  morph(
    mask: GridExpr,
    morphOp: 'dilate' | 'erode' | 'border',
    connectivity: MorphConnectivity = 'ortho',
  ): GridExpr {
    return { op: 'morph', mask, morphOp, connectivity };
  },
} as const;

/** Stage Transition: Spatial Lift Operator (`8×8 → N×N`) builders. */
export const lift = {
  diffuse(
    source: GridExpr,
    options: {
      axis?: 'isotropic' | 'ortho' | 'diag';
      radius: NumberOrParam;
      edge?: 'clamp' | 'zero';
    },
  ): SubpixelExpr {
    const op: LiftOp = {
      kind: 'diffuse',
      source,
      axis: options.axis ?? 'isotropic',
      radius: options.radius,
      edge: options.edge ?? 'clamp',
    };
    return { op: 'lift', lift: op };
  },
  sdf(
    source: GridExpr,
    options: { mode?: 'signed' | 'unsigned'; threshold?: number } = {},
  ): SubpixelExpr {
    return {
      op: 'lift',
      lift: {
        kind: 'sdf',
        source,
        mode: options.mode ?? 'signed',
        threshold: options.threshold ?? 0.5,
      },
    };
  },
  nearest(source: GridExpr): SubpixelExpr {
    return { op: 'lift', lift: { kind: 'nearest', source } };
  },
} as const;

/** Stage 2: Subpixel Expression (`SubpixelExpr`) builders. */
export const px = {
  constant(value: number): SubpixelExpr {
    return { op: 'const', value };
  },
  param(name: string): SubpixelExpr {
    return { op: 'param', name };
  },
  abs(arg: SubpixelExpr): SubpixelExpr {
    return { op: 'unary', fn: 'abs', arg };
  },
  neg(arg: SubpixelExpr): SubpixelExpr {
    return { op: 'unary', fn: 'neg', arg };
  },
  tanh(arg: SubpixelExpr): SubpixelExpr {
    return { op: 'unary', fn: 'tanh', arg };
  },
  exp(arg: SubpixelExpr): SubpixelExpr {
    return { op: 'unary', fn: 'exp', arg };
  },
  add(a: SubpixelExpr, b: SubpixelExpr): SubpixelExpr {
    return { op: 'binary', fn: 'add', a, b };
  },
  sub(a: SubpixelExpr, b: SubpixelExpr): SubpixelExpr {
    return { op: 'binary', fn: 'sub', a, b };
  },
  mul(a: SubpixelExpr, b: SubpixelExpr): SubpixelExpr {
    return { op: 'binary', fn: 'mul', a, b };
  },
  min(a: SubpixelExpr, b: SubpixelExpr): SubpixelExpr {
    return { op: 'binary', fn: 'min', a, b };
  },
  max(a: SubpixelExpr, b: SubpixelExpr): SubpixelExpr {
    return { op: 'binary', fn: 'max', a, b };
  },
  clamp(x: SubpixelExpr, lo: NumberOrParam, hi: NumberOrParam): SubpixelExpr {
    return { op: 'clamp', x, lo, hi };
  },
  step(edge: NumberOrParam, x: SubpixelExpr): SubpixelExpr {
    return { op: 'step', edge, x };
  },
  smoothstep(e0: NumberOrParam, e1: NumberOrParam, x: SubpixelExpr): SubpixelExpr {
    return { op: 'smoothstep', e0, e1, x };
  },
  remap(
    x: SubpixelExpr,
    inMin: NumberOrParam,
    inMax: NumberOrParam,
    outMin: NumberOrParam,
    outMax: NumberOrParam,
  ): SubpixelExpr {
    return { op: 'remap', x, inMin, inMax, outMin, outMax };
  },
  mask(field: SubpixelExpr, stencil: GridExpr): SubpixelExpr {
    return { op: 'mask', field, stencil };
  },
  isoContour(
    field: SubpixelExpr,
    threshold: NumberOrParam,
    bandWidth: NumberOrParam,
  ): SubpixelExpr {
    return { op: 'isoContour', field, threshold, bandWidth };
  },
} as const;

/** Fixed-function Pass builders (each compiles directly to a JSON `PassSpec`). */
export const pass = {
  rasterField(spec: {
    id: string;
    label?: string;
    when?: WhenExpr;
    priority?: number;
    field: SubpixelExpr;
    material: RasterFieldMaterial;
  }): RasterFieldPassSpec {
    return {
      draw: 'RASTER_FIELD',
      zPass: 'Z0_FIELD',
      ...spec,
    };
  },

  regionPoly(spec: {
    id: string;
    label?: string;
    when?: WhenExpr;
    priority?: number;
    source: RegionSourceSpec;
    material: RegionPolyMaterial;
  }): RegionPolyPassSpec {
    return {
      draw: 'REGION_POLY',
      zPass: 'Z1_REGION',
      ...spec,
    };
  },

  floorSprite(spec: {
    id: string;
    label?: string;
    when?: WhenExpr;
    priority?: number;
    where: GridExpr;
    valueExpr?: GridExpr;
    material: CellSpriteMaterial;
  }): CellSpritePassSpec {
    return {
      draw: 'CELL_SPRITE',
      zPass: 'Z2_FLOOR',
      ...spec,
    };
  },

  tokenSprite(spec: {
    id: string;
    label?: string;
    when?: WhenExpr;
    priority?: number;
    where: GridExpr;
    valueExpr?: GridExpr;
    material: CellSpriteMaterial;
  }): CellSpritePassSpec {
    return {
      draw: 'CELL_SPRITE',
      zPass: 'Z4_TOKEN',
      ...spec,
    };
  },

  entityMod(spec: {
    id: string;
    label?: string;
    when?: WhenExpr;
    priority?: number;
    entityBuffer?: string;
    filter?: EntityFilterSpec;
    material: EntityModMaterial;
  }): EntityModPassSpec {
    return {
      draw: 'ENTITY_MOD',
      zPass: 'Z3_PIECE',
      ...spec,
    };
  },

  edgePath(spec: {
    id: string;
    label?: string;
    when?: WhenExpr;
    priority?: number;
    edgeBuffer: string;
    filter?: EdgeFilterSpec;
    material: EdgePathMaterial;
  }): EdgePathPassSpec {
    return {
      draw: 'EDGE_PATH',
      zPass: 'Z5_VECTOR',
      ...spec,
    };
  },
} as const;

/** Declares a complete serializable `TechniqueSpec`. */
export function technique(spec: {
  id: string;
  label: string;
  group: string;
  description: string;
  detail?: string;
  defaultEnabled?: boolean;
  showInLegend?: boolean;
  when?: WhenExpr;
  frequency?: PassFrequency;
  params?: readonly ParamSchema[];
  passes: readonly PassSpec[];
  swatchProbe?: SwatchProbeSpec;
}): TechniqueSpec {
  return {
    id: spec.id,
    label: spec.label,
    group: spec.group,
    description: spec.description,
    detail: spec.detail,
    defaultEnabled: spec.defaultEnabled ?? true,
    showInLegend: spec.showInLegend ?? true,
    when: spec.when,
    frequency: spec.frequency,
    params: spec.params ?? [],
    passes: spec.passes,
    swatchProbe: spec.swatchProbe,
  };
}
