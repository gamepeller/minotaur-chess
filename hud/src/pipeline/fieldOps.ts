import type {
  Connectivity,
  GridExpr,
  MorphConnectivity,
  NumberOrParam,
  ParamValues,
  PipelineUniforms,
  SceneMemory,
  StringOrParam,
  WhenExpr,
} from './ir';
import { evalStencil } from './stencils';

export function resolveNumberParam(
  spec: NumberOrParam | undefined,
  params: ParamValues,
  fallback = 0,
): number {
  if (spec === undefined) return fallback;
  if (typeof spec === 'number') return spec;
  const val = params[spec.$param];
  return typeof val === 'number' ? val : fallback;
}

export function resolveStringParam(
  spec: StringOrParam | undefined,
  params: ParamValues,
  fallback = '',
): string {
  if (spec === undefined) return fallback;
  if (typeof spec === 'string') return spec;
  const val = params[spec.$param];
  return typeof val === 'string' ? val : fallback;
}

export function resolveFlagUniform(name: string, uniforms: PipelineUniforms): boolean {
  switch (name) {
    case 'hover.active':
      return uniforms.hoverCell !== null;
    case 'select.active':
      return uniforms.selectCell !== null;
    case 'drag.active':
      return uniforms.dragActive;
    case 'drag.legal':
      return uniforms.dragLegal;
    case 'peek.active':
      return uniforms.peekGroup !== null;
    default:
      return Boolean(uniforms.flags[name]);
  }
}

export function resolveStringUniform(name: string, uniforms: PipelineUniforms): string | null {
  switch (name) {
    case 'orientation':
      return uniforms.orientation;
    case 'peek.group':
      return uniforms.peekGroup;
    case 'solo.pass':
      return uniforms.soloPass;
    case 'hover.cell':
      return uniforms.hoverCell;
    case 'select.cell':
      return uniforms.selectCell;
    case 'drag.from':
      return uniforms.dragFrom;
    case 'drag.to':
      return uniforms.dragTo;
    case 'drag.piece':
      return uniforms.dragPiece;
    case 'hover.piece.type':
      return uniforms.hoverPieceType;
    case 'hover.piece.color':
      return uniforms.hoverPieceColor;
    default:
      return uniforms.strings[name] ?? uniforms.cells[name] ?? null;
  }
}

export function evalWhen(
  expr: WhenExpr | undefined,
  uniforms: PipelineUniforms,
  params: ParamValues,
): boolean {
  if (!expr || expr.op === 'always') return true;
  switch (expr.op) {
    case 'paramTruthy':
      return Boolean(params[expr.name]);
    case 'paramEq':
      return params[expr.name] === expr.value;
    case 'paramIn':
      return expr.values.includes(params[expr.name]);
    case 'paramLt': {
      const v = params[expr.name];
      return typeof v === 'number' && v < expr.value;
    }
    case 'paramGt': {
      const v = params[expr.name];
      return typeof v === 'number' && v > expr.value;
    }
    case 'flag':
      return resolveFlagUniform(expr.name, uniforms);
    case 'uniformEq':
      return resolveStringUniform(expr.name, uniforms) === expr.value;
    case 'not':
      return !evalWhen(expr.arg, uniforms, params);
    case 'and':
      return expr.args.every((arg) => evalWhen(arg, uniforms, params));
    case 'or':
      return expr.args.some((arg) => evalWhen(arg, uniforms, params));
  }
}

