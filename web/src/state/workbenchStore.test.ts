import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { instantiateTelemetryWasm } from '@minotaur-chess/telemetry';
import { describe, expect, it } from 'vitest';
import { getLegalTargetsFromSquare, isPromotionMoveInState } from '../game/gamePositionState';
import { TELEMETRY_PRESET_POSITIONS } from '../minotaur/presetPositions';
import { getTopRailWidgetIds, makePanelHostId } from '../workspace/overlayWidgets';
import { createWorkbenchStore } from './workbenchStore';

function resolveWasmPath(): string {
  for (const rel of [
    '../telemetry/wasm/minotaur_telemetry.wasm',
    'telemetry/wasm/minotaur_telemetry.wasm',
    'public/wasm/minotaur_telemetry.wasm',
    '../telemetry/ts/dist/minotaur_telemetry.wasm',
    '../telemetry/engine/build-wasm/minotaur_telemetry.wasm',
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

  it('detects legal promotion moves and supports explicit underpromotion without hardcoded queen', () => {
    const store = createWorkbenchStore({ persist: false });
    // Real Lichess Rule-of-the-Square endgame position (white pawn on d7, black to move -> ...Kf6, then d7->d8 promotes!)
    const preset = TELEMETRY_PRESET_POSITIONS.find((p) => p.id === 'pawn-endgame-square')!;
    const loaded = store.getState().loadFenPosition(preset.fen, preset.id);
    expect(loaded.ok).toBe(true);
    expect(store.getState().playMove({ from: 'f7', to: 'e7' })).toBe(true);

    expect(getLegalTargetsFromSquare(store.getState().game, 'd7')).toContain('d8');
    expect(isPromotionMoveInState(store.getState().game, 'd7', 'd8')).toBe(true);
    expect(isPromotionMoveInState(store.getState().game, 'f5', 'g5')).toBe(false);

    // Explicit knight underpromotion executes cleanly!
    expect(store.getState().playMove({ from: 'd7', to: 'd8', promotion: 'n' })).toBe(true);
    expect(store.getState().game.uciMoves.at(-1)).toBe('d7d8n');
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

    const panelHost = makePanelHostId('tab-position-summary');
    store.getState().placeOverlayWidget('hud-quick', {
      kind: 'docked',
      hostId: panelHost,
      edge: 'bottom',
      align: 'end',
    });
    expect(getTopRailWidgetIds(store.getState().overlayWidgets)).not.toContain('hud-quick');

    store.getState().toggleOverlayWidgetCollapse('hud-quick');
    store.getState().dockWidgetToStage('board-controls', 'left', 'start');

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

    fresh.getState().dockWidgetToTopRail('hud-quick');
    expect(getTopRailWidgetIds(fresh.getState().overlayWidgets)).toContain('hud-quick');
  });

  it('updates shader techniques, parameters, presets, pieceSet, reducedMotion, and round-trips Shader JSON', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().applyHudPreset('tactics');
    expect(store.getState().hudConfig.activePresetId).toBe('tactics');
    expect(store.getState().hudConfig.techniques['territory.control']?.enabled).toBe(false);
    expect(store.getState().hudConfig.techniques['tactics.urgent']?.enabled).toBe(true);

    store.getState().toggleTechniqueById('territory.control');
    expect(store.getState().hudConfig.activePresetId).toBe('custom');
    expect(store.getState().hudConfig.techniques['territory.control']?.enabled).toBe(true);

    store.getState().setTechniqueParam('territory.control', 'mode', 'both');
    expect(store.getState().hudConfig.techniques['territory.control']?.params.mode).toBe('both');

    const exported = store.getState().exportHudConfigJson();
    const fresh = createWorkbenchStore({ persist: false });
    const imported = fresh.getState().importHudConfigJson(exported);
    expect(imported.ok).toBe(true);
    expect(fresh.getState().hudConfig.techniques['territory.control']?.params.mode).toBe('both');

    store.getState().setPieceSet('spatial');
    expect(store.getState().pieceSet).toBe('spatial');
    store.getState().setReducedMotion(true);
    expect(store.getState().reducedMotion).toBe(true);

    // Toggling Active-Recall on -> off preserves custom Shader Lab techniques and params
    store.getState().toggleActiveRecallMode();
    expect(store.getState().hudConfig.activePresetId).toBe('active-recall');
    store.getState().toggleActiveRecallMode();
    expect(store.getState().hudConfig.activePresetId).toBe('custom');
    expect(store.getState().hudConfig.techniques['territory.control']?.enabled).toBe(true);
    expect(store.getState().hudConfig.techniques['territory.control']?.params.mode).toBe('both');
  });

  it('gates telemetry by active FEN and drops stale async results across position changes', async () => {
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));
    const store = createWorkbenchStore({ persist: false });
    const startFen = store.getState().game.fen;
    const startTelemetry = wasm.analyzeFen(startFen);

    store.getState().setTelemetry(startTelemetry, startFen);
    expect(store.getState().telemetry).toBe(startTelemetry);
    expect(store.getState().telemetryFen).toBe(startFen);
    expect(store.getState().boardModel).not.toBeNull();

    expect(store.getState().playMove({ from: 'e2', to: 'e4' })).toBe(true);
    const afterE4Fen = store.getState().game.fen;
    expect(afterE4Fen).not.toBe(startFen);
    expect(store.getState().telemetry).toBeNull();
    expect(store.getState().telemetryFen).toBeNull();
    expect(store.getState().boardModel).toBeNull();

    store.getState().setTelemetry(startTelemetry, startFen);
    expect(store.getState().telemetry).toBeNull();
    expect(store.getState().telemetryFen).toBeNull();

    const afterE4Telemetry = wasm.analyzeFen(afterE4Fen);
    store.getState().setTelemetry(afterE4Telemetry, afterE4Fen);
    expect(store.getState().telemetry).toBe(afterE4Telemetry);
    expect(store.getState().telemetryFen).toBe(afterE4Fen);
    expect(store.getState().boardModel).not.toBeNull();

    expect(store.getState().undoMove()).toBe(true);
    expect(store.getState().telemetry).toBeNull();
    expect(store.getState().telemetryFen).toBeNull();

    store.getState().setTelemetry(startTelemetry, startFen);
    expect(store.getState().telemetry).toBe(startTelemetry);

    const french = TELEMETRY_PRESET_POSITIONS.find((p) => p.id === 'french-bad-bishop')!;
    const loaded = store.getState().loadFenPosition(french.fen, french.id);
    expect(loaded.ok).toBe(true);
    expect(store.getState().telemetry).toBeNull();
    expect(store.getState().telemetryFen).toBeNull();
  });
});
