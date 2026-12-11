import { squareToVisualGrid, type BoardOrientation } from './squareGeometry';

export const DEFAULT_SDF_PIXELS_PER_SQUARE = 24;

export type SdfWashChannel = 'positive' | 'negative';
export type SdfWashMode = 'none' | 'both' | 'positive' | 'negative';

export interface SdfFieldSample {
  /** Algebraic square coordinate ('a1'..'h8'). */
  sq: string;
  /** Signed polarity channel rendered in its corresponding RGB tint. */
  channel: SdfWashChannel;
  /** Normalized strength in (0, 1] controlling local wash opacity. */
  intensity: number;
}

export interface SdfWashOptions {
  pixelsPerSquare?: number;
  positiveRgb?: readonly [number, number, number];
  negativeRgb?: readonly [number, number, number];
  minAlpha?: number;
  maxAlpha?: number;
  minIntensity?: number;
  blurPasses?: number;
}

export interface SdfWashTexture {
  size: number;
  rgba: Uint8ClampedArray;
}

const DEFAULT_POSITIVE_RGB: readonly [number, number, number] = [16, 185, 129]; // emerald-500
const DEFAULT_NEGATIVE_RGB: readonly [number, number, number] = [244, 63, 94]; // rose-500
const DEFAULT_MIN_ALPHA = 0.115;
const DEFAULT_MAX_ALPHA = 0.21;
const DEFAULT_MIN_INTENSITY = 0.55;
const DEFAULT_BLUR_PASSES = 3;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Separable multi-pass box blur (Gaussian SDF proxy) with clamp-to-edge on outer board
 * boundaries so territory islands stay flush against the board rim while interior
 * convex corners round smoothly and concave L-corners fillet organically.
 */
function blurFieldInPlace(
  src: Float32Array,
  scratch: Float32Array,
  size: number,
  radius: number,
  passes = DEFAULT_BLUR_PASSES,
): void {
  if (radius <= 0) return;
  const diameter = radius * 2 + 1;
  const invDiameter = 1 / diameter;

  for (let pass = 0; pass < passes; pass += 1) {
    // Horizontal pass: src -> scratch
    for (let y = 0; y < size; y += 1) {
      const rowOffset = y * size;
      let sum = src[rowOffset] * (radius + 1);
      for (let k = 1; k <= radius; k += 1) {
        sum += src[rowOffset + Math.min(size - 1, k)];
      }
      for (let x = 0; x < size; x += 1) {
        scratch[rowOffset + x] = sum * invDiameter;
        const removeIdx = Math.max(0, x - radius);
        const addIdx = Math.min(size - 1, x + radius + 1);
        sum += src[rowOffset + addIdx] - src[rowOffset + removeIdx];
      }
    }

    // Vertical pass: scratch -> src
    for (let x = 0; x < size; x += 1) {
      let sum = scratch[x] * (radius + 1);
      for (let k = 1; k <= radius; k += 1) {
        sum += scratch[Math.min(size - 1, k) * size + x];
      }
      for (let y = 0; y < size; y += 1) {
        src[y * size + x] = sum * invDiameter;
        const removeIdx = Math.max(0, y - radius);
        const addIdx = Math.min(size - 1, y + radius + 1);
        sum += scratch[addIdx * size + x] - scratch[removeIdx * size + x];
      }
    }
  }
}

/**
 * Evaluates a board-wide Signed-Distance-Field-smoothed two-channel RGBA field texture.
 * Pure typed-array math (Canvas-free) so it can be unit tested directly in Node/Vitest.
 */
