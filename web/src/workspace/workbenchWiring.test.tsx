// @vitest-environment happy-dom
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { instantiateTelemetryWasm, type PositionTelemetry } from '@minotaur-chess/telemetry';
import { HudControlsPanel, VisualKeyPanel } from '../panels/HudPanels';
import {
  LiveContextPanel,
  MovePreviewPanel,
  PositionSummaryPanel,
  SquareReceiptPanel,
} from '../panels/TelemetryPanels';
import {
  BoardMirrorPanel,
  EngineSettingsPanel,
  MaiaPanel,
  OnePlyEvalPanel,
  PositionPanel,
  UciEnginePanel,
  UciEvalPanel,
} from '../panels/WorkbenchPanels';
import { createWorkbenchStore } from '../state/workbenchStore';
import { WorkbenchStoreProvider } from '../state/WorkbenchStoreProvider';
import { renderLightWidget } from '../widgets/LightWidgets';
import { makePanelHostId } from './overlayWidgets';
import { OverlayDragProvider, OverlayHostSurface } from './OverlayWidgetSystem';
import { WIDGET_SPECS } from './panelRegistry';
import { SovereignBoardLayer } from './SovereignBoardLayer';
import { TopDockRail } from './TopDockRail';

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

describe('workbench DOM mount & cross-panel wiring', () => {
  let startposTelemetry: PositionTelemetry;

  beforeAll(async () => {
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));
    startposTelemetry = wasm.analyzeFen(
      'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
    );
  });

  afterEach(() => {
    cleanup();
  });

  it('mounts every registered panel and overlay widget (horizontal & vertical) cleanly', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().setTelemetry(startposTelemetry);

    const panels = [
      <PositionSummaryPanel key="position-summary" />,
      <SquareReceiptPanel key="square-receipt" tabId="tab-1" />,
      <MovePreviewPanel key="move-preview" />,
      <LiveContextPanel key="live-context" />,
      <HudControlsPanel key="hud-controls" />,
      <VisualKeyPanel key="visual-key" />,
      <BoardMirrorPanel key="board-mirror" tabId="mirror-1" />,
      <UciEvalPanel key="eval-uci" />,
      <OnePlyEvalPanel key="eval-1ply" />,
      <PositionPanel key="position" />,
      <UciEnginePanel key="uci-engine" />,
      <MaiaPanel key="maia" />,
      <EngineSettingsPanel key="engine-settings" />,
    ];

    for (const panel of panels) {
      const { unmount } = render(
        <WorkbenchStoreProvider store={store}>{panel}</WorkbenchStoreProvider>,
      );
      unmount();
    }

    for (const spec of WIDGET_SPECS) {
      const { unmount } = render(
        <WorkbenchStoreProvider store={store}>
          {renderLightWidget(spec.id, 'rail', 'horizontal')}
          {renderLightWidget(spec.id, 'overlay', 'horizontal')}
          {renderLightWidget(spec.id, 'overlay', 'vertical')}
        </WorkbenchStoreProvider>,
      );
      unmount();
    }
  });

  it('renders overlay widgets docked inside & on top of panels (with flexible edge flags & collapse)', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().setTelemetry(startposTelemetry);

    const panelHostId = makePanelHostId('tab-position-summary');
    store.getState().placeOverlayWidget('board-controls', {
      kind: 'docked',
      hostId: panelHostId,
      edge: 'top',
      align: 'start',
    });
    store.getState().placeOverlayWidget('hud-quick', {
      kind: 'docked',
      hostId: panelHostId,
      edge: 'right',
      align: 'center',
    });

    const { container } = render(
      <WorkbenchStoreProvider store={store}>
        <OverlayDragProvider>
          <TopDockRail />
          <OverlayHostSurface hostId={panelHostId}>
            <PositionSummaryPanel />
          </OverlayHostSurface>
        </OverlayDragProvider>
      </WorkbenchStoreProvider>,
    );

    const panelHostEl = container.querySelector(`[data-overlay-host="${panelHostId}"]`);
    expect(panelHostEl?.getAttribute('data-has-overlay-top')).toBe('true');
    expect(panelHostEl?.getAttribute('data-has-overlay-right')).toBe('true');
    expect(panelHostEl?.getAttribute('data-has-overlay-bottom')).toBeNull();

    // Vertical orientation automatically applied on right edge, horizontal on top edge
    const controlsPill = container.querySelector('[data-overlay-widget="board-controls"]');
    const hudPill = container.querySelector('[data-overlay-widget="hud-quick"]');
    expect(controlsPill?.getAttribute('data-overlay-orientation')).toBe('horizontal');
    expect(hudPill?.getAttribute('data-overlay-orientation')).toBe('vertical');

    // Double-clicking the micro grip handle collapses the widget to an icon pill
    const grip = screen.getByRole('button', { name: 'Drag Board Controls overlay widget' });
    fireEvent.doubleClick(grip);
    expect(controlsPill?.getAttribute('data-overlay-collapsed')).toBe('true');

    // Clicking the expand icon restores full controls
    fireEvent.click(screen.getByRole('button', { name: 'Expand Board Controls' }));
    expect(controlsPill?.getAttribute('data-overlay-collapsed')).toBe('false');

    // Clicking 1-click "Dock on Top Rail" moves it cleanly out of the panel and back onto Top Rail
    fireEvent.click(screen.getByRole('button', { name: 'Dock Board Controls on Top Rail' }));
    expect(panelHostEl?.getAttribute('data-has-overlay-top')).toBeNull();
    expect(container.querySelector('[data-top-rail-widget="board-controls"]')).toBeTruthy();
  });

  it('keeps unpinned SquareReceiptPanel sticky on last hovered square and respects pinned squares', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().setTelemetry(startposTelemetry);

    render(
      <WorkbenchStoreProvider store={store}>
        <SquareReceiptPanel tabId="r-live" />
        <SquareReceiptPanel tabId="r-pinned" pinnedSquare="g1" />
      </WorkbenchStoreProvider>,
    );

    // Pinned panel immediately shows White Knight on g1
    expect(screen.getByText('Pinned · g1')).toBeTruthy();
    expect(screen.getByText(/White Knight/)).toBeTruthy();

    // Hover e2 -> live panel updates
    act(() => {
      store.getState().dispatchInteraction({ type: 'SQUARE_HOVER', square: 'e2' });
    });
    expect(screen.getByText('Live · e2')).toBeTruthy();

    // Mouse leave -> live panel calmly stays on Last · e2 instead of blanking out
    act(() => {
      store.getState().dispatchInteraction({ type: 'SQUARE_HOVER', square: null });
    });
    expect(screen.getByText('Last · e2')).toBeTruthy();
    // Pinned g1 panel remains untouched
    expect(screen.getByText('Pinned · g1')).toBeTruthy();

    // Clicking Pin inside the live receipt switches it to Pinned · e2 immediately
    fireEvent.click(screen.getByRole('button', { name: 'Pin' }));
    expect(screen.getByText('Pinned · e2')).toBeTruthy();
  });

  it('wires HudControlsPanel presets and SovereignBoardLayer fixed size + pinToCenter toggle', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().setTelemetry(startposTelemetry);
    store.getState().setBoardSizePx(640);

    render(
      <WorkbenchStoreProvider store={store}>
        <OverlayDragProvider>
          <TopDockRail />
          <HudControlsPanel />
          <SovereignBoardLayer />
        </OverlayDragProvider>
      </WorkbenchStoreProvider>,
    );

    // Clicking "Tactics" preset updates store HUD config cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Tactics' }));
    expect(store.getState().hudConfig.activePresetId).toBe('tactics');
    expect(store.getState().hudConfig.cues['wash.friendly']).toBe(false);

    // Sovereign board layer renders exact 640px and defaults to pinned center (50% / 50%)
    const slider = screen.getByRole('slider', { name: 'Resize sovereign chessboard' });
    expect(slider.getAttribute('aria-valuenow')).toBe('640');

    const layer = screen.getByTestId('sovereign-board-layer');
    const anchor = layer.firstElementChild as HTMLElement;
    expect(anchor.style.left).toBe('50%');

    // Switching pinToCenter off glides anchor to spacerRect center while keeping 640px exact size
    act(() => {
      store.getState().setSpacerRect({ left: 300, top: 40, width: 800, height: 700 });
      store.getState().setPinToCenter(false);
    });
    expect(anchor.style.left).toBe('700px');
    expect(anchor.style.top).toBe('390px');
    expect(slider.getAttribute('aria-valuenow')).toBe('640');
  });
});
