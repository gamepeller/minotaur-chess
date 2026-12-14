export interface PeekHotkeySpec {
  readonly key: string;
  readonly code: string;
  readonly label: string;
  readonly description: string;
  readonly peekGroupId: string;
  readonly techniqueIds: readonly string[];
}

/**
 * Hold-to-Peek hotkey stack: hold any key to temporarily solo that analytical lens
 * on the board, and release to pop cleanly back to your resting preset.
 */
export const PEEK_HOTKEYS: readonly PeekHotkeySpec[] = [
  {
    key: 'Tab',
    code: 'Tab',
    label: 'Full 1-Ply',
    description: 'Hold Tab to peek at all tactical, territory, and structural overlays',
    peekGroupId: 'peek:full',
    techniqueIds: [
      'territory.control',
      'tactics.urgent',
      'tactics.constraints',
      'tactics.radialMarks',
      'tactics.tokens',
      'tactics.rayMotifs',
      'structure.kingDanger',
      'structure.passedRunways',
      'structure.terrain',
      'dynamic.hoverRays',
      'dynamic.dragDiff',
    ],
  },
  {
    key: 'c',
    code: 'KeyC',
    label: 'Color Complex',
    description: 'Hold C to peek at Light/Dark complex dominance, weak hatches & bishops',
    peekGroupId: 'peek:complex',
    techniqueIds: ['complex.colorComplex', 'complex.bishops'],
  },
  {
    key: 'p',
    code: 'KeyP',
    label: 'Pawn Skeleton',
    description: 'Hold P to isolate pawn skeleton (dims all non-pawn pieces)',
    peekGroupId: 'peek:pawns',
    techniqueIds: ['structure.pawnSkeleton', 'structure.passedRunways'],
  },
  {
    key: 'l',
    code: 'KeyL',
    label: 'Control Landscape',
    description: 'Hold L to peek at the smooth bipolar square control heatmap & frontline',
    peekGroupId: 'peek:control',
    techniqueIds: ['territory.control', 'territory.space'],
  },
  {
    key: 'e',
    code: 'KeyE',
    label: 'Endgame Geometry',
    description: 'Hold E to peek at Rule of the Square, promotion clocks, opposition & key squares',
    peekGroupId: 'peek:endgame',
    techniqueIds: ['endgame.ruleOfSquare', 'endgame.opposition', 'structure.passedRunways'],
  },
] as const;

export function findPeekHotkeyByEvent(
  e: {
    key: string;
    code?: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
  },
  options: { ignoreModifiers?: boolean } = {},
): PeekHotkeySpec | null {
  if (!options.ignoreModifiers && (e.ctrlKey || e.metaKey || e.altKey)) return null;
  const lower = e.key.toLowerCase();
  for (const spec of PEEK_HOTKEYS) {
    const matched = (e.code && e.code === spec.code) || spec.key.toLowerCase() === lower;
    if (!matched) continue;
    // Never hijack Shift+Tab reverse keyboard focus navigation on keydown.
    if (!options.ignoreModifiers && spec.key === 'Tab' && e.shiftKey) return null;
    return spec;
  }
  return null;
}

export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean };
  if (el.isContentEditable) return true;
  const tag = el.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function isInteractiveFocusTarget(target: EventTarget | null): boolean {
  if (isEditableEventTarget(target)) return true;
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; getAttribute?: (name: string) => string | null };
  const tag = el.tagName?.toUpperCase();
  if (tag === 'BUTTON' || tag === 'A' || tag === 'SUMMARY') return true;
  const role = el.getAttribute?.('role');
  return role === 'button' || role === 'tab' || role === 'slider' || role === 'menuitem';
}
