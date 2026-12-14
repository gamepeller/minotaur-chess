import { type BoardOrientation, visualGridToIndex } from '../board/boardGeometry';

const INF = 1e20;

/**
 * Maps canonical 8x8 `Float32Array(64)` (indexed `rank*8 + file`) into an oriented 8x8 visual grid
 * (indexed `row*8 + col`, top-left origin) for rasterization.
 */
export function orientGridToVisual8x8(
  grid: Float32Array,
  orientation: BoardOrientation,
  out: Float32Array = new Float32Array(64),
): Float32Array {
  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      out[row * 8 + col] = grid[visualGridToIndex(col, row, orientation)];
    }
  }
  return out;
}

/**
 * Nearest-neighbor square-locked lift (`8×8` → `N×N` visual subpixel space).
 * Guarantees crisp checkerboard alignment for `LIGHT_SQUARES` / `DARK_SQUARES` stencils.
 */
export function liftNearest(
  grid: Float32Array,
  orientation: BoardOrientation,
  size: number,
  out: Float32Array = new Float32Array(size * size),
): Float32Array {
  const vis = orientGridToVisual8x8(grid, orientation);
  const invCell = 8 / size;
  for (let py = 0; py < size; py += 1) {
    const row = Math.min(7, Math.floor(py * invCell));
    const rowOff = py * size;
    const visRowOff = row * 8;
    for (let px = 0; px < size; px += 1) {
      const col = Math.min(7, Math.floor(px * invCell));
      out[rowOff + px] = vis[visRowOff + col];
    }
  }
  return out;
}

/**
 * Bilinear upsample (`8×8` cell centers → `N×N` subpixel space) with configurable edge clamping.
 */
function upsampleBilinear(
  vis8x8: Float32Array,
  size: number,
  edge: 'clamp' | 'zero',
  out: Float32Array,
): void {
  const scale = 8 / size;
  for (let py = 0; py < size; py += 1) {
    const gy = (py + 0.5) * scale - 0.5;
    const y0 = Math.floor(gy);
    const ty = gy - y0;
    const y1 = y0 + 1;
    const rowOff = py * size;

    for (let px = 0; px < size; px += 1) {
      const gx = (px + 0.5) * scale - 0.5;
      const x0 = Math.floor(gx);
      const tx = gx - x0;
      const x1 = x0 + 1;

      const s00 = sampleVisual8x8(vis8x8, x0, y0, edge);
      const s10 = sampleVisual8x8(vis8x8, x1, y0, edge);
      const s01 = sampleVisual8x8(vis8x8, x0, y1, edge);
      const s11 = sampleVisual8x8(vis8x8, x1, y1, edge);

      const top = s00 + (s10 - s00) * tx;
      const bot = s01 + (s11 - s01) * tx;
      out[rowOff + px] = top + (bot - top) * ty;
    }
  }
}

function sampleVisual8x8(
  vis8x8: Float32Array,
  col: number,
  row: number,
  edge: 'clamp' | 'zero',
): number {
  if (edge === 'zero') {
    if (col < 0 || col > 7 || row < 0 || row > 7) return 0;
    return vis8x8[row * 8 + col];
  }
  const c = Math.max(0, Math.min(7, col));
  const r = Math.max(0, Math.min(7, row));
  return vis8x8[r * 8 + c];
}

function buildGaussianKernel(sigmaPx: number): Float32Array {
  const radius = Math.max(1, Math.min(48, Math.ceil(sigmaPx * 2.5)));
  const len = radius * 2 + 1;
  const kernel = new Float32Array(len);
  const invTwoSigmaSq = 1 / (2 * sigmaPx * sigmaPx);
  let sum = 0;
  for (let i = -radius; i <= radius; i += 1) {
    const w = Math.exp(-(i * i) * invTwoSigmaSq);
    kernel[i + radius] = w;
    sum += w;
  }
  for (let i = 0; i < len; i += 1) {
    kernel[i] /= sum;
  }
  return kernel;
}

