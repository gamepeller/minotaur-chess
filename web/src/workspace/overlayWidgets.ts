import {
  ALL_WIDGET_IDS,
  DEFAULT_TOP_RAIL_WIDGETS,
  isWidgetId,
  type WidgetId,
} from './panelRegistry';

export type OverlayEdge = 'top' | 'bottom' | 'left' | 'right';
export type OverlayAlign = 'start' | 'center' | 'end';
export type OverlaySurfaceHostId = 'stage' | `panel:${string}`;
export type OverlayHostId = 'top-rail' | OverlaySurfaceHostId;

export interface OverlayRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type OverlayPlacement =
  | { kind: 'top-rail'; order: number }
  | {
      kind: 'docked';
      hostId: OverlaySurfaceHostId;
      edge: OverlayEdge;
      align: OverlayAlign;
      order: number;
      collapsed?: boolean;
    }
  | {
      kind: 'floating';
      hostId: OverlaySurfaceHostId;
      /** Normalized 0..1 position inside host bounds so floating widgets stay inside on resize. */
      rx: number;
      ry: number;
      collapsed?: boolean;
    }
  | { kind: 'hidden' };

export type OverlayWidgetLayout = Record<WidgetId, OverlayPlacement>;

export type OverlayDropTarget =
  | { kind: 'top-rail'; insertIndex: number }
  | {
      kind: 'docked';
      hostId: OverlaySurfaceHostId;
      edge: OverlayEdge;
      align: OverlayAlign;
    }
  | {
      kind: 'floating';
      hostId: OverlaySurfaceHostId;
      rx: number;
      ry: number;
    };

export interface OverlayHostCandidate {
  hostId: OverlayHostId;
  rect: OverlayRect;
  /** Higher zOrder wins when two panel surfaces overlap (e.g. slide-out border over regular panel). */
  zOrder?: number;
  /** Existing inline top-rail item bounds (used to compute insertion index on the Top Rail). */
  railItems?: ReadonlyArray<{ widgetId: WidgetId; rect: OverlayRect }>;
}

export interface HostDockedEdgeFlags {
  top: boolean;
  bottom: boolean;
  left: boolean;
  right: boolean;
}

export const OVERLAY_EDGES: readonly OverlayEdge[] = ['top', 'bottom', 'left', 'right'];
export const OVERLAY_ALIGNS: readonly OverlayAlign[] = ['start', 'center', 'end'];

const FLOAT_INSET_PX = 4;
const TOP_RAIL_MAGNET_PX = 8;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5;
  return Math.min(1, Math.max(0, value));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}

export function makePanelHostId(tabId: string): `panel:${string}` {
  return `panel:${tabId}`;
}

export function parsePanelHostTabId(hostId: OverlayHostId): string | null {
  return hostId.startsWith('panel:') ? hostId.slice('panel:'.length) : null;
}

export function isValidSurfaceHostId(value: unknown): value is OverlaySurfaceHostId {
  if (typeof value !== 'string') return false;
  if (value === 'stage') return true;
  return value.startsWith('panel:') && value.length > 'panel:'.length;
}

export function isValidOverlayEdge(value: unknown): value is OverlayEdge {
  return value === 'top' || value === 'bottom' || value === 'left' || value === 'right';
}

export function isValidOverlayAlign(value: unknown): value is OverlayAlign {
  return value === 'start' || value === 'center' || value === 'end';
}

export function isVerticalEdge(edge: OverlayEdge): boolean {
  return edge === 'left' || edge === 'right';
}

/**
 * Creates a clean default overlay widget map with the requested widgets on the Top Rail
 * (and any remaining registered widgets hidden).
 */
export function createDefaultOverlayLayout(
  topRailWidgets: readonly WidgetId[] = DEFAULT_TOP_RAIL_WIDGETS,
): OverlayWidgetLayout {
  const layout = {} as OverlayWidgetLayout;
  for (const id of ALL_WIDGET_IDS) {
    layout[id] = { kind: 'hidden' };
  }
  let order = 0;
  for (const id of topRailWidgets) {
    if (isWidgetId(id)) {
      layout[id] = { kind: 'top-rail', order: order++ };
    }
  }
  return layout;
}

