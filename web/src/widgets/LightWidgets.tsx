import { Popover } from '@base-ui/react/popover';
import {
  Activity,
  BarChart2,
  Brain,
  Cpu,
  Crosshair,
  Eye,
  EyeOff,
  FlipVertical2,
  Gauge,
  Grid2x2,
  Minus,
  Plus,
  RotateCcw,
  Scale,
  Settings,
  SlidersHorizontal,
  Undo2,
  Wrench,
} from 'lucide-react';
import { BoardColorPopover } from '../components/WorkbenchPrimitives';
import { useEngineCommands } from '../engines/EngineControllers';
import { HUD_PRESETS, type HudPresetId } from '../hud-engine/presets';
import {
  DisagreementEvalBarView,
  OnePlyEvalBarView,
  UciEvalBarView,
} from '../panels/EvalBarWidgets';
import { useWorkbenchStore } from '../state/WorkbenchStoreProvider';
import {
  type BoardEvalBarMode,
  DEFAULT_SOVEREIGN_BOARD_PX,
  MAX_SOVEREIGN_BOARD_PX,
  MIN_SOVEREIGN_BOARD_PX,
  SOVEREIGN_BOARD_STEP_PX,
} from '../workspace/layoutModel';
import type { WidgetId } from '../workspace/panelRegistry';
import { useWorkspaceActions } from '../workspace/WorkspaceActionsContext';
import { ColorComplexGaugeWidget } from './ColorComplexGaugeWidget';
import { MacroRtsBarWidget } from './MacroRtsBarWidget';

export type WidgetVariant = 'rail' | 'overlay';
export type WidgetOrientation = 'horizontal' | 'vertical';

export function WidgetGlyph({
  widgetId,
  className = 'h-3 w-3',
}: {
  widgetId: WidgetId;
  className?: string;
}) {
  switch (widgetId) {
    case 'board-controls':
      return <Wrench className={className} />;
    case 'board-stage-tools':
      return <SlidersHorizontal className={className} />;
    case 'hud-quick':
      return <Eye className={className} />;
    case 'engine-status':
      return <Cpu className={className} />;
    case 'macro-rts':
      return <Activity className={className} />;
    case 'color-complex':
      return <Grid2x2 className={className} />;
    case 'eval-disagreement':
      return <Scale className={className} />;
    case 'eval-uci':
      return <BarChart2 className={className} />;
    case 'eval-1ply':
      return <Gauge className={className} />;
  }
}

function WidgetWrap({
  orientation,
  children,
}: {
  orientation: WidgetOrientation;
  children: React.ReactNode;
}) {
  if (orientation === 'vertical') {
    return <div className="flex flex-col items-center gap-1">{children}</div>;
  }
  return <div className="flex flex-wrap items-center gap-1">{children}</div>;
}

const BTN_BASE =
  'inline-flex items-center justify-center gap-1 rounded border border-neutral-800 bg-neutral-900/90 px-1.5 py-0.5 text-[11px] font-medium text-neutral-200 transition-colors hover:border-neutral-700 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40';

const BTN_ICON_VERTICAL =
  'inline-flex h-6 w-6 items-center justify-center rounded border border-neutral-800 bg-neutral-900/90 text-neutral-200 transition-colors hover:border-neutral-700 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40';

export function BoardControlsWidget({
  variant = 'rail',
  orientation = 'horizontal',
}: {
  variant?: WidgetVariant;
  orientation?: WidgetOrientation;
}) {
  const moveCount = useWorkbenchStore((s) => s.game.uciMoves.length);
  const boardColors = useWorkbenchStore((s) => s.boardColors);
  const undoMove = useWorkbenchStore((s) => s.undoMove);
  const flipOrientation = useWorkbenchStore((s) => s.flipOrientation);
  const resetGame = useWorkbenchStore((s) => s.resetGame);
  const setBoardColors = useWorkbenchStore((s) => s.setBoardColors);

  const vertical = orientation === 'vertical';
  const btnCls = vertical ? BTN_ICON_VERTICAL : BTN_BASE;

  return (
    <WidgetWrap orientation={orientation}>
      <button
        type="button"
        onClick={undoMove}
        disabled={moveCount === 0}
        title="Undo last move"
        aria-label="Undo last move"
        className={btnCls}
      >
        <Undo2 className="h-3 w-3" />
        {!vertical && <span>Undo</span>}
      </button>
      <button
        type="button"
        onClick={flipOrientation}
        title="Flip board orientation"
        aria-label="Flip board orientation"
        className={btnCls}
      >
        <FlipVertical2 className="h-3 w-3" />
        {!vertical && <span>Flip</span>}
      </button>
      <button
        type="button"
        onClick={resetGame}
        title="Reset to starting position"
        aria-label="Reset to starting position"
        className={btnCls}
      >
        <RotateCcw className="h-3 w-3" />
        {!vertical && <span>Reset</span>}
      </button>
      <BoardColorPopover
        colors={boardColors}
        onChange={setBoardColors}
        compact={variant === 'rail' || vertical}
      />
    </WidgetWrap>
  );
}

