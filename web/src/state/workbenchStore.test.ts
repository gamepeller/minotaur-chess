import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { instantiateTelemetryWasm } from '@minotaur-chess/telemetry';
import { describe, expect, it } from 'vitest';
import { getTopRailWidgetIds, makePanelHostId } from '../workspace/overlayWidgets';
import { createWorkbenchStore } from './workbenchStore';

function resolveWasmPath(): string {
  for (const rel of [
    '../telemetry/ts/dist/minotaur_telemetry.wasm',
    '../telemetry/engine/build-wasm/minotaur_telemetry.wasm',
    'public/wasm/minotaur_telemetry.wasm',
    'web/public/wasm/minotaur_telemetry.wasm',
    'telemetry/ts/dist/minotaur_telemetry.wasm',
  ]) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) {
      return abs;
    }
  }
  throw new Error(`Missing minotaur_telemetry.wasm from ${process.cwd()}.`);
}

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

  it('gates telemetry by active FEN and drops stale async results across position changes', async () => {
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));
    const store = createWorkbenchStore({ persist: false });
    const startFen = store.getState().game.fen;
    const startTelemetry = wasm.analyzeFen(startFen);

    // Matching FEN populates telemetry, telemetryFen, and boardModel
    store.getState().setTelemetry(startTelemetry, startFen);
    expect(store.getState().telemetry).toBe(startTelemetry);
    expect(store.getState().telemetryFen).toBe(startFen);
    expect(store.getState().boardModel).not.toBeNull();

    // Playing a move clears stale telemetry immediately
    expect(store.getState().playMove({ from: 'e2', to: 'e4' })).toBe(true);
    const afterE4Fen = store.getState().game.fen;
    expect(afterE4Fen).not.toBe(startFen);
    expect(store.getState().telemetry).toBeNull();
    expect(store.getState().telemetryFen).toBeNull();
    expect(store.getState().boardModel).toBeNull();

    // Late async response for the old FEN is dropped cleanly
    store.getState().setTelemetry(startTelemetry, startFen);
    expect(store.getState().telemetry).toBeNull();
    expect(store.getState().telemetryFen).toBeNull();

    // Fresh telemetry for the active FEN is accepted
    const afterE4Telemetry = wasm.analyzeFen(afterE4Fen);
    store.getState().setTelemetry(afterE4Telemetry, afterE4Fen);
    expect(store.getState().telemetry).toBe(afterE4Telemetry);
    expect(store.getState().telemetryFen).toBe(afterE4Fen);
    expect(store.getState().boardModel).not.toBeNull();

    // Undoing or loading a new FEN clears stale telemetry immediately
    expect(store.getState().undoMove()).toBe(true);
    expect(store.getState().telemetry).toBeNull();
    expect(store.getState().telemetryFen).toBeNull();

    store.getState().setTelemetry(startTelemetry, startFen);
    expect(store.getState().telemetry).toBe(startTelemetry);

    const loaded = store
      .getState()
      .loadFenPosition('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1');
    expect(loaded.ok).toBe(true);
    expect(store.getState().telemetry).toBeNull();
    expect(store.getState().telemetryFen).toBeNull();
  });
});
