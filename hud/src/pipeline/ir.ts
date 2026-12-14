import type { BoardOrientation } from '../board/boardGeometry';
import type { PieceCode, PieceColor, PieceType } from '../board/fenPlacement';

export type ZPass = 'Z0_FIELD' | 'Z1_REGION' | 'Z2_FLOOR' | 'Z3_PIECE' | 'Z4_TOKEN' | 'Z5_VECTOR';

export type DrawMode = 'RASTER_FIELD' | 'REGION_POLY' | 'CELL_SPRITE' | 'ENTITY_MOD' | 'EDGE_PATH';

export type AnimationKind = 'none' | 'pulse' | 'marching-ants' | 'fade-in';
export type TokenAnchor = 'nw' | 'n' | 'ne' | 'se' | 's' | 'sw' | 'center';
export type Connectivity = 'ortho' | 'diag';
export type MorphConnectivity = 'ortho' | 'diag' | 'king';
export type DistMetric = 'manhattan' | 'chebyshev' | 'euclidean';

export type ParamValue = number | boolean | string;

export interface ParamRef {
  readonly $param: string;
}

export type NumberOrParam = number | ParamRef;
export type StringOrParam = string | ParamRef;

export type ParamSchema =
  | {
      readonly name: string;
      readonly label: string;
      readonly kind: 'bool';
      readonly default: boolean;
    }
  | {
      readonly name: string;
      readonly label: string;
      readonly kind: 'range';
      readonly min: number;
      readonly max: number;
      readonly step: number;
      readonly default: number;
    }
  | {
      readonly name: string;
      readonly label: string;
      readonly kind: 'enum';
      readonly options: readonly { readonly value: string; readonly label: string }[];
      readonly default: string;
    }
  | {
      readonly name: string;
      readonly label: string;
      readonly kind: 'color';
      readonly default: string;
    };

export type ParamValues = Readonly<Record<string, ParamValue>>;

/**
 * Bound scene uniforms passed into the fixed-function board pipeline each frame.
 * Zero knowledge of analysis schemas — just board state, interaction pointers, and generic scalars/flags.
 */
export interface PipelineUniforms {
  readonly orientation: BoardOrientation;
  readonly hoverCell: string | null;
  readonly selectCell: string | null;
  readonly dragFrom: string | null;
  readonly dragTo: string | null;
  readonly dragActive: boolean;
  readonly dragLegal: boolean;
  readonly dragPiece: PieceCode | null;
  readonly hoverPieceType: PieceType | null;
  readonly hoverPieceColor: PieceColor | null;
  readonly peekGroup: string | null;
  readonly soloPass: string | null;
  /** Optional wall-clock / animation time in seconds (clean hook for future animated pixel backends). */
  readonly time?: number;
  readonly scalars: Readonly<Record<string, number>>;
  readonly flags: Readonly<Record<string, boolean>>;
  readonly strings: Readonly<Record<string, string | null>>;
  readonly cells: Readonly<Record<string, string | null>>;
}

export interface EdgeRecord {
  readonly id?: string;
  readonly from: string;
  readonly to: string;
  readonly via?: readonly string[];
  readonly weight?: number;
  readonly tags?: readonly string[];
  readonly label?: string;
  readonly meta?: Readonly<Record<string, string | number | boolean | null>>;
}

export interface EntityRecord {
  readonly id: string;
  readonly cell: string;
  readonly sprite: PieceCode;
  readonly type: PieceType;
  readonly color: PieceColor;
  readonly attrs?: Readonly<Record<string, string | number | boolean | null>>;
}

/**
 * Frequency-partitioned version counters allowing `PassRunner` to skip unchanged passes in O(1).
 */
export interface SceneVersions {
  readonly position: number;
  readonly hover: number;
  readonly drag: number;
  readonly time?: number;
}

/**
 * The 4 universal bound scene memory spaces fed from host to `@minotaur-chess/hud`.
 */
