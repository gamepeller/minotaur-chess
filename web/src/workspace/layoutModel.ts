import {
  type Action,
  Actions,
  DockLocation,
  type IJsonBorderNode,
  type IJsonModel,
  type IJsonRowNode,
  type IJsonTabGroupNode,
  type IJsonTabNode,
  type IJsonTabSetNode,
  Model,
  TabNode,
  TabSetNode,
} from 'flexlayout-react';
import {
  createDefaultOverlayLayout,
  type OverlayWidgetLayout,
  reconcileOverlayHosts,
  sanitizeOverlayWidgetLayout,
} from './overlayWidgets';
import { getPanelSpec, isValidPanelId, PANEL_SPECS, type PanelId } from './panelRegistry';

export const BOARD_SPACER_TABSET_ID = 'board-spacer';
export const WORKSPACE_SCHEMA_VERSION = 2 as const;

export const MIN_SOVEREIGN_BOARD_PX = 280;
export const MAX_SOVEREIGN_BOARD_PX = 1100;
export const DEFAULT_SOVEREIGN_BOARD_PX = 560;
export const SOVEREIGN_BOARD_STEP_PX = 24;

export type WorkspacePresetId = 'workbench' | 'full-telemetry' | 'zen-play' | 'covered-mirror';
export type BoardEvalBarMode = 'disagreement' | 'split' | 'both';

export interface BoardStageSettings {
  /** Explicit sovereign square board size in CSS px — never auto-grown or auto-shrunk by panels. */
  sizePx: number;
  /** True: pinned dead-center of viewport. False: glides to center of open board-spacer rect. */
  pinToCenter: boolean;
  /** Eval bar framing mode on left/right rails: combined Disagreement bar, classic split, or both. */
  evalBarMode: BoardEvalBarMode;
  /** Toggle built-in board-locked UCI / Disagreement Eval Bar strip. */
  showUciBar: boolean;
  /** Toggle built-in board-locked 1-Ply Eval Bar strip. */
  showOnePlyBar: boolean;
  /** Toggle built-in top board-frame rail hosting the Macro RTS instrument strip. */
  showMacroBar: boolean;
  /** Toggle built-in bottom board-frame rail hosting the Color Complex strip. */
  showColorComplexStrip: boolean;
}

export interface WorkspaceSnapshot {
  version: typeof WORKSPACE_SCHEMA_VERSION;
  presetId: WorkspacePresetId | 'custom';
  flexLayout: IJsonModel;
  widgets: OverlayWidgetLayout;
  board: BoardStageSettings;
}

export interface WorkspacePresetSpec {
  id: WorkspacePresetId;
  label: string;
  description: string;
  build: () => WorkspaceSnapshot;
}

export const DEFAULT_BOARD_STAGE_SETTINGS: BoardStageSettings = {
  sizePx: DEFAULT_SOVEREIGN_BOARD_PX,
  pinToCenter: true,
  evalBarMode: 'disagreement',
  showUciBar: true,
  showOnePlyBar: true,
  showMacroBar: true,
  showColorComplexStrip: false,
};

export function clampSovereignBoardPx(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SOVEREIGN_BOARD_PX;
  return Math.round(Math.min(MAX_SOVEREIGN_BOARD_PX, Math.max(MIN_SOVEREIGN_BOARD_PX, value)));
}

function makeTab(panelId: PanelId, id?: string, config?: Record<string, unknown>): IJsonTabNode {
  const spec = getPanelSpec(panelId);
  return {
    type: 'tab',
    id: id ?? `tab-${panelId}`,
    name: spec.title,
    altName: spec.shortTitle,
    component: panelId,
    enableClose: true,
    enableDrag: true,
    ...(config ? { config } : {}),
  };
}

function makeBoardSpacer(children: IJsonTabNode[] = []): IJsonTabSetNode {
  return {
    type: 'tabset',
    id: BOARD_SPACER_TABSET_ID,
    weight: 56,
    enableDeleteWhenEmpty: false,
    enableClose: false,
    enableDrag: false,
    enableMaximize: false,
    enableDrop: true,
    enableDivide: true,
    enableTabStrip: children.length > 0,
    selected: children.length > 0 ? 0 : -1,
    children,
  };
}