export function BoardStageToolsWidget({
  orientation = 'horizontal',
}: {
  variant?: WidgetVariant;
  orientation?: WidgetOrientation;
}) {
  const boardStage = useWorkbenchStore((s) => s.boardStage);
  const setBoardSizePx = useWorkbenchStore((s) => s.setBoardSizePx);
  const setPinToCenter = useWorkbenchStore((s) => s.setPinToCenter);
  const setEvalBarMode = useWorkbenchStore((s) => s.setEvalBarMode);
  const setShowUciBar = useWorkbenchStore((s) => s.setShowUciBar);
  const setShowOnePlyBar = useWorkbenchStore((s) => s.setShowOnePlyBar);
  const setShowMacroBar = useWorkbenchStore((s) => s.setShowMacroBar);
  const setShowColorComplexStrip = useWorkbenchStore((s) => s.setShowColorComplexStrip);

  const vertical = orientation === 'vertical';

  const cycleEvalBarMode = () => {
    const order: readonly BoardEvalBarMode[] = ['disagreement', 'split', 'both'];
    const idx = order.indexOf(boardStage.evalBarMode);
    setEvalBarMode(order[(idx + 1) % order.length]);
  };

  const evalModeLabel =
    boardStage.evalBarMode === 'disagreement'
      ? 'Δ'
      : boardStage.evalBarMode === 'split'
        ? 'Split'
        : 'Both';

  return (
    <WidgetWrap orientation={orientation}>
      {/* Sovereign board size control (never auto-grows/shrinks from panels) */}
      <div
        className={`inline-flex items-center rounded border border-neutral-800 bg-neutral-900/90 ${
          vertical ? 'flex-col' : ''
        }`}
      >
        <button
          type="button"
          onClick={() =>
            setBoardSizePx(
              boardStage.sizePx + (vertical ? SOVEREIGN_BOARD_STEP_PX : -SOVEREIGN_BOARD_STEP_PX),
            )
          }
          title={vertical ? 'Increase sovereign board size' : 'Decrease sovereign board size'}
          aria-label={vertical ? 'Increase board size' : 'Decrease board size'}
          className="px-1 py-0.5 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
        >
          {vertical ? <Plus className="h-2.5 w-2.5" /> : <Minus className="h-2.5 w-2.5" />}
        </button>

        <Popover.Root>
          <Popover.Trigger
            type="button"
            title="Sovereign board size (click for slider, never auto-resized by panels)"
            className="px-1 py-0.5 font-mono text-[10px] tabular-nums text-neutral-200 hover:bg-neutral-800"
          >
            {vertical ? boardStage.sizePx : `${boardStage.sizePx}px`}
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Positioner sideOffset={6} className="z-[2000]">
              <Popover.Popup className="w-56 space-y-2 rounded-lg border border-neutral-700 bg-neutral-900/95 p-2.5 text-[11px] shadow-xl outline-none">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-neutral-200">Board Size</span>
                  <button
                    type="button"
                    onClick={() => setBoardSizePx(DEFAULT_SOVEREIGN_BOARD_PX)}
                    className="rounded px-1.5 py-0.5 font-mono text-[10px] text-neutral-400 hover:bg-neutral-800 hover:text-neutral-200"
                  >
                    {DEFAULT_SOVEREIGN_BOARD_PX}px default
                  </button>
                </div>
                <input
                  type="range"
                  aria-label="Sovereign board size in pixels"
                  min={MIN_SOVEREIGN_BOARD_PX}
                  max={MAX_SOVEREIGN_BOARD_PX}
                  step={8}
                  value={boardStage.sizePx}
                  onChange={(e) => setBoardSizePx(Number.parseInt(e.target.value, 10))}
                  className="w-full cursor-pointer accent-sky-400"
                />
                <div className="flex justify-between font-mono text-[9px] text-neutral-500">
                  <span>{MIN_SOVEREIGN_BOARD_PX}px</span>
                  <span className="text-neutral-200">{boardStage.sizePx}px</span>
                  <span>{MAX_SOVEREIGN_BOARD_PX}px</span>
                </div>
              </Popover.Popup>
            </Popover.Positioner>
          </Popover.Portal>
        </Popover.Root>

        <button
          type="button"
          onClick={() =>
            setBoardSizePx(
              boardStage.sizePx + (vertical ? -SOVEREIGN_BOARD_STEP_PX : SOVEREIGN_BOARD_STEP_PX),
            )
          }
          title={vertical ? 'Decrease sovereign board size' : 'Increase sovereign board size'}
          aria-label={vertical ? 'Decrease board size' : 'Increase board size'}
          className="px-1 py-0.5 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
        >
          {vertical ? <Minus className="h-2.5 w-2.5" /> : <Plus className="h-2.5 w-2.5" />}
        </button>
      </div>

      {/* Pin-to-center vs follow open spacer toggle */}
      <button
        type="button"
        onClick={() => setPinToCenter(!boardStage.pinToCenter)}
        aria-pressed={boardStage.pinToCenter}
        title={
          boardStage.pinToCenter
            ? 'Board pinned to viewport center (click to glide with open spacer)'
            : 'Board follows open spacer center (click to pin to viewport center)'
        }
        className={`inline-flex items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
          vertical ? 'w-full' : ''
        } ${
          boardStage.pinToCenter
            ? 'border-sky-500/50 bg-sky-950/70 text-sky-200'
            : 'border-neutral-800 bg-neutral-900/90 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
        }`}
      >
        <Crosshair className="h-3 w-3" />
        {!vertical && <span>Pin</span>}
      </button>

      {/* Built-in 4-rail board-frame toggles: Eval Bar Mode + Top/Bottom Rails */}
      <button
        type="button"
        onClick={cycleEvalBarMode}
        title={`Eval bar mode: ${boardStage.evalBarMode} (click to cycle Δ Disagreement → Split → Both)`}
        aria-label={`Cycle eval bar mode (current: ${boardStage.evalBarMode})`}
        className={`rounded border border-emerald-500/45 bg-emerald-950/60 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-200 transition-colors hover:border-emerald-400/70 hover:bg-emerald-900/60 ${
          vertical ? 'w-full text-center' : ''
        }`}
      >
        {vertical ? evalModeLabel : `Bar:${evalModeLabel}`}
      </button>

      {boardStage.evalBarMode !== 'disagreement' && (
        <>
          <button
            type="button"
            onClick={() => setShowUciBar(!boardStage.showUciBar)}
            aria-pressed={boardStage.showUciBar}
            title="Toggle built-in UCI eval bar strip on board"
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
              vertical ? 'w-full text-center' : ''
            } ${
              boardStage.showUciBar
                ? 'border-neutral-600 bg-neutral-800 text-neutral-100'
                : 'border-neutral-800 bg-neutral-900/80 text-neutral-500 hover:text-neutral-300'
            }`}
          >
            UCI
          </button>
          <button
            type="button"
            onClick={() => setShowOnePlyBar(!boardStage.showOnePlyBar)}
            aria-pressed={boardStage.showOnePlyBar}
            title="Toggle built-in 1-Ply eval bar strip on board"
            className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
              vertical ? 'w-full text-center' : ''
            } ${
              boardStage.showOnePlyBar
                ? 'border-sky-500/50 bg-sky-950/70 text-sky-200'
                : 'border-neutral-800 bg-neutral-900/80 text-neutral-500 hover:text-neutral-300'
            }`}
          >
            1P
          </button>
        </>
      )}

      <button
        type="button"
        onClick={() => setShowMacroBar(!boardStage.showMacroBar)}
        aria-pressed={boardStage.showMacroBar}
        title="Toggle top board-frame Macro RTS strip"
        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
          vertical ? 'w-full text-center' : ''
        } ${
          boardStage.showMacroBar
            ? 'border-sky-500/50 bg-sky-950/70 text-sky-200'
            : 'border-neutral-800 bg-neutral-900/80 text-neutral-500 hover:text-neutral-300'
        }`}
      >
        {vertical ? 'RTS' : 'Macro'}
      </button>

      <button
        type="button"
        onClick={() => setShowColorComplexStrip(!boardStage.showColorComplexStrip)}
        aria-pressed={boardStage.showColorComplexStrip}
        title="Toggle bottom board-frame Color Complex strip"
        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium transition-colors ${
          vertical ? 'w-full text-center' : ''
        } ${
          boardStage.showColorComplexStrip
            ? 'border-amber-500/50 bg-amber-950/70 text-amber-200'
            : 'border-neutral-800 bg-neutral-900/80 text-neutral-500 hover:text-neutral-300'
        }`}
      >
        CC
      </button>
    </WidgetWrap>
  );
}