export interface SceneMemory {
  readonly uniforms: PipelineUniforms;
  /** Named 8x8 Float32Array(64) buffers indexed `rank * 8 + file` (a1=0 .. h8=63). */
  readonly cells: Readonly<Record<string, Float32Array>>;
  /** Named edge streams for `EDGE_PATH` passes. */
  readonly edges: Readonly<Record<string, readonly EdgeRecord[]>>;
  /** Named piece/entity streams for `ENTITY_MOD` passes (typically `'board.pieces'`). */
  readonly entities: Readonly<Record<string, readonly EntityRecord[]>>;
  readonly versions?: SceneVersions;
}

/**
 * Serializable condition AST gating pass execution (`when`).
 */
export type WhenExpr =
  | { readonly op: 'always' }
  | { readonly op: 'paramTruthy'; readonly name: string }
  | { readonly op: 'paramEq'; readonly name: string; readonly value: ParamValue }
  | { readonly op: 'paramIn'; readonly name: string; readonly values: readonly ParamValue[] }
  | { readonly op: 'paramLt'; readonly name: string; readonly value: number }
  | { readonly op: 'paramGt'; readonly name: string; readonly value: number }
  | { readonly op: 'flag'; readonly name: string }
  | { readonly op: 'uniformEq'; readonly name: string; readonly value: string | null }
  | { readonly op: 'not'; readonly arg: WhenExpr }
  | { readonly op: 'and'; readonly args: readonly WhenExpr[] }
  | { readonly op: 'or'; readonly args: readonly WhenExpr[] };

/**
 * Built-in pure chess-board geometry stencils (zero analysis semantics).
 */
export type StencilSpec =
  | { readonly kind: 'LIGHT_SQUARES' }
  | { readonly kind: 'DARK_SQUARES' }
  | { readonly kind: 'BOARD_RIM' }
  | { readonly kind: 'CENTER_4' }
  | { readonly kind: 'EXTENDED_CENTER' }
  | { readonly kind: 'SQUARE'; readonly cell: string }
  | { readonly kind: 'RECT'; readonly fromCell: string; readonly toCell: string }
  | { readonly kind: 'FILE_OF'; readonly cell: string }
  | { readonly kind: 'RANK_OF'; readonly cell: string }
  | { readonly kind: 'DIAGS_OF'; readonly cell: string }
  | { readonly kind: 'DIST'; readonly cell: string; readonly metric: DistMetric };

export type GridUnaryOp = 'abs' | 'neg' | 'not' | 'tanh' | 'exp' | 'sqrt' | 'sign';
export type GridBinaryOp =
  | 'add'
  | 'sub'
  | 'mul'
  | 'div'
  | 'min'
  | 'max'
  | 'and'
  | 'or'
  | 'xor'
  | 'gt'
  | 'gte'
  | 'lt'
  | 'lte'
  | 'eq';

/**
 * Stage 1: Grid-Space Expression AST evaluating strictly on `Float32Array(64)`.
 */
export type GridExpr =
  | { readonly op: 'const'; readonly value: number }
  | { readonly op: 'param'; readonly name: string }
  | { readonly op: 'uniform'; readonly name: string }
  | { readonly op: 'cell'; readonly name: string }
  | { readonly op: 'stencil'; readonly spec: StencilSpec }
  | { readonly op: 'unary'; readonly fn: GridUnaryOp; readonly arg: GridExpr }
  | { readonly op: 'binary'; readonly fn: GridBinaryOp; readonly a: GridExpr; readonly b: GridExpr }
  | {
      readonly op: 'clamp';
      readonly x: GridExpr;
      readonly lo: NumberOrParam;
      readonly hi: NumberOrParam;
    }
  | { readonly op: 'step'; readonly edge: NumberOrParam; readonly x: GridExpr }
  | {
      readonly op: 'smoothstep';
      readonly e0: NumberOrParam;
      readonly e1: NumberOrParam;
      readonly x: GridExpr;
    }
  | {
      readonly op: 'remap';
      readonly x: GridExpr;
      readonly inMin: NumberOrParam;
      readonly inMax: NumberOrParam;
      readonly outMin: NumberOrParam;
      readonly outMax: NumberOrParam;
    }
  | { readonly op: 'select'; readonly cond: GridExpr; readonly a: GridExpr; readonly b: GridExpr }
  | { readonly op: 'mask'; readonly field: GridExpr; readonly stencil: GridExpr }
  | { readonly op: 'orientSign'; readonly field: GridExpr }
  | {
      readonly op: 'morph';
      readonly mask: GridExpr;
      readonly morphOp: 'dilate' | 'erode' | 'border';
      readonly connectivity: MorphConnectivity;
    };