const DEFAULT_GLOBAL_ATTRIBUTES: NonNullable<IJsonModel['global']> = {
  tabEnableClose: true,
  tabEnableDrag: true,
  tabEnableFloat: true,
  tabEnableFloatIcon: false,
  tabEnableRename: false,
  tabEnableRenderOnDemand: true,
  tabSetEnableMaximize: true,
  tabSetEnableDeleteWhenEmpty: true,
  tabSetMinWidth: 160,
  tabSetMinHeight: 60,
  borderEnableAutoHide: true,
  borderSize: 310,
  borderMinSize: 200,
  enableEdgeDock: true,
};

function makeBaseBorders(
  rightTabs: IJsonTabNode[] = [],
  leftTabs: IJsonTabNode[] = [],
  bottomTabs: IJsonTabNode[] = [],
): IJsonBorderNode[] {
  return [
    {
      type: 'border',
      location: 'left',
      borderType: 'overlay',
      size: 290,
      selected: -1,
      children: leftTabs,
    },
    {
      type: 'border',
      location: 'right',
      borderType: 'overlay',
      size: 320,
      selected: -1,
      children: rightTabs,
    },
    {
      type: 'border',
      location: 'bottom',
      borderType: 'overlay',
      size: 220,
      selected: -1,
      children: bottomTabs,
    },
  ];
}

export function buildWorkbenchPreset(): WorkspaceSnapshot {
  const flexLayout: IJsonModel = {
    global: { ...DEFAULT_GLOBAL_ATTRIBUTES },
    borders: makeBaseBorders([makeTab('visual-key'), makeTab('engine-settings')]),
    layout: {
      type: 'row',
      weight: 100,
      children: [
        {
          type: 'row',
          weight: 21,
          children: [
            {
              type: 'tabset',
              id: 'left-engines-top',
              weight: 30,
              children: [makeTab('uci-engine')],
            },
            {
              type: 'tabset',
              id: 'left-engines-mid',
              weight: 42,
              children: [makeTab('maia')],
            },
            {
              type: 'tabset',
              id: 'left-position-bot',
              weight: 28,
              children: [makeTab('position')],
            },
          ],
        },
        makeBoardSpacer(),
        {
          type: 'row',
          weight: 23,
          children: [
            {
              type: 'tabset',
              id: 'right-telemetry-top',
              weight: 52,
              selected: 0,
              children: [makeTab('position-summary'), makeTab('live-context')],
            },
            {
              type: 'tabset',
              id: 'right-telemetry-bot',
              weight: 48,
              selected: 0,
              children: [
                makeTab('square-receipt', 'square-receipt-main'),
                makeTab('move-preview'),
                makeTab('hud-controls'),
              ],
            },
          ],
        },
      ],
    },
  };

  return {
    version: WORKSPACE_SCHEMA_VERSION,
    presetId: 'workbench',
    flexLayout: normalizeFlexLayoutJson(flexLayout),
    widgets: createDefaultOverlayLayout(),
    board: { ...DEFAULT_BOARD_STAGE_SETTINGS },
  };
}