function convolve1D(
  src: Float32Array,
  dst: Float32Array,
  size: number,
  dx: number,
  dy: number,
  kernel: Float32Array,
  edge: 'clamp' | 'zero',
): void {
  const radius = (kernel.length - 1) >> 1;
  for (let y = 0; y < size; y += 1) {
    const rowOff = y * size;
    for (let x = 0; x < size; x += 1) {
      let acc = 0;
      for (let k = -radius; k <= radius; k += 1) {
        let sx = x + k * dx;
        let sy = y + k * dy;
        let sample: number;
        if (sx < 0 || sx >= size || sy < 0 || sy >= size) {
          if (edge === 'zero') {
            sample = 0;
          } else {
            sx = Math.max(0, Math.min(size - 1, sx));
            sy = Math.max(0, Math.min(size - 1, sy));
            sample = src[sy * size + sx];
          }
        } else {
          sample = src[sy * size + sx];
        }
        acc += sample * kernel[k + radius];
      }
      dst[rowOff + x] = acc;
    }
  }
}

/**
 * Continuous Field Diffusion Lift (`8×8` → `N×N`):
 * Diffuses continuous signed or unsigned fields via separable Gaussian passes along:
 * - `'isotropic'`: horizontal + vertical Gaussian blur (smooth territory heatmaps, zero moat!)
 * - `'ortho'`: horizontal + vertical tight orthogonal diffusion
 * - `'diag'`: separable `+45°` and `-45°` diagonal diffusion (chess color-complex continuity!)
 */
export function liftDiffuse(
  grid: Float32Array,
  orientation: BoardOrientation,
  size: number,
  options: {
    axis: 'isotropic' | 'ortho' | 'diag';
    radius: number;
    edge?: 'clamp' | 'zero';
  },
  out: Float32Array = new Float32Array(size * size),
  scratch: Float32Array = new Float32Array(size * size),
): Float32Array {
  const edge = options.edge ?? 'clamp';

  if (options.axis === 'diag') {
    // Preserve exact square identity before diagonal diffusion so dark-square values
    // don't dilute into adjacent light squares during initial bilinear upsampling!
    liftNearest(grid, orientation, size, out);
  } else {
    const vis = orientGridToVisual8x8(grid, orientation);
    upsampleBilinear(vis, size, edge, out);
  }

  const pps = size / 8;
  const sigmaPx = Math.max(0, options.radius) * pps;
  if (sigmaPx < 0.35) {
    return out;
  }

  if (options.axis === 'diag') {
    // Diagonal step length is sqrt(2) pixels, so adjust sigma accordingly.
    const kernel = buildGaussianKernel(Math.max(0.5, sigmaPx / Math.SQRT2));
    convolve1D(out, scratch, size, 1, 1, kernel, edge);
    convolve1D(scratch, out, size, 1, -1, kernel, edge);
  } else {
    const kernel = buildGaussianKernel(sigmaPx);
    convolve1D(out, scratch, size, 1, 0, kernel, edge);
    convolve1D(scratch, out, size, 0, 1, kernel, edge);
  }

  return out;
}

/**
 * Exact O(N) 1D squared Euclidean Distance Transform (Felzenszwalb & Huttenlocher, 2012).
 * Computes `d[q] = min_p ((q - p)^2 + f[p])` in linear time using lower parabola envelope.
 */