/**
 * Stage Transition: Spatial Lift Operator lifting an 8x8 `GridExpr` into N×N visual subpixel space.
 */
export type LiftOp =
  | {
      readonly kind: 'diffuse';
      readonly source: GridExpr;
      readonly axis: 'isotropic' | 'ortho' | 'diag';
      readonly radius: NumberOrParam;
      readonly edge?: 'clamp' | 'zero';
    }
  | {
      readonly kind: 'sdf';
      readonly source: GridExpr;
      readonly mode?: 'signed' | 'unsigned';
      readonly threshold?: number;
    }
  | {
      readonly kind: 'nearest';
      readonly source: GridExpr;
    };

export type SubpixelUnaryOp = 'abs' | 'neg' | 'tanh' | 'exp' | 'sqrt';
export type SubpixelBinaryOp = 'add' | 'sub' | 'mul' | 'min' | 'max';

/**
 * Stage 2: Subpixel-Space Expression AST evaluating on `Float32Array(W * H)` (1:1 with future fragment shaders).
 */
export type SubpixelExpr =
  | { readonly op: 'lift'; readonly lift: LiftOp }
  | { readonly op: 'const'; readonly value: number }
  | { readonly op: 'param'; readonly name: string }
  | { readonly op: 'unary'; readonly fn: SubpixelUnaryOp; readonly arg: SubpixelExpr }
  | {
      readonly op: 'binary';
      readonly fn: SubpixelBinaryOp;
      readonly a: SubpixelExpr;
      readonly b: SubpixelExpr;
    }
  | {
      readonly op: 'clamp';
      readonly x: SubpixelExpr;
      readonly lo: NumberOrParam;
      readonly hi: NumberOrParam;
    }
  | { readonly op: 'step'; readonly edge: NumberOrParam; readonly x: SubpixelExpr }
  | {
      readonly op: 'smoothstep';
      readonly e0: NumberOrParam;
      readonly e1: NumberOrParam;
      readonly x: SubpixelExpr;
    }
  | {
      readonly op: 'remap';
      readonly x: SubpixelExpr;
      readonly inMin: NumberOrParam;
      readonly inMax: NumberOrParam;
      readonly outMin: NumberOrParam;
      readonly outMax: NumberOrParam;
    }
  | {
      readonly op: 'mask';
      readonly field: SubpixelExpr;
      readonly stencil: GridExpr;
    }
  | {
      readonly op: 'isoContour';
      readonly field: SubpixelExpr;
      readonly threshold: NumberOrParam;
      readonly bandWidth: NumberOrParam;
    };

export type RasterTransferSpec =
  | {
      readonly kind: 'bipolarContinuous';
      readonly neg: { readonly color: StringOrParam; readonly alpha: NumberOrParam };
      readonly pos: { readonly color: StringOrParam; readonly alpha: NumberOrParam };
      readonly zeroAlpha?: number;
      readonly gamma?: NumberOrParam;
    }
  | {
      readonly kind: 'ramp';
      readonly stops: readonly {
        readonly at: number;
        readonly color: StringOrParam;
        readonly alpha: NumberOrParam;
      }[];
    }
  | {
      readonly kind: 'solid';
      readonly color: StringOrParam;
      readonly alpha: NumberOrParam;
    };

export interface RasterFieldMaterial {
  readonly transfer: RasterTransferSpec;
  readonly opacity?: NumberOrParam;
  readonly blend?: 'alpha' | 'multiply' | 'screen';
  /** Optional alpha scaling when 2+ full-area raster fills stack simultaneously (not applied when soloed). */
  readonly stackAttenuation?: number;
}

