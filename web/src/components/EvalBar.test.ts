import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { EvalBar } from './EvalBar';

describe('EvalBar chess evaluation wrapper over @minotaur-chess/hud AxisTrack', () => {
  it('renders ready, preview, loading (without stale previewDelta), and idle states', () => {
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

    // Loading status must suppress previewDelta and previewSnapshot ticks
    const loadingHtml = renderToStaticMarkup(
      createElement(EvalBar, {
        boardOrientation: 'white',
        snapshot: { scoreCp: 140, scoreMate: null, terminalOutcome: null },
        status: 'loading',
        previewSnapshot: { scoreCp: 260, scoreMate: null, terminalOutcome: null },
        previewDelta: { text: '+120', tone: 'positive' },
      }),
    );
    expect(loadingHtml).not.toContain('+120');
    expect(loadingHtml).not.toContain('data-axis-tick="preview"');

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
});