/**
 * Returns the ordered list of widgets currently docked on the Top Rail.
 */
export function getTopRailWidgetIds(layout: OverlayWidgetLayout): WidgetId[] {
  return ALL_WIDGET_IDS.filter((id) => layout[id].kind === 'top-rail').sort((a, b) => {
    const pa = layout[a];
    const pb = layout[b];
    const oa = pa.kind === 'top-rail' ? pa.order : 0;
    const ob = pb.kind === 'top-rail' ? pb.order : 0;
    return oa - ob;
  });
}

/**
 * Returns the ordered widgets docked to a specific `(hostId, edge, align)` slot.
 */
export function getDockedSlotWidgets(
  layout: OverlayWidgetLayout,
  hostId: OverlaySurfaceHostId,
  edge: OverlayEdge,
  align: OverlayAlign,
): Array<{ widgetId: WidgetId; collapsed: boolean }> {
  return ALL_WIDGET_IDS.filter((id) => {
    const p = layout[id];
    return p.kind === 'docked' && p.hostId === hostId && p.edge === edge && p.align === align;
  })
    .sort((a, b) => {
      const pa = layout[a];
      const pb = layout[b];
      const oa = pa.kind === 'docked' ? pa.order : 0;
      const ob = pb.kind === 'docked' ? pb.order : 0;
      return oa - ob;
    })
    .map((widgetId) => {
      const p = layout[widgetId];
      return {
        widgetId,
        collapsed: p.kind === 'docked' ? Boolean(p.collapsed) : false,
      };
    });
}

/**
 * Returns all widgets free-floating inside `hostId`.
 */
export function getFloatingHostWidgets(
  layout: OverlayWidgetLayout,
  hostId: OverlaySurfaceHostId,
): Array<{ widgetId: WidgetId; rx: number; ry: number; collapsed: boolean }> {
  const out: Array<{ widgetId: WidgetId; rx: number; ry: number; collapsed: boolean }> = [];
  for (const widgetId of ALL_WIDGET_IDS) {
    const p = layout[widgetId];
    if (p.kind === 'floating' && p.hostId === hostId) {
      out.push({
        widgetId,
        rx: p.rx,
        ry: p.ry,
        collapsed: Boolean(p.collapsed),
      });
    }
  }
  return out;
}

/**
 * Indicates which inner edges of `hostId` currently host at least one docked overlay widget.
 * Used to open flexible container-query margins on panels that have edge-docked widgets.
 */
export function getHostDockedEdgeFlags(
  layout: OverlayWidgetLayout,
  hostId: OverlaySurfaceHostId,
): HostDockedEdgeFlags {
  const flags: HostDockedEdgeFlags = { top: false, bottom: false, left: false, right: false };
  for (const id of ALL_WIDGET_IDS) {
    const p = layout[id];
    if (p.kind === 'docked' && p.hostId === hostId) {
      flags[p.edge] = true;
    }
  }
  return flags;
}

function pointInRect(x: number, y: number, rect: OverlayRect, extraBottom = 0): boolean {
  return (
    rect.width > 0 &&
    rect.height > 0 &&
    x >= rect.left &&
    x <= rect.left + rect.width &&
    y >= rect.top &&
    y <= rect.top + rect.height + extraBottom
  );
}

/**
 * Pure pointer hit-testing and edge/interior snap computation for overlay widget dragging.
 * Priority: Top Rail -> Topmost visible Panel under pointer -> Stage viewport.
 * Within any surface host: near inner edge -> snap to `(edge, align)`; interior -> free-float `(rx, ry)`.
 */