export interface RegionPatternSpec {
  readonly kind: 'hatch45' | 'hatch-45' | 'crosshatch' | 'dots';
  readonly color: StringOrParam;
  readonly pitch?: number;
  readonly width?: number;
  readonly opacity?: NumberOrParam;
}

export type RegionSourceSpec =
  | {
      readonly kind: 'components';
      readonly mask: GridExpr;
      readonly connectivity: Connectivity;
      readonly minSize?: number;
    }
  | {
      readonly kind: 'rect';
      readonly fromCell: string;
      readonly toCell: string;
    }
  | {
      readonly kind: 'cells';
      readonly mask: GridExpr;
    };

export interface RegionPolyMaterial {
  readonly fill?: StringOrParam;
  readonly fillOpacity?: NumberOrParam;
  readonly pattern?: RegionPatternSpec;
  readonly stroke?: StringOrParam;
  readonly strokeWidth?: number;
  readonly dasharray?: readonly number[];
  readonly cornerRadius?: number;
  readonly inset?: number;
  readonly innerGlow?: {
    readonly color: StringOrParam;
    readonly width?: number;
    readonly opacity?: NumberOrParam;
  };
  readonly colorByFlag?: {
    readonly flag: string;
    readonly trueStroke: string;
    readonly falseStroke: string;
    readonly trueFill?: string;
    readonly falseFill?: string;
  };
  readonly animation?: AnimationKind;
}

export type CellSpriteShape =
  | 'frame'
  | 'fill'
  | 'corners'
  | 'ring'
  | 'vignette'
  | 'radial'
  | 'badge'
  | 'pips'
  | 'dot'
  | 'pill';

export type RadialGlyph = 'chevron' | 'bolt' | 'diamond';

export interface CellSpriteMaterial {
  readonly shape: CellSpriteShape;
  readonly anchor?: TokenAnchor;
  readonly slotPolicy?: 'auto-flow' | 'priority' | 'stack';
  readonly stroke?: StringOrParam;
  readonly strokeWidth?: number;
  readonly dasharray?: readonly number[];
  readonly linecap?: 'butt' | 'round' | 'square';
  readonly radius?: number;
  readonly inset?: number;
  readonly cornerLength?: number;
  readonly backingColor?: string;
  readonly backingOpacity?: number;
  readonly fill?: StringOrParam;
  readonly opacity?: NumberOrParam;
  readonly glowSpread?: number;
  readonly glyph?: RadialGlyph;
  readonly glyphStroke?: string;
  readonly icon?: string;
  readonly text?: string;
  readonly textFormat?: 'int' | 'signedInt' | 'raw';
  readonly textSuffix?: string;
  readonly minTextValue?: number;
  readonly bg?: StringOrParam;
  readonly fg?: StringOrParam;
  readonly border?: StringOrParam;
  readonly colorBySign?: {
    readonly posBg: string;
    readonly negBg: string;
    readonly zeroBg: string;
    readonly posFg?: string;
    readonly negFg?: string;
    readonly zeroFg?: string;
  };
  readonly pipsTotal?: number;
  readonly pipsColor?: string;
  readonly pipsEmptyColor?: string;
  readonly dotRadius?: number;
  readonly animation?: AnimationKind;
}

export interface EntityFilterSpec {
  readonly types?: readonly PieceType[];
  readonly excludeTypes?: readonly PieceType[];
  readonly colors?: readonly PieceColor[];
  readonly attrEquals?: Readonly<Record<string, string | number | boolean>>;
  readonly attrIn?: Readonly<Record<string, readonly (string | number | boolean)[]>>;
  readonly cellMask?: GridExpr;
}

export interface EntityModMaterial {
  readonly opacity?: NumberOrParam;
  readonly saturate?: NumberOrParam;
  readonly scale?: NumberOrParam;
  readonly tint?: StringOrParam;
  readonly halo?: {
    readonly color: StringOrParam;
    readonly radius?: number;
    readonly opacity?: NumberOrParam;
  };
  readonly spawnGhost?: {
    readonly cellUniform: string;
    readonly spriteUniform: string;
    readonly opacity?: NumberOrParam;
  };
  readonly priority?: number;
}

