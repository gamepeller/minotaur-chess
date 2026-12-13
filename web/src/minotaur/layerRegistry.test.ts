import { describe, expect, it } from 'vitest';
import type { SquareAmbientModel } from './hudAdapter';
import {
  createHudConfigFromPreset,
  DEFAULT_HUD_CONFIG,
  getHudGroupState,
  HUD_CUES,
  HUD_LAYER_GROUPS,
  HUD_PRESETS,
  resolveGranularSquareRenderState,
  resolveSdfWashModeFromConfig,
  sanitizeHudConfig,
  setHudEnabled,
  setHudGroupEnabled,
  toggleHudCue,
} from './layerRegistry';

const SAMPLE_AMBIENT: SquareAmbientModel = {
  sq: 'd5',
  controlPolarity: 'friendly',
  controlStrength: 2,
  kingDangerIsland: {
    polarity: 'friendly',
    severity: 2,
    geometry: {
      edges: { top: true, right: false, bottom: false, left: true },
      concaveCorners: { topLeft: false, topRight: false, bottomRight: false, bottomLeft: false },
    },
  },
  passedPawnRunwayIsland: {
    polarity: 'friendly',
    geometry: {
      edges: { top: false, right: true, bottom: false, left: true },
      concaveCorners: { topLeft: false, topRight: false, bottomRight: false, bottomLeft: false },
    },
  },
  solidOutline: 'hanging',
  dashedOutline: 'pin-abs',
  innerGlow: 'outpost-friendly',
  radialMark: 'boost',
  constraintCount: 1,
  threatCount: 2,
  assetCount: 1,
  isHanging: true,
  isLoose: false,
  isPinnedAbs: true,
  isPinnedRel: false,
  isOverloaded: false,
  kingShelterPips: null,
  kingDangerCp: 0,
  kingMateIn1: false,
};

describe('minotaur declarative layerRegistry', () => {
  it('registers every cue under a valid layer group and exposes complete presets', () => {
    const groupIds = new Set(HUD_LAYER_GROUPS.map((g) => g.id));
    for (const cue of HUD_CUES) {
      expect(groupIds.has(cue.group)).toBe(true);
    }
    for (const preset of HUD_PRESETS) {
      for (const cue of HUD_CUES) {
        expect(typeof preset.cues[cue.id]).toBe('boolean');
      }
    }
  });

  it('tracks preset vs custom state cleanly when toggling individual cues or groups', () => {
    const base = createHudConfigFromPreset('1ply-facts');
    expect(base.activePresetId).toBe('1ply-facts');
    expect(getHudGroupState(base, 'wash')).toBe('all');

    const withoutEnemyWash = toggleHudCue(base, 'wash.enemy');
    expect(withoutEnemyWash.activePresetId).toBe('custom');
    expect(getHudGroupState(withoutEnemyWash, 'wash')).toBe('some');
    expect(resolveSdfWashModeFromConfig(withoutEnemyWash, null)).toBe('positive');

    const restored = toggleHudCue(withoutEnemyWash, 'wash.enemy');
    expect(restored.activePresetId).toBe('1ply-facts');
    expect(resolveSdfWashModeFromConfig(restored, null)).toBe('both');

    const noWashGroup = setHudGroupEnabled(base, 'wash', false);
    expect(getHudGroupState(noWashGroup, 'wash')).toBe('none');
    expect(resolveSdfWashModeFromConfig(noWashGroup, null)).toBe('none');

    const clean = setHudEnabled(base, false);
    expect(clean.activePresetId).toBe('clean');
    expect(resolveSdfWashModeFromConfig(clean, null)).toBe('none');
  });

  it('resolves per-cue granular visibility independently and lets solo preview override disabled HUD', () => {
    let cfg = createHudConfigFromPreset('1ply-facts');
    cfg = toggleHudCue(cfg, 'outline.urgent');
    cfg = toggleHudCue(cfg, 'glow.outpost');
    cfg = toggleHudCue(cfg, 'structure.kingDanger');

    const render = resolveGranularSquareRenderState(SAMPLE_AMBIENT, cfg, null, false);
    expect(render.solidOutline).toBe('none');
    expect(render.dashedOutline).toBe('pin-abs');
    expect(render.innerGlow).toBe('none');
    expect(render.radialMark).toBe('boost');
    expect(render.showKingDangerIsland).toBe(false);
    expect(render.showPassedPawnRunway).toBe(true);
    expect(render.showTokens).toBe(true);

    // Solo preview still shows urgent outline even on Clean Board preset
    const clean = createHudConfigFromPreset('clean');
    expect(resolveGranularSquareRenderState(SAMPLE_AMBIENT, clean, null, false).showTokens).toBe(
      false,
    );
    const soloUrgent = resolveGranularSquareRenderState(
      SAMPLE_AMBIENT,
      clean,
      { kind: 'outline', group: 'urgent' },
      false,
    );
    expect(soloUrgent.solidOutline).toBe('hanging');
    expect(soloUrgent.dashedOutline).toBe('none');
  });

  it('sanitizes malformed persisted HUD configs safely', () => {
    expect(sanitizeHudConfig(null)).toEqual(DEFAULT_HUD_CONFIG);
    const partial = sanitizeHudConfig({
      enabled: true,
      cues: { 'wash.enemy': false, bogus: true },
    });
    expect(partial.cues['wash.enemy']).toBe(false);
    expect(partial.cues['wash.friendly']).toBe(true);
    expect(partial.activePresetId).toBe('custom');
  });
});
