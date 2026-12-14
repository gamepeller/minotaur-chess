import { type BoardOrientation, indexToSquare } from '../board/boardGeometry';
import type {
  CompositedEdgePath,
  CompositedFloorSprite,
  CompositedTokenSprite,
  EdgePathItem,
  EntityModItem,
  FloorSpriteItem,
  GhostEntityItem,
  MergedEntityMod,
  PassOutput,
  PipelineFrame,
  RasterLayerOutput,
  RegionPolygonItem,
  TokenAnchor,
  TokenSpriteItem,
} from './ir';
import type { FieldRasterBackend } from './rasterBackend';

const FRAME_NEST_GAP = 1.6;
const PERIMETER_ANCHOR_RING: readonly TokenAnchor[] = ['nw', 'n', 'ne', 'se', 's', 'sw'];

/**
 * Resolves `Z2_FLOOR` overdraw dynamically:
 * When 2+ active passes emit a `frame` on the same square, lower-priority frames automatically
 * nest inward (`inset += prevStrokeWidth + gap`). When the outer pass turns off, the inner
 * frame seamlessly expands right back to its default outer rim!
 */
function compositeFloorSprites(raw: readonly FloorSpriteItem[]): CompositedFloorSprite[] {
  const framesByCell = new Map<number, FloorSpriteItem[]>();
  const nonFrames: CompositedFloorSprite[] = [];

  for (const item of raw) {
    if (item.shape === 'frame') {
      const list = framesByCell.get(item.cellIndex);
      if (list) list.push(item);
      else framesByCell.set(item.cellIndex, [item]);
    } else {
      nonFrames.push({ ...item, resolvedInset: item.inset });
    }
  }

  const nestedFrames: CompositedFloorSprite[] = [];
  for (const list of framesByCell.values()) {
    // Higher priority claims the outermost rim; deterministic tie-breaker by passId.
    list.sort((a, b) => b.priority - a.priority || a.passId.localeCompare(b.passId));
    let nextInset = list[0].inset;
    for (let i = 0; i < list.length; i += 1) {
      const item = list[i];
      const resolvedInset = i === 0 ? item.inset : Math.max(item.inset, nextInset);
      nestedFrames.push({ ...item, resolvedInset });
      nextInset = resolvedInset + item.strokeWidth + FRAME_NEST_GAP;
    }
  }

  // Render non-frames (vignettes/fills/radials/corners) first, then nested frames on top.
  return [...nonFrames, ...nestedFrames];
}

/**
 * Resolves `Z3_PIECE` entity modifiers across active passes:
 * - Opacity & saturate combine via minimum (dimming wins unless overridden by higher priority)
 * - Scale multiplies cleanly
 * - Highest-priority halo and tint win
 */
function compositeEntityMods(raw: readonly EntityModItem[]): Map<string, MergedEntityMod> {
  const byCell = new Map<number, EntityModItem[]>();
  for (const item of raw) {
    const list = byCell.get(item.cellIndex);
    if (list) list.push(item);
    else byCell.set(item.cellIndex, [item]);
  }

  const out = new Map<string, MergedEntityMod>();
  for (const [cellIndex, items] of byCell.entries()) {
    items.sort((a, b) => b.priority - a.priority || a.passId.localeCompare(b.passId));
    let opacity = 1;
    let saturate = 1;
    let scale = 1;
    let tint: string | undefined;
    let halo: MergedEntityMod['halo'];

    for (const item of items) {
      if (item.opacity !== undefined) opacity = Math.min(opacity, item.opacity);
      if (item.saturate !== undefined) saturate = Math.min(saturate, item.saturate);
      if (item.scale !== undefined) scale *= item.scale;
      if (tint === undefined && item.tint !== undefined) tint = item.tint;
      if (halo === undefined && item.halo !== undefined) halo = item.halo;
    }

    out.set(indexToSquare(cellIndex), { opacity, saturate, scale, tint, halo });
  }
  return out;
}