export interface EdgeFilterSpec {
  readonly fromUniform?: string;
  readonly toUniform?: string;
  readonly incidentUniform?: string;
  readonly hasTag?: string;
  readonly minWeight?: number;
}

export interface EdgeSegmentRule {
  readonly leg: number;
  readonly stroke?: StringOrParam;
  readonly width?: number;
  readonly opacity?: NumberOrParam;
  readonly dasharray?: readonly number[];
}

export type EdgeCapKind = 'none' | 'arrow' | 'dot' | 'diamond' | 'bar';

export interface EdgePathMaterial {
  readonly routing?: 'auto' | 'straight' | 'arc' | 'elbow';
  readonly arcCurve?: number;
  readonly stroke: StringOrParam;
  readonly width?: number;
  readonly opacity?: NumberOrParam;
  readonly dasharray?: readonly number[];
  readonly linecap?: 'butt' | 'round';
  readonly halo?: string;
  readonly haloWidth?: number;
  readonly head?: EdgeCapKind;
  readonly tail?: 'none' | 'dot' | 'bar';
  readonly midStamp?: {
    readonly kind: 'cross' | 'dot' | 'pill';
    readonly color?: string;
    readonly size?: number;
    readonly bg?: string;
    readonly fg?: string;
  };
  readonly segmentRules?: readonly EdgeSegmentRule[];
  readonly scaleWidthByWeight?: {
    readonly minWidth: number;
    readonly maxWidth: number;
  };
  readonly animation?: AnimationKind;
}

export type PassFrequency = 'position' | 'hover' | 'drag' | 'frame';

interface PassSpecBase {
  readonly id: string;
  readonly label?: string;
  readonly when?: WhenExpr;
  readonly zPass: ZPass;
  readonly priority?: number;
  /** Optional explicit cache invalidation frequency override (auto-inferred from inputs when omitted). */
  readonly frequency?: PassFrequency;
}

export interface RasterFieldPassSpec extends PassSpecBase {
  readonly draw: 'RASTER_FIELD';
  readonly zPass: 'Z0_FIELD';
  readonly field: SubpixelExpr;
  readonly material: RasterFieldMaterial;
}

export interface RegionPolyPassSpec extends PassSpecBase {
  readonly draw: 'REGION_POLY';
  readonly zPass: 'Z1_REGION';
  readonly source: RegionSourceSpec;
  readonly material: RegionPolyMaterial;
}

export interface CellSpritePassSpec extends PassSpecBase {
  readonly draw: 'CELL_SPRITE';
  readonly zPass: 'Z2_FLOOR' | 'Z4_TOKEN';
  readonly where: GridExpr;
  readonly valueExpr?: GridExpr;
  readonly material: CellSpriteMaterial;
}

export interface EntityModPassSpec extends PassSpecBase {
  readonly draw: 'ENTITY_MOD';
  readonly zPass: 'Z3_PIECE';
  readonly entityBuffer?: string;
  readonly filter?: EntityFilterSpec;
  readonly material: EntityModMaterial;
}

export interface EdgePathPassSpec extends PassSpecBase {
  readonly draw: 'EDGE_PATH';
  readonly zPass: 'Z5_VECTOR';
  readonly edgeBuffer: string;
  readonly filter?: EdgeFilterSpec;
  readonly material: EdgePathMaterial;
}

export type PassSpec =
  | RasterFieldPassSpec
  | RegionPolyPassSpec
  | CellSpritePassSpec
  | EntityModPassSpec
  | EdgePathPassSpec;

export interface SwatchProbeSpec {
  /** Which pass id to preview (defaults to first pass of the technique). */
  readonly passId?: string;
  /** Synthetic 2x2 cell values mapped onto a1, b1, a2, b2 (`c4, d4, c5, d5`). */
  readonly cellValues?: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly edges?: Readonly<Record<string, readonly EdgeRecord[]>>;
  readonly entities?: readonly EntityRecord[];
  readonly flags?: Readonly<Record<string, boolean>>;
  readonly strings?: Readonly<Record<string, string | null>>;
  readonly cells?: Readonly<Record<string, string | null>>;
}

