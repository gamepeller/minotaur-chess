import { grid, param, pass, type TechniqueSpec, technique, when } from '@minotaur-chess/hud';
import { MINOTAUR_THEME } from '../theme';

export const ENDGAME_TECHNIQUES: readonly TechniqueSpec[] = [
  technique({
    id: 'endgame.ruleOfSquare',
    label: 'Rule of the Square & Clocks',
    group: 'endgame',
    description:
      'Hover any passed pawn to draw its exact tempo-adjusted Rule of the Square box (cyan = unstoppable, amber = king inside) plus promotion-clock pills',
    detail: 'Hover Passer',
    defaultEnabled: true,
    params: [param.bool('showClocks', 'Show Promotion Clocks', true)],
    passes: [
      pass.regionPoly({
        id: 'endgame.ruleOfSquareRect',
        label: 'Rule of the Square Box',
        when: when.and(when.flag('hover.isPassedPawn'), when.not(when.flag('drag.active'))),
        source: {
          kind: 'rect',
          fromCell: 'hover.ruleOfSquareFrom',
          toCell: 'hover.ruleOfSquareTo',
        },
        material: {
          stroke: MINOTAUR_THEME.assetCyan,
          strokeWidth: 3.6,
          dasharray: [12, 7],
          fill: MINOTAUR_THEME.assetCyan,
          fillOpacity: 0.12,
          cornerRadius: 8,
          inset: 5,
          colorByFlag: {
            flag: 'hover.enemyKingInSquare',
            trueStroke: MINOTAUR_THEME.warnAmber,
            falseStroke: MINOTAUR_THEME.assetCyan,
            trueFill: MINOTAUR_THEME.warnAmber,
            falseFill: MINOTAUR_THEME.assetCyan,
          },
          animation: 'fade-in',
        },
      }),
      pass.tokenSprite({
        id: 'endgame.passerClockPills',
        label: 'Passed Pawn Clocks',
        priority: 65,
        when: when.paramTruthy('showClocks'),
        where: grid.cell('endgame.hasPasser'),
        valueExpr: grid.cell('endgame.passerClock'),
        material: {
          shape: 'pill',
          anchor: 'n',
          textFormat: 'int',
          textSuffix: 'p',
          bg: 'rgba(12, 74, 110, 0.92)',
          fg: '#bae6fd',
          border: 'rgba(56, 189, 248, 0.6)',
          slotPolicy: 'auto-flow',
        },
      }),
      pass.floorSprite({
        id: 'endgame.unstoppableRing',
        label: 'Unstoppable Passer Ring',
        priority: 75,
        where: grid.cell('endgame.unstoppable'),
        material: {
          shape: 'ring',
          stroke: MINOTAUR_THEME.assetCyan,
          strokeWidth: 4,
          inset: 8,
          animation: 'pulse',
        },
      }),
    ],
    swatchProbe: {
      cellValues: { 'endgame.hasPasser': { d4: 1 }, 'endgame.passerClock': { d4: 2 } },
      flags: { 'hover.isPassedPawn': true, 'hover.enemyKingInSquare': false },
      cells: { 'hover.ruleOfSquareFrom': 'd4', 'hover.ruleOfSquareTo': 'e5' },
    },
  }),

  technique({
    id: 'endgame.opposition',
    label: 'Opposition & Key Squares',
    group: 'endgame',
    description:
      'Marks pawn-endgame key squares ahead of passed pawns and highlights the king holding direct/distant opposition',
    detail: 'Key Squares',
    defaultEnabled: true,
    params: [],
    passes: [
      pass.floorSprite({
        id: 'endgame.keySquares',
        label: 'Pawn Endgame Key Squares',
        priority: 30,
        where: grid.cell('endgame.keySquares'),
        material: {
          shape: 'corners',
          stroke: MINOTAUR_THEME.assetCyan,
          strokeWidth: 3.4,
          cornerLength: 16,
          inset: 10,
        },
      }),
      pass.floorSprite({
        id: 'endgame.oppositionRing',
        label: 'Opposition Holder King',
        priority: 70,
        where: grid.cell('endgame.oppositionKing'),
        material: {
          shape: 'ring',
          stroke: MINOTAUR_THEME.friendlySoft,
          strokeWidth: 3.8,
          inset: 7,
        },
      }),
    ],
    swatchProbe: {
      cellValues: { 'endgame.keySquares': { d4: 1, e4: 1 }, 'endgame.oppositionKing': { e5: 1 } },
    },
  }),
];