export function computeSdfWashRgba(
  samples: readonly SdfFieldSample[],
  orientation: BoardOrientation,
  mode: SdfWashMode,
  options: SdfWashOptions = {},
): SdfWashTexture | null {
  if (mode === 'none' || samples.length === 0) return null;

  const pixelsPerSquare = options.pixelsPerSquare ?? DEFAULT_SDF_PIXELS_PER_SQUARE;
  const positiveRgb = options.positiveRgb ?? DEFAULT_POSITIVE_RGB;
  const negativeRgb = options.negativeRgb ?? DEFAULT_NEGATIVE_RGB;
  const minAlpha = options.minAlpha ?? DEFAULT_MIN_ALPHA;
  const maxAlpha = options.maxAlpha ?? DEFAULT_MAX_ALPHA;
  const minIntensity = options.minIntensity ?? DEFAULT_MIN_INTENSITY;
  const blurPasses = options.blurPasses ?? DEFAULT_BLUR_PASSES;

  const size = pixelsPerSquare * 8;
  const pixelCount = size * size;
  const positiveShape = new Float32Array(pixelCount);
  const positiveStrength = new Float32Array(pixelCount);
  const negativeShape = new Float32Array(pixelCount);
  const negativeStrength = new Float32Array(pixelCount);

  let hasPositive = false;
  let hasNegative = false;

  for (const sample of samples) {
    if (sample.intensity <= 0) continue;
    if (mode === 'positive' && sample.channel !== 'positive') continue;
    if (mode === 'negative' && sample.channel !== 'negative') continue;

    const grid = squareToVisualGrid(sample.sq, orientation);
    if (!grid) continue;

    const weight = Math.max(minIntensity, Math.min(1.0, sample.intensity));
    const x0 = grid.col * pixelsPerSquare;
    const y0 = grid.row * pixelsPerSquare;

    if (sample.channel === 'positive') {
      hasPositive = true;
      for (let py = y0; py < y0 + pixelsPerSquare; py += 1) {
        const rowOffset = py * size;
        for (let px = x0; px < x0 + pixelsPerSquare; px += 1) {
          positiveShape[rowOffset + px] = 1.0;
          positiveStrength[rowOffset + px] = weight;
        }
      }
    } else {
      hasNegative = true;
      for (let py = y0; py < y0 + pixelsPerSquare; py += 1) {
        const rowOffset = py * size;
        for (let px = x0; px < x0 + pixelsPerSquare; px += 1) {
          negativeShape[rowOffset + px] = 1.0;
          negativeStrength[rowOffset + px] = weight;
        }
      }
    }
  }

  if (!hasPositive && !hasNegative) {
    return null;
  }

  const scratch = new Float32Array(pixelCount);
  const blurRadius = Math.max(1, Math.round(pixelsPerSquare * 0.24));

  if (hasPositive) {
    blurFieldInPlace(positiveShape, scratch, size, blurRadius, blurPasses);
    blurFieldInPlace(positiveStrength, scratch, size, blurRadius, blurPasses);
  }
  if (hasNegative) {
    blurFieldInPlace(negativeShape, scratch, size, blurRadius, blurPasses);
    blurFieldInPlace(negativeStrength, scratch, size, blurRadius, blurPasses);
  }

  const rgba = new Uint8ClampedArray(pixelCount * 4);
  const alphaSpan = maxAlpha - minAlpha;
  const weightSpan = Math.max(1e-6, 1.0 - minIntensity);

  for (let i = 0; i < pixelCount; i += 1) {
    const p = positiveShape[i];
    const n = negativeShape[i];
    const signed = mode === 'positive' ? p : mode === 'negative' ? -n : p - n;

    if (signed > 0.30) {
      const coverage = smoothstep(0.30, 0.70, signed);
      if (coverage > 0.002) {
        const localIntensity =
          p > 0.01 ? Math.max(minIntensity, Math.min(1.0, positiveStrength[i] / p)) : minIntensity;
        const normalizedStrength = (localIntensity - minIntensity) / weightSpan;
        const alpha = coverage * (minAlpha + alphaSpan * normalizedStrength);
        const outIdx = i * 4;
        rgba[outIdx] = positiveRgb[0];
        rgba[outIdx + 1] = positiveRgb[1];
        rgba[outIdx + 2] = positiveRgb[2];
        rgba[outIdx + 3] = Math.round(alpha * 255);
      }
    } else if (signed < -0.30) {
      const coverage = smoothstep(0.30, 0.70, -signed);
      if (coverage > 0.002) {
        const localIntensity =
          n > 0.01 ? Math.max(minIntensity, Math.min(1.0, negativeStrength[i] / n)) : minIntensity;
        const normalizedStrength = (localIntensity - minIntensity) / weightSpan;
        const alpha = coverage * (minAlpha + alphaSpan * normalizedStrength);
        const outIdx = i * 4;
        rgba[outIdx] = negativeRgb[0];
        rgba[outIdx + 1] = negativeRgb[1];
        rgba[outIdx + 2] = negativeRgb[2];
        rgba[outIdx + 3] = Math.round(alpha * 255);
      }
    }
  }

  return { size, rgba };
}

/**
 * Generates a single cached board-wide PNG data URL for an SDF-smoothed two-channel wash,
 * sliced cleanly across all 64 squares underneath chess pieces via CSS background-position.
 */
export function buildSdfWashDataUrl(
  samples: readonly SdfFieldSample[],
  orientation: BoardOrientation,
  mode: SdfWashMode,
  options: SdfWashOptions = {},
): string | null {
  if (typeof document === 'undefined') return null;
  const texture = computeSdfWashRgba(samples, orientation, mode, options);
  if (!texture) return null;

  const canvas = document.createElement('canvas');
  canvas.width = texture.size;
  canvas.height = texture.size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const imageData = ctx.createImageData(texture.size, texture.size);
  imageData.data.set(texture.rgba);
  ctx.putImageData(imageData, 0, 0);
  return canvas.toDataURL('image/png');
}
