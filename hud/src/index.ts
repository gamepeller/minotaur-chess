// Board stage, geometry, palettes & permissive piece sets (0 runtime deps)
export * from './board/boardColors';
export * from './board/boardGeometry';
export * from './board/ChessBoardStage';
export * from './board/fenPlacement';
export * from './board/pieceSets';

// Fixed-function two-stage chess shader pipeline & renderers
export * from './pipeline/builder';
export * from './pipeline/compositor';
export * from './pipeline/fieldLifts';
export * from './pipeline/fieldOps';
export * from './pipeline/ir';
export * from './pipeline/passRunner';
export * from './pipeline/rasterBackend';
export * from './pipeline/renderers/FieldCanvasLayer';
export * from './pipeline/renderers/FloorSvgLayer';
export * from './pipeline/renderers/RegionSvgLayer';
export * from './pipeline/renderers/TokenOverlayLayer';
export * from './pipeline/renderers/VectorSvgLayer';
export * from './pipeline/stencils';

// Plain zero-semantic peripheral React primitives
export * from './widgets/AxisTrack';
export * from './widgets/BoardColorPicker';
export * from './widgets/EvalBar';
export * from './widgets/evalMath';
export * from './widgets/HudChip';
export * from './widgets/LegendRow';
export * from './widgets/MiniGrid';
export * from './widgets/PassSwatch';
export * from './widgets/PiecePicker';
export * from './widgets/PipTrack';
