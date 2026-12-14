import {
  grid,
  lift,
  param,
  paramRef,
  pass,
  px,
  type TechniqueSpec,
  technique,
  when,
} from '@minotaur-chess/hud';
import { MINOTAUR_THEME } from '../theme';

export const STRUCTURE_TECHNIQUES: readonly TechniqueSpec[] = [
  technique({
    id: 'structure.kingDanger',
    label: 'King Danger Zone',
    group: 'structure',
    description:
      'Merged multi-square king danger perimeter with optional true Euclidean SDF inner/outer falloff glow',
    detail: 'Red Island',
    defaultEnabled: true,
    params: [param.bool('sdfGlow', 'True SDF Outer Glow', true)],
    passes: [
      pass.rasterField({
        id: 'kingDanger.sdfGlow',
        label: 'King Danger SDF Glow',
        when: when.paramTruthy('sdfGlow'),
        field: px.mul(
          px.exp(
            px.mul(
              px.clamp(lift.sdf(grid.cell('kingZone.active'), { mode: 'unsigned' }), 0, 1.5),
              px.constant(-3.4),
            ),
          ),
          px.step(
            0.01,
            px.sub(px.constant(1.2), lift.sdf(grid.cell('kingZone.active'), { mode: 'unsigned' })),
          ),
        ),
        material: {
          transfer: { kind: 'solid', color: MINOTAUR_THEME.danger, alpha: 0.22 },
          stackAttenuation: 0.9,
        },
      }),
      pass.regionPoly({
        id: 'kingDanger.island',
        label: 'King Danger Perimeter',
        source: {
          kind: 'components',
          mask: grid.cell('kingZone.active'),
          connectivity: 'ortho',
        },
        material: {
          stroke: MINOTAUR_THEME.danger,
          strokeWidth: 3.2,
          dasharray: [12, 8],
          cornerRadius: 12,
          inset: 4,
          innerGlow: { color: MINOTAUR_THEME.danger, width: 10, opacity: 0.32 },
        },
      }),
    ],
    swatchProbe: {
      cellValues: { 'kingZone.active': { d4: 1, e4: 1, d5: 1 } },
    },
  }),

  technique({
    id: 'structure.passedRunways',
    label: 'Passed & Candidate Runways',
    group: 'structure',
    description: 'Promotion paths ahead of passed pawns and corner brackets on candidate passers',
    detail: 'Sky / Orange',
    defaultEnabled: true,
    params: [param.bool('showCandidates', 'Mark Candidate Passers', true)],
    passes: [
      pass.regionPoly({
        id: 'runway.friendly',
        label: 'Friendly Passed Runway',
        source: { kind: 'components', mask: grid.cell('runway.friendly'), connectivity: 'ortho' },
        material: {
          fill: MINOTAUR_THEME.assetCyan,
          fillOpacity: 0.1,
          stroke: MINOTAUR_THEME.assetCyan,
          strokeWidth: 3.2,
          cornerRadius: 10,
          inset: 4,
          innerGlow: { color: MINOTAUR_THEME.assetCyan, width: 9, opacity: 0.28 },
        },
      }),
      pass.regionPoly({
        id: 'runway.enemy',
        label: 'Enemy Passed Runway',
        source: { kind: 'components', mask: grid.cell('runway.enemy'), connectivity: 'ortho' },
        material: {
          fill: MINOTAUR_THEME.enemyOrange,
          fillOpacity: 0.1,
          stroke: MINOTAUR_THEME.enemyOrange,
          strokeWidth: 3.2,
          cornerRadius: 10,
          inset: 4,
          innerGlow: { color: MINOTAUR_THEME.enemyOrange, width: 9, opacity: 0.28 },
        },
      }),
      pass.floorSprite({
        id: 'pawns.candidatePassed',
        label: 'Candidate Passed Pawns',
        priority: 35,
        when: when.paramTruthy('showCandidates'),
        where: grid.cell('pawn.candidatePassed'),
        material: {
          shape: 'corners',
          stroke: MINOTAUR_THEME.assetCyan,
          strokeWidth: 3.5,
          cornerLength: 16,
          inset: 6,
        },
      }),
    ],
    swatchProbe: {
      cellValues: { 'runway.friendly': { d4: 1, d5: 1 } },
    },
  }),

  technique({
    id: 'structure.terrain',
    label: 'Outposts & Weak Holes',
    group: 'structure',
    description: 'Soft amber vignettes on supported outposts and violet vignettes on pawn holes',
    detail: 'Amber / Violet',
    defaultEnabled: true,
    params: [
      param.bool('showOutposts', 'Show Outposts', true),
      param.bool('showHoles', 'Show Holes', true),
      param.range('opacity', 'Vignette Opacity', 0.15, 0.7, 0.05, 0.44),
    ],
    passes: [
      pass.floorSprite({
        id: 'terrain.outpostFriendly',
        label: 'Friendly Outpost',
        when: when.paramTruthy('showOutposts'),
        where: grid.cell('outpost.friendly'),
        material: {
          shape: 'vignette',
          fill: MINOTAUR_THEME.warnAmber,
          opacity: paramRef('opacity'),
          radius: 8,
        },
      }),
      pass.floorSprite({
        id: 'terrain.outpostEnemy',
        label: 'Enemy Outpost',
        when: when.paramTruthy('showOutposts'),
        where: grid.cell('outpost.enemy'),
        material: {
          shape: 'vignette',
          fill: MINOTAUR_THEME.enemyOrange,
          opacity: paramRef('opacity'),
          radius: 8,
        },
      }),
      pass.floorSprite({
        id: 'terrain.holes',
        label: 'Weak Structural Holes',
        when: when.paramTruthy('showHoles'),
        where: grid.cell('hole.any'),
        material: {
          shape: 'vignette',
          fill: MINOTAUR_THEME.vulnViolet,
          opacity: paramRef('opacity'),
          radius: 8,
        },
      }),
    ],
    swatchProbe: {
      cellValues: { 'outpost.friendly': { d4: 1 }, 'hole.any': { e5: 1 } },
    },
  }),

  technique({
    id: 'structure.pawnSkeleton',
    label: 'Pawn Skeleton Isolation',
    group: 'structure',
    description:
      'Dims non-pawn pieces via Z3 ENTITY_MOD and brackets isolated, backward, and doubled pawns',
    detail: 'Isolate Pawns',
    defaultEnabled: false,
    params: [param.range('dimOpacity', 'Non-Pawn Opacity', 0.08, 0.6, 0.04, 0.18)],
    passes: [
      pass.entityMod({
        id: 'skeleton.dimNonPawns',
        label: 'Dim Non-Pawns',
        filter: { excludeTypes: ['P'] },
        material: {
          opacity: paramRef('dimOpacity'),
          saturate: 0.1,
        },
      }),
      pass.floorSprite({
        id: 'skeleton.weakPawns',
        label: 'Weak Pawns',
        priority: 65,
        where: grid.cell('pawn.weak'),
        material: {
          shape: 'corners',
          stroke: MINOTAUR_THEME.warnAmber,
          strokeWidth: 4.2,
          cornerLength: 20,
          inset: 5,
        },
      }),
    ],
    swatchProbe: {
      cellValues: { 'pawn.weak': { d4: 1, e5: 1 } },
    },
  }),
];