export function computeOverlayDropTarget(
  pointer: { x: number; y: number },
  candidates: readonly OverlayHostCandidate[],
  options?: {
    draggedWidgetId?: WidgetId;
    widgetSize?: { width: number; height: number };
    grabOffset?: { x: number; y: number };
  },
): OverlayDropTarget | null {
  // 1. Check Top Rail first (with a gentle bottom magnetic buffer)
  const topRail = candidates.find((c) => c.hostId === 'top-rail');
  if (topRail && pointInRect(pointer.x, pointer.y, topRail.rect, TOP_RAIL_MAGNET_PX)) {
    const peers = (topRail.railItems ?? [])
      .filter((item) => item.widgetId !== options?.draggedWidgetId)
      .sort((a, b) => a.rect.left - b.rect.left);
    let insertIndex = peers.length;
    for (let i = 0; i < peers.length; i++) {
      const midX = peers[i].rect.left + peers[i].rect.width / 2;
      if (pointer.x < midX) {
        insertIndex = i;
        break;
      }
    }
    return { kind: 'top-rail', insertIndex };
  }

  // 2. Prefer visible panel host containing the pointer (highest zOrder first)
  const matchingPanels = candidates
    .filter(
      (c): c is OverlayHostCandidate & { hostId: `panel:${string}` } =>
        c.hostId.startsWith('panel:') && pointInRect(pointer.x, pointer.y, c.rect),
    )
    .sort((a, b) => (b.zOrder ?? 0) - (a.zOrder ?? 0));

  let targetSurface: (OverlayHostCandidate & { hostId: OverlaySurfaceHostId }) | null =
    matchingPanels[0] ?? null;

  // 3. Otherwise fall back to the open Board Stage host
  if (!targetSurface) {
    const stage = candidates.find(
      (c): c is OverlayHostCandidate & { hostId: 'stage' } =>
        c.hostId === 'stage' && pointInRect(pointer.x, pointer.y, c.rect),
    );
    targetSurface = stage ?? null;
  }

  if (!targetSurface) {
    return null;
  }

  const { hostId, rect } = targetSurface;
  const edgeThresholdX = Math.min(44, Math.max(20, rect.width * 0.2));
  const edgeThresholdY = Math.min(44, Math.max(20, rect.height * 0.2));

  const distTop = pointer.y - rect.top;
  const distBottom = rect.top + rect.height - pointer.y;
  const distLeft = pointer.x - rect.left;
  const distRight = rect.left + rect.width - pointer.x;

  const edgeMatches: Array<{ edge: OverlayEdge; dist: number }> = [];
  if (distTop <= edgeThresholdY) edgeMatches.push({ edge: 'top', dist: distTop });
  if (distBottom <= edgeThresholdY) edgeMatches.push({ edge: 'bottom', dist: distBottom });
  if (distLeft <= edgeThresholdX) edgeMatches.push({ edge: 'left', dist: distLeft });
  if (distRight <= edgeThresholdX) edgeMatches.push({ edge: 'right', dist: distRight });

  if (edgeMatches.length > 0) {
    edgeMatches.sort((a, b) => a.dist - b.dist);
    const edge = edgeMatches[0].edge;
    const ratio = isVerticalEdge(edge)
      ? (pointer.y - rect.top) / Math.max(1, rect.height)
      : (pointer.x - rect.left) / Math.max(1, rect.width);
    const align: OverlayAlign = ratio < 0.33 ? 'start' : ratio > 0.67 ? 'end' : 'center';
    return { kind: 'docked', hostId, edge, align };
  }

  // Interior -> free-float with exact sub-pixel alignment & resize-safe 0..1 clamping
  const innerLeft = rect.left + FLOAT_INSET_PX;
  const innerTop = rect.top + FLOAT_INSET_PX;
  const innerWidth = Math.max(1, rect.width - FLOAT_INSET_PX * 2);
  const innerHeight = Math.max(1, rect.height - FLOAT_INSET_PX * 2);

  let rx: number;
  let ry: number;
  if (options?.widgetSize && options.grabOffset) {
    const dropLeft = pointer.x - options.grabOffset.x;
    const dropTop = pointer.y - options.grabOffset.y;
    const rawAvailW = innerWidth - options.widgetSize.width;
    const rawAvailH = innerHeight - options.widgetSize.height;
    rx = rawAvailW > 1 ? clamp01((dropLeft - innerLeft) / rawAvailW) : 0.5;
    ry = rawAvailH > 1 ? clamp01((dropTop - innerTop) / rawAvailH) : 0.5;
  } else {
    rx = clamp01((pointer.x - innerLeft) / innerWidth);
    ry = clamp01((pointer.y - innerTop) / innerHeight);
  }

  return {
    kind: 'floating',
    hostId,
    rx: round4(rx),
    ry: round4(ry),
  };
}

