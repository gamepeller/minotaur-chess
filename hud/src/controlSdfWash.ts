import type { PositionTelemetry } from '@minotaur-chess/telemetry';
import {
  deriveSquareControl,
  squareToVisualGrid,
  type BoardOrientation,
  type ControlWashMode,
} from './hudViewModel';

export const DEFAULT_SDF_PIXELS_PER_SQUARE = 24;

const FRIENDLY_RGB = [16, 185, 129] as const; // emerald-500
const ENEMY_RGB = [244, 63, 94] as const; // rose-500

// Soft organic wash opacity (outline-free): subtle for ±1, richer for ±2+
const BASE_STRENGTH_1_ALPHA = 0.115;
const BASE_STRENGTH_2_ALPHA = 0.21;
const STRENGTH_1_WEIGHT = 0.55;

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Separable 3-pass box blur (Gaussian SDF proxy) with clamp-to-edge on outer board
 * boundaries so territory islands stay flush against the board rim while interior
 * convex corners round smoothly and concave L-corners fillet organically.
 */
function blurFieldInPlace(
  src: Float32Array,
  scratch: Float32Array,
  size: number,
  radius: number,
  passes = 3,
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

export interface ControlSdfTexture {
  size: number;
  rgba: Uint8ClampedArray;
}

/**
 * Evaluates a board-wide Signed-Distance-Field-smoothed RGBA control wash field.
 * Pure typed-array math (Canvas-free) so it can be unit tested directly in Vitest.
 */
export function computeControlSdfRgba(
  telemetry: PositionTelemetry | null,
  orientation: BoardOrientation,
  mode: ControlWashMode,
  pixelsPerSquare = DEFAULT_SDF_PIXELS_PER_SQUARE,
): ControlSdfTexture | null {
  if (!telemetry || mode === 'none') return null;

  const size = pixelsPerSquare * 8;
  const pixelCount = size * size;
  const friendlyShape = new Float32Array(pixelCount);
  const friendlyStrength = new Float32Array(pixelCount);
  const enemyShape = new Float32Array(pixelCount);
  const enemyStrength = new Float32Array(pixelCount);

  let hasFriendly = false;
  let hasEnemy = false;

  for (const sqData of telemetry.squares) {
    const { polarity, strength } = deriveSquareControl(sqData, orientation);
    if (polarity === 'neutral' || strength === 0) continue;
    if (mode === 'friendly' && polarity !== 'friendly') continue;
    if (mode === 'enemy' && polarity !== 'enemy') continue;

    const grid = squareToVisualGrid(sqData.sq, orientation);
    if (!grid) continue;

    const weight = strength >= 2 ? 1.0 : STRENGTH_1_WEIGHT;
    const x0 = grid.col * pixelsPerSquare;
    const y0 = grid.row * pixelsPerSquare;

    if (polarity === 'friendly') {
      hasFriendly = true;
      for (let py = y0; py < y0 + pixelsPerSquare; py += 1) {
        const rowOffset = py * size;
        for (let px = x0; px < x0 + pixelsPerSquare; px += 1) {
          friendlyShape[rowOffset + px] = 1.0;
          friendlyStrength[rowOffset + px] = weight;
        }
      }
    } else {
      hasEnemy = true;
      for (let py = y0; py < y0 + pixelsPerSquare; py += 1) {
        const rowOffset = py * size;
        for (let px = x0; px < x0 + pixelsPerSquare; px += 1) {
          enemyShape[rowOffset + px] = 1.0;
          enemyStrength[rowOffset + px] = weight;
        }
      }
    }
  }

  if (!hasFriendly && !hasEnemy) {
    return null;
  }

  const scratch = new Float32Array(pixelCount);
  const blurRadius = Math.max(1, Math.round(pixelsPerSquare * 0.24));

  if (hasFriendly) {
    blurFieldInPlace(friendlyShape, scratch, size, blurRadius, 3);
    blurFieldInPlace(friendlyStrength, scratch, size, blurRadius, 3);
  }
  if (hasEnemy) {
    blurFieldInPlace(enemyShape, scratch, size, blurRadius, 3);
    blurFieldInPlace(enemyStrength, scratch, size, blurRadius, 3);
  }

  const rgba = new Uint8ClampedArray(pixelCount * 4);
  const alphaSpan = BASE_STRENGTH_2_ALPHA - BASE_STRENGTH_1_ALPHA;
  const weightSpan = 1.0 - STRENGTH_1_WEIGHT;

  for (let i = 0; i < pixelCount; i += 1) {
    const f = friendlyShape[i];
    const e = enemyShape[i];
    const signed = mode === 'friendly' ? f : mode === 'enemy' ? -e : f - e;

    if (signed > 0.30) {
      const coverage = smoothstep(0.30, 0.70, signed);
      if (coverage > 0.002) {
        const localIntensity =
          f > 0.01 ? Math.max(STRENGTH_1_WEIGHT, Math.min(1.0, friendlyStrength[i] / f)) : STRENGTH_1_WEIGHT;
        const normalizedStrength = (localIntensity - STRENGTH_1_WEIGHT) / weightSpan;
        const alpha = coverage * (BASE_STRENGTH_1_ALPHA + alphaSpan * normalizedStrength);
        const outIdx = i * 4;
        rgba[outIdx] = FRIENDLY_RGB[0];
        rgba[outIdx + 1] = FRIENDLY_RGB[1];
        rgba[outIdx + 2] = FRIENDLY_RGB[2];
        rgba[outIdx + 3] = Math.round(alpha * 255);
      }
    } else if (signed < -0.30) {
      const coverage = smoothstep(0.30, 0.70, -signed);
      if (coverage > 0.002) {
        const localIntensity =
          e > 0.01 ? Math.max(STRENGTH_1_WEIGHT, Math.min(1.0, enemyStrength[i] / e)) : STRENGTH_1_WEIGHT;
        const normalizedStrength = (localIntensity - STRENGTH_1_WEIGHT) / weightSpan;
        const alpha = coverage * (BASE_STRENGTH_1_ALPHA + alphaSpan * normalizedStrength);
        const outIdx = i * 4;
        rgba[outIdx] = ENEMY_RGB[0];
        rgba[outIdx + 1] = ENEMY_RGB[1];
        rgba[outIdx + 2] = ENEMY_RGB[2];
        rgba[outIdx + 3] = Math.round(alpha * 255);
      }
    }
  }

  return { size, rgba };
}

/**
 * Generates a single cached board-wide PNG data URL for the SDF-smoothed control wash,
 * sliced cleanly across all 64 squares underneath chess pieces via CSS background-position.
 */
export function buildControlSdfDataUrl(
  telemetry: PositionTelemetry | null,
  orientation: BoardOrientation,
  mode: ControlWashMode,
  pixelsPerSquare = DEFAULT_SDF_PIXELS_PER_SQUARE,
): string | null {
  if (typeof document === 'undefined') return null;
  const texture = computeControlSdfRgba(telemetry, orientation, mode, pixelsPerSquare);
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
