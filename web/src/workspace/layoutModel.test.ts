import { Actions, DockLocation, Model, TabNode, TabSetNode } from 'flexlayout-react';
import { describe, expect, it } from 'vitest';
import {
  BOARD_SPACER_TABSET_ID,
  buildWorkbenchPreset,
  countOpenPanelsFromJson,
  guardFlexLayoutAction,
  normalizeFlexLayoutJson,
  openOrFocusPanelInModel,
  parseWorkspaceSnapshot,
  serializeWorkspaceSnapshot,
  syncLiveModelAttributes,
  WORKSPACE_PRESETS,
  WORKSPACE_SCHEMA_VERSION,
} from './layoutModel';
import { applyOverlayDrop, getTopRailWidgetIds, makePanelHostId } from './overlayWidgets';
import { isValidPanelId } from './panelRegistry';

describe('workspace layoutModel (sovereign spacer, panel tabs, v2 snapshot serialization)', () => {
  it('builds every workspace preset cleanly with valid registered panels and an indestructible board-spacer', () => {
    for (const preset of WORKSPACE_PRESETS) {
      const snap = preset.build();
      expect(snap.version).toBe(WORKSPACE_SCHEMA_VERSION);
      const model = Model.fromJson(snap.flexLayout);

      const spacer = model.getNodeById(BOARD_SPACER_TABSET_ID);
      expect(spacer, `${preset.id} must include board-spacer`).toBeInstanceOf(TabSetNode);
      expect((spacer as TabSetNode).isEnableDeleteWhenEmpty()).toBe(false);

      model.visitNodes((node) => {
        if (node instanceof TabNode) {
          expect(
            isValidPanelId(node.getComponent()),
            `Preset ${preset.id} references unknown panel "${node.getComponent()}"`,
          ).toBe(true);
        }
      });
    }
  });

  it('guards board-spacer from deletion/drag while allowing panels to be dropped OVER it', () => {
    const snap = buildWorkbenchPreset();
    const model = Model.fromJson(snap.flexLayout);

    // Deleting or moving board-spacer itself must be rejected
    expect(
      guardFlexLayoutAction(model, Actions.deleteTabset(BOARD_SPACER_TABSET_ID)),
    ).toBeUndefined();
    expect(
      guardFlexLayoutAction(
        model,
        Actions.moveNode(BOARD_SPACER_TABSET_ID, 'left-engines-top', DockLocation.CENTER, 0),
      ),
    ).toBeUndefined();

    // Empty board-spacer hides its tab strip
    const spacer = model.getNodeById(BOARD_SPACER_TABSET_ID) as TabSetNode;
    expect(spacer.isEnableTabStrip()).toBe(false);

    // Dropping a panel OVER board-spacer is allowed and reveals its tab strip
    const dropAction = Actions.addTab(
      { type: 'tab', name: 'Visual Key', component: 'visual-key' },
      BOARD_SPACER_TABSET_ID,
      DockLocation.CENTER,
      0,
      true,
    );
    expect(guardFlexLayoutAction(model, dropAction)).toBe(dropAction);
    model.doAction(dropAction);
    syncLiveModelAttributes(model);
    expect(spacer.isEnableTabStrip()).toBe(true);

    // Closing the panel over board-spacer hides its tab strip again without deleting board-spacer
    const tabId = spacer.getChildren()[0].getId();
    model.doAction(Actions.deleteTab(tabId));
    syncLiveModelAttributes(model);
    expect(model.getNodeById(BOARD_SPACER_TABSET_ID)).toBeInstanceOf(TabSetNode);
    expect(spacer.isEnableTabStrip()).toBe(false);
  });

  it('strips unknown/legacy widget components, restores missing board-spacer, and round-trips WYSIWYG JSON', () => {
    const corrupted = normalizeFlexLayoutJson({
      layout: {
        type: 'row',
        children: [
          {
            type: 'tabset',
            children: [
              { type: 'tab', name: 'Removed', component: 'does-not-exist' },
              { type: 'tab', name: 'Legacy Widget Tab', component: 'board-controls' },
              { type: 'tab', name: 'UCI', component: 'uci-engine' },
            ],
          },
        ],
      },
    });
    const model = Model.fromJson(corrupted);
    expect(model.getNodeById(BOARD_SPACER_TABSET_ID)).toBeInstanceOf(TabSetNode);
    const tabs: string[] = [];
    model.visitNodes((n) => {
      if (n instanceof TabNode && n.getComponent()) tabs.push(n.getComponent()!);
    });
    expect(tabs).toEqual(['uci-engine']);

    const snap = buildWorkbenchPreset();
    snap.board.sizePx = 684;
    snap.board.pinToCenter = false;
    snap.board.evalBarMode = 'both';
    snap.board.showMacroBar = false;
    snap.board.showColorComplexStrip = true;
    snap.widgets = applyOverlayDrop(snap.widgets, 'board-controls', {
      kind: 'docked',
      hostId: makePanelHostId('tab-position-summary'),
      edge: 'bottom',
      align: 'end',
    });
    snap.widgets = applyOverlayDrop(snap.widgets, 'hud-quick', {
      kind: 'floating',
      hostId: 'stage',
      rx: 0.2,
      ry: 0.8,
    });

    const json = serializeWorkspaceSnapshot(snap);
    const parsed = parseWorkspaceSnapshot(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.snapshot.version).toBe(WORKSPACE_SCHEMA_VERSION);
      expect(parsed.snapshot.board.sizePx).toBe(684);
      expect(parsed.snapshot.board.pinToCenter).toBe(false);
      expect(parsed.snapshot.board.evalBarMode).toBe('both');
      expect(parsed.snapshot.board.showMacroBar).toBe(false);
      expect(parsed.snapshot.board.showColorComplexStrip).toBe(true);
      expect(parsed.snapshot.widgets['board-controls']).toEqual({
        kind: 'docked',
        hostId: 'panel:tab-position-summary',
        edge: 'bottom',
        align: 'end',
        order: 0,
      });
      expect(parsed.snapshot.widgets['hud-quick']).toEqual({
        kind: 'floating',
        hostId: 'stage',
        rx: 0.2,
        ry: 0.8,
      });
    }

    // Legacy v2 board settings without evalBarMode/showMacroBar/showColorComplexStrip sanitize cleanly
    const legacyV2Board = parseWorkspaceSnapshot(
      JSON.stringify({
        version: 2,
        presetId: 'workbench',
        flexLayout: snap.flexLayout,
        widgets: snap.widgets,
        board: { sizePx: 520, pinToCenter: true, showUciBar: true, showOnePlyBar: false },
      }),
    );
    expect(legacyV2Board.ok).toBe(true);
    if (legacyV2Board.ok) {
      expect(legacyV2Board.snapshot.board).toEqual({
        sizePx: 520,
        pinToCenter: true,
        evalBarMode: 'disagreement',
        showUciBar: true,
        showOnePlyBar: false,
        showMacroBar: true,
        showColorComplexStrip: false,
      });
    }

    // Legacy v1 snapshot with `topRailWidgets` upgrades cleanly
    const legacyV1 = parseWorkspaceSnapshot(
      JSON.stringify({
        version: 1,
        presetId: 'workbench',
        flexLayout: snap.flexLayout,
        topRailWidgets: ['hud-quick', 'board-controls'],
        board: snap.board,
      }),
    );
    expect(legacyV1.ok).toBe(true);
    if (legacyV1.ok) {
      expect(getTopRailWidgetIds(legacyV1.snapshot.widgets)).toEqual([
        'hud-quick',
        'board-controls',
      ]);
    }

    expect(parseWorkspaceSnapshot('{not valid json').ok).toBe(false);
    expect(parseWorkspaceSnapshot('{"foo": 123}').ok).toBe(false);
  });

  it('focuses singletons instead of duplicating them and allows multi-instance square receipts', () => {
    const snap = buildWorkbenchPreset();
    const model = Model.fromJson(snap.flexLayout);

    const first = openOrFocusPanelInModel(model, 'position-summary');
    const second = openOrFocusPanelInModel(model, 'position-summary');
    expect(first?.getId()).toBe(second?.getId());

    const r1 = openOrFocusPanelInModel(model, 'square-receipt', { config: { pinnedSquare: 'e4' } });
    const r2 = openOrFocusPanelInModel(model, 'square-receipt', { config: { pinnedSquare: 'd5' } });
    expect(r1?.getId()).not.toBe(r2?.getId());

    // Open panel count distinguishes active tabs vs edge border tabs & multi-instance counts
    const counts = countOpenPanelsFromJson(model.toJson());
    expect(counts['position-summary']).toEqual({ total: 1, inBorder: 0 });
    expect(counts['square-receipt']).toEqual({ total: 3, inBorder: 0 });
    expect(counts['visual-key']).toEqual({ total: 1, inBorder: 1 });
    expect(counts['board-mirror']).toEqual({ total: 0, inBorder: 0 });
  });
});