export function buildFullTelemetryPreset(): WorkspaceSnapshot {
  const flexLayout: IJsonModel = {
    global: { ...DEFAULT_GLOBAL_ATTRIBUTES },
    borders: makeBaseBorders(
      [makeTab('engine-settings')],
      [makeTab('uci-engine'), makeTab('maia')],
    ),
    layout: {
      type: 'row',
      weight: 100,
      children: [
        {
          type: 'row',
          weight: 22,
          children: [
            {
              type: 'tabset',
              id: 'ft-hud-controls',
              weight: 50,
              children: [makeTab('hud-controls')],
            },
            {
              type: 'tabset',
              id: 'ft-visual-key',
              weight: 50,
              children: [makeTab('visual-key')],
            },
          ],
        },
        {
          type: 'row',
          weight: 54,
          children: [
            makeBoardSpacer(),
            {
              type: 'tabset',
              id: 'ft-bottom-position',
              weight: 24,
              children: [makeTab('move-preview'), makeTab('position')],
            },
          ],
        },
        {
          type: 'row',
          weight: 24,
          children: [
            {
              type: 'tabset',
              id: 'ft-summary',
              weight: 45,
              children: [makeTab('position-summary')],
            },
            {
              type: 'tabset',
              id: 'ft-receipt',
              weight: 55,
              children: [makeTab('square-receipt', 'square-receipt-main')],
            },
          ],
        },
      ],
    },
  };

  return {
    version: WORKSPACE_SCHEMA_VERSION,
    presetId: 'full-telemetry',
    flexLayout: normalizeFlexLayoutJson(flexLayout),
    widgets: createDefaultOverlayLayout(),
    board: { ...DEFAULT_BOARD_STAGE_SETTINGS },
  };
}

export function buildZenPlayPreset(): WorkspaceSnapshot {
  const flexLayout: IJsonModel = {
    global: { ...DEFAULT_GLOBAL_ATTRIBUTES },
    borders: makeBaseBorders(
      [makeTab('live-context'), makeTab('hud-controls'), makeTab('visual-key')],
      [makeTab('maia'), makeTab('uci-engine'), makeTab('position'), makeTab('engine-settings')],
    ),
    layout: {
      type: 'row',
      weight: 100,
      children: [makeBoardSpacer()],
    },
  };

  return {
    version: WORKSPACE_SCHEMA_VERSION,
    presetId: 'zen-play',
    flexLayout: normalizeFlexLayoutJson(flexLayout),
    widgets: createDefaultOverlayLayout(['board-controls', 'board-stage-tools', 'hud-quick']),
    board: {
      ...DEFAULT_BOARD_STAGE_SETTINGS,
      sizePx: 620,
      showMacroBar: false,
      showColorComplexStrip: false,
    },
  };
}

export function buildCoveredMirrorPreset(): WorkspaceSnapshot {
  const flexLayout: IJsonModel = {
    global: { ...DEFAULT_GLOBAL_ATTRIBUTES },
    borders: makeBaseBorders([makeTab('engine-settings')]),
    layout: {
      type: 'row',
      weight: 100,
      children: [
        {
          type: 'row',
          weight: 30,
          children: [
            {
              type: 'tabset',
              id: 'cm-mirror',
              weight: 50,
              children: [makeTab('board-mirror', 'board-mirror-corner')],
            },
            {
              type: 'tabset',
              id: 'cm-position',
              weight: 50,
              children: [makeTab('position'), makeTab('maia'), makeTab('uci-engine')],
            },
          ],
        },
        makeBoardSpacer([makeTab('position-summary'), makeTab('visual-key')]),
        {
          type: 'row',
          weight: 34,
          children: [
            {
              type: 'tabset',
              id: 'cm-receipt',
              weight: 55,
              children: [makeTab('square-receipt', 'square-receipt-main')],
            },
            {
              type: 'tabset',
              id: 'cm-controls',
              weight: 45,
              children: [makeTab('hud-controls'), makeTab('move-preview')],
            },
          ],
        },
      ],
    },
  };

  return {
    version: WORKSPACE_SCHEMA_VERSION,
    presetId: 'covered-mirror',
    flexLayout: normalizeFlexLayoutJson(flexLayout),
    widgets: createDefaultOverlayLayout(),
    board: { ...DEFAULT_BOARD_STAGE_SETTINGS },
  };
}

export const WORKSPACE_PRESETS: readonly WorkspacePresetSpec[] = [
  {
    id: 'workbench',
    label: 'Workbench',
    description:
      'Sovereign board framed by engines on the left and pinnable telemetry on the right',
    build: buildWorkbenchPreset,
  },
  {
    id: 'full-telemetry',
    label: 'Full Telemetry',
    description:
      'Position Summary, Square Receipt, Move Preview, HUD Layers, and Visual Key open together',
    build: buildFullTelemetryPreset,
  },
  {
    id: 'zen-play',
    label: 'Zen / Play',
    description: 'Uncluttered board stage with tools tucked into collapsible edge borders',
    build: buildZenPlayPreset,
  },
  {
    id: 'covered-mirror',
    label: 'Covered + Mirror',
    description: 'Panels placed over the center spacer with a synced Board Mirror in the corner',
    build: buildCoveredMirrorPreset,
  },
] as const;