function reindexTopRail(
  layout: OverlayWidgetLayout,
  orderedIds: readonly WidgetId[],
): OverlayWidgetLayout {
  const next: OverlayWidgetLayout = { ...layout };
  for (let i = 0; i < orderedIds.length; i++) {
    next[orderedIds[i]] = { kind: 'top-rail', order: i };
  }
  return next;
}

export function applyOverlayDrop(
  layout: OverlayWidgetLayout,
  widgetId: WidgetId,
  target: OverlayDropTarget,
): OverlayWidgetLayout {
  const prev = layout[widgetId];
  const prevCollapsed =
    prev.kind === 'docked' || prev.kind === 'floating' ? Boolean(prev.collapsed) : false;

  if (target.kind === 'top-rail') {
    const others = getTopRailWidgetIds(layout).filter((id) => id !== widgetId);
    const clampedIdx = Math.min(others.length, Math.max(0, target.insertIndex));
    others.splice(clampedIdx, 0, widgetId);
    return reindexTopRail(layout, others);
  }

  // Remove from Top Rail cleanly if it came from there
  const remainingRail = getTopRailWidgetIds(layout).filter((id) => id !== widgetId);
  const next = reindexTopRail(layout, remainingRail);

  if (target.kind === 'docked') {
    let maxOrder = -1;
    for (const id of ALL_WIDGET_IDS) {
      if (id === widgetId) continue;
      const p = next[id];
      if (
        p.kind === 'docked' &&
        p.hostId === target.hostId &&
        p.edge === target.edge &&
        p.align === target.align
      ) {
        maxOrder = Math.max(maxOrder, p.order);
      }
    }
    next[widgetId] = {
      kind: 'docked',
      hostId: target.hostId,
      edge: target.edge,
      align: target.align,
      order: maxOrder + 1,
      ...(prevCollapsed ? { collapsed: true } : {}),
    };
    return next;
  }

  next[widgetId] = {
    kind: 'floating',
    hostId: target.hostId,
    rx: round4(clamp01(target.rx)),
    ry: round4(clamp01(target.ry)),
    ...(prevCollapsed ? { collapsed: true } : {}),
  };
  return next;
}

export function dockOverlayToTopRail(
  layout: OverlayWidgetLayout,
  widgetId: WidgetId,
): OverlayWidgetLayout {
  const others = getTopRailWidgetIds(layout).filter((id) => id !== widgetId);
  return applyOverlayDrop(layout, widgetId, { kind: 'top-rail', insertIndex: others.length });
}

export function dockOverlayToStage(
  layout: OverlayWidgetLayout,
  widgetId: WidgetId,
  edge: OverlayEdge = 'top',
  align: OverlayAlign = 'start',
): OverlayWidgetLayout {
  return applyOverlayDrop(layout, widgetId, {
    kind: 'docked',
    hostId: 'stage',
    edge,
    align,
  });
}

export function hideOverlayWidgetInLayout(
  layout: OverlayWidgetLayout,
  widgetId: WidgetId,
): OverlayWidgetLayout {
  if (layout[widgetId].kind === 'hidden') return layout;
  const remainingRail = getTopRailWidgetIds(layout).filter((id) => id !== widgetId);
  const next = reindexTopRail(layout, remainingRail);
  next[widgetId] = { kind: 'hidden' };
  return next;
}

export function toggleOverlayWidgetCollapsed(
  layout: OverlayWidgetLayout,
  widgetId: WidgetId,
): OverlayWidgetLayout {
  const current = layout[widgetId];
  if (current.kind !== 'docked' && current.kind !== 'floating') {
    return layout;
  }
  return {
    ...layout,
    [widgetId]: {
      ...current,
      collapsed: !current.collapsed,
    },
  };
}

/**
 * If a FlexLayout panel tab hosting one or more overlay widgets is closed,
 * cleanly relocates those orphaned widgets back to the Top Rail so no controls are lost.
 */
