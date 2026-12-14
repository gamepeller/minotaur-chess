// @vitest-environment happy-dom
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { instantiateTelemetryWasm, type PositionTelemetry } from '@minotaur-chess/telemetry';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { STENCIL_LIGHT_SQUARES } from '../hud-engine/spotlightMasks';
import { getActiveSoloTarget } from '../minotaur/interactionFsm';
import { HudControlsPanel, VisualKeyPanel } from '../panels/HudPanels';
import {
  LiveContextPanel,
  MovePreviewPanel,
  PositionSummaryPanel,
  SquareReceiptPanel,
} from '../panels/TelemetryPanels';
import {
  BoardMirrorPanel,
  ColorComplexPanel,
  EngineSettingsPanel,
  MaiaPanel,
  PositionPanel,
  UciEnginePanel,
} from '../panels/WorkbenchPanels';
import { WorkbenchStoreProvider } from '../state/WorkbenchStoreProvider';
import { createWorkbenchStore } from '../state/workbenchStore';
import { renderLightWidget } from '../widgets/LightWidgets';
import { OverlayDragProvider, OverlayHostSurface } from './OverlayWidgetSystem';
import { makePanelHostId } from './overlayWidgets';
import { WIDGET_SPECS } from './panelRegistry';
import { SovereignBoardLayer } from './SovereignBoardLayer';
import { TopDockRail } from './TopDockRail';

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

function loadLichessCorpusSlot(slotName: string): string {
  for (const rel of [
    '../telemetry/fixtures/lichess_corpus.json',
    'telemetry/fixtures/lichess_corpus.json',
    'fixtures/lichess_corpus.json',
  ]) {
    const abs = resolve(process.cwd(), rel);
    if (existsSync(abs)) {
      const parsed = JSON.parse(readFileSync(abs, 'utf-8')) as {
        slots: Record<string, string>;
        positions: Array<{ id: string; fen: string; slots: string[] }>;
      };
      const id = parsed.slots[slotName];
      const found =
        (id ? parsed.positions.find((p) => p.id === id) : undefined) ??
        parsed.positions.find((p) => p.slots.includes(slotName));
      if (!found) {
        throw new Error(`Slot "${slotName}" not found in lichess_corpus.json.`);
      }
      return found.fen;
    }
  }
  throw new Error(`Missing telemetry/fixtures/lichess_corpus.json from ${process.cwd()}.`);
}