export function getWorkspacePreset(id: WorkspacePresetId): WorkspaceSnapshot {
  const found = WORKSPACE_PRESETS.find((p) => p.id === id);
  return (found ?? WORKSPACE_PRESETS[0]).build();
}

function isTabGroupJson(node: IJsonTabNode | IJsonTabGroupNode): node is IJsonTabGroupNode {
  return node.type === 'tabgroup';
}

function sanitizeTabChildren(
  children: readonly (IJsonTabNode | IJsonTabGroupNode)[] | undefined,
): (IJsonTabNode | IJsonTabGroupNode)[] {
  if (!Array.isArray(children)) return [];
  const cleaned: (IJsonTabNode | IJsonTabGroupNode)[] = [];
  for (const child of children) {
    if (!child || typeof child !== 'object') continue;
    if (isTabGroupJson(child)) {
      const groupTabs = sanitizeTabChildren(child.children) as IJsonTabNode[];
      if (groupTabs.length > 0) {
        cleaned.push({ ...child, children: groupTabs });
      }
    } else if (isValidPanelId(child.component)) {
      const spec = getPanelSpec(child.component);
      cleaned.push({
        ...child,
        type: 'tab',
        name: child.name ?? spec.title,
        altName: child.altName ?? spec.shortTitle,
      });
    }
  }
  return cleaned;
}

/**
 * Pure structural normalizer for any FlexLayout JSON (presets, localStorage, or imported JSON).
 * - Strips unknown/removed panel components (and legacy widget-tab entries from v1 snapshots).
 * - Guarantees the permanent read-only `board-spacer` exists and hides its tab strip when empty.
 */
export function normalizeFlexLayoutJson(raw: IJsonModel): IJsonModel {
  const cloned = structuredClone(raw);
  let foundSpacer = false;

  const normalizeRow = (row: IJsonRowNode): IJsonRowNode => {
    const nextChildren: (IJsonRowNode | IJsonTabSetNode)[] = [];
    for (const child of row.children ?? []) {
      if (!child || typeof child !== 'object') continue;
      if (child.type === 'row') {
        const normalizedSub = normalizeRow(child as IJsonRowNode);
        if ((normalizedSub.children?.length ?? 0) > 0) {
          nextChildren.push(normalizedSub);
        }
      } else if (child.type === 'tabset') {
        const ts = { ...(child as IJsonTabSetNode) };
        const cleanTabs = sanitizeTabChildren(ts.children);
        ts.children = cleanTabs;
        ts.classNameTabStrip = undefined;

        if (ts.id === BOARD_SPACER_TABSET_ID) {
          foundSpacer = true;
          ts.enableDeleteWhenEmpty = false;
          ts.enableClose = false;
          ts.enableDrag = false;
          ts.enableMaximize = false;
          ts.enableDrop = true;
          ts.enableDivide = true;
          ts.enableTabStrip = cleanTabs.length > 0;
          ts.selected =
            cleanTabs.length > 0
              ? Math.min(Math.max(0, ts.selected ?? 0), cleanTabs.length - 1)
              : -1;
          nextChildren.push(ts);
        } else if (cleanTabs.length > 0) {
          ts.enableMaximize = true;
          ts.selected = Math.min(Math.max(0, ts.selected ?? 0), cleanTabs.length - 1);
          nextChildren.push(ts);
        }
      }
    }
    return {
      ...row,
      type: 'row',
      children: nextChildren,
    };
  };

  const normalizedLayout = normalizeRow(cloned.layout ?? { type: 'row', children: [] });
  if (!foundSpacer) {
    normalizedLayout.children = [...(normalizedLayout.children ?? []), makeBoardSpacer()];
  }

  const normalizedBorders: IJsonBorderNode[] = (cloned.borders ?? []).map((border) => {
    const cleanTabs = sanitizeTabChildren(border.children);
    const selected =
      typeof border.selected === 'number' &&
      border.selected >= 0 &&
      border.selected < cleanTabs.length
        ? border.selected
        : -1;
    return {
      ...border,
      type: 'border',
      borderType: border.borderType ?? 'overlay',
      selected,
      children: cleanTabs,
    };
  });

  return {
    ...cloned,
    global: {
      ...DEFAULT_GLOBAL_ATTRIBUTES,
      ...(cloned.global ?? {}),
    },
    borders: normalizedBorders,
    layout: normalizedLayout,
  };
}

