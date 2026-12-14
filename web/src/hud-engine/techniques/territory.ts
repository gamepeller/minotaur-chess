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

export const TERRITORY_TECHNIQUES: readonly TechniqueSpec[] = [
  technique({
    id: 'territory.control',
    label: 'Control Heatmap',
    group: 'territory',
    description:
      'Continuous bipolar friendly/enemy control diffusion (zero dead-zone moat) with optional scrimmage frontline iso-contour',
    detail: 'Green / Rose',
    defaultEnabled: true,
    params: [
      param.enum(
        'mode',
        'Mode',
        [
          { value: 'heatmap', label: 'Heatmap' },
          { value: 'frontline', label: 'Frontline' },
          { value: 'both', label: 'Both' },
        ],
        'heatmap',
      ),
      param.range('radius', 'Diffusion Radius', 0.12, 0.5, 0.02, 0.32),
      param.range('gain', 'Saturation Gain', 0.3, 1.5, 0.05, 0.7),
      param.range('alpha', 'Max Alpha', 0.08, 0.48, 0.02, 0.28),
    ],
    passes: [
      pass.rasterField({
        id: 'control.heatmap',
        label: 'Control Heatmap',
        when: when.paramIn('mode', ['heatmap', 'both']),
        field: lift.diffuse(grid.tanh(grid.mul(grid.cell('control.net'), grid.param('gain'))), {
          axis: 'isotropic',
          radius: paramRef('radius'),
        }),
        material: {
          transfer: {
            kind: 'bipolarContinuous',
            neg: { color: MINOTAUR_THEME.enemy, alpha: paramRef('alpha') },
            pos: { color: MINOTAUR_THEME.friendly, alpha: paramRef('alpha') },
            gamma: 1.12,
          },
          stackAttenuation: 0.85,
        },
      }),
      pass.rasterField({
        id: 'control.frontline',
        label: 'Territory Frontline',
        when: when.paramIn('mode', ['frontline', 'both']),
        field: px.isoContour(
          lift.diffuse(grid.tanh(grid.mul(grid.cell('control.net'), grid.param('gain'))), {
            axis: 'isotropic',
            radius: paramRef('radius'),
          }),
          0,
          0.08,
        ),
        material: {
          transfer: {
            kind: 'solid',
            color: MINOTAUR_THEME.frontline,
            alpha: 0.65,
          },
        },
      }),
    ],
    swatchProbe: {
      cellValues: {
        'control.net': { d4: 2, e4: 1, d5: -2, e5: -1 },
      },
    },
  }),

  technique({
    id: 'territory.space',
    label: 'Space Territory',
    group: 'territory',
    description: 'Subtle dot-patterned space advantage wedges behind pawn chains',
    detail: 'Dots',
    defaultEnabled: false,
    params: [param.range('opacity', 'Opacity', 0.15, 0.8, 0.05, 0.45)],
    passes: [
      pass.regionPoly({
        id: 'space.friendly',
        label: 'Friendly Space',
        source: { kind: 'cells', mask: grid.cell('space.friendly') },
        material: {
          pattern: {
            kind: 'dots',
            color: MINOTAUR_THEME.friendlySoft,
            pitch: 18,
            width: 2.2,
            opacity: paramRef('opacity'),
          },
        },
      }),
      pass.regionPoly({
        id: 'space.enemy',
        label: 'Enemy Space',
        source: { kind: 'cells', mask: grid.cell('space.enemy') },
        material: {
          pattern: {
            kind: 'dots',
            color: MINOTAUR_THEME.enemySoft,
            pitch: 18,
            width: 2.2,
            opacity: paramRef('opacity'),
          },
        },
      }),
    ],
    swatchProbe: {
      cellValues: {
        'space.friendly': { d4: 1, e4: 1 },
        'space.enemy': { d5: 1, e5: 1 },
      },
    },
  }),
];