export function reconcileOverlayHosts(
  layout: OverlayWidgetLayout,
  validTabIds: ReadonlySet<string>,
): OverlayWidgetLayout {
  let next: OverlayWidgetLayout | null = null;
  for (const id of ALL_WIDGET_IDS) {
    const placement = (next ?? layout)[id];
    if (placement.kind === 'docked' || placement.kind === 'floating') {
      const tabId = parsePanelHostTabId(placement.hostId);
      if (tabId !== null && !validTabIds.has(tabId)) {
        next = dockOverlayToTopRail(next ?? layout, id);
      }
    }
  }
  return next ?? layout;
}

export function describeWidgetPlacement(placement: OverlayPlacement): string {
  switch (placement.kind) {
    case 'top-rail':
      return 'Top';
    case 'hidden':
      return 'Hidden';
    case 'docked':
      return `${placement.hostId === 'stage' ? 'Stage' : 'Panel'} · ${placement.edge}`;
    case 'floating':
      return `${placement.hostId === 'stage' ? 'Stage' : 'Panel'} · float`;
  }
}

/**
 * Sanitizes any persisted/imported widget placement map (v2) OR migrates legacy v1 `topRailWidgets`.
 */
export function sanitizeOverlayWidgetLayout(
  rawWidgets: unknown,
  legacyTopRailWidgets?: unknown,
): OverlayWidgetLayout {
  if (!rawWidgets || typeof rawWidgets !== 'object' || Array.isArray(rawWidgets)) {
    if (Array.isArray(legacyTopRailWidgets)) {
      const validLegacy = legacyTopRailWidgets.filter((id): id is WidgetId => isWidgetId(id));
      return createDefaultOverlayLayout(validLegacy);
    }
    return createDefaultOverlayLayout();
  }

  const record = rawWidgets as Record<string, unknown>;
  const out = {} as OverlayWidgetLayout;
  let fallbackRailOrder = 100;

  for (const widgetId of ALL_WIDGET_IDS) {
    const entry = record[widgetId];
    if (!entry || typeof entry !== 'object') {
      out[widgetId] = DEFAULT_TOP_RAIL_WIDGETS.includes(widgetId)
        ? { kind: 'top-rail', order: fallbackRailOrder++ }
        : { kind: 'hidden' };
      continue;
    }
    const obj = entry as Record<string, unknown>;
    if (obj.kind === 'hidden') {
      out[widgetId] = { kind: 'hidden' };
    } else if (obj.kind === 'top-rail') {
      out[widgetId] = {
        kind: 'top-rail',
        order:
          typeof obj.order === 'number' && Number.isFinite(obj.order)
            ? obj.order
            : fallbackRailOrder++,
      };
    } else if (
      obj.kind === 'docked' &&
      isValidSurfaceHostId(obj.hostId) &&
      isValidOverlayEdge(obj.edge) &&
      isValidOverlayAlign(obj.align)
    ) {
      out[widgetId] = {
        kind: 'docked',
        hostId: obj.hostId,
        edge: obj.edge,
        align: obj.align,
        order: typeof obj.order === 'number' && Number.isFinite(obj.order) ? obj.order : 0,
        ...(obj.collapsed === true ? { collapsed: true } : {}),
      };
    } else if (obj.kind === 'floating' && isValidSurfaceHostId(obj.hostId)) {
      out[widgetId] = {
        kind: 'floating',
        hostId: obj.hostId,
        rx: round4(clamp01(typeof obj.rx === 'number' ? obj.rx : 0.5)),
        ry: round4(clamp01(typeof obj.ry === 'number' ? obj.ry : 0.5)),
        ...(obj.collapsed === true ? { collapsed: true } : {}),
      };
    } else {
      out[widgetId] = DEFAULT_TOP_RAIL_WIDGETS.includes(widgetId)
        ? { kind: 'top-rail', order: fallbackRailOrder++ }
        : { kind: 'hidden' };
    }
  }

  // Normalize top-rail orders to clean 0..n-1
  return reindexTopRail(out, getTopRailWidgetIds(out));
}