export function HudQuickWidget({
  orientation = 'horizontal',
}: {
  variant?: WidgetVariant;
  orientation?: WidgetOrientation;
}) {
  const hudConfig = useWorkbenchStore((s) => s.hudConfig);
  const setHudMasterEnabled = useWorkbenchStore((s) => s.setHudMasterEnabled);
  const applyHudPreset = useWorkbenchStore((s) => s.applyHudPreset);
  const toggleActiveRecallMode = useWorkbenchStore((s) => s.toggleActiveRecallMode);

  const vertical = orientation === 'vertical';
  const isRecallActive = hudConfig.activePresetId === 'active-recall';

  const cyclePreset = () => {
    const idx = HUD_PRESETS.findIndex((p) => p.id === hudConfig.activePresetId);
    const next = HUD_PRESETS[(idx + 1) % HUD_PRESETS.length];
    applyHudPreset(next.id);
  };

  const activePresetLabel =
    HUD_PRESETS.find((p) => p.id === hudConfig.activePresetId)?.label ?? 'Custom';

  return (
    <WidgetWrap orientation={orientation}>
      <button
        type="button"
        onClick={() => setHudMasterEnabled(!hudConfig.enabled)}
        aria-pressed={hudConfig.enabled}
        title="Toggle 1-ply telemetry HUD overlay"
        className={`inline-flex items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-medium transition-colors ${
          vertical ? 'w-full' : ''
        } ${
          hudConfig.enabled
            ? 'border-sky-500/50 bg-sky-950/70 text-sky-200'
            : 'border-neutral-800 bg-neutral-900/90 text-neutral-400 hover:text-neutral-200'
        }`}
      >
        {hudConfig.enabled ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
        {!vertical && <span>HUD</span>}
      </button>

      <button
        type="button"
        onClick={toggleActiveRecallMode}
        aria-pressed={isRecallActive}
        title="Active-Recall Mode — clean resting board so you read the position first (hold Tab/C/P/L/E to peek)"
        className={`inline-flex items-center justify-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
          vertical ? 'w-full' : ''
        } ${
          isRecallActive
            ? 'border-amber-500/60 bg-amber-950/75 text-amber-200'
            : 'border-neutral-800 bg-neutral-900/90 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200'
        }`}
      >
        <Brain className="h-3 w-3" />
        {!vertical && <span>Recall</span>}
      </button>

      {vertical ? (
        <button
          type="button"
          onClick={cyclePreset}
          title={`HUD Preset: ${activePresetLabel} (click to cycle)`}
          className="w-full rounded border border-neutral-800 bg-neutral-900/90 px-1 py-0.5 text-center font-mono text-[9px] uppercase text-neutral-300 hover:border-neutral-700 hover:text-neutral-100"
        >
          {activePresetLabel.slice(0, 3)}
        </button>
      ) : (
        <select
          aria-label="HUD Preset"
          value={hudConfig.activePresetId}
          onChange={(e) => {
            const val = e.target.value;
            if (val !== 'custom') {
              applyHudPreset(val as HudPresetId);
            }
          }}
          className="rounded border border-neutral-800 bg-neutral-900/90 px-1.5 py-0.5 text-[10px] text-neutral-200 focus-visible:outline-2 focus-visible:outline-sky-400"
        >
          {hudConfig.activePresetId === 'custom' && <option value="custom">Custom</option>}
          {HUD_PRESETS.map((preset) => (
            <option key={preset.id} value={preset.id}>
              {preset.label}
            </option>
          ))}
        </select>
      )}
    </WidgetWrap>
  );
}

export function EngineStatusWidget({
  orientation = 'horizontal',
}: {
  variant?: WidgetVariant;
  orientation?: WidgetOrientation;
}) {
  const telemetryReady = useWorkbenchStore((s) => s.telemetry !== null);
  const uciStatus = useWorkbenchStore((s) => s.uciChannel.status);
  const maiaStatus = useWorkbenchStore((s) => s.maiaChannel.status);
  const { loadUci, loadMaia } = useEngineCommands();
  const { openPanel } = useWorkspaceActions();

  const vertical = orientation === 'vertical';

  const pillClass = (status: string) =>
    status === 'ready'
      ? 'border-emerald-500/40 bg-emerald-950/50 text-emerald-300'
      : status === 'loading'
        ? 'border-sky-500/40 bg-sky-950/50 text-sky-300'
        : status === 'error'
          ? 'border-rose-500/40 bg-rose-950/50 text-rose-300'
          : 'border-neutral-800 bg-neutral-900/80 text-neutral-400 hover:border-neutral-700 hover:text-neutral-200';

  return (
    <WidgetWrap orientation={orientation}>
      <span
        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
          vertical ? 'w-full text-center' : ''
        } ${pillClass(telemetryReady ? 'ready' : 'loading')}`}
        title="In-browser 1-ply telemetry WASM"
      >
        {vertical ? '1P' : 'WASM'}
      </span>
      <button
        type="button"
        onClick={() => (uciStatus === 'ready' ? openPanel('uci-engine') : void loadUci())}
        title={uciStatus === 'ready' ? 'Focus UCI Engine panel' : 'Click to load UCI engine'}
        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
          vertical ? 'w-full text-center' : ''
        } ${pillClass(uciStatus)}`}
      >
        {vertical
          ? 'UCI'
          : `UCI:${uciStatus === 'ready' ? 'On' : uciStatus === 'loading' ? '…' : 'Off'}`}
      </button>
      <button
        type="button"
        onClick={() => (maiaStatus === 'ready' ? openPanel('maia') : void loadMaia())}
        title={maiaStatus === 'ready' ? 'Focus Maia-2 panel' : 'Click to load Maia-2 ONNX'}
        className={`rounded border px-1.5 py-0.5 font-mono text-[10px] transition-colors ${
          vertical ? 'w-full text-center' : ''
        } ${pillClass(maiaStatus)}`}
      >
        {vertical
          ? 'M2'
          : `Maia:${maiaStatus === 'ready' ? 'On' : maiaStatus === 'loading' ? '…' : 'Off'}`}
      </button>
      <button
        type="button"
        onClick={() => openPanel('engine-settings')}
        title="Open Engine Config panel"
        aria-label="Open Engine Config"
        className={`inline-flex items-center justify-center rounded border border-neutral-800 bg-neutral-900/80 p-1 text-neutral-400 hover:border-neutral-700 hover:text-neutral-100 ${
          vertical ? 'w-full' : ''
        }`}
      >
        <Settings className="h-3 w-3" />
      </button>
    </WidgetWrap>
  );
}