function edt1D(f: Float32Array, n: number, d: Float32Array, v: Int32Array, z: Float32Array): void {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;

  for (let q = 1; q < n; q += 1) {
    const fq = f[q];
    let s = (fq + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    while (s <= z[k]) {
      k -= 1;
      s = (fq + q * q - (f[v[k]] + v[k] * v[k])) / (2 * q - 2 * v[k]);
    }
    k += 1;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }

  k = 0;
  for (let q = 0; q < n; q += 1) {
    while (z[k + 1] < q) {
      k += 1;
    }
    const dq = q - v[k];
    d[q] = dq * dq + f[v[k]];
  }
}

/**
 * Exact O(W·H) 2D squared Euclidean Distance Transform on a square `size × size` binary grid.
 * Writes squared pixel distances to `out`.
 */
function edt2DSquared(
  binary: Uint8Array,
  targetVal: 0 | 1,
  size: number,
  out: Float32Array,
  fBuf: Float32Array,
  dBuf: Float32Array,
  vBuf: Int32Array,
  zBuf: Float32Array,
): boolean {
  let hasAny = false;
  for (let i = 0; i < size * size; i += 1) {
    if (binary[i] === targetVal) {
      out[i] = 0;
      hasAny = true;
    } else {
      out[i] = INF;
    }
  }
  if (!hasAny) {
    return false;
  }

  // Pass 1: columns
  for (let x = 0; x < size; x += 1) {
    for (let y = 0; y < size; y += 1) {
      fBuf[y] = out[y * size + x];
    }
    edt1D(fBuf, size, dBuf, vBuf, zBuf);
    for (let y = 0; y < size; y += 1) {
      out[y * size + x] = dBuf[y];
    }
  }

  // Pass 2: rows
  for (let y = 0; y < size; y += 1) {
    const rowOff = y * size;
    for (let x = 0; x < size; x += 1) {
      fBuf[x] = out[rowOff + x];
    }
    edt1D(fBuf, size, dBuf, vBuf, zBuf);
    for (let x = 0; x < size; x += 1) {
      out[rowOff + x] = dBuf[x];
    }
  }

  return true;
}

/**
 * Exact O(W·H) 2-pass Felzenszwalb-Huttenlocher Euclidean Distance Transform (`sdf` / `edt`) Lift.
 *
 * Returns exact distance in **square units**:
 * - `mode === 'unsigned'`: `0` inside mask, `> 0` outside mask
 * - `mode === 'signed'`: `< 0` inside mask, `> 0` outside mask (exact `-0.5/pps` at inner boundary pixel)
 * - If mask is completely empty: returns `+8.0` everywhere.
 * - If mask covers the entire board: returns `-8.0` (signed) or `0.0` (unsigned) everywhere.
 */
export function liftSdf(
  grid: Float32Array,
  orientation: BoardOrientation,
  size: number,
  options: {
    mode?: 'signed' | 'unsigned';
    threshold?: number;
  } = {},
  out: Float32Array = new Float32Array(size * size),
  scratchOutside: Float32Array = new Float32Array(size * size),
): Float32Array {
  const mode = options.mode ?? 'signed';
  const threshold = options.threshold ?? 0.5;
  const vis = orientGridToVisual8x8(grid, orientation);
  const total = size * size;
  const binary = new Uint8Array(total);
  const invCell = 8 / size;

  let insideCount = 0;
  for (let py = 0; py < size; py += 1) {
    const row = Math.min(7, Math.floor(py * invCell));
    const rowOff = py * size;
    const visRowOff = row * 8;
    for (let px = 0; px < size; px += 1) {
      const col = Math.min(7, Math.floor(px * invCell));
      if (vis[visRowOff + col] > threshold) {
        binary[rowOff + px] = 1;
        insideCount += 1;
      }
    }
  }

  if (insideCount === 0) {
    out.fill(8);
    return out;
  }
  if (insideCount === total) {
    out.fill(mode === 'signed' ? -8 : 0);
    return out;
  }

  const fBuf = new Float32Array(size);
  const dBuf = new Float32Array(size);
  const vBuf = new Int32Array(size);
  const zBuf = new Float32Array(size + 1);
  const invPps = 8 / size;

  // Distance from outside pixels to nearest inside pixel
  edt2DSquared(binary, 1, size, scratchOutside, fBuf, dBuf, vBuf, zBuf);

  if (mode === 'unsigned') {
    for (let i = 0; i < total; i += 1) {
      out[i] = Math.sqrt(scratchOutside[i]) * invPps;
    }
    return out;
  }

  // Distance from inside pixels to nearest outside pixel
  edt2DSquared(binary, 0, size, out, fBuf, dBuf, vBuf, zBuf);

  for (let i = 0; i < total; i += 1) {
    if (binary[i] === 1) {
      // Shift by 0.5 pixel so zero crossing falls cleanly on the square edge boundary.
      out[i] = -(Math.sqrt(out[i]) - 0.5) * invPps;
    } else {
      out[i] = (Math.sqrt(scratchOutside[i]) - 0.5) * invPps;
    }
  }

  return out;
}
