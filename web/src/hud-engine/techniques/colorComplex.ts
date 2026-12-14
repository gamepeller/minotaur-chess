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

export const COLOR_COMPLEX_TECHNIQUES: readonly TechniqueSpec[] = [
  technique({
    id: 'complex.colorComplex',
    label: 'Color Complex Dominance',
    group: 'colorComplex',
    description:
      'Checkerboard-clipped diagonal diffusion on Light/Dark squares, Retina 45° weak-square hatches, diagonal weak clusters, and optional piece dimming',
    detail: 'Light / Dark',
    defaultEnabled: false,
    params: [
      param.bool('showLight', 'Show Light Complex', true),
      param.bool('showDark', 'Show Dark Complex', true),
      param.range('radius', 'Diagonal Diffusion', 0.15, 0.5, 0.02, 0.34),
      param.range('dimOtherPieces', 'Non-Bishop/Pawn Opacity', 0.2, 1.0, 0.05, 0.45),
    ],
    passes: [
      pass.rasterField({
        id: 'complex.dark.dominance',
        label: 'Dark Complex Dominance',
        when: when.paramTruthy('showDark'),
        field: px.mask(
          lift.diffuse(
            grid.mask(
              grid.tanh(grid.mul(grid.cell('control.net'), grid.constant(0.7))),
              grid.darkSquares(),
            ),
            { axis: 'diag', radius: paramRef('radius') },
          ),
          grid.darkSquares(),
        ),
        material: {
          transfer: {
            kind: 'bipolarContinuous',
            neg: { color: MINOTAUR_THEME.darkComplexEnemy, alpha: 0.28 },
            pos: { color: MINOTAUR_THEME.darkComplexFriendly, alpha: 0.28 },
            gamma: 1.05,
          },
          stackAttenuation: 0.85,
        },
      }),
      pass.rasterField({
        id: 'complex.light.dominance',
        label: 'Light Complex Dominance',
        when: when.paramTruthy('showLight'),
        field: px.mask(
          lift.diffuse(
            grid.mask(
              grid.tanh(grid.mul(grid.cell('control.net'), grid.constant(0.7))),
              grid.lightSquares(),
            ),
            { axis: 'diag', radius: paramRef('radius') },
          ),
          grid.lightSquares(),
        ),
        material: {
          transfer: {
            kind: 'bipolarContinuous',
            neg: { color: MINOTAUR_THEME.lightComplexEnemy, alpha: 0.26 },
            pos: { color: MINOTAUR_THEME.lightComplexFriendly, alpha: 0.26 },
            gamma: 1.05,
          },
          stackAttenuation: 0.85,
        },
      }),
      pass.regionPoly({
        id: 'complex.dark.weakHatch',
        label: 'Dark Weak-Square Hatch',
        when: when.paramTruthy('showDark'),
        source: {
          kind: 'cells',
          mask: grid.and(grid.cell('complex.weak.any'), grid.darkSquares()),
        },
        material: {
          pattern: {
            kind: 'hatch45',
            color: MINOTAUR_THEME.vulnViolet,
            pitch: 14,
            width: 2.6,
            opacity: 0.62,
          },
        },
      }),
      pass.regionPoly({
        id: 'complex.light.weakHatch',
        label: 'Light Weak-Square Hatch',
        when: when.paramTruthy('showLight'),
        source: {
          kind: 'cells',
          mask: grid.and(grid.cell('complex.weak.any'), grid.lightSquares()),
        },
        material: {
          pattern: {
            kind: 'hatch-45',
            color: MINOTAUR_THEME.warnAmber,
            pitch: 14,
            width: 2.6,
            opacity: 0.6,
          },
        },
      }),
      pass.regionPoly({
        id: 'complex.dark.clusters',
        label: 'Dark Diagonal Weak Clusters',
        when: when.paramTruthy('showDark'),
        source: {
          kind: 'components',
          mask: grid.and(grid.cell('complex.weak.any'), grid.darkSquares()),
          connectivity: 'diag',
          minSize: 2,
        },
        material: {
          stroke: MINOTAUR_THEME.vulnViolet,
          strokeWidth: 2.8,
          dasharray: [8, 6],
          inset: 6,
          cornerRadius: 6,
        },
      }),
      pass.regionPoly({
        id: 'complex.light.clusters',
        label: 'Light Diagonal Weak Clusters',
        when: when.paramTruthy('showLight'),
        source: {
          kind: 'components',
          mask: grid.and(grid.cell('complex.weak.any'), grid.lightSquares()),
          connectivity: 'diag',
          minSize: 2,
        },
        material: {
          stroke: MINOTAUR_THEME.warnAmber,
          strokeWidth: 2.8,
          dasharray: [8, 6],
          inset: 6,
          cornerRadius: 6,
        },
      }),
      pass.entityMod({
        id: 'complex.focusPieces',
        label: 'Focus Bishops & Pawns',
        when: when.paramLt('dimOtherPieces', 0.99),
        filter: { excludeTypes: ['B', 'P'] },
        material: {
          opacity: paramRef('dimOtherPieces'),
          saturate: 0.35,
        },
      }),
    ],
    swatchProbe: {
      cellValues: {
        'control.net': { d4: 2, e5: 2, d5: -2, e4: -2 },
        'complex.weak.any': { d4: 1, e5: 1 },
      },
    },
  }),

  technique({
    id: 'complex.bishops',
    label: 'Good / Bad Bishops & Pawns',
    group: 'colorComplex',
    description:
      'Emerald halo on Good/Dominant bishops, clash badge on Bad bishops, and hover cell markers on own blocking pawns (amber brackets) & enemy same-color pawns (dashed cyan rings)',
    detail: 'Hover Bishop',
    defaultEnabled: true,
    params: [param.bool('hoverPawns', 'Hover Clash & Target Markers', true)],
    passes: [
      pass.entityMod({
        id: 'bishop.goodHalo',
        label: 'Good / Dominant Bishop Halo',
        filter: { types: ['B'], attrEquals: { isGoodBishop: true } },
        material: {
          halo: { color: MINOTAUR_THEME.assetEmerald, radius: 9, opacity: 0.55 },
        },
      }),
      pass.tokenSprite({
        id: 'bishop.badMarker',
        label: 'Bad Bishop Badge',
        priority: 72,
        where: grid.step(2, grid.cell('bishop.bad')),
        valueExpr: grid.cell('bishop.fixedPawns'),
        material: {
          shape: 'badge',
          anchor: 'se',
          icon: 'bishop',
          minTextValue: 1,
          bg: MINOTAUR_THEME.constraintBg,
          fg: MINOTAUR_THEME.constraintFg,
          border: 'rgba(245, 158, 11, 0.65)',
          slotPolicy: 'auto-flow',
        },
      }),
      pass.floorSprite({
        id: 'bishop.hoverClashes',
        label: 'Bishop Blocking Pawns (Hover)',
        priority: 62,
        when: when.and(
          when.paramTruthy('hoverPawns'),
          when.uniformEq('hover.piece.type', 'B'),
          when.not(when.flag('drag.active')),
        ),
        where: grid.cell('hover.bishopClashCells'),
        material: {
          shape: 'corners',
          stroke: MINOTAUR_THEME.warnAmber,
          strokeWidth: 4.5,
          cornerLength: 22,
          inset: 6,
          backingColor: MINOTAUR_THEME.backingDark,
          backingOpacity: 0.72,
          opacity: 0.94,
          animation: 'fade-in',
        },
      }),
      pass.floorSprite({
        id: 'bishop.hoverTargets',
        label: 'Bishop Target Pawns (Hover)',
        priority: 60,
        when: when.and(
          when.paramTruthy('hoverPawns'),
          when.uniformEq('hover.piece.type', 'B'),
          when.not(when.flag('drag.active')),
        ),
        where: grid.cell('hover.bishopTargetCells'),
        material: {
          shape: 'ring',
          stroke: MINOTAUR_THEME.assetCyan,
          strokeWidth: 3.6,
          dasharray: [10, 6],
          inset: 7,
          backingColor: MINOTAUR_THEME.backingDark,
          backingOpacity: 0.68,
          opacity: 0.9,
          animation: 'fade-in',
        },
      }),
    ],
    swatchProbe: {
      cellValues: {
        'bishop.bad': { d4: 2 },
        'bishop.fixedPawns': { d4: 3 },
        'hover.bishopClashCells': { e5: 1 },
        'hover.bishopTargetCells': { d5: 1 },
      },
      strings: { 'hover.piece.type': 'B' },
      cells: { 'hover.cell': 'd4' },
    },
  }),
];
