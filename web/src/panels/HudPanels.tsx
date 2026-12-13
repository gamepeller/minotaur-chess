import { HudKeyRow, HudToggleChip } from '@minotaur-chess/hud';
import { Eye } from 'lucide-react';
import { useEffect } from 'react';
import { HudCueSwatch, InspectorFoldout, PanelShell } from '../components/WorkbenchPrimitives';
import { type HudSoloFilter, isSameSoloFilter } from '../minotaur/hudAdapter';
import { getActiveSoloFilter } from '../minotaur/interactionFsm';
import {
  getHudGroupState,
  HUD_CUES,
  HUD_LAYER_GROUPS,
  HUD_PRESETS,
} from '../minotaur/layerRegistry';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';

/**
 * Granular HUD Layer & Preset Studio driven 100% by `layerRegistry.ts`.
 */
export function HudControlsPanel() {
  const storeApi = useWorkbenchStoreApi();
  const hudConfig = useWorkbenchStore((s) => s.hudConfig);
  const soloFilter = useWorkbenchStore((s) => getActiveSoloFilter(s.interaction));
  const setHudMasterEnabled = useWorkbenchStore((s) => s.setHudMasterEnabled);
  const applyHudPreset = useWorkbenchStore((s) => s.applyHudPreset);
  const toggleHudCueById = useWorkbenchStore((s) => s.toggleHudCueById);
  const setHudGroupEnabledById = useWorkbenchStore((s) => s.setHudGroupEnabledById);

  useEffect(() => {
    return () => {
      storeApi.getState().dispatchInteraction({ type: 'SOLO_END' });
    };
  }, [storeApi]);

  const startSolo = (filter: HudSoloFilter | null) => {
    if (!filter) return;
    storeApi.getState().dispatchInteraction({ type: 'SOLO_START', filter });
  };
  const endSolo = () => {
    storeApi.getState().dispatchInteraction({ type: 'SOLO_END' });
  };

  return (
    <PanelShell
      ariaLabel="HUD Layers and Presets"
      onMouseLeave={endSolo}
      header={
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <HudToggleChip
              label={hudConfig.enabled ? 'HUD On' : 'HUD Off'}
              active={hudConfig.enabled}
              onClick={() => setHudMasterEnabled(!hudConfig.enabled)}
            />
            <span className="font-mono text-[10px] uppercase text-neutral-500">
              {hudConfig.activePresetId}
            </span>
          </div>
          {soloFilter && (
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-sky-300">
              <Eye className="h-3 w-3" />
              Solo
            </span>
          )}
        </div>
      }
    >
      <div className="space-y-2">
        {/* Built-in HUD Presets */}
        <div className="space-y-1">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
            Presets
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

        {/* Fine-grained per-group & per-cue toggles */}
        <div className="space-y-1.5">
          {HUD_LAYER_GROUPS.map((group) => {
            const groupCues = HUD_CUES.filter((c) => c.group === group.id);
            const groupState = getHudGroupState(hudConfig, group.id);
            const groupAllOn = groupState === 'all';
            return (
              <InspectorFoldout
                key={group.id}
                title={group.label}
                headerAction={
                  <button
                    type="button"
                    onClick={() => setHudGroupEnabledById(group.id, !groupAllOn)}
                    className={`rounded-xs px-1.5 py-0.5 font-mono text-[9px] font-semibold uppercase transition-colors ${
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
                  {groupCues.map((cue) => {
                    const checked = hudConfig.cues[cue.id];
                    const soloActive =
                      cue.soloFilter !== null && isSameSoloFilter(soloFilter, cue.soloFilter);
                    return (
                      <div
                        key={cue.id}
                        className={`flex items-center justify-between gap-2 rounded px-1 py-0.5 text-[11px] transition-colors ${
                          soloActive
                            ? 'bg-sky-950/50 ring-1 ring-sky-500/40'
                            : 'hover:bg-neutral-800/40'
                        }`}
                        onMouseEnter={() => startSolo(cue.soloFilter)}
                        onMouseLeave={endSolo}
                      >
                        <label
                          className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5"
                          title={cue.description}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={!hudConfig.enabled}
                            onChange={() => toggleHudCueById(cue.id)}
                            className="h-3 w-3 shrink-0 cursor-pointer accent-sky-400 disabled:opacity-40"
                          />
                          <span className="relative h-3.5 w-3.5 shrink-0 overflow-hidden rounded-[2px] border border-neutral-700 bg-[#b8bcc2]">
                            <HudCueSwatch kind={cue.swatch} />
                          </span>
                          <span
                            className={`truncate ${
                              hudConfig.enabled && checked ? 'text-neutral-200' : 'text-neutral-500'
                            }`}
                          >
                            {cue.label}
                          </span>
                        </label>
                        {cue.detail && (
                          <span className="shrink-0 font-mono text-[9px] text-neutral-500">
                            {cue.detail}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </InspectorFoldout>
            );
          })}
        </div>
      </div>
    </PanelShell>
  );
}

/**
 * Standalone interactive Visual Key (Legend) panel driven 100% by `layerRegistry.ts`.
 * Hover any swatch to temporarily solo that visual cue on the board even if HUD is disabled.
 */
export function VisualKeyPanel() {
  const storeApi = useWorkbenchStoreApi();
  const orientation = useWorkbenchStore((s) => s.orientation);
  const soloFilter = useWorkbenchStore((s) => getActiveSoloFilter(s.interaction));

  useEffect(() => {
    return () => {
      storeApi.getState().dispatchInteraction({ type: 'SOLO_END' });
    };
  }, [storeApi]);

  const friendlySide = orientation === 'white' ? 'White' : 'Black';
  const enemySide = orientation === 'white' ? 'Black' : 'White';

  const bindSolo = (filter: HudSoloFilter) => ({
    active: isSameSoloFilter(soloFilter, filter),
    onHighlightStart: () => storeApi.getState().dispatchInteraction({ type: 'SOLO_START', filter }),
    onHighlightEnd: () => storeApi.getState().dispatchInteraction({ type: 'SOLO_END' }),
  });

  const legendGroups = HUD_LAYER_GROUPS.filter((g) =>
    HUD_CUES.some((c) => c.group === g.id && c.showInLegend),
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
          <span className={soloFilter ? 'font-semibold text-sky-300' : 'text-neutral-500'}>
            {soloFilter ? 'Solo active' : 'Hover to solo'}
          </span>
        </div>
      }
    >
      <div className="space-y-2.5">
        {legendGroups.map((group) => {
          const cues = HUD_CUES.filter((c) => c.group === group.id && c.showInLegend);
          return (
            <div key={group.id} className="space-y-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
                {group.label}
              </div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {cues.map((cue) => (
                  <HudKeyRow
                    key={cue.id}
                    active={cue.soloFilter ? isSameSoloFilter(soloFilter, cue.soloFilter) : false}
                    onHighlightStart={
                      cue.soloFilter ? bindSolo(cue.soloFilter).onHighlightStart : undefined
                    }
                    onHighlightEnd={
                      cue.soloFilter ? bindSolo(cue.soloFilter).onHighlightEnd : undefined
                    }
                    label={cue.label}
                    detail={cue.detail}
                    ariaLabel={`Solo preview: ${cue.label}`}
                    swatch={<HudCueSwatch kind={cue.swatch} />}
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