export function smoothstepScalar(e0: number, e1: number, x: number): number {
  if (e0 === e1) return x < e0 ? 0 : 1;
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

const NEIGHBOR_DELTAS: Readonly<Record<MorphConnectivity, readonly (readonly [number, number])[]>> =
  {
    ortho: [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ],
    diag: [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ],
    king: [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ],
  };

export function morphGrid(
  src: Float32Array,
  morphOp: 'dilate' | 'erode' | 'border',
  connectivity: MorphConnectivity,
): Float32Array {
  const out = new Float32Array(64);
  const deltas = NEIGHBOR_DELTAS[connectivity];

  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const idx = (r << 3) | f;
      const selfOn = src[idx] > 0.5;
      if (morphOp === 'dilate') {
        if (selfOn) {
          out[idx] = 1;
          continue;
        }
        let hit = false;
        for (const [df, dr] of deltas) {
          const nf = f + df;
          const nr = r + dr;
          if (nf >= 0 && nf < 8 && nr >= 0 && nr < 8 && src[(nr << 3) | nf] > 0.5) {
            hit = true;
            break;
          }
        }
        out[idx] = hit ? 1 : 0;
      } else if (morphOp === 'erode') {
        if (!selfOn) {
          out[idx] = 0;
          continue;
        }
        let allOn = true;
        for (const [df, dr] of deltas) {
          const nf = f + df;
          const nr = r + dr;
          if (nf < 0 || nf >= 8 || nr < 0 || nr >= 8 || src[(nr << 3) | nf] <= 0.5) {
            allOn = false;
            break;
          }
        }
        out[idx] = allOn ? 1 : 0;
      } else {
        // border = selfOn && not eroded
        if (!selfOn) {
          out[idx] = 0;
          continue;
        }
        let touchesOutside = false;
        for (const [df, dr] of deltas) {
          const nf = f + df;
          const nr = r + dr;
          if (nf < 0 || nf >= 8 || nr < 0 || nr >= 8 || src[(nr << 3) | nf] <= 0.5) {
            touchesOutside = true;
            break;
          }
        }
        out[idx] = touchesOutside ? 1 : 0;
      }
    }
  }
  return out;
}

/**
 * Evaluates a Stage-1 `GridExpr` strictly on an 8x8 `Float32Array(64)`.
 */