/**
 * Resolves `Z4_TOKEN` 7-anchor slot collisions (`nw`, `n`, `ne`, `se`, `s`, `sw`, `center`)
 * per cell dynamically across only currently active passes:
 * - `'priority'`: highest-priority token wins the anchor; duplicates dropped
 * - `'auto-flow'`: walks clockwise to nearest unoccupied perimeter anchor; falls back to stacking
 * - `'stack'`: stacks cleanly on the requested anchor with incrementing `stackIndex`
 */
function compositeTokens(raw: readonly TokenSpriteItem[]): CompositedTokenSprite[] {
  const byCell = new Map<number, TokenSpriteItem[]>();
  for (const item of raw) {
    const list = byCell.get(item.cellIndex);
    if (list) list.push(item);
    else byCell.set(item.cellIndex, [item]);
  }

  const out: CompositedTokenSprite[] = [];

  for (const items of byCell.values()) {
    items.sort((a, b) => b.priority - a.priority || a.passId.localeCompare(b.passId));
    const occupancy = new Map<TokenAnchor, number>();

    for (const item of items) {
      const wanted = item.anchor;
      const usedCount = occupancy.get(wanted) ?? 0;

      if (usedCount === 0) {
        occupancy.set(wanted, 1);
        out.push({ ...item, resolvedAnchor: wanted, stackIndex: 0 });
        continue;
      }

      if (item.slotPolicy === 'priority') {
        // Higher-priority token already claimed this exact anchor slot.
        continue;
      }

      if (item.slotPolicy === 'auto-flow' && wanted !== 'center') {
        const startIdx = PERIMETER_ANCHOR_RING.indexOf(wanted);
        let fallbackAnchor: TokenAnchor | null = null;
        if (startIdx >= 0) {
          for (let offset = 1; offset < PERIMETER_ANCHOR_RING.length; offset += 1) {
            const candidate =
              PERIMETER_ANCHOR_RING[(startIdx + offset) % PERIMETER_ANCHOR_RING.length];
            if ((occupancy.get(candidate) ?? 0) === 0) {
              fallbackAnchor = candidate;
              break;
            }
          }
        }
        if (fallbackAnchor) {
          occupancy.set(fallbackAnchor, 1);
          out.push({ ...item, resolvedAnchor: fallbackAnchor, stackIndex: 0 });
          continue;
        }
      }

      occupancy.set(wanted, usedCount + 1);
      out.push({ ...item, resolvedAnchor: wanted, stackIndex: usedCount });
    }
  }

  return out;
}

/**
 * Resolves `Z5_VECTOR` parallel-edge overdraw dynamically:
 * Whenever 2+ active edges share the same unordered endpoint pair `{from, to}` (and have no `via[]`
 * waypoints and `routing === 'auto'`), automatically separates them into gentle symmetric opposing
 * quadratic arcs (`+curve` / `-curve`). When only 1 edge occupies `(A, B)`, it stays dead straight!
 */
