import { Popover } from '@base-ui/react/popover';
import {
  ArrowDownToLine,
  Braces,
  Check,
  ChevronDown,
  Copy,
  GripVertical,
  LayoutGrid,
  Plus,
  RotateCcw,
  Upload,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useWorkbenchStore } from '../state/WorkbenchStoreProvider';
import { renderLightWidget } from '../widgets/LightWidgets';
import { countOpenPanelsFromJson, WORKSPACE_PRESETS } from './layoutModel';
import { useOverlayDrag } from './OverlayWidgetSystem';
import { describeWidgetPlacement, getTopRailWidgetIds } from './overlayWidgets';
import {
  getWidgetSpec,
  PANEL_SPECS,
  type PanelCategory,
  WIDGET_SPECS,
  type WidgetId,
} from './panelRegistry';
import { useWorkspaceActions } from './WorkspaceActionsContext';

const CATEGORY_ORDER: Array<{ id: PanelCategory; label: string }> = [
  { id: 'telemetry', label: 'Telemetry & Inspection' },
  { id: 'hud', label: 'HUD & Legend' },
  { id: 'board', label: 'Board, Position & Bars' },
  { id: 'engines', label: 'Engines' },
];

function WorkspacePresetMenu() {
  const [open, setOpen] = useState(false);
  const activePresetId = useWorkbenchStore((s) => s.workspacePresetId);
  const applyWorkspacePreset = useWorkbenchStore((s) => s.applyWorkspacePreset);
  const resetWorkspaceLayout = useWorkbenchStore((s) => s.resetWorkspaceLayout);

  const activeLabel = WORKSPACE_PRESETS.find((p) => p.id === activePresetId)?.label ?? 'Custom';

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        type="button"
        title="Switch workspace layout preset"
        className="inline-flex items-center gap-1 rounded border border-neutral-800 bg-neutral-900/90 px-2 py-0.5 text-[11px] font-medium text-neutral-200 transition-colors hover:border-neutral-700 hover:bg-neutral-800"
      >
        <LayoutGrid className="h-3 w-3 text-sky-400" />
        <span>{activeLabel}</span>
        <ChevronDown className="h-3 w-3 text-neutral-500" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={5} align="start" className="z-[2000]">
          <Popover.Popup className="w-64 space-y-1 rounded-lg border border-neutral-700/90 bg-[#17171c]/98 p-1.5 text-[11px] shadow-xl outline-none">
            <div className="px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-neutral-500">
              Workspace Presets
            </div>
            {WORKSPACE_PRESETS.map((preset) => {
              const active = preset.id === activePresetId;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    applyWorkspacePreset(preset.id);
                    setOpen(false);
                  }}
                  className={`flex w-full flex-col rounded px-2 py-1 text-left transition-colors ${
                    active
                      ? 'bg-sky-950/70 text-sky-200 ring-1 ring-sky-500/40'
                      : 'text-neutral-200 hover:bg-neutral-800/80'
                  }`}
                >
                  <span className="font-medium">{preset.label}</span>
                  <span className="text-[10px] leading-snug text-neutral-400">
                    {preset.description}
                  </span>
                </button>
              );
            })}
            <div className="border-t border-neutral-800 pt-1">
              <button
                type="button"
                onClick={() => {
                  resetWorkspaceLayout();
                  setOpen(false);
                }}
                className="flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-neutral-300 hover:bg-neutral-800/80"
              >
                <RotateCcw className="h-3 w-3 text-neutral-400" />
                <span>Reset Layout & Default Board Size</span>
              </button>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function AddPanelMenu() {
  const [open, setOpen] = useState(false);
  const flexLayoutJson = useWorkbenchStore((s) => s.flexLayoutJson);
  const overlayWidgets = useWorkbenchStore((s) => s.overlayWidgets);
  const dockWidgetToTopRail = useWorkbenchStore((s) => s.dockWidgetToTopRail);
  const dockWidgetToStage = useWorkbenchStore((s) => s.dockWidgetToStage);
  const hideOverlayWidget = useWorkbenchStore((s) => s.hideOverlayWidget);
  const { openPanel, highlightPanel, highlightWidget } = useWorkspaceActions();

  const panelCounts = useMemo(() => countOpenPanelsFromJson(flexLayoutJson), [flexLayoutJson]);
  const totalOpenPanels = useMemo(
    () => Object.values(panelCounts).reduce((sum, entry) => sum + entry.total, 0),
    [panelCounts],
  );

  const clearHighlights = () => {
    highlightPanel(null);
    highlightWidget(null);
  };

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) {
      clearHighlights();
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        type="button"
        title="Inspect open panels, focus/spawn panels, or place overlay widgets"
        className="inline-flex items-center gap-1 rounded border border-neutral-800 bg-neutral-900/90 px-2 py-0.5 text-[11px] font-medium text-neutral-200 transition-colors hover:border-neutral-700 hover:bg-neutral-800"
      >
        <Plus className="h-3 w-3 text-emerald-400" />
        <span>Panels</span>
        <span
          title={`${totalOpenPanels} panels open`}
          className="rounded-xs bg-neutral-800 px-1 font-mono text-[9px] tabular-nums text-neutral-300"
        >
          {totalOpenPanels}
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={5} align="start" className="z-[2000]">
          <Popover.Popup
            onMouseLeave={clearHighlights}
            className="max-h-[75vh] w-84 overflow-y-auto rounded-lg border border-neutral-700/90 bg-[#17171c]/98 p-2 text-[11px] shadow-xl outline-none"
          >
            <div className="space-y-2.5">
              {CATEGORY_ORDER.map((cat) => {
                const items = PANEL_SPECS.filter((p) => p.category === cat.id);
                const catOpen = items.reduce((acc, s) => acc + panelCounts[s.id].total, 0);
                return (
                  <div key={cat.id} className="space-y-0.5">
                    <div className="flex items-center justify-between px-1.5 text-[9px] font-semibold uppercase tracking-wider text-neutral-500">
                      <span>{cat.label}</span>
                      <span className="font-mono tabular-nums text-neutral-500">
                        {catOpen} open
                      </span>
                    </div>
                    {items.map((spec) => {
                      const { total, inBorder } = panelCounts[spec.id];
                      const isOpen = total > 0;
                      const onlyInBorder = isOpen && inBorder === total;
                      return (
                        <div
                          key={spec.id}
                          onMouseEnter={() => highlightPanel(spec.id)}
                          onMouseLeave={() => highlightPanel(null)}
                          className={`group/row flex items-center justify-between gap-1.5 rounded px-1.5 py-1 transition-colors ${
                            isOpen
                              ? 'bg-neutral-800/35 hover:bg-sky-950/60 hover:ring-1 hover:ring-sky-500/40'
                              : 'hover:bg-neutral-800/70'
                          }`}
                          title={
                            isOpen
                              ? `${spec.title} (${total} open${onlyInBorder ? ', tucked in edge border' : ''}) — click to focus`
                              : `${spec.title} (closed) — click to open`
                          }
                        >
                          <button
                            type="button"
                            onFocus={() => highlightPanel(spec.id)}
                            onBlur={() => highlightPanel(null)}
                            onClick={() => {
                              openPanel(spec.id);
                              handleOpenChange(false);
                            }}
                            className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                          >
                            <span
                              aria-hidden="true"
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                isOpen
                                  ? onlyInBorder
                                    ? 'bg-sky-400'
                                    : 'bg-emerald-400'
                                  : 'border border-neutral-600 bg-transparent'
                              }`}
                            />
                            <span
                              className={`truncate font-medium ${
                                isOpen
                                  ? 'text-neutral-100 group-hover/row:text-sky-100'
                                  : 'text-neutral-400 group-hover/row:text-neutral-200'
                              }`}
                            >
                              {spec.title}
                            </span>
                          </button>

                          <div className="flex shrink-0 items-center gap-1">
                            {onlyInBorder && (
                              <span className="rounded-xs bg-sky-950/80 px-1 py-0.5 font-mono text-[8px] uppercase text-sky-300">
                                edge
                              </span>
                            )}
                            <span
                              data-panel-count={spec.id}
                              className={`min-w-[18px] rounded-xs px-1 py-0.5 text-center font-mono text-[9px] tabular-nums ${
                                isOpen
                                  ? 'bg-emerald-950/80 font-semibold text-emerald-300 ring-1 ring-emerald-500/30'
                                  : 'bg-neutral-900 text-neutral-600'
                              }`}
                            >
                              {total}
                            </span>
                            {spec.multiInstance && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openPanel(spec.id, { forceNewInstance: true });
                                  handleOpenChange(false);
                                }}
                                title={`Spawn another ${spec.title} tab`}
                                className="rounded-xs border border-neutral-700/80 bg-neutral-900 px-1 py-0.5 font-mono text-[9px] text-neutral-300 hover:border-sky-500/60 hover:bg-sky-950/60 hover:text-sky-200"
                              >
                                +new
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              <div className="space-y-0.5 border-t border-neutral-800 pt-2">
                <div className="flex items-center justify-between px-1.5">
                  <span className="text-[9px] font-semibold uppercase tracking-wider text-neutral-500">
                    Overlay Widgets
                  </span>
                  <span className="text-[9px] text-neutral-500">
                    Drag grip onto any panel or board edge
                  </span>
                </div>
                {WIDGET_SPECS.map((spec) => {
                  const placement = overlayWidgets[spec.id];
                  const onTop = placement.kind === 'top-rail';
                  const isHidden = placement.kind === 'hidden';
                  return (
                    <div
                      key={spec.id}
                      onMouseEnter={() => highlightWidget(spec.id)}
                      onMouseLeave={() => highlightWidget(null)}
                      className="flex items-center justify-between gap-1.5 rounded px-1.5 py-1 hover:bg-sky-950/50"
                      title={spec.description}
                    >
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span
                          aria-hidden="true"
                          className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                            isHidden ? 'border border-neutral-600 bg-transparent' : 'bg-emerald-400'
                          }`}
                        />
                        <span
                          className={`truncate font-medium ${
                            isHidden ? 'text-neutral-400' : 'text-neutral-100'
                          }`}
                        >
                          {spec.title}
                        </span>
                        <span className="shrink-0 rounded-xs bg-neutral-900 px-1 py-0.5 font-mono text-[9px] text-neutral-400">
                          {describeWidgetPlacement(placement)}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            dockWidgetToTopRail(spec.id);
                            handleOpenChange(false);
                          }}
                          disabled={onTop}
                          className="rounded border border-neutral-700/80 bg-neutral-900 px-1.5 py-0.5 text-[9px] font-medium text-neutral-300 hover:bg-neutral-800 disabled:opacity-40"
                        >
                          Top
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            dockWidgetToStage(spec.id, 'top', 'start');
                            handleOpenChange(false);
                          }}
                          className="rounded border border-neutral-700/80 bg-neutral-900 px-1.5 py-0.5 text-[9px] font-medium text-neutral-300 hover:bg-neutral-800"
                        >
                          Stage
                        </button>
                        {!isHidden && (
                          <button
                            type="button"
                            onClick={() => hideOverlayWidget(spec.id)}
                            title={`Hide ${spec.title}`}
                            aria-label={`Hide ${spec.title}`}
                            className="rounded border border-neutral-800 bg-neutral-900 p-0.5 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function LayoutJsonPopover() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const exportWorkspaceJson = useWorkbenchStore((s) => s.exportWorkspaceJson);
  const importWorkspaceJson = useWorkbenchStore((s) => s.importWorkspaceJson);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setDraft(exportWorkspaceJson());
      setError(null);
      setStatus(null);
    }
  };

  const handleCopy = () => {
    const json = exportWorkspaceJson();
    setDraft(json);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(json).then(() => {
        setCopied(true);
        setStatus('Copied full layout JSON to clipboard.');
        window.setTimeout(() => setCopied(false), 1400);
      });
    }
  };

  const handleImport = () => {
    const res = importWorkspaceJson(draft);
    if (!res.ok) {
      setError(res.error);
      setStatus(null);
      return;
    }
    setError(null);
    setStatus('Applied workspace layout JSON.');
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        type="button"
        title="Copy or import complete workspace layout JSON (WYSIWYG presets)"
        className="inline-flex items-center gap-1 rounded border border-neutral-800 bg-neutral-900/90 px-1.5 py-0.5 text-[11px] font-medium text-neutral-300 transition-colors hover:border-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
      >
        <Braces className="h-3 w-3 text-neutral-400" />
        <span className="hidden sm:inline">JSON</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={5} align="start" className="z-[2000]">
          <Popover.Popup className="w-[420px] max-w-[92vw] space-y-2 rounded-lg border border-neutral-700/90 bg-[#17171c]/98 p-3 text-[11px] shadow-xl outline-none">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-100">Workspace Layout JSON</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1 rounded border border-sky-600/60 bg-sky-950/70 px-2 py-0.5 text-[10px] font-medium text-sky-200 hover:bg-sky-900/70"
                >
                  {copied ? (
                    <Check className="h-3 w-3 text-emerald-400" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy Layout JSON'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleImport}
                  className="inline-flex items-center gap-1 rounded border border-neutral-700 bg-neutral-800 px-2 py-0.5 text-[10px] font-medium text-neutral-100 hover:bg-neutral-700"
                >
                  <Upload className="h-3 w-3" />
                  <span>Import</span>
                </button>
              </div>
            </div>

            <textarea
              aria-label="Workspace layout JSON"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError(null);
              }}
              spellCheck={false}
              rows={11}
              className="w-full rounded border border-neutral-800 bg-[#111115] p-2 font-mono text-[10px] leading-relaxed text-neutral-200 focus-visible:outline-2 focus-visible:outline-sky-400"
            />

            {error && (
              <p role="alert" className="text-[10px] text-rose-400">
                {error}
              </p>
            )}
            {status && !error && (
              <p role="status" className="text-[10px] text-emerald-400">
                {status}
              </p>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

function TopRailWidgetItem({
  widgetId,
  showDivider,
}: {
  widgetId: WidgetId;
  showDivider: boolean;
}) {
  const itemRef = useRef<HTMLDivElement>(null);
  const { activeDrag, registerTopRailItem, startWidgetDrag } = useOverlayDrag();
  const dockWidgetToStage = useWorkbenchStore((s) => s.dockWidgetToStage);
  const hideOverlayWidget = useWorkbenchStore((s) => s.hideOverlayWidget);

  useEffect(() => {
    registerTopRailItem(widgetId, itemRef.current);
    return () => registerTopRailItem(widgetId, null);
  }, [registerTopRailItem, widgetId]);

  const spec = getWidgetSpec(widgetId);
  const isDraggingThis = activeDrag?.widgetId === widgetId;

  return (
    <div
      ref={itemRef}
      data-top-rail-widget={widgetId}
      className={`group flex items-center gap-1 transition-opacity ${
        isDraggingThis ? 'opacity-30' : 'opacity-100'
      }`}
    >
      {showDivider && <span aria-hidden="true" className="mr-0.5 h-4 w-px bg-neutral-800" />}

      {/* Micro drag grip: drag onto ANY panel inner edge, board stage, or float anywhere */}
      <button
        type="button"
        aria-label={`Drag ${spec.title} widget`}
        onPointerDown={(e) => startWidgetDrag(e, widgetId, itemRef.current)}
        title={`${spec.title} — drag onto any panel, board viewport edge, or float anywhere`}
        className="flex cursor-grab touch-none items-center rounded-xs px-0.5 py-1 text-neutral-600 transition-colors hover:bg-neutral-800 hover:text-neutral-300 active:cursor-grabbing"
      >
        <GripVertical className="h-3 w-3" />
      </button>

      {renderLightWidget(widgetId, 'rail', 'horizontal')}

      {/* Subtle hover actions: quick drop onto Board Stage or hide */}
      <div className="flex items-center opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          onClick={() => dockWidgetToStage(widgetId, 'top', 'start')}
          title={`Dock ${spec.title} onto Board Stage`}
          aria-label={`Dock ${spec.title} onto Board Stage`}
          className="rounded p-0.5 text-neutral-500 hover:bg-neutral-800 hover:text-sky-300"
        >
          <ArrowDownToLine className="h-2.5 w-2.5" />
        </button>
        <button
          type="button"
          onClick={() => hideOverlayWidget(widgetId)}
          title={`Hide ${spec.title}`}
          aria-label={`Hide ${spec.title}`}
          className="rounded p-0.5 text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200"
        >
          <X className="h-2.5 w-2.5" />
        </button>
      </div>
    </div>
  );
}

/**
 * Slim (~34px) composable Top Dock Rail.
 * Hosts workspace controls plus inline Overlay Widgets with zero tab-bar chrome.
 * Drag any widget's grip straight down onto the Board Stage or inside & on top of any panel.
 */
export function TopDockRail() {
  const headerRef = useRef<HTMLElement>(null);
  const overlayWidgets = useWorkbenchStore((s) => s.overlayWidgets);
  const { activeDrag, registerHost } = useOverlayDrag();

  useEffect(() => {
    registerHost('top-rail', headerRef.current);
    return () => registerHost('top-rail', null);
  }, [registerHost]);

  const topRailWidgetIds = getTopRailWidgetIds(overlayWidgets);
  const isTopRailDropTarget = activeDrag?.dropTarget?.kind === 'top-rail';

  return (
    <header
      ref={headerRef}
      data-overlay-host="top-rail"
      className={`z-30 flex min-h-[34px] shrink-0 flex-wrap items-center justify-between gap-2 border-b px-2 py-1 select-none transition-colors ${
        isTopRailDropTarget
          ? 'border-sky-400 bg-sky-950/45 shadow-[inset_0_-2px_0_0_rgba(56,189,248,0.8)]'
          : 'border-[#25252e] bg-[#141418]'
      }`}
    >
      {/* Left: Brand + Workspace Controls */}
      <div className="flex items-center gap-1.5">
        <span className="pr-1 text-xs font-semibold tracking-tight text-neutral-100">Minotaur</span>
        <WorkspacePresetMenu />
        <AddPanelMenu />
        <LayoutJsonPopover />
      </div>

      {/* Right: Composable Inline Overlay Widgets */}
      <div className="flex flex-wrap items-center gap-1.5">
        {isTopRailDropTarget && (
          <span className="rounded border border-sky-400/60 bg-sky-950/80 px-1.5 py-0.5 font-mono text-[9px] text-sky-200">
            Drop to dock on Top Rail
          </span>
        )}
        {topRailWidgetIds.map((widgetId, index) => (
          <TopRailWidgetItem key={widgetId} widgetId={widgetId} showDivider={index > 0} />
        ))}
      </div>
    </header>
  );
}