export function renderLightWidget(
  widgetId: WidgetId,
  variant: WidgetVariant,
  orientation: WidgetOrientation = 'horizontal',
) {
  switch (widgetId) {
    case 'board-controls':
      return <BoardControlsWidget variant={variant} orientation={orientation} />;
    case 'board-stage-tools':
      return <BoardStageToolsWidget variant={variant} orientation={orientation} />;
    case 'hud-quick':
      return <HudQuickWidget variant={variant} orientation={orientation} />;
    case 'engine-status':
      return <EngineStatusWidget variant={variant} orientation={orientation} />;
    case 'macro-rts':
      return <MacroRtsBarWidget variant={variant} orientation={orientation} />;
    case 'color-complex':
      return <ColorComplexGaugeWidget variant={variant} orientation={orientation} />;
    case 'eval-disagreement':
      return (
        <DisagreementEvalBarView
          axis={orientation}
          widthClassName={orientation === 'vertical' ? 'h-56 w-10' : 'h-5 w-36'}
        />
      );
    case 'eval-uci':
      return (
        <UciEvalBarView
          axis={orientation}
          widthClassName={orientation === 'vertical' ? 'h-56 w-8' : 'h-5 w-28'}
        />
      );
    case 'eval-1ply':
      return (
        <OnePlyEvalBarView
          axis={orientation}
          widthClassName={orientation === 'vertical' ? 'h-56 w-9' : 'h-5 w-28'}
        />
      );
  }
}