function edgePairKey(a: string, b: string): string {
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

function compositeEdges(raw: readonly EdgePathItem[]): CompositedEdgePath[] {
  const groups = new Map<string, number[]>();
  const straightOccupied = new Set<string>();

  for (let i = 0; i < raw.length; i += 1) {
    const e = raw[i];
    if (e.via && e.via.length > 0) {
      // Multi-leg rays (e.g. pins/skewers/batteries) run straight between consecutive waypoints
      // and along their overall span; record those lanes so 'auto' edges curve cleanly around them.
      const pts = [e.from, ...e.via, e.to];
      for (let k = 0; k < pts.length - 1; k += 1) {
        straightOccupied.add(edgePairKey(pts[k], pts[k + 1]));
      }
      straightOccupied.add(edgePairKey(e.from, e.to));
      continue;
    }
    const key = edgePairKey(e.from, e.to);
    if (e.routing === 'straight') {
      straightOccupied.add(key);
    }
    const list = groups.get(key);
    if (list) list.push(i);
    else groups.set(key, [i]);
  }

  const out: CompositedEdgePath[] = raw.map((e) => ({
    ...e,
    resolvedRouting: e.routing === 'auto' ? 'straight' : e.routing,
    resolvedCurve: e.routing === 'arc' ? e.arcCurve : 0,
  }));

  for (const [key, indices] of groups.entries()) {
    const autoIndices = indices.filter((idx) => raw[idx].routing === 'auto');
    if (autoIndices.length === 0) continue;

    // Check if an explicit 'straight' edge or multi-leg ray already claims the center lane (curve === 0).
    const hasExplicitStraight = straightOccupied.has(key);
    if (!hasExplicitStraight && autoIndices.length < 2) continue;

    // Assign symmetric curve offsets around 0:
    // - Without an explicit straight edge: 2 -> [-1, +1]; 3 -> [-1, 0, +1].
    // - With an explicit straight edge: every auto edge gets a non-zero lane (-1, +1, -2, +2, ...).
    const count = autoIndices.length;
    for (let rank = 0; rank < count; rank += 1) {
      const idx = autoIndices[rank];
      const item = raw[idx];
      let slot: number;
      if (hasExplicitStraight) {
        const tier = Math.floor(rank / 2) + 1;
        slot = rank % 2 === 0 ? -tier : tier;
      } else {
        const centered = rank - (count - 1) / 2;
        slot = Math.abs(centered) < 1e-6 ? 0 : Math.sign(centered) * Math.ceil(Math.abs(centered));
      }

      if (slot === 0) {
        out[idx] = { ...item, resolvedRouting: 'straight', resolvedCurve: 0 };
      } else {
        // Normalize curve orientation relative to canonical pair ordering so opposing A->B and B->A
        // edges actually curve onto OPPOSITE sides rather than the same side!
        const canonicalDir = item.from < item.to ? 1 : -1;
        const step = Math.max(18, item.arcCurve);
        out[idx] = {
          ...item,
          resolvedRouting: 'arc',
          resolvedCurve: slot * step * canonicalDir,
        };
      }
    }
  }

  return out;
}

/**
 * Deterministic Final Compositor consuming isolated `PassOutput[]` and producing one ready-to-render
 * `PipelineFrame` across all 6 Z-buckets (`Z0_FIELD` .. `Z5_VECTOR`).
 */
export function compositePassOutputs(
  outputs: readonly PassOutput[],
  orientation: BoardOrientation,
  backend: FieldRasterBackend,
  meta: {
    readonly isSoloed: boolean;
    readonly cacheHits: number;
    readonly rasterRecomputes: number;
  },
): PipelineFrame {
  const rasters: RasterLayerOutput[] = [];
  const regions: RegionPolygonItem[] = [];
  const floorRaw: FloorSpriteItem[] = [];
  const entityRaw: EntityModItem[] = [];
  const ghosts: GhostEntityItem[] = [];
  const tokensRaw: TokenSpriteItem[] = [];
  const edgesRaw: EdgePathItem[] = [];

  for (const out of outputs) {
    if (out.raster) rasters.push(out.raster);
    if (out.regions) regions.push(...out.regions);
    if (out.floorSprites) floorRaw.push(...out.floorSprites);
    if (out.entityMods) entityRaw.push(...out.entityMods);
    if (out.ghosts) ghosts.push(...out.ghosts);
    if (out.tokens) tokensRaw.push(...out.tokens);
    if (out.edges) edgesRaw.push(...out.edges);
  }

  const raster = backend.compositeRasters(rasters, meta.isSoloed);
  const floorSprites = compositeFloorSprites(floorRaw);
  const entityMods = compositeEntityMods(entityRaw);
  const tokens = compositeTokens(tokensRaw);
  const edges = compositeEdges(edgesRaw);

  return {
    orientation,
    raster,
    regions,
    floorSprites,
    entityMods,
    ghosts,
    tokens,
    edges,
    stats: {
      activePasses: outputs.length,
      cacheHits: meta.cacheHits,
      rasterRecomputes: meta.rasterRecomputes,
    },
  };
}
