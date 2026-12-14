import { isLightSquareIndex, squareToIndex } from '../board/boardGeometry';
import type { DistMetric, PipelineUniforms, StencilSpec } from './ir';

function makeStaticMask(
  predicate: (file: number, rank: number, idx: number) => boolean,
): Float32Array {
  const out = new Float32Array(64);
  for (let idx = 0; idx < 64; idx += 1) {
    const file = idx & 7;
    const rank = idx >> 3;
    out[idx] = predicate(file, rank, idx) ? 1 : 0;
  }
  return out;
}

export const STENCIL_LIGHT_SQUARES: Float32Array = makeStaticMask((_f, _r, idx) =>
  isLightSquareIndex(idx),
);
export const STENCIL_DARK_SQUARES: Float32Array = makeStaticMask(
  (_f, _r, idx) => !isLightSquareIndex(idx),
);
export const STENCIL_BOARD_RIM: Float32Array = makeStaticMask(
  (f, r) => f === 0 || f === 7 || r === 0 || r === 7,
);
export const STENCIL_CENTER_4: Float32Array = makeStaticMask(
  (f, r) => f >= 3 && f <= 4 && r >= 3 && r <= 4,
);
export const STENCIL_EXTENDED_CENTER: Float32Array = makeStaticMask(
  (f, r) => f >= 2 && f <= 5 && r >= 2 && r <= 5,
);

/**
 * Resolves a cell reference in a stencil/region spec:
 * supports literal squares (`"e4"`), built-in uniforms (`"hover.cell"`, `"select.cell"`, `"drag.from"`, `"drag.to"`),
 * or custom cell uniforms (`uniforms.cells[ref]`).
 */
export function resolveCellRef(ref: string, uniforms: PipelineUniforms): string | null {
  if (ref === 'hover.cell') return uniforms.hoverCell;
  if (ref === 'select.cell') return uniforms.selectCell;
  if (ref === 'drag.from') return uniforms.dragFrom;
  if (ref === 'drag.to') return uniforms.dragTo;
  if (Object.hasOwn(uniforms.cells, ref)) {
    return uniforms.cells[ref] ?? null;
  }
  return squareToIndex(ref) >= 0 ? ref : null;
}

export function evalStencil(
  spec: StencilSpec,
  uniforms: PipelineUniforms,
  out: Float32Array = new Float32Array(64),
): Float32Array {
  switch (spec.kind) {
    case 'LIGHT_SQUARES':
      out.set(STENCIL_LIGHT_SQUARES);
      return out;
    case 'DARK_SQUARES':
      out.set(STENCIL_DARK_SQUARES);
      return out;
    case 'BOARD_RIM':
      out.set(STENCIL_BOARD_RIM);
      return out;
    case 'CENTER_4':
      out.set(STENCIL_CENTER_4);
      return out;
    case 'EXTENDED_CENTER':
      out.set(STENCIL_EXTENDED_CENTER);
      return out;

    case 'SQUARE': {
      out.fill(0);
      const sq = resolveCellRef(spec.cell, uniforms);
      if (sq) {
        const idx = squareToIndex(sq);
        if (idx >= 0) out[idx] = 1;
      }
      return out;
    }

    case 'RECT': {
      out.fill(0);
      const a = resolveCellRef(spec.fromCell, uniforms);
      const b = resolveCellRef(spec.toCell, uniforms);
      if (!a || !b) return out;
      const idxA = squareToIndex(a);
      const idxB = squareToIndex(b);
      if (idxA < 0 || idxB < 0) return out;
      const minF = Math.min(idxA & 7, idxB & 7);
      const maxF = Math.max(idxA & 7, idxB & 7);
      const minR = Math.min(idxA >> 3, idxB >> 3);
      const maxR = Math.max(idxA >> 3, idxB >> 3);
      for (let r = minR; r <= maxR; r += 1) {
        for (let f = minF; f <= maxF; f += 1) {
          out[(r << 3) | f] = 1;
        }
      }
      return out;
    }

    case 'FILE_OF': {
      out.fill(0);
      const sq = resolveCellRef(spec.cell, uniforms);
      if (!sq) return out;
      const idx = squareToIndex(sq);
      if (idx < 0) return out;
      const file = idx & 7;
      for (let r = 0; r < 8; r += 1) {
        out[(r << 3) | file] = 1;
      }
      return out;
    }

    case 'RANK_OF': {
      out.fill(0);
      const sq = resolveCellRef(spec.cell, uniforms);
      if (!sq) return out;
      const idx = squareToIndex(sq);
      if (idx < 0) return out;
      const rank = idx >> 3;
      for (let f = 0; f < 8; f += 1) {
        out[(rank << 3) | f] = 1;
      }
      return out;
    }

    case 'DIAGS_OF': {
      out.fill(0);
      const sq = resolveCellRef(spec.cell, uniforms);
      if (!sq) return out;
      const idx = squareToIndex(sq);
      if (idx < 0) return out;
      const f0 = idx & 7;
      const r0 = idx >> 3;
      for (let r = 0; r < 8; r += 1) {
        for (let f = 0; f < 8; f += 1) {
          if (Math.abs(f - f0) === Math.abs(r - r0)) {
            out[(r << 3) | f] = 1;
          }
        }
      }
      return out;
    }

    case 'DIST': {
      out.fill(0);
      const sq = resolveCellRef(spec.cell, uniforms);
      if (!sq) return out;
      const idx = squareToIndex(sq);
      if (idx < 0) return out;
      const f0 = idx & 7;
      const r0 = idx >> 3;
      fillDistanceGrid(out, f0, r0, spec.metric);
      return out;
    }
  }
}

function fillDistanceGrid(out: Float32Array, f0: number, r0: number, metric: DistMetric): void {
  for (let r = 0; r < 8; r += 1) {
    for (let f = 0; f < 8; f += 1) {
      const df = Math.abs(f - f0);
      const dr = Math.abs(r - r0);
      let d: number;
      if (metric === 'manhattan') {
        d = df + dr;
      } else if (metric === 'chebyshev') {
        d = Math.max(df, dr);
      } else {
        d = Math.hypot(df, dr);
      }
      out[(r << 3) | f] = d;
    }
  }
}