describe('workbench DOM mount & cross-panel wiring', () => {
  let startposTelemetry: PositionTelemetry;
  let complexTelemetry: PositionTelemetry;

  beforeAll(async () => {
    const wasm = await instantiateTelemetryWasm(readFileSync(resolveWasmPath()));
    startposTelemetry = wasm.analyzeFen('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1');
    complexTelemetry = wasm.analyzeFen(loadLichessCorpusSlot('french_bad_bishop'));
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
      <ColorComplexPanel key="color-complex" />,
      <HudControlsPanel key="hud-controls" />,
      <VisualKeyPanel key="visual-key" />,
      <BoardMirrorPanel key="board-mirror" tabId="mirror-1" />,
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

    const controlsPill = container.querySelector('[data-overlay-widget="board-controls"]');
    const hudPill = container.querySelector('[data-overlay-widget="hud-quick"]');
    expect(controlsPill?.getAttribute('data-overlay-orientation')).toBe('horizontal');
    expect(hudPill?.getAttribute('data-overlay-orientation')).toBe('vertical');

    const grip = screen.getByRole('button', { name: 'Drag Board Controls overlay widget' });
    fireEvent.doubleClick(grip);
    expect(controlsPill?.getAttribute('data-overlay-collapsed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Expand Board Controls' }));
    expect(controlsPill?.getAttribute('data-overlay-collapsed')).toBe('false');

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

    expect(screen.getByText('Pinned · g1')).toBeTruthy();
    expect(screen.getByText(/White Knight/)).toBeTruthy();

    act(() => {
      store.getState().dispatchInteraction({ type: 'SQUARE_HOVER', square: 'e2' });
    });
    expect(screen.getByText('Live · e2')).toBeTruthy();

    act(() => {
      store.getState().dispatchInteraction({ type: 'SQUARE_HOVER', square: null });
    });
    expect(screen.getByText('Last · e2')).toBeTruthy();
    expect(screen.getByText('Pinned · g1')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Pin' }));
    expect(screen.getByText('Pinned · e2')).toBeTruthy();
  });

  it('wires ShaderLabPanel presets and SovereignBoardLayer native ChessBoardStage + pinToCenter toggle', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().setTelemetry(startposTelemetry);
    store.getState().setBoardSizePx(640);

    const { container } = render(
      <WorkbenchStoreProvider store={store}>
        <OverlayDragProvider>
          <TopDockRail />
          <HudControlsPanel />
          <SovereignBoardLayer />
        </OverlayDragProvider>
      </WorkbenchStoreProvider>,
    );

    // Native ChessBoardStage mounts all 64 squares & 32 startpos pieces cleanly
    expect(container.querySelectorAll('[data-square]').length).toBe(64);
    expect(container.querySelectorAll('[data-piece-square]').length).toBe(32);

    // Clicking "Tactics" preset updates shader pipeline config cleanly
    fireEvent.click(screen.getByRole('button', { name: 'Tactics' }));
    expect(store.getState().hudConfig.activePresetId).toBe('tactics');
    expect(store.getState().hudConfig.techniques['territory.control']?.enabled).toBe(false);

    // Sovereign board layer renders exact 640px and defaults to pinned center (50% / 50%)
    const slider = screen.getByRole('slider', { name: 'Resize sovereign chessboard' });
    expect(slider.getAttribute('aria-valuenow')).toBe('640');

    const layer = screen.getByTestId('sovereign-board-layer');
    const anchor = layer.firstElementChild as HTMLElement;
    expect(anchor.style.left).toBe('50%');

    act(() => {
      store.getState().setSpacerRect({ left: 300, top: 40, width: 800, height: 700 });
      store.getState().setPinToCenter(false);
    });
    expect(anchor.style.left).toBe('700px');
    expect(anchor.style.top).toBe('390px');
    expect(slider.getAttribute('aria-valuenow')).toBe('640');
  });

  it('renders a live user-drawn arrow preview during right-click drag and commits/toggles on release', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().setTelemetry(startposTelemetry);

    const { container } = render(
      <WorkbenchStoreProvider store={store}>
        <OverlayDragProvider>
          <SovereignBoardLayer />
        </OverlayDragProvider>
      </WorkbenchStoreProvider>,
    );

    const stage = container.querySelector('[data-hud-board-stage="true"]') as HTMLElement;
    expect(stage).toBeTruthy();

    // Stub a clean 800x800 bounding rect (100px per square)
    stage.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 800,
        bottom: 800,
        width: 800,
        height: 800,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    // White orientation: e2 = col 4, row 6 -> (450, 650); e4 = col 4, row 4 -> (450, 450); e5 = (450, 350)
    fireEvent.pointerDown(stage, { pointerId: 7, button: 2, clientX: 450, clientY: 650 });
    expect(container.querySelector('[data-user-arrow-preview]')).toBeNull();

    // Dragging to e4 shows live preview immediately BEFORE release
    fireEvent.pointerMove(stage, { pointerId: 7, clientX: 450, clientY: 450 });
    expect(container.querySelector('[data-user-arrow-preview="e2-e4"]')).toBeTruthy();
    expect(container.querySelector('[data-user-arrow="e2-e4"]')).toBeNull();

    // Moving further to e5 updates the live preview to e2-e5
    fireEvent.pointerMove(stage, { pointerId: 7, clientX: 450, clientY: 350 });
    expect(container.querySelector('[data-user-arrow-preview="e2-e5"]')).toBeTruthy();
    expect(container.querySelector('[data-user-arrow-preview="e2-e4"]')).toBeNull();

    // Releasing on e5 clears preview and commits the arrow
    fireEvent.pointerUp(stage, { pointerId: 7, button: 2, clientX: 450, clientY: 350 });
    expect(container.querySelector('[data-user-arrow-preview]')).toBeNull();
    expect(container.querySelector('[data-user-arrow="e2-e5"]')).toBeTruthy();
  });

  it('cancels an active piece drag immediately on chorded right-click without making a move', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().setTelemetry(startposTelemetry);
    const initialFen = store.getState().game.fen;

    const { container } = render(
      <WorkbenchStoreProvider store={store}>
        <OverlayDragProvider>
          <SovereignBoardLayer />
        </OverlayDragProvider>
      </WorkbenchStoreProvider>,
    );

    const stage = container.querySelector('[data-hud-board-stage="true"]') as HTMLElement;
    stage.getBoundingClientRect = () =>
      ({
        left: 0,
        top: 0,
        right: 800,
        bottom: 800,
        width: 800,
        height: 800,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      }) as DOMRect;

    // Pick up White e2 pawn (col 4, row 6 -> 450, 650) and drag toward e4 (450, 450)
    fireEvent.pointerDown(stage, {
      pointerId: 1,
      button: 0,
      buttons: 1,
      clientX: 450,
      clientY: 650,
    });
    fireEvent.pointerMove(stage, {
      pointerId: 1,
      button: 0,
      buttons: 1,
      clientX: 450,
      clientY: 450,
    });
    expect(store.getState().interaction.mode.kind).toBe('dragging');

    // W3C chorded right-click while holding left button (buttons: 1 | 2 = 3, button: 2)
    fireEvent.pointerMove(stage, {
      pointerId: 1,
      button: 2,
      buttons: 3,
      clientX: 450,
      clientY: 450,
    });
    expect(store.getState().interaction.mode.kind).not.toBe('dragging');

    // Releasing left mouse button on e4 must NOT play e2-e4
    fireEvent.pointerUp(stage, { pointerId: 1, button: 0, buttons: 0, clientX: 450, clientY: 450 });
    expect(store.getState().game.fen).toBe(initialFen);
    expect(container.querySelector('[data-user-arrow]')).toBeNull();
  });

  it('updates Maia hover arrow move and exact decimal percentage live without stale pass caching', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().setTelemetry(startposTelemetry);

    const { container } = render(
      <WorkbenchStoreProvider store={store}>
        <OverlayDragProvider>
          <SovereignBoardLayer />
        </OverlayDragProvider>
      </WorkbenchStoreProvider>,
    );

    // Hover Maia move #1: e2e4 (42.7%)
    act(() => {
      store.getState().dispatchInteraction({
        type: 'MAIA_HOVER',
        move: { uci: 'e2e4', san: 'e4', from: 'e2', to: 'e4', probability: 0.427 },
      });
    });
    expect(container.textContent).toContain('42.7%');

    // Switch directly to Maia move #2 on the same position: d2d4 (28.1%)
    act(() => {
      store.getState().dispatchInteraction({
        type: 'MAIA_HOVER',
        move: { uci: 'd2d4', san: 'd4', from: 'd2', to: 'd4', probability: 0.281 },
      });
    });
    expect(container.textContent).toContain('28.1%');
    expect(container.textContent).not.toContain('42.7%');

    // Same move with updated Elo probability (51.4%) must also invalidate cleanly
    act(() => {
      store.getState().dispatchInteraction({
        type: 'MAIA_HOVER',
        move: { uci: 'd2d4', san: 'd4', from: 'd2', to: 'd4', probability: 0.514 },
      });
    });
    expect(container.textContent).toContain('51.4%');
    expect(container.textContent).not.toContain('28.1%');

    // Clearing Maia hover removes the arrow cleanly
    act(() => {
      store.getState().dispatchInteraction({ type: 'MAIA_HOVER', move: null });
    });
    expect(container.textContent).not.toContain('51.4%');
  });

  it('wires 4-rail SovereignBoardLayer, Disagreement Eval Bar, Macro RTS hover spotlights, Color Complex hover-to-solo, and Active-Recall toggle', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().setTelemetry(startposTelemetry);
    store.getState().setUciChannel({ status: 'ready', label: 'Test UCI', error: null, version: 1 });
    store.getState().setUciEval({
      scoreCp: startposTelemetry.summary.total_1ply_cp + 220,
      scoreMate: null,
      terminalOutcome: null,
      depth: 18,
      bestMove: 'e2e4',
      isSearching: false,
    });
    store.getState().setBoardSizePx(600);

    const { container } = render(
      <WorkbenchStoreProvider store={store}>
        <OverlayDragProvider>
          <TopDockRail />
          <SovereignBoardLayer />
        </OverlayDragProvider>
      </WorkbenchStoreProvider>,
    );

    // Default mode: top Macro RTS rail + left Disagreement Eval Bar rail (hatched gap + Δ callout)
    expect(container.querySelector('[data-board-rail="top"]')).toBeTruthy();
    expect(container.querySelector('[data-board-rail="left"]')).toBeTruthy();
    expect(container.querySelector('[data-board-rail="right"]')).toBeNull();
    expect(container.querySelector('[data-board-rail="bottom"]')).toBeNull();
    const disagreementBar = screen.getByTestId('disagreement-eval-bar');
    expect(disagreementBar.querySelector('[data-axis-span="disagreement-gap"]')).toBeTruthy();
    expect(disagreementBar.textContent).toContain('Δ+2.2');

    // Hovering a 2×2 Center Diamond cell (d4) in MacroRtsBarWidget pushes single-square highlightMask
    const d4Cell = container.querySelector('[data-mini-grid-cell="d4"]') as HTMLElement;
    expect(d4Cell).toBeTruthy();
    fireEvent.mouseEnter(d4Cell);
    expect(store.getState().highlightMask).not.toBeNull();
    expect(store.getState().highlightMask?.[3 * 8 + 3]).toBe(1);
    fireEvent.mouseLeave(d4Cell);
    expect(store.getState().highlightMask).toBeNull();

    // Hovering Light complex cell in MacroRtsBarWidget pushes STENCIL_LIGHT_SQUARES mask
    const lightCell = container.querySelector(
      '[data-mini-grid-cell="light-complex"]',
    ) as HTMLElement;
    expect(lightCell).toBeTruthy();
    fireEvent.mouseEnter(lightCell);
    expect(store.getState().highlightMask).toBe(STENCIL_LIGHT_SQUARES);
    fireEvent.mouseLeave(lightCell);
    expect(store.getState().highlightMask).toBeNull();

    // Switching evalBarMode -> 'split' & enabling bottom Color Complex rail preserves exact 600px board size
    act(() => {
      store.getState().setEvalBarMode('split');
      store.getState().setShowColorComplexStrip(true);
    });
    expect(container.querySelector('[data-board-rail="right"]')).toBeTruthy();
    expect(container.querySelector('[data-board-rail="bottom"]')).toBeTruthy();
    expect(
      screen
        .getByRole('slider', { name: 'Resize sovereign chessboard' })
        .getAttribute('aria-valuenow'),
    ).toBe('600');

    // Hovering the bottom Color Complex gauge tile triggers SOLO_START for complex.colorComplex
    const lightGauge = container.querySelector(
      '[data-mini-grid-cell="light-gauge"]',
    ) as HTMLElement;
    expect(lightGauge).toBeTruthy();
    fireEvent.mouseEnter(lightGauge);
    expect(getActiveSoloTarget(store.getState().interaction)).toBe('complex.colorComplex');
    fireEvent.mouseLeave(lightGauge);
    expect(getActiveSoloTarget(store.getState().interaction)).toBeNull();

    // Active-Recall 1-click quick toggle switches from Tactics -> Active Recall -> back to Tactics!
    act(() => {
      store.getState().applyHudPreset('tactics');
    });
    expect(store.getState().hudConfig.activePresetId).toBe('tactics');
    const recallBtn = screen.getByRole('button', { name: /Recall/ });
    fireEvent.click(recallBtn);
    expect(store.getState().hudConfig.activePresetId).toBe('active-recall');
    fireEvent.click(recallBtn);
    expect(store.getState().hudConfig.activePresetId).toBe('tactics');
  });

  it('renders MacroRtsBarWidget and ColorComplexPanel with real Lichess middlegame bishop & complex metrics', () => {
    const store = createWorkbenchStore({ persist: false });
    store.getState().loadFenPosition(complexTelemetry.fen, 'custom', null);
    store.getState().setTelemetry(complexTelemetry, complexTelemetry.fen);

    const { container } = render(
      <WorkbenchStoreProvider store={store}>
        <OverlayDragProvider>
          <SovereignBoardLayer />
          <ColorComplexPanel />
        </OverlayDragProvider>
      </WorkbenchStoreProvider>,
    );

    const macroBar = screen.getByTestId('macro-rts-bar');
    expect(macroBar.textContent).toContain('CTR');
    expect(macroBar.textContent).toContain('SPC');
    expect(macroBar.textContent).toContain('MOB');
    expect(macroBar.textContent).toContain('CC');

    const complexGauge = screen.getByTestId('color-complex-gauge');
    expect(complexGauge.textContent).toContain('Bishops');
    expect(container.querySelector('[data-mini-grid-cell="light-gauge"]')).toBeTruthy();
    expect(container.querySelector('[data-mini-grid-cell="dark-gauge"]')).toBeTruthy();
  });
});
