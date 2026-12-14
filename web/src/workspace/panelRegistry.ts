export type PanelId =
  | 'position-summary'
  | 'square-receipt'
  | 'move-preview'
  | 'live-context'
  | 'color-complex'
  | 'hud-controls'
  | 'visual-key'
  | 'board-mirror'
  | 'eval-disagreement'
  | 'eval-uci'
  | 'eval-1ply'
  | 'position'
  | 'uci-engine'
  | 'maia'
  | 'engine-settings';

export type WidgetId =
  | 'board-controls'
  | 'board-stage-tools'
  | 'hud-quick'
  | 'engine-status'
  | 'macro-rts'
  | 'color-complex';

export type PanelCategory = 'telemetry' | 'hud' | 'board' | 'engines';

export interface PanelSpec {
  id: PanelId;
  category: PanelCategory;
  title: string;
  shortTitle: string;
  description: string;
  multiInstance: boolean;
  /** Default preferred side when spawning into the FlexLayout tree. */
  defaultDockZone: 'left' | 'right' | 'bottom' | 'border-right';
}

export interface WidgetSpec {
  id: WidgetId;
  title: string;
  shortTitle: string;
  description: string;
}

export const PANEL_REGISTRY: Readonly<Record<PanelId, PanelSpec>> = {
  'position-summary': {
    id: 'position-summary',
    category: 'telemetry',
    title: 'Position Summary',
    shortTitle: 'Summary',
    description: 'Always-on 1-ply ledger, Ariadne static/dynamic horizon, domains, and side stats',
    multiInstance: false,
    defaultDockZone: 'right',
  },
  'square-receipt': {
    id: 'square-receipt',
    category: 'telemetry',
    title: 'Piece / Square Receipt',
    shortTitle: 'Receipt',
    description: 'Sticky-last or pinned itemized HCE receipt, TEV, combat tally, and king safety',
    multiInstance: true,
    defaultDockZone: 'right',
  },
  'move-preview': {
    id: 'move-preview',
    category: 'telemetry',
    title: 'Move / Drag Preview',
    shortTitle: 'Preview',
    description: 'Sticky live drag-preview diff (SEE, mobility delta, broken defenses, hanging)',
    multiInstance: false,
    defaultDockZone: 'right',
  },
  'live-context': {
    id: 'live-context',
    category: 'telemetry',
    title: 'Live Inspector',
    shortTitle: 'Live',
    description: 'Auto-switching compact inspector (Drag Diff → Hover Receipt → Position Summary)',
    multiInstance: false,
    defaultDockZone: 'right',
  },
  'color-complex': {
    id: 'color-complex',
    category: 'telemetry',
    title: 'Color Complex & Bishops',
    shortTitle: 'Complex',
    description: 'Light/Dark complex dominance, weak-square counts, bishop configuration & quality',
    multiInstance: false,
    defaultDockZone: 'right',
  },
  'hud-controls': {
    id: 'hud-controls',
    category: 'hud',
    title: 'HUD Layers & Presets',
    shortTitle: 'HUD',
    description: 'Granular per-cue visual toggles, groups, and HUD presets',
    multiInstance: false,
    defaultDockZone: 'right',
  },
  'visual-key': {
    id: 'visual-key',
    category: 'hud',
    title: 'Visual Key',
    shortTitle: 'Key',
    description: 'Standalone interactive visual legend with hover-to-solo board previews',
    multiInstance: false,
    defaultDockZone: 'border-right',
  },
  'board-mirror': {
    id: 'board-mirror',
    category: 'board',
    title: 'Board Mirror',
    shortTitle: 'Mirror',
    description: 'Synced dockable mini-board (with optional independent flip) for covered presets',
    multiInstance: true,
    defaultDockZone: 'left',
  },
  'eval-disagreement': {
    id: 'eval-disagreement',
    category: 'board',
    title: 'Disagreement Eval Bar',
    shortTitle: 'Δ Eval',
    description: 'Combined deep UCI vs. 1-ply horizon-disagreement evaluation bar',
    multiInstance: false,
    defaultDockZone: 'left',
  },
  'eval-uci': {
    id: 'eval-uci',
    category: 'board',
    title: 'UCI Eval Bar',
    shortTitle: 'UCI Bar',
    description: 'Standalone dockable deep UCI evaluation bar',
    multiInstance: false,
    defaultDockZone: 'left',
  },
  'eval-1ply': {
    id: 'eval-1ply',
    category: 'board',
    title: '1-Ply Eval Bar',
    shortTitle: '1-Ply Bar',
    description: 'Standalone dockable 1-ply static + SEE evaluation bar with drag preview marker',
    multiInstance: false,
    defaultDockZone: 'right',
  },
  position: {
    id: 'position',
    category: 'board',
    title: 'Position & FEN',
    shortTitle: 'Position',
    description: 'Position presets, FEN/EPD loader & copy, and 3-source random position fetcher',
    multiInstance: false,
    defaultDockZone: 'left',
  },
  'uci-engine': {
    id: 'uci-engine',
    category: 'engines',
    title: 'UCI Engine',
    shortTitle: 'UCI',
    description: 'Deep browser UCI search status, eval, depth, and hints toggle',
    multiInstance: false,
    defaultDockZone: 'left',
  },
  maia: {
    id: 'maia',
    category: 'engines',
    title: 'Maia-2 Moves',
    shortTitle: 'Maia-2',
    description: 'Human move probability predictions, Elo selector, hover arrows, and auto-reply',
    multiInstance: false,
    defaultDockZone: 'left',
  },
  'engine-settings': {
    id: 'engine-settings',
    category: 'engines',
    title: 'Engine Config',
    shortTitle: 'Config',
    description: 'Configurable WASM/UCI/Maia URLs, search depth, and cache management',
    multiInstance: false,
    defaultDockZone: 'border-right',
  },
};

