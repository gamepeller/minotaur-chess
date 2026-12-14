import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DEFAULT_BOARD_COLORS } from '../board/boardColors';
import { AxisTrack } from './AxisTrack';
import { BoardColorPicker, BoardColorPickerPanel } from './BoardColorPicker';
import { EvalBar } from './EvalBar';
import { HudChip } from './HudChip';
import { LegendRow } from './LegendRow';
import { MiniGrid } from './MiniGrid';
import { PiecePicker } from './PiecePicker';
import { PipTrack } from './PipTrack';

describe('@minotaur-chess/hud zero-semantic React peripheral primitives', () => {
  it('renders AxisTrack vertical/horizontal spans, hatched intervals, ticks, callouts, and unloaded state', () => {
    const verticalHtml = renderToStaticMarkup(
      createElement(AxisTrack, {
        axis: 'vertical',
        reverse: false,
        spans: [
          { id: 'base-w', from: 0, to: 0.45, color: '#f5f5f4' },
          {
            id: 'gap',
            from: 0.45,
            to: 0.72,
            color: 'rgba(16,185,129,0.75)',
            pattern: 'hatch',
          },
          { id: 'base-b', from: 0.72, to: 1, color: '#171717' },
        ],
        ticks: [
          { id: 'uci', at: 0.72, color: '#ffffff', tag: 'UCI' },
          { id: '1p', at: 0.45, color: '#38bdf8', tag: '1P' },
        ],
        callouts: [
          { id: 'delta', at: 0.585, text: 'Δ+1.8', bg: '#064e3b', fg: '#6ee7b7' },
          { id: 'uci-score', at: 'start', text: '+1.6', fg: '#171717' },
        ],
        guideAt: 0.5,
        ariaLabel: 'Disagreement track',
      }),
    );

    expect(verticalHtml).toContain('role="meter"');
    expect(verticalHtml).toContain('data-axis="vertical"');
    expect(verticalHtml).toContain('data-axis-span="gap"');
    expect(verticalHtml).toContain('data-axis-pattern="hatch"');
    expect(verticalHtml).toContain('repeating-linear-gradient(-45deg');
    expect(verticalHtml).toContain('data-axis-tick="uci"');
    expect(verticalHtml).toContain('data-axis-tick="1p"');
    expect(verticalHtml).toContain('data-axis-callout="delta"');
    expect(verticalHtml).toContain('Δ+1.8');
    expect(verticalHtml).toContain('data-axis-guide="true"');

    // Reversed orientation flips start/end positioning cleanly
    const reversedHtml = renderToStaticMarkup(
      createElement(AxisTrack, {
        axis: 'vertical',
        reverse: true,
        spans: [{ id: 'w', from: 0, to: 0.6, color: '#f5f5f4' }],
        callouts: [{ id: 's', at: 'start', text: '+0.6' }],
      }),
    );
    expect(reversedHtml).toContain('top:0%');
    expect(reversedHtml).toContain('height:60%');
    expect(reversedHtml).toContain('top:4px');

    // Horizontal mode renders width-based spans
    const horizHtml = renderToStaticMarkup(
      createElement(AxisTrack, {
        axis: 'horizontal',
        spans: [
          { id: 'left', from: 0, to: 0.62, color: '#34d399' },
          { id: 'right', from: 0.62, to: 1, color: '#fb7185' },
        ],
        guideAt: 0.5,
      }),
    );
    expect(horizHtml).toContain('data-axis="horizontal"');
    expect(horizHtml).toContain('width:62%');

    // Unloaded/error interactive caution button
    const unloadedHtml = renderToStaticMarkup(
      createElement(AxisTrack, {
        axis: 'vertical',
        spans: [],
        statusOverlay: { status: 'idle', unloadedLabel: 'NO UCI', tooltip: 'Click to load' },
      }),
    );
    expect(unloadedHtml).toContain('<button');
    expect(unloadedHtml).toContain('NO UCI');
    expect(unloadedHtml).toContain('data-axis-status="idle"');
  });

  it('keeps EvalBar wrapper parity over AxisTrack across ready, loading, preview, and idle states', () => {
    const readyHtml = renderToStaticMarkup(
      createElement(EvalBar, {
        boardOrientation: 'white',
        snapshot: { scoreCp: 140, scoreMate: null, terminalOutcome: null },
        previewSnapshot: { scoreCp: 260, scoreMate: null, terminalOutcome: null },
        previewDelta: { text: '+120', tone: 'positive' },
        tag: '1-PLY',
        accent: 'sky',
      }),
    );
    expect(readyHtml).toContain('role="meter"');
    expect(readyHtml).toContain('+1.4');
    expect(readyHtml).toContain('+120');
    expect(readyHtml).toContain('1-PLY');
    expect(readyHtml).toContain('data-axis-tick="preview"');

    const idleHtml = renderToStaticMarkup(
      createElement(EvalBar, {
        boardOrientation: 'white',
        snapshot: { scoreCp: null, scoreMate: null, terminalOutcome: null },
        status: 'idle',
        unloadedLabel: 'NO UCI',
      }),
    );
    expect(idleHtml).toContain('<button');
    expect(idleHtml).toContain('NO UCI');
  });

  it('renders PipTrack, MiniGrid, HudChip, LegendRow, PiecePicker, and BoardColorPicker cleanly', () => {
    const pipHtml = renderToStaticMarkup(
      createElement(PipTrack, {
        label: 'DEV',
        filled: 3,
        total: 4,
        valueText: '3/4',
        badges: [
          { id: 'castle', text: 'O-O', active: true },
          { id: 'rooks', text: 'RR', active: false },
        ],
      }),
    );
    expect(pipHtml).toContain('aria-valuenow="3"');
    expect(pipHtml).toContain('aria-valuemax="4"');
    expect(pipHtml).toContain('data-pip-badge="castle"');
    expect(pipHtml).toContain('data-pip-badge-active="true"');
    expect(pipHtml).toContain('data-pip-badge-active="false"');

    const gridHtml = renderToStaticMarkup(
      createElement(MiniGrid, {
        rows: 2,
        cols: 2,
        ariaLabel: '2x2 cells',
        cells: [
          { id: 'd5', label: 'd5', sublabel: '+1', bg: '#065f46', onHoverStart: () => {} },
          { id: 'e5', label: 'e5', sublabel: '0', bg: '#262626' },
          { id: 'd4', label: 'd4', sublabel: '+2', bg: '#059669' },
          { id: 'e4', label: 'e4', sublabel: '-1', bg: '#9f1239' },
        ],
      }),
    );
    expect(gridHtml).toContain('grid-template-columns:repeat(2');
    expect(gridHtml).toContain('data-mini-grid-cell="d5"');
    expect(gridHtml).toContain('<button');
    expect(gridHtml).toContain('d4');

    const chipHtml = renderToStaticMarkup(
      createElement(HudChip, { label: 'Tension', active: true, tone: 'amber', onClick: () => {} }),
    );
    expect(chipHtml).toContain('Tension');
    expect(chipHtml).toContain('aria-pressed="true"');

    const legendHtml = renderToStaticMarkup(
      createElement(LegendRow, {
        label: 'Control',
        detail: 'Bipolar',
        swatch: createElement('span', null, 'sw'),
        trailing: createElement('span', null, 'ON'),
      }),
    );
    expect(legendHtml).toContain('Control');
    expect(legendHtml).toContain('Bipolar');
    expect(legendHtml).toContain('ON');

    const pickerHtml = renderToStaticMarkup(
      createElement(PiecePicker, { color: 'w', pieceSet: 'chessnut', onSelect: () => {} }),
    );
    expect(pickerHtml).toContain('Queen');
    expect(pickerHtml).toContain('Knight');

    const colorPickerHtml = renderToStaticMarkup(
      createElement(BoardColorPicker, { colors: DEFAULT_BOARD_COLORS, onChange: () => {} }),
    );
    expect(colorPickerHtml).toContain('Board Colors');

    const colorPanelHtml = renderToStaticMarkup(
      createElement(BoardColorPickerPanel, { colors: DEFAULT_BOARD_COLORS, onChange: () => {} }),
    );
    expect(colorPanelHtml).toContain('Light');
    expect(colorPanelHtml).toContain('Dark');
  });
});