/**
 * Intercepts FlexLayout actions to keep the read-only `board-spacer` indestructible while still
 * allowing users to drop, move, or close panels OVER it.
 */
export function guardFlexLayoutAction(model: Model, action: Action): Action | undefined {
  if (action.type === Actions.DELETE_TABSET && action.data?.node === BOARD_SPACER_TABSET_ID) {
    return undefined;
  }
  if (action.type === Actions.MOVE_NODE && action.data?.fromNode === BOARD_SPACER_TABSET_ID) {
    return undefined;
  }
  if (action.type === Actions.MAXIMIZE_TOGGLE && action.data?.node === BOARD_SPACER_TABSET_ID) {
    const spacer = model.getNodeById(BOARD_SPACER_TABSET_ID);
    if (spacer instanceof TabSetNode && spacer.getChildren().length === 0) {
      return undefined;
    }
  }
  return action;
}

/**
 * Keeps live FlexLayout node attributes synchronized after any drag/drop/close:
 * - Hides `board-spacer` tab strip when empty; reveals it when panels are placed over the board.
 */
export function syncLiveModelAttributes(model: Model): boolean {
  const spacer = model.getNodeById(BOARD_SPACER_TABSET_ID);
  if (!(spacer instanceof TabSetNode)) return false;

  const hasTabs = spacer.getChildren().length > 0;
  if (spacer.isEnableTabStrip() !== hasTabs || spacer.isEnableDeleteWhenEmpty() !== false) {
    model.doAction(
      Actions.updateNodeAttributes(BOARD_SPACER_TABSET_ID, {
        enableDeleteWhenEmpty: false,
        enableClose: false,
        enableDrag: false,
        enableMaximize: false,
        enableTabStrip: hasTabs,
      }),
    );
    return true;
  }
  return false;
}

export function collectModelTabIds(model: Model): Set<string> {
  const ids = new Set<string>();
  model.visitNodes((node) => {
    if (node instanceof TabNode) {
      ids.add(node.getId());
    }
  });
  return ids;
}

export interface PanelOpenCount {
  total: number;
  inBorder: number;
}

/**
 * Counts how many instances of each registered panel are currently open in a FlexLayout JSON tree
 * (including tabs tucked inside edge borders). Pure & O(tabs) for dropdown open-state badges.
 */
export function countOpenPanelsFromJson(json: IJsonModel): Record<PanelId, PanelOpenCount> {
  const counts = {} as Record<PanelId, PanelOpenCount>;
  for (const spec of PANEL_SPECS) {
    counts[spec.id] = { total: 0, inBorder: 0 };
  }

  const visitTabs = (
    children: readonly (IJsonTabNode | IJsonTabGroupNode)[] | undefined,
    inBorder: boolean,
  ) => {
    if (!Array.isArray(children)) return;
    for (const child of children) {
      if (!child || typeof child !== 'object') continue;
      if (isTabGroupJson(child)) {
        visitTabs(child.children, inBorder);
      } else {
        const comp = child.component;
        if (isValidPanelId(comp)) {
          counts[comp].total += 1;
          if (inBorder) {
            counts[comp].inBorder += 1;
          }
        }
      }
    }
  };

  const visitRow = (row: IJsonRowNode | undefined) => {
    if (!row || !Array.isArray(row.children)) return;
    for (const child of row.children) {
      if (!child || typeof child !== 'object') continue;
      if (child.type === 'row') {
        visitRow(child as IJsonRowNode);
      } else if (child.type === 'tabset') {
        visitTabs((child as IJsonTabSetNode).children, false);
      }
    }
  };

  visitRow(json.layout);
  for (const border of json.borders ?? []) {
    visitTabs(border.children, true);
  }
  return counts;
}

