import { Popover } from '@base-ui/react/popover';
import {
  HudChip,
  LegendRow,
  type ParamSchema,
  type ParamValue,
  PassSwatch,
  PIECE_SET_LIST,
  type PieceSetId,
  type TechniqueSpec,
} from '@minotaur-chess/hud';
import { Braces, Check, Copy, Eye, Sliders, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { InspectorFoldout, PanelShell } from '../components/WorkbenchPrimitives';
import { PEEK_HOTKEYS } from '../hud-engine/peekHotkeys';
import { HUD_PRESETS } from '../hud-engine/presets';
import {
  getTechniqueGroupState,
  MINOTAUR_TECHNIQUES,
  TECHNIQUE_GROUPS,
} from '../hud-engine/techniques';
import { getActiveSoloTarget } from '../minotaur/interactionFsm';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';

function ShaderJsonPopover() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const exportHudConfigJson = useWorkbenchStore((s) => s.exportHudConfigJson);
  const importHudConfigJson = useWorkbenchStore((s) => s.importHudConfigJson);

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (next) {
      setDraft(exportHudConfigJson());
      setError(null);
      setStatus(null);
    }
  };

  const handleCopy = () => {
    const text = exportHudConfigJson();
    setDraft(text);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text).then(() => {
        setCopied(true);
        setStatus('Copied shader preset JSON.');
        window.setTimeout(() => setCopied(false), 1400);
      });
    }
  };

  const handleImport = () => {
    const res = importHudConfigJson(draft);
    if (!res.ok) {
      setError(res.error);
      setStatus(null);
      return;
    }
    setError(null);
    setStatus('Applied shader preset JSON.');
  };

  return (
    <Popover.Root open={open} onOpenChange={handleOpenChange}>
      <Popover.Trigger
        type="button"
        title="Copy or import Shader Pipeline JSON preset"
        className="inline-flex items-center gap-1 rounded border border-neutral-800 bg-neutral-900/90 px-1.5 py-0.5 text-[10px] font-medium text-neutral-300 transition-colors hover:border-neutral-700 hover:bg-neutral-800 hover:text-neutral-100"
      >
        <Braces className="h-2.5 w-2.5 text-neutral-400" />
        <span>JSON</span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner sideOffset={5} align="end" className="z-[2000]">
          <Popover.Popup className="w-[380px] max-w-[92vw] space-y-2 rounded-lg border border-neutral-700/90 bg-[#17171c]/98 p-3 text-[11px] shadow-xl outline-none">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-neutral-100">Shader Pipeline JSON</span>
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
                  <span>{copied ? 'Copied' : 'Copy'}</span>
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
              aria-label="Shader pipeline JSON"
              value={draft}
              onChange={(e) => {
                setDraft(e.target.value);
                if (error) setError(null);
              }}
              spellCheck={false}
              rows={10}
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

function ParamControl({
  techId,
  schema,
  value,
  onChange,
}: {
  techId: string;
  schema: ParamSchema;
  value: ParamValue;
  onChange: (next: ParamValue) => void;
}) {
  const id = `param-${techId}-${schema.name}`;

  if (schema.kind === 'bool') {
    const checked = Boolean(value);
    return (
      <label
        htmlFor={id}
        className="flex cursor-pointer items-center justify-between gap-2 text-[10px] text-neutral-300"
      >
        <span>{schema.label}</span>
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="h-3 w-3 cursor-pointer accent-sky-400"
        />
      </label>
    );
  }

  if (schema.kind === 'range') {
    const num = typeof value === 'number' ? value : schema.default;
    return (
      <div className="space-y-0.5 text-[10px]">
        <div className="flex items-center justify-between text-neutral-400">
          <label htmlFor={id}>{schema.label}</label>
          <span className="font-mono tabular-nums text-neutral-200">{num.toFixed(2)}</span>
        </div>
        <input
          id={id}
          type="range"
          min={schema.min}
          max={schema.max}
          step={schema.step}
          value={num}
          onChange={(e) => onChange(Number.parseFloat(e.target.value))}
          className="h-1.5 w-full cursor-pointer accent-sky-400"
        />
      </div>
    );
  }

  if (schema.kind === 'enum') {
    const cur = typeof value === 'string' ? value : schema.default;
    return (
      <div className="flex items-center justify-between gap-2 text-[10px]">
        <label htmlFor={id} className="text-neutral-400">
          {schema.label}
        </label>
        <select
          id={id}
          value={cur}
          onChange={(e) => onChange(e.target.value)}
          className="rounded border border-neutral-700 bg-[#121216] px-1.5 py-0.5 text-[10px] text-neutral-200"
        >
          {schema.options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    );
  }

  const colorVal = typeof value === 'string' ? value : schema.default;
  return (
    <div className="flex items-center justify-between gap-2 text-[10px]">
      <label htmlFor={id} className="text-neutral-400">
        {schema.label}
      </label>
      <input
        id={id}
        type="color"
        value={colorVal}
        onChange={(e) => onChange(e.target.value)}
        className="h-4 w-7 cursor-pointer rounded border border-neutral-700 bg-transparent"
      />
    </div>
  );
}

function TechniqueLabRow({
  tech,
  masterEnabled,
  enabled,
  params,
  soloActive,
  boardLight,
  boardDark,
  onToggle,
  onParamChange,
  onSoloStart,
  onSoloEnd,
}: {
  tech: TechniqueSpec;
  masterEnabled: boolean;
  enabled: boolean;
  params: Readonly<Record<string, ParamValue>>;
  soloActive: boolean;
  boardLight: string;
  boardDark: string;
  onToggle: () => void;
  onParamChange: (name: string, val: ParamValue) => void;
  onSoloStart: () => void;
  onSoloEnd: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const hasParams = tech.params.length > 0;

  return (
    <div
      className={`rounded px-1 py-0.5 transition-colors ${
        soloActive ? 'bg-sky-950/50 ring-1 ring-sky-500/40' : 'hover:bg-neutral-800/40'
      }`}
      onMouseEnter={onSoloStart}
      onMouseLeave={onSoloEnd}
    >
      <div className="flex items-center justify-between gap-1.5 text-[11px]">
        <label
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5"
          title={tech.description}
        >
          <input
            type="checkbox"
            checked={enabled}
            disabled={!masterEnabled}
            onChange={onToggle}
            className="h-3 w-3 shrink-0 cursor-pointer accent-sky-400 disabled:opacity-40"
          />
          <PassSwatch
            technique={tech}
            paramOverrides={params}
            lightSquare={boardLight}
            darkSquare={boardDark}
            className="h-4 w-4"
          />
          <span
            className={`truncate ${
              masterEnabled && enabled ? 'text-neutral-200' : 'text-neutral-500'
            }`}
          >
            {tech.label}
          </span>
        </label>

        <div className="flex shrink-0 items-center gap-1">
          {tech.detail && (
            <span className="font-mono text-[9px] text-neutral-500">{tech.detail}</span>
          )}
          {hasParams && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setExpanded((v) => !v);
              }}
              aria-expanded={expanded}
              title={`Tune ${tech.label} shader parameters`}
              className={`rounded p-0.5 transition-colors ${
                expanded
                  ? 'bg-sky-950/80 text-sky-300'
                  : 'text-neutral-500 hover:bg-neutral-800 hover:text-neutral-200'
              }`}
            >
              <Sliders className="h-2.5 w-2.5" />
            </button>
          )}
        </div>
      </div>

      {expanded && hasParams && (
        <div className="mt-1 space-y-1.5 rounded border border-neutral-800/90 bg-[#111115] p-1.5">
          {tech.params.map((schema) => (
            <ParamControl
              key={schema.name}
              techId={tech.id}
              schema={schema}
              value={params[schema.name] ?? schema.default}
              onChange={(val) => onParamChange(schema.name, val)}
            />
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Live Shader Lab & Preset Studio driven 100% by `MINOTAUR_TECHNIQUES` Pipeline IR.
 * Auto-generates live `<PassSwatch>` previews and typed parameter controls for every technique,
 * supports Copy/Import Shader JSON, Piece-Set switching, `reducedMotion`, and hover-to-solo.
 */
export function HudControlsPanel() {
  const storeApi = useWorkbenchStoreApi();
  const hudConfig = useWorkbenchStore((s) => s.hudConfig);
  const boardColors = useWorkbenchStore((s) => s.boardColors);
  const pieceSet = useWorkbenchStore((s) => s.pieceSet);
  const reducedMotion = useWorkbenchStore((s) => s.reducedMotion);
  const soloTarget = useWorkbenchStore((s) => getActiveSoloTarget(s.interaction));
  const setHudMasterEnabled = useWorkbenchStore((s) => s.setHudMasterEnabled);
  const applyHudPreset = useWorkbenchStore((s) => s.applyHudPreset);
  const toggleActiveRecallMode = useWorkbenchStore((s) => s.toggleActiveRecallMode);
  const toggleTechniqueById = useWorkbenchStore((s) => s.toggleTechniqueById);
  const setTechniqueGroupEnabledById = useWorkbenchStore((s) => s.setTechniqueGroupEnabledById);
  const setTechniqueParam = useWorkbenchStore((s) => s.setTechniqueParam);
  const setPieceSet = useWorkbenchStore((s) => s.setPieceSet);
  const setReducedMotion = useWorkbenchStore((s) => s.setReducedMotion);

  useEffect(() => {
    return () => {
      storeApi.getState().dispatchInteraction({ type: 'SOLO_END' });
    };
  }, [storeApi]);

  const startSolo = (targetId: string) => {
    storeApi.getState().dispatchInteraction({ type: 'SOLO_START', targetId });
  };
  const endSolo = () => {
    storeApi.getState().dispatchInteraction({ type: 'SOLO_END' });
  };

  return (
    <PanelShell
      ariaLabel="Shader Lab and HUD Presets"
      onMouseLeave={endSolo}
      header={
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <HudChip
              label={hudConfig.enabled ? 'HUD On' : 'HUD Off'}
              active={hudConfig.enabled}
              tone="sky"
              onClick={() => setHudMasterEnabled(!hudConfig.enabled)}
            />
            <HudChip
              label="Active Recall"
              active={hudConfig.activePresetId === 'active-recall'}
              tone="amber"
              title="Toggle Active-Recall Mode (hides resting overlays; hold Tab/C/P/L/E to peek)"
              onClick={toggleActiveRecallMode}
            />
          </div>
          <div className="flex items-center gap-1.5">
            {soloTarget && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-300">
                <Eye className="h-3 w-3" />
                Solo
              </span>
            )}
            <ShaderJsonPopover />
          </div>
        </div>
      }
    >
      <div className="space-y-2.5">
        {/* Built-in Shader Presets */}
        <div className="space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
            Shader Presets
          </div>
          <div className="grid grid-cols-2 gap-1">
            {HUD_PRESETS.map((preset) => {
              const active = hudConfig.activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  title={preset.description}
                  onClick={() => applyHudPreset(preset.id)}
                  className={`rounded border px-2 py-1 text-left text-[11px] font-medium transition-colors ${
                    active
                      ? 'border-sky-500/60 bg-sky-950/70 text-sky-200'
                      : 'border-neutral-800 bg-[#141418] text-neutral-300 hover:border-neutral-700 hover:bg-neutral-800/70'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Board Renderer Preferences: Piece Set & Reduced Motion */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-neutral-800/80 bg-[#141418]/70 px-2 py-1.5 text-[10px]">
          <div className="flex items-center gap-1.5">
            <span className="font-semibold uppercase tracking-wider text-neutral-500">Pieces</span>
            <select
              aria-label="Piece set"
              value={pieceSet}
              onChange={(e) => setPieceSet(e.target.value as PieceSetId)}
              className="rounded border border-neutral-700 bg-[#111115] px-1.5 py-0.5 text-[10px] text-neutral-200"
            >
              {PIECE_SET_LIST.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} ({p.license})
                </option>
              ))}
            </select>
          </div>
          <label className="flex cursor-pointer items-center gap-1.5 text-neutral-300">
            <input
              type="checkbox"
              checked={reducedMotion}
              onChange={(e) => setReducedMotion(e.target.checked)}
              className="h-3 w-3 cursor-pointer accent-sky-400"
            />
            <span>Reduced motion</span>
          </label>
        </div>

        {/* Fine-grained Shader Technique Groups + Live Param Inspector */}
        <div className="space-y-1.5">
          {TECHNIQUE_GROUPS.map((group) => {
            const items = MINOTAUR_TECHNIQUES.filter((t) => t.group === group.id);
            const groupState = getTechniqueGroupState(hudConfig, group.id);
            const groupAllOn = groupState === 'all';
            return (
              <InspectorFoldout
                key={group.id}
                title={group.label}
                defaultOpen={
                  group.id === 'territory' || group.id === 'tactics' || group.id === 'colorComplex'
                }
                headerAction={
                  <button
                    type="button"
                    disabled={!hudConfig.enabled}
                    onClick={() => setTechniqueGroupEnabledById(group.id, !groupAllOn)}
                    className={`rounded-xs px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase transition-colors disabled:cursor-not-allowed ${
                      !hudConfig.enabled
                        ? 'bg-neutral-900 text-neutral-600'
                        : groupState === 'all'
                          ? 'bg-sky-950/90 text-sky-300 ring-1 ring-sky-500/40'
                          : groupState === 'some'
                            ? 'bg-amber-950/80 text-amber-300 ring-1 ring-amber-500/40'
                            : 'bg-neutral-900 text-neutral-500 hover:text-neutral-300'
                    }`}
                  >
                    {groupState === 'all' ? 'ALL' : groupState === 'some' ? 'MIX' : 'OFF'}
                  </button>
                }
              >
                <div className="space-y-1">
                  {items.map((tech) => {
                    const runtime = hudConfig.techniques[tech.id];
                    const enabled = runtime?.enabled ?? tech.defaultEnabled;
                    const params = runtime?.params ?? {};
                    return (
                      <TechniqueLabRow
                        key={tech.id}
                        tech={tech}
                        masterEnabled={hudConfig.enabled}
                        enabled={enabled}
                        params={params}
                        soloActive={soloTarget === tech.id}
                        boardLight={boardColors.lightSquare}
                        boardDark={boardColors.darkSquare}
                        onToggle={() => toggleTechniqueById(tech.id)}
                        onParamChange={(name, val) => setTechniqueParam(tech.id, name, val)}
                        onSoloStart={() => startSolo(tech.id)}
                        onSoloEnd={endSolo}
                      />
                    );
                  })}
                </div>
              </InspectorFoldout>
            );
          })}
        </div>

        {/* Hold-to-Peek Hotkeys Quick Reference */}
        <div className="rounded border border-neutral-800/70 bg-[#131317] px-2 py-1.5 text-[10px] text-neutral-400">
          <div className="mb-1 text-[9px] font-semibold uppercase tracking-wider text-neutral-500">
            Hold-to-Peek Hotkeys
          </div>
          <div className="flex flex-wrap gap-x-2.5 gap-y-1">
            {PEEK_HOTKEYS.map((hk) => (
              <span key={hk.code} title={hk.description} className="inline-flex items-center gap-1">
                <kbd className="rounded border border-neutral-700 bg-neutral-900 px-1 py-px font-mono text-[9px] text-neutral-200">
                  {hk.key.toUpperCase()}
                </kbd>
                <span>{hk.label}</span>
              </span>
            ))}
          </div>
        </div>
      </div>
    </PanelShell>
  );
}

/**
 * Interactive Visual Key (Legend) panel driven 100% by live `<PassSwatch>` renders of
 * `MINOTAUR_TECHNIQUES`. Hover any item to solo that exact technique on the board.
 */
export function VisualKeyPanel() {
  const storeApi = useWorkbenchStoreApi();
  const orientation = useWorkbenchStore((s) => s.orientation);
  const boardColors = useWorkbenchStore((s) => s.boardColors);
  const hudConfig = useWorkbenchStore((s) => s.hudConfig);
  const soloTarget = useWorkbenchStore((s) => getActiveSoloTarget(s.interaction));

  useEffect(() => {
    return () => {
      storeApi.getState().dispatchInteraction({ type: 'SOLO_END' });
    };
  }, [storeApi]);

  const friendlySide = orientation === 'white' ? 'White' : 'Black';
  const enemySide = orientation === 'white' ? 'Black' : 'White';

  const legendGroups = TECHNIQUE_GROUPS.filter((g) =>
    MINOTAUR_TECHNIQUES.some((t) => t.group === g.id && t.showInLegend !== false),
  );

  return (
    <PanelShell
      ariaLabel="Visual Key Legend"
      onMouseLeave={() => storeApi.getState().dispatchInteraction({ type: 'SOLO_END' })}
      header={
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <div className="text-neutral-400">
            Friendly: <span className="text-emerald-400">{friendlySide}</span>
            <span aria-hidden="true"> · </span>
            Enemy: <span className="text-rose-400">{enemySide}</span>
          </div>
          <span className={soloTarget ? 'font-semibold text-sky-300' : 'text-neutral-500'}>
            {soloTarget ? 'Solo active' : 'Hover to solo'}
          </span>
        </div>
      }
    >
      <div className="space-y-2.5">
        {legendGroups.map((group) => {
          const items = MINOTAUR_TECHNIQUES.filter(
            (t) => t.group === group.id && t.showInLegend !== false,
          );
          return (
            <div key={group.id} className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                {group.label}
              </div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {items.map((tech) => (
                  <LegendRow
                    key={tech.id}
                    active={soloTarget === tech.id}
                    onHoverStart={() =>
                      storeApi.getState().dispatchInteraction({
                        type: 'SOLO_START',
                        targetId: tech.id,
                      })
                    }
                    onHoverEnd={() => storeApi.getState().dispatchInteraction({ type: 'SOLO_END' })}
                    label={tech.label}
                    detail={tech.detail}
                    ariaLabel={`Solo preview: ${tech.label}`}
                    swatch={
                      <PassSwatch
                        technique={tech}
                        paramOverrides={hudConfig.techniques[tech.id]?.params}
                        lightSquare={boardColors.lightSquare}
                        darkSquare={boardColors.darkSquare}
                        className="h-6 w-6"
                      />
                    }
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </PanelShell>
  );
}