/**
 * A named, serializable shader technique bundling typed parameters and ordered passes.
 */
export interface TechniqueSpec {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  readonly description: string;
  readonly detail?: string;
  readonly defaultEnabled: boolean;
  readonly showInLegend?: boolean;
  readonly when?: WhenExpr;
  readonly frequency?: PassFrequency;
  readonly params: readonly ParamSchema[];
  readonly passes: readonly PassSpec[];
  readonly swatchProbe?: SwatchProbeSpec;
}

/**
 * Serialized user/preset override state (suitable for localStorage and Copy/Import Shader JSON).
 */
export interface PipelineConfigSnapshot {
  readonly schemaVersion: 1;
  readonly masterEnabled: boolean;
  readonly activePresetId: string;
  readonly techniques: Readonly<
    Record<
      string,
      {
        readonly enabled: boolean;
        readonly params?: Readonly<Record<string, ParamValue>>;
      }
    >
  >;
}

// ---------------------------------------------------------------------------
// Isolated Per-Pass Output & Final Composited PipelineFrame Types
// ---------------------------------------------------------------------------

export interface RasterLayerOutput {
  readonly passId: string;
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;
  readonly blend: 'alpha' | 'multiply' | 'screen';
  readonly stackAttenuation: number;
}

export interface RegionPolygonItem {
  readonly id: string;
  readonly passId: string;
  readonly cells: readonly number[];
  readonly kind: 'island' | 'rect' | 'cells';
  readonly connectivity: Connectivity;
  readonly rectBounds?: {
    readonly minCol: number;
    readonly minRow: number;
    readonly maxCol: number;
    readonly maxRow: number;
  };
  readonly fill?: string;
  readonly fillOpacity: number;
  readonly pattern?: {
    readonly kind: 'hatch45' | 'hatch-45' | 'crosshatch' | 'dots';
    readonly color: string;
    readonly pitch: number;
    readonly width: number;
    readonly opacity: number;
  };
  readonly stroke?: string;
  readonly strokeWidth: number;
  readonly dasharray?: readonly number[];
  readonly cornerRadius: number;
  readonly inset: number;
  readonly innerGlow?: {
    readonly color: string;
    readonly width: number;
    readonly opacity: number;
  };
  readonly animation: AnimationKind;
}

export interface FloorSpriteItem {
  readonly id: string;
  readonly passId: string;
  readonly cellIndex: number;
  readonly priority: number;
  readonly shape: 'frame' | 'fill' | 'corners' | 'ring' | 'vignette' | 'radial';
  readonly stroke?: string;
  readonly strokeWidth: number;
  readonly dasharray?: readonly number[];
  readonly linecap: 'butt' | 'round' | 'square';
  readonly radius: number;
  readonly inset: number;
  readonly cornerLength: number;
  readonly backingColor?: string;
  readonly backingOpacity: number;
  readonly fill?: string;
  readonly opacity: number;
  readonly glowSpread: number;
  readonly glyph?: RadialGlyph;
  readonly glyphStroke?: string;
  readonly animation: AnimationKind;
}

export interface TokenSpriteItem {
  readonly id: string;
  readonly passId: string;
  readonly cellIndex: number;
  readonly priority: number;
  readonly shape: 'badge' | 'pips' | 'dot' | 'pill';
  readonly anchor: TokenAnchor;
  readonly slotPolicy: 'auto-flow' | 'priority' | 'stack';
  readonly icon?: string;
  readonly text?: string;
  readonly bg?: string;
  readonly fg?: string;
  readonly border?: string;
  readonly pipsFilled?: number;
  readonly pipsTotal?: number;
  readonly pipsColor?: string;
  readonly pipsEmptyColor?: string;
  readonly dotRadius?: number;
  readonly opacity: number;
  readonly animation: AnimationKind;
}