export function findTabsByComponent(model: Model, panelId: PanelId): TabNode[] {
  const matches: TabNode[] = [];
  model.visitNodes((node) => {
    if (node instanceof TabNode && node.getComponent() === panelId) {
      matches.push(node);
    }
  });
  return matches;
}

function findFirstNonSpacerTabSet(model: Model): TabSetNode | null {
  let candidate: TabSetNode | null = null;
  model.visitNodes((node) => {
    if (candidate) return;
    if (node instanceof TabSetNode && node.getId() !== BOARD_SPACER_TABSET_ID) {
      candidate = node;
    }
  });
  return candidate;
}

/**
 * Focuses an existing singleton panel tab or spawns a new tab into an ergonomic dock target.
 */
export function openOrFocusPanelInModel(
  model: Model,
  panelId: PanelId,
  options?: { config?: Record<string, unknown>; forceNewInstance?: boolean },
): TabNode | null {
  const spec = getPanelSpec(panelId);

  const shouldSpawnNew =
    spec.multiInstance && Boolean(options?.forceNewInstance || options?.config);

  if (!shouldSpawnNew) {
    const existing = findTabsByComponent(model, panelId)[0];
    if (existing) {
      model.doAction(Actions.selectTab(existing.getId()));
      return existing;
    }
  }

  const tabJson: IJsonTabNode = {
    type: 'tab',
    name: spec.title,
    altName: spec.shortTitle,
    component: panelId,
    enableClose: true,
    enableDrag: true,
    ...(options?.config ? { config: options.config } : {}),
  };

  // Prefer docking into the right overlay border for default 'border-right' items
  if (spec.defaultDockZone === 'border-right') {
    const borderRight = model.getNodeById('border_right');
    if (borderRight) {
      const added = model.doAction(
        Actions.addTab(tabJson, borderRight.getId(), DockLocation.CENTER, -1, true),
      );
      syncLiveModelAttributes(model);
      return added instanceof TabNode ? added : null;
    }
  }

  const active = model.getActiveTabset();
  if (active && active.getId() !== BOARD_SPACER_TABSET_ID) {
    const added = model.doAction(
      Actions.addTab(tabJson, active.getId(), DockLocation.CENTER, -1, true),
    );
    syncLiveModelAttributes(model);
    return added instanceof TabNode ? added : null;
  }

  const existingTabSet = findFirstNonSpacerTabSet(model);
  if (existingTabSet) {
    const added = model.doAction(
      Actions.addTab(tabJson, existingTabSet.getId(), DockLocation.CENTER, -1, true),
    );
    syncLiveModelAttributes(model);
    return added instanceof TabNode ? added : null;
  }

  // Otherwise dock cleanly along an edge of `board-spacer` (never covering the board unasked)
  const dockSide =
    spec.defaultDockZone === 'left'
      ? DockLocation.LEFT
      : spec.defaultDockZone === 'bottom'
        ? DockLocation.BOTTOM
        : DockLocation.RIGHT;
  const rootId = model.getRootRow()?.getId();
  const targetId = model.getNodeById(BOARD_SPACER_TABSET_ID) ? BOARD_SPACER_TABSET_ID : rootId;
  if (!targetId) return null;
  const added = model.doAction(Actions.addTab(tabJson, targetId, dockSide, -1, true));
  syncLiveModelAttributes(model);
  return added instanceof TabNode ? added : null;
}

function isValidBoardEvalBarMode(value: unknown): value is BoardEvalBarMode {
  return value === 'disagreement' || value === 'split' || value === 'both';
}