export function evalGridExpr(
  expr: GridExpr,
  scene: SceneMemory,
  params: ParamValues,
): Float32Array {
  const out = new Float32Array(64);
  switch (expr.op) {
    case 'const':
      out.fill(expr.value);
      return out;

    case 'param': {
      const v = params[expr.name];
      out.fill(typeof v === 'number' ? v : v ? 1 : 0);
      return out;
    }

    case 'uniform': {
      const v = scene.uniforms.scalars[expr.name] ?? 0;
      out.fill(v);
      return out;
    }

    case 'cell': {
      const buf = scene.cells[expr.name];
      if (buf && buf.length >= 64) {
        out.set(buf.subarray(0, 64));
      }
      return out;
    }

    case 'stencil':
      return evalStencil(expr.spec, scene.uniforms, out);

    case 'unary': {
      const a = evalGridExpr(expr.arg, scene, params);
      for (let i = 0; i < 64; i += 1) {
        const x = a[i];
        switch (expr.fn) {
          case 'abs':
            out[i] = Math.abs(x);
            break;
          case 'neg':
            out[i] = -x;
            break;
          case 'not':
            out[i] = x > 0.5 ? 0 : 1;
            break;
          case 'tanh':
            out[i] = Math.tanh(x);
            break;
          case 'exp':
            out[i] = Math.exp(x);
            break;
          case 'sqrt':
            out[i] = x > 0 ? Math.sqrt(x) : 0;
            break;
          case 'sign':
            out[i] = x > 0 ? 1 : x < 0 ? -1 : 0;
            break;
        }
      }
      return out;
    }

    case 'binary': {
      const a = evalGridExpr(expr.a, scene, params);
      const b = evalGridExpr(expr.b, scene, params);
      for (let i = 0; i < 64; i += 1) {
        const av = a[i];
        const bv = b[i];
        switch (expr.fn) {
          case 'add':
            out[i] = av + bv;
            break;
          case 'sub':
            out[i] = av - bv;
            break;
          case 'mul':
            out[i] = av * bv;
            break;
          case 'div':
            out[i] = bv === 0 ? 0 : av / bv;
            break;
          case 'min':
            out[i] = Math.min(av, bv);
            break;
          case 'max':
            out[i] = Math.max(av, bv);
            break;
          case 'and':
            out[i] = av > 0.5 && bv > 0.5 ? 1 : 0;
            break;
          case 'or':
            out[i] = av > 0.5 || bv > 0.5 ? 1 : 0;
            break;
          case 'xor':
            out[i] = av > 0.5 !== bv > 0.5 ? 1 : 0;
            break;
          case 'gt':
            out[i] = av > bv ? 1 : 0;
            break;
          case 'gte':
            out[i] = av >= bv ? 1 : 0;
            break;
          case 'lt':
            out[i] = av < bv ? 1 : 0;
            break;
          case 'lte':
            out[i] = av <= bv ? 1 : 0;
            break;
          case 'eq':
            out[i] = Math.abs(av - bv) < 1e-6 ? 1 : 0;
            break;
        }
      }
      return out;
    }

    case 'clamp': {
      const x = evalGridExpr(expr.x, scene, params);
      const lo = resolveNumberParam(expr.lo, params, 0);
      const hi = resolveNumberParam(expr.hi, params, 1);
      for (let i = 0; i < 64; i += 1) {
        out[i] = Math.min(hi, Math.max(lo, x[i]));
      }
      return out;
    }

    case 'step': {
      const x = evalGridExpr(expr.x, scene, params);
      const edge = resolveNumberParam(expr.edge, params, 0.5);
      for (let i = 0; i < 64; i += 1) {
        out[i] = x[i] >= edge ? 1 : 0;
      }
      return out;
    }

    case 'smoothstep': {
      const x = evalGridExpr(expr.x, scene, params);
      const e0 = resolveNumberParam(expr.e0, params, 0);
      const e1 = resolveNumberParam(expr.e1, params, 1);
      for (let i = 0; i < 64; i += 1) {
        out[i] = smoothstepScalar(e0, e1, x[i]);
      }
      return out;
    }

    case 'remap': {
      const x = evalGridExpr(expr.x, scene, params);
      const inMin = resolveNumberParam(expr.inMin, params, 0);
      const inMax = resolveNumberParam(expr.inMax, params, 1);
      const outMin = resolveNumberParam(expr.outMin, params, 0);
      const outMax = resolveNumberParam(expr.outMax, params, 1);
      const span = inMax - inMin;
      for (let i = 0; i < 64; i += 1) {
        const t = span === 0 ? 0 : Math.min(1, Math.max(0, (x[i] - inMin) / span));
        out[i] = outMin + t * (outMax - outMin);
      }
      return out;
    }

    case 'select': {
      const cond = evalGridExpr(expr.cond, scene, params);
      const a = evalGridExpr(expr.a, scene, params);
      const b = evalGridExpr(expr.b, scene, params);
      for (let i = 0; i < 64; i += 1) {
        out[i] = cond[i] > 0.5 ? a[i] : b[i];
      }
      return out;
    }

    case 'mask': {
      const field = evalGridExpr(expr.field, scene, params);
      const stencil = evalGridExpr(expr.stencil, scene, params);
      for (let i = 0; i < 64; i += 1) {
        out[i] = stencil[i] > 0.5 ? field[i] : 0;
      }
      return out;
    }

    case 'orientSign': {
      const field = evalGridExpr(expr.field, scene, params);
      const mult = scene.uniforms.orientation === 'white' ? 1 : -1;
      for (let i = 0; i < 64; i += 1) {
        out[i] = field[i] * mult;
      }
      return out;
    }

    case 'morph': {
      const mask = evalGridExpr(expr.mask, scene, params);
      return morphGrid(mask, expr.morphOp, expr.connectivity);
    }
  }
}

/**
 * Extracts connected components from an 8x8 mask (`val > 0.5`) using either 4-orthogonal
 * or 4-diagonal adjacency, filtered by `minSize`.
 */
export function findConnectedComponents(
  mask: Float32Array,
  connectivity: Connectivity,
  minSize = 1,
): number[][] {
  const visited = new Uint8Array(64);
  const components: number[][] = [];
  const deltas = connectivity === 'ortho' ? NEIGHBOR_DELTAS.ortho : NEIGHBOR_DELTAS.diag;

  for (let start = 0; start < 64; start += 1) {
    if (visited[start] || mask[start] <= 0.5) continue;
    const comp: number[] = [];
    const queue: number[] = [start];
    visited[start] = 1;

    while (queue.length > 0) {
      const cur = queue.shift()!;
      comp.push(cur);
      const f = cur & 7;
      const r = cur >> 3;
      for (const [df, dr] of deltas) {
        const nf = f + df;
        const nr = r + dr;
        if (nf < 0 || nf >= 8 || nr < 0 || nr >= 8) continue;
        const next = (nr << 3) | nf;
        if (!visited[next] && mask[next] > 0.5) {
          visited[next] = 1;
          queue.push(next);
        }
      }
    }

    if (comp.length >= minSize) {
      comp.sort((a, b) => a - b);
      components.push(comp);
    }
  }

  return components;
}
