import { describe, expect, it } from 'vitest';
import { getTopRailWidgetIds, makePanelHostId } from '../workspace/overlayWidgets';
import { createWorkbenchStore } from './workbenchStore';

describe('workbenchStore (pure-TS state slices)', () => {
  it('executes legal moves, undoes cleanly, and resets interaction state', () => {
    const store = createWorkbenchStore({ persist: false });
    expect(store.getState().game.turn).toBe('w');

    store.getState().dispatchInteraction({ type: 'SQUARE_HOVER', square: 'e2' });
    expect(store.getState().interaction.lastHoveredSquare).toBe('e2');

    const ok = store.getState().playMove({ from: 'e2', to: 'e4' });
    expect(ok).toBe(true);
    expect(store.getState().game.turn).toBe('b');
    expect(store.getState().game.uciMoves).toEqual(['e2e4']);
    expect(store.getState().interaction.mode).toEqual({ kind: 'idle' });

    const undone = store.getState().undoMove();
    expect(undone).toBe(true);
    expect(store.getState().game.turn).toBe('w');
    expect(store.getState().game.uciMoves).toEqual([]);
  });

  it('preserves sovereign board size and pinToCenter when switching workspace presets', () => {
    const store = createWorkbenchStore({ persist: false });
    expect(store.getState().boardStage.pinToCenter).toBe(true);

    store.getState().setBoardSizePx(712);
    store.getState().setPinToCenter(false);
    expect(store.getState().boardStage.sizePx).toBe(712);

    store.getState().applyWorkspacePreset('zen-play');
    expect(store.getState().boardStage.sizePx).toBe(712);
    expect(store.getState().boardStage.pinToCenter).toBe(false);
    expect(store.getState().workspacePresetId).toBe('zen-play');
    expect(store.getState().layoutRevision).toBe(1);
  });

  it('places overlay widgets across Top Rail, Board Stage, and panels and round-trips Layout JSON', () => {
    const store = createWorkbenchStore({ persist: false });

    // Dock hud-quick inside Position Summary panel on its bottom-right inner edge
    const panelHost = makePanelHostId('tab-position-summary');
    store.getState().placeOverlayWidget('hud-quick', {
      kind: 'docked',
      hostId: panelHost,
      edge: 'bottom',
      align: 'end',
    });
    expect(getTopRailWidgetIds(store.getState().overlayWidgets)).not.toContain('hud-quick');
    expect(store.getState().overlayWidgets['hud-quick']).toEqual({
      kind: 'docked',
      hostId: panelHost,
      edge: 'bottom',
      align: 'end',
      order: 0,
    });

    // Collapse it, then dock board-controls to Board Stage left edge
    store.getState().toggleOverlayWidgetCollapse('hud-quick');
    store.getState().dockWidgetToStage('board-controls', 'left', 'start');
    expect(store.getState().overlayWidgets['board-controls']).toEqual({
      kind: 'docked',
      hostId: 'stage',
      edge: 'left',
      align: 'start',
      order: 0,
    });

    // Export and re-import into a fresh store
    const exported = store.getState().exportWorkspaceJson();
    const fresh = createWorkbenchStore({ persist: false });
    const res = fresh.getState().importWorkspaceJson(exported);
    expect(res.ok).toBe(true);
    expect(fresh.getState().overlayWidgets['hud-quick']).toEqual({
      kind: 'docked',
      hostId: panelHost,
      edge: 'bottom',
      align: 'end',
      order: 0,
      collapsed: true,
    });
    expect(fresh.getState().overlayWidgets['board-controls']).toEqual({
      kind: 'docked',
      hostId: 'stage',
      edge: 'left',
      align: 'start',
      order: 0,
    });

    // Dock back to Top Rail
    fresh.getState().dockWidgetToTopRail('hud-quick');
    expect(getTopRailWidgetIds(fresh.getState().overlayWidgets)).toContain('hud-quick');
  });

  it('updates granular HUD cues, groups, and presets cleanly', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().applyHudPreset('tactics');
    expect(store.getState().hudConfig.activePresetId).toBe('tactics');
    expect(store.getState().hudConfig.cues['wash.friendly']).toBe(false);
    expect(store.getState().hudConfig.cues['outline.urgent']).toBe(true);

    store.getState().toggleHudCueById('wash.friendly');
    expect(store.getState().hudConfig.activePresetId).toBe('custom');
    expect(store.getState().hudConfig.cues['wash.friendly']).toBe(true);
  });
});