export function sanitizeBoardStageSettings(raw: unknown): BoardStageSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BOARD_STAGE_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  return {
    sizePx: clampSovereignBoardPx(
      typeof obj.sizePx === 'number' ? obj.sizePx : DEFAULT_SOVEREIGN_BOARD_PX,
    ),
    pinToCenter: typeof obj.pinToCenter === 'boolean' ? obj.pinToCenter : true,
    evalBarMode: isValidBoardEvalBarMode(obj.evalBarMode)
      ? obj.evalBarMode
      : DEFAULT_BOARD_STAGE_SETTINGS.evalBarMode,
    showUciBar: typeof obj.showUciBar === 'boolean' ? obj.showUciBar : true,
    showOnePlyBar: typeof obj.showOnePlyBar === 'boolean' ? obj.showOnePlyBar : true,
    showMacroBar:
      typeof obj.showMacroBar === 'boolean'
        ? obj.showMacroBar
        : DEFAULT_BOARD_STAGE_SETTINGS.showMacroBar,
    showColorComplexStrip:
      typeof obj.showColorComplexStrip === 'boolean'
        ? obj.showColorComplexStrip
        : DEFAULT_BOARD_STAGE_SETTINGS.showColorComplexStrip,
  };
}

export function serializeWorkspaceSnapshot(snapshot: WorkspaceSnapshot): string {
  const normalized: WorkspaceSnapshot = {
    version: WORKSPACE_SCHEMA_VERSION,
    presetId: snapshot.presetId,
    flexLayout: normalizeFlexLayoutJson(snapshot.flexLayout),
    widgets: sanitizeOverlayWidgetLayout(snapshot.widgets),
    board: sanitizeBoardStageSettings(snapshot.board),
  };
  return `${JSON.stringify(normalized, null, 2)}\n`;
}

export type ParseWorkspaceResult =
  | { ok: true; snapshot: WorkspaceSnapshot }
  | { ok: false; error: string };

export function parseWorkspaceSnapshot(input: string | unknown): ParseWorkspaceResult {
  let parsed: unknown = input;
  if (typeof input === 'string') {
    try {
      parsed = JSON.parse(input);
    } catch (err) {
      return {
        ok: false,
        error: `Invalid JSON: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Workspace JSON must be an object.' };
  }

  const obj = parsed as Record<string, unknown>;
  const rawLayout =
    obj.flexLayout && typeof obj.flexLayout === 'object'
      ? (obj.flexLayout as IJsonModel)
      : obj.layout && typeof obj.layout === 'object'
        ? (obj as unknown as IJsonModel)
        : null;

  if (!rawLayout?.layout || typeof rawLayout.layout !== 'object') {
    return {
      ok: false,
      error: 'Missing valid `flexLayout` (or raw FlexLayout `layout`) object.',
    };
  }

  const normalizedLayout = normalizeFlexLayoutJson(rawLayout);

  // Smoke-verify FlexLayout can instantiate the normalized model cleanly & collect valid tab IDs.
  let validTabIds: Set<string>;
  try {
    const model = Model.fromJson(normalizedLayout);
    validTabIds = collectModelTabIds(model);
  } catch (err) {
    return {
      ok: false,
      error: `FlexLayout rejected model: ${err instanceof Error ? err.message : String(err)}`,
    };
  }

  const presetCandidate = obj.presetId;
  const presetId: WorkspacePresetId | 'custom' =
    presetCandidate === 'workbench' ||
    presetCandidate === 'full-telemetry' ||
    presetCandidate === 'zen-play' ||
    presetCandidate === 'covered-mirror'
      ? presetCandidate
      : 'custom';

  const sanitizedWidgets = reconcileOverlayHosts(
    sanitizeOverlayWidgetLayout(obj.widgets, obj.topRailWidgets),
    validTabIds,
  );

  return {
    ok: true,
    snapshot: {
      version: WORKSPACE_SCHEMA_VERSION,
      presetId,
      flexLayout: normalizedLayout,
      widgets: sanitizedWidgets,
      board: sanitizeBoardStageSettings(obj.board),
    },
  };
}
