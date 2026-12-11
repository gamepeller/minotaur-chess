import { describe, expect, it } from 'vitest';
import {
  applyOverlayDrop,
  computeOverlayDropTarget,
  createDefaultOverlayLayout,
  dockOverlayToStage,
  dockOverlayToTopRail,
  getDockedSlotWidgets,
  getFloatingHostWidgets,
  getHostDockedEdgeFlags,
  getTopRailWidgetIds,
  hideOverlayWidgetInLayout,
  makePanelHostId,
  reconcileOverlayHosts,
  sanitizeOverlayWidgetLayout,
  toggleOverlayWidgetCollapsed,
  type OverlayHostCandidate,
} from './overlayWidgets';

describe('overlayWidgets (pure hit-testing, edge/float docking, host reconciliation)', () => {
  const candidates: OverlayHostCandidate[] = [
    {
      hostId: 'top-rail',
      rect: { left: 0, top: 0, width: 1200, height: 34 },
      railItems: [
        { widgetId: 'board-controls', rect: { left: 600, top: 4, width: 180, height: 26 } },
        { widgetId: 'hud-quick', rect: { left: 800, top: 4, width: 150, height: 26 } },
      ],
    },
    {
      hostId: 'stage',
      rect: { left: 260, top: 34, width: 640, height: 680 },
      zOrder: 0,
    },
    {
      hostId: makePanelHostId('tab-position-summary'),
      rect: { left: 900, top: 34, width: 300, height: 340 },
      zOrder: 10,
    },
    {
      hostId: makePanelHostId('tab-visual-key'),
      rect: { left: 920, top: 34, width: 280, height: 680 },
      zOrder: 20, // Higher zOrder overlay border panel sitting on top
    },
  ];

  it('snaps to Top Rail with accurate insertion index', () => {
    const beforeFirst = computeOverlayDropTarget({ x: 610, y: 18 }, candidates, {
      draggedWidgetId: 'engine-status',
    });
    expect(beforeFirst).toEqual({ kind: 'top-rail', insertIndex: 0 });

    const between = computeOverlayDropTarget({ x: 790, y: 18 }, candidates, {
      draggedWidgetId: 'engine-status',
    });
    expect(between).toEqual({ kind: 'top-rail', insertIndex: 1 });

    const afterAll = computeOverlayDropTarget({ x: 1100, y: 18 }, candidates, {
      draggedWidgetId: 'engine-status',
    });
    expect(afterAll).toEqual({ kind: 'top-rail', insertIndex: 2 });
  });

  it('snaps inside and on top of panels on all 4 edges with start/center/end alignment, prioritizing highest zOrder', () => {
    // Pointer inside overlap of regular panel (zOrder 10) and border overlay panel (zOrder 20)
    const topRightBorder = computeOverlayDropTarget({ x: 1160, y: 48 }, candidates);
    expect(topRightBorder).toEqual({
      kind: 'docked',
      hostId: 'panel:tab-visual-key',
      edge: 'top',
      align: 'end',
    });

    // Pointer on left edge of panel (between 900 and 920 is exclusively tab-position-summary)
    const leftEdgePanel = computeOverlayDropTarget({ x: 908, y: 200 }, candidates);
    expect(leftEdgePanel).toEqual({
      kind: 'docked',
      hostId: 'panel:tab-position-summary',
      edge: 'left',
      align: 'center',
    });

    // Pointer on bottom-center of Board Stage
    const stageBottomCenter = computeOverlayDropTarget({ x: 580, y: 702 }, candidates);
    expect(stageBottomCenter).toEqual({
      kind: 'docked',
      hostId: 'stage',
      edge: 'bottom',
      align: 'center',
    });
  });

  it('computes clamp-safe floating coordinates with exact round-trip parity across rx/ry range and narrow hosts', () => {
    const stageFloat = computeOverlayDropTarget({ x: 580, y: 374 }, candidates, {
      widgetSize: { width: 160, height: 28 },
      grabOffset: { x: 80, y: 14 },
    });
    expect(stageFloat).toEqual({
      kind: 'floating',
      hostId: 'stage',
      rx: 0.5,
      ry: 0.5,
    });

    // Exact round-trip verification across rx ∈ {0, 0.25, 0.5, 0.9, 1} for a wide widget (240x28)
    // CSS renders left: rx*100%; transform: translate(-rx*100%, -ry*100%) inside inset-1 (4px),
    // which yields renderedLeft = innerLeft + rx * (innerWidth - widgetWidth).
    const stageRect = candidates[1].rect; // left: 260, top: 34, width: 640, height: 680
    const inset = 4;
    const innerLeft = stageRect.left + inset;
    const innerTop = stageRect.top + inset;
    const innerWidth = stageRect.width - inset * 2;
    const innerHeight = stageRect.height - inset * 2;
    const widgetSize = { width: 240, height: 28 };
    const grabOffset = { x: 10, y: 14 };

    for (const targetRx of [0.1, 0.25, 0.5, 0.75, 0.9]) {
      for (const targetRy of [0.15, 0.5, 0.85]) {
        const dropLeft = innerLeft + targetRx * (innerWidth - widgetSize.width);
        const dropTop = innerTop + targetRy * (innerHeight - widgetSize.height);
        const pointer = { x: dropLeft + grabOffset.x, y: dropTop + grabOffset.y };
        // Ensure pointer stays inside interior (outside the 44px edge dock threshold)
        if (
          pointer.x - stageRect.left <= 44 ||
          stageRect.left + stageRect.width - pointer.x <= 44 ||
          pointer.y - stageRect.top <= 44 ||
          stageRect.top + stageRect.height - pointer.y <= 44
        ) {
          continue;
        }
        const result = computeOverlayDropTarget(pointer, candidates, { widgetSize, grabOffset });
        expect(result?.kind).toBe('floating');
        if (result?.kind === 'floating') {
          const renderedLeft = innerLeft + result.rx * (innerWidth - widgetSize.width);
          const renderedTop = innerTop + result.ry * (innerHeight - widgetSize.height);
          expect(Math.abs(renderedLeft - dropLeft)).toBeLessThan(0.5);
          expect(Math.abs(renderedTop - dropTop)).toBeLessThan(0.5);
        }
      }
    }

    // Narrow host where widget is wider than host interior centers smoothly at 0.5 instead of 0/1 snapping
    const narrowCandidates: OverlayHostCandidate[] = [
      {
        hostId: makePanelHostId('narrow'),
        rect: { left: 100, top: 100, width: 180, height: 260 },
        zOrder: 10,
      },
    ];
    const narrowFloat = computeOverlayDropTarget({ x: 190, y: 230 }, narrowCandidates, {
      widgetSize: { width: 220, height: 28 },
      grabOffset: { x: 10, y: 14 },
    });
    expect(narrowFloat?.kind).toBe('floating');
    if (narrowFloat?.kind === 'floating') {
      expect(narrowFloat.rx).toBe(0.5);
      expect(narrowFloat.ry).toBeGreaterThan(0.3);
      expect(narrowFloat.ry).toBeLessThan(0.7);
    }
  });

  it('docks, floats, collapses, hides, and relocates orphaned panel-hosted widgets cleanly', () => {
    let layout = createDefaultOverlayLayout();
    expect(getTopRailWidgetIds(layout)).toEqual([
      'board-controls',
      'board-stage-tools',
      'hud-quick',
      'engine-status',
    ]);

    // Move board-controls onto top-start of a panel
    const panelHost = makePanelHostId('tab-hud-controls');
    layout = applyOverlayDrop(layout, 'board-controls', {
      kind: 'docked',
      hostId: panelHost,
      edge: 'top',
      align: 'start',
    });
    expect(getTopRailWidgetIds(layout)).not.toContain('board-controls');
    expect(getDockedSlotWidgets(layout, panelHost, 'top', 'start')).toEqual([
      { widgetId: 'board-controls', collapsed: false },
    ]);
    expect(getHostDockedEdgeFlags(layout, panelHost)).toEqual({
      top: true,
      bottom: false,
      left: false,
      right: false,
    });

    // Double-click collapse toggles collapsed flag and survives dragging to floating
    layout = toggleOverlayWidgetCollapsed(layout, 'board-controls');
    expect(getDockedSlotWidgets(layout, panelHost, 'top', 'start')[0].collapsed).toBe(true);

    layout = applyOverlayDrop(layout, 'board-controls', {
      kind: 'floating',
      hostId: panelHost,
      rx: 0.25,
      ry: 0.75,
    });
    expect(getFloatingHostWidgets(layout, panelHost)).toEqual([
      { widgetId: 'board-controls', rx: 0.25, ry: 0.75, collapsed: true },
    ]);

    // Closing the hosting panel relocates orphaned overlay widgets back to Top Rail
    const reconciled = reconcileOverlayHosts(layout, new Set(['tab-position-summary']));
    expect(reconciled['board-controls'].kind).toBe('top-rail');
    expect(getTopRailWidgetIds(reconciled)).toContain('board-controls');

    // Quick helpers: dock to stage, hide, dock back to top rail
    layout = dockOverlayToStage(reconciled, 'hud-quick', 'right', 'end');
    expect(getHostDockedEdgeFlags(layout, 'stage').right).toBe(true);
    layout = hideOverlayWidgetInLayout(layout, 'hud-quick');
    expect(layout['hud-quick']).toEqual({ kind: 'hidden' });
    layout = dockOverlayToTopRail(layout, 'hud-quick');
    expect(layout['hud-quick'].kind).toBe('top-rail');
  });

  it('migrates legacy v1 topRailWidgets arrays cleanly into v2 OverlayWidgetLayout', () => {
    const migrated = sanitizeOverlayWidgetLayout(undefined, ['hud-quick', 'board-controls']);
    expect(getTopRailWidgetIds(migrated)).toEqual(['hud-quick', 'board-controls']);
    expect(migrated['engine-status']).toEqual({ kind: 'hidden' });
  });
});