export interface EntityModItem {
  readonly passId: string;
  readonly cellIndex: number;
  readonly priority: number;
  readonly opacity?: number;
  readonly saturate?: number;
  readonly scale?: number;
  readonly tint?: string;
  readonly halo?: {
    readonly color: string;
    readonly radius: number;
    readonly opacity: number;
  };
}

export interface GhostEntityItem {
  readonly id: string;
  readonly passId: string;
  readonly cell: string;
  readonly sprite: PieceCode;
  readonly opacity: number;
}

export interface EdgePathItem {
  readonly id: string;
  readonly passId: string;
  readonly from: string;
  readonly to: string;
  readonly via?: readonly string[];
  readonly routing: 'auto' | 'straight' | 'arc' | 'elbow';
  readonly arcCurve: number;
  readonly stroke: string;
  readonly width: number;
  readonly opacity: number;
  readonly dasharray?: readonly number[];
  readonly linecap: 'butt' | 'round';
  readonly halo?: string;
  readonly haloWidth: number;
  readonly head: EdgeCapKind;
  readonly tail: 'none' | 'dot' | 'bar';
  readonly midStamp?: {
    readonly kind: 'cross' | 'dot' | 'pill';
    readonly color: string;
    readonly size: number;
    readonly bg?: string;
    readonly fg?: string;
    readonly text?: string;
  };
  readonly segmentRules?: readonly {
    readonly leg: number;
    readonly stroke?: string;
    readonly width?: number;
    readonly opacity?: number;
    readonly dasharray?: readonly number[];
  }[];
  readonly animation: AnimationKind;
}

/**
 * Isolated output produced by a single pass — completely blind to all other passes.
 */
export interface PassOutput {
  readonly passId: string;
  readonly techniqueId: string;
  readonly zPass: ZPass;
  readonly priority: number;
  readonly raster?: RasterLayerOutput;
  readonly regions?: readonly RegionPolygonItem[];
  readonly floorSprites?: readonly FloorSpriteItem[];
  readonly tokens?: readonly TokenSpriteItem[];
  readonly entityMods?: readonly EntityModItem[];
  readonly ghosts?: readonly GhostEntityItem[];
  readonly edges?: readonly EdgePathItem[];
}

export interface MergedEntityMod {
  readonly opacity: number;
  readonly saturate: number;
  readonly scale: number;
  readonly tint?: string;
  readonly halo?: {
    readonly color: string;
    readonly radius: number;
    readonly opacity: number;
  };
}

export interface CompositedFloorSprite extends FloorSpriteItem {
  /** Dynamically computed inset after auto-nesting overlapping frames on the same cell. */
  readonly resolvedInset: number;
}

export interface CompositedTokenSprite extends TokenSpriteItem {
  /** Dynamically assigned anchor after 7-anchor slot arbitration. */
  readonly resolvedAnchor: TokenAnchor;
  /** Offset index when multiple tokens stack cleanly on an anchor. */
  readonly stackIndex: number;
}

export interface CompositedEdgePath extends EdgePathItem {
  /** Final resolved routing ('straight' | 'arc' | 'elbow') after parallel-edge auto-separation. */
  readonly resolvedRouting: 'straight' | 'arc' | 'elbow';
  /** Signed quadratic curve offset in board units (+ right, - left of edge vector). */
  readonly resolvedCurve: number;
}

/**
 * Final composited board frame consumed by `<ChessBoardStage>` renderers (Z0–Z5).
 */
export interface PipelineFrame {
  readonly orientation: BoardOrientation;
  readonly raster: {
    readonly width: number;
    readonly height: number;
    readonly rgba: Uint8ClampedArray;
  } | null;
  readonly regions: readonly RegionPolygonItem[];
  readonly floorSprites: readonly CompositedFloorSprite[];
  readonly entityMods: ReadonlyMap<string, MergedEntityMod>;
  readonly ghosts: readonly GhostEntityItem[];
  readonly tokens: readonly CompositedTokenSprite[];
  readonly edges: readonly CompositedEdgePath[];
  /** Diagnostic stats for tests & Shader Lab perf verification. */
  readonly stats: {
    readonly activePasses: number;
    readonly cacheHits: number;
    readonly rasterRecomputes: number;
  };
}