export const WIDGET_REGISTRY: Readonly<Record<WidgetId, WidgetSpec>> = {
  'board-controls': {
    id: 'board-controls',
    title: 'Board Controls',
    shortTitle: 'Controls',
    description: 'Compact Undo, Flip, Reset, and Board Colors overlay widget',
  },
  'board-stage-tools': {
    id: 'board-stage-tools',
    title: 'Stage & Bars',
    shortTitle: 'Stage',
    description: 'Sovereign board size, Pin-to-Center toggle, and built-in eval bar toggles',
  },
  'hud-quick': {
    id: 'hud-quick',
    title: 'HUD Quick',
    shortTitle: 'HUD',
    description: 'Compact master HUD switch and preset selector',
  },
  'engine-status': {
    id: 'engine-status',
    title: 'Engine Status',
    shortTitle: 'Engines',
    description: 'Compact WASM, UCI, and Maia status and 1-click load pills',
  },
  'macro-rts': {
    id: 'macro-rts',
    title: 'Macro RTS Bar',
    shortTitle: 'Macro',
    description:
      'Center diamond, development/rooks, space/mobility, mutual tension & color complex',
  },
  'color-complex': {
    id: 'color-complex',
    title: 'Color Complex Gauge',
    shortTitle: 'Complex',
    description: 'Detachable Light/Dark complex balance & bishop quality strip with hover-to-solo',
  },
};

export const PANEL_SPECS: readonly PanelSpec[] = Object.values(PANEL_REGISTRY);
export const WIDGET_SPECS: readonly WidgetSpec[] = Object.values(WIDGET_REGISTRY);
export const ALL_WIDGET_IDS: readonly WidgetId[] = WIDGET_SPECS.map((w) => w.id);

export const DEFAULT_TOP_RAIL_WIDGETS: readonly WidgetId[] = [
  'board-controls',
  'board-stage-tools',
  'hud-quick',
  'engine-status',
];

export function isValidPanelId(value: unknown): value is PanelId {
  return typeof value === 'string' && value in PANEL_REGISTRY;
}

export function isWidgetId(value: unknown): value is WidgetId {
  return typeof value === 'string' && value in WIDGET_REGISTRY;
}

export function getPanelSpec(id: PanelId): PanelSpec {
  return PANEL_REGISTRY[id];
}

export function getWidgetSpec(id: WidgetId): WidgetSpec {
  return WIDGET_REGISTRY[id];
}
