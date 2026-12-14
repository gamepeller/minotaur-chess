import type { BoardColors, BoardOrientation, ParamValue, PieceSetId } from '@minotaur-chess/hud';
import type { MovePreview, PositionTelemetry } from '@minotaur-chess/telemetry';
import type { IJsonModel } from 'flexlayout-react';
import type { StateCreator } from 'zustand';
import type { EngineRuntimeConfig } from '../../engines/engineConfig';
import type {
  EngineLoadStatus,
  MaiaEloLevel,
  MaiaMovePrediction,
  UciEvalSnapshot,
} from '../../engines/engineTypes';
import type { GamePositionState } from '../../game/gamePositionState';
import type { RandomPositionResult, RandomPositionSource } from '../../game/randomFenClient';
import type { MinotaurBoardModel } from '../../hud-engine/boardModel';
import type { HudPresetId } from '../../hud-engine/presets';
import type { HudPipelineConfig, TechniqueGroupId } from '../../hud-engine/techniques';
import type { InteractionEvent, InteractionState } from '../../minotaur/interactionFsm';
import type {
  BoardEvalBarMode,
  BoardStageSettings,
  WorkspacePresetId,
  WorkspaceSnapshot,
} from '../../workspace/layoutModel';
import type {
  OverlayAlign,
  OverlayDropTarget,
  OverlayEdge,
  OverlayWidgetLayout,
} from '../../workspace/overlayWidgets';
import type { WidgetId } from '../../workspace/panelRegistry';

export interface EngineChannelStatus {
  status: EngineLoadStatus;
  label: string | null;
  error: string | null;
  version: number;
}

export const INITIAL_ENGINE_CHANNEL: EngineChannelStatus = {
  status: 'idle',
  label: null,
  error: null,
  version: 0,
};

export interface SpacerRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface GameSlice {
  game: GamePositionState;
  selectedPreset: string;
  fenNotice: string | null;
  moveError: string | null;
  randomSource: RandomPositionSource;
  randomMeta: RandomPositionResult | null;
  pendingMaiaReplyFen: string | null;

  playMove: (
    move: { from: string; to: string; promotion?: string },
    options?: { triggerMaiaAutoReply?: boolean },
  ) => boolean;
  undoMove: () => boolean;
  resetGame: () => void;
  loadFenPosition: (
    fen: string,
    presetId?: string,
    meta?: RandomPositionResult | null,
  ) => { ok: true } | { ok: false; error: string };
  selectPresetPosition: (presetId: string) => void;
  setRandomSource: (source: RandomPositionSource) => void;
  clearMoveError: () => void;
  setPendingMaiaReplyFen: (fen: string | null) => void;
}

export interface AnalysisSlice {
  telemetry: PositionTelemetry | null;
  /** Exact FEN associated with `telemetry` and `boardModel` (always equals `game.fen` when non-null). */
  telemetryFen: string | null;
  boardModel: MinotaurBoardModel | null;
  dragPreview: MovePreview | null;
  lastMovePreview: MovePreview | null;
  uciChannel: EngineChannelStatus;
  maiaChannel: EngineChannelStatus;
  uciEval: UciEvalSnapshot;
  maiaPredictions: { fen: string | null; moves: MaiaMovePrediction[] };
  isMaiaInferring: boolean;
  maiaInferenceError: string | null;

  setTelemetry: (telemetry: PositionTelemetry | null, sourceFen?: string) => void;
  setDragPreview: (preview: MovePreview | null) => void;
  clearLastMovePreview: () => void;
  setUciChannel: (next: EngineChannelStatus) => void;
  setMaiaChannel: (next: EngineChannelStatus) => void;
  setUciEval: (next: UciEvalSnapshot | ((prev: UciEvalSnapshot) => UciEvalSnapshot)) => void;
  setMaiaPredictions: (fen: string | null, moves: MaiaMovePrediction[]) => void;
  setMaiaInferring: (inferring: boolean) => void;
  setMaiaInferenceError: (error: string | null) => void;
}

export interface HudSlice {
  interaction: InteractionState;
  orientation: BoardOrientation;
  boardColors: BoardColors;
  pieceSet: PieceSetId;
  reducedMotion: boolean;
  hudConfig: HudPipelineConfig;
  /** Optional 64-square spotlight mask pushed by hovering peripheral widgets (Center, Color Complex). */
  highlightMask: Float32Array | null;
  /** Config snapshot remembered before switching into Active-Recall mode so toggling back restores even custom configs. */
  preRecallHudConfig: HudPipelineConfig | null;

  dispatchInteraction: (event: InteractionEvent) => void;
  flipOrientation: () => void;
  setBoardColors: (colors: BoardColors) => void;
  setPieceSet: (pieceSet: PieceSetId) => void;
  setReducedMotion: (reduced: boolean) => void;
  setHighlightMask: (mask: Float32Array | null) => void;
  setHudMasterEnabled: (enabled: boolean) => void;
  applyHudPreset: (presetId: HudPresetId) => void;
  toggleActiveRecallMode: () => void;
  toggleTechniqueById: (techniqueId: string) => void;
  setTechniqueGroupEnabledById: (groupId: TechniqueGroupId, enabled: boolean) => void;
  setTechniqueParam: (techniqueId: string, paramName: string, value: ParamValue) => void;
  exportHudConfigJson: () => string;
  importHudConfigJson: (jsonText: string) => { ok: true } | { ok: false; error: string };
}

export interface WorkspaceSlice {
  boardStage: BoardStageSettings;
  spacerRect: SpacerRect | null;
  workspacePresetId: WorkspacePresetId | 'custom';
  flexLayoutJson: IJsonModel;
  overlayWidgets: OverlayWidgetLayout;
  /** Incremented whenever a preset/import/reset replaces the FlexLayout Model cleanly. */
  layoutRevision: number;

  setBoardSizePx: (sizePx: number) => void;
  setPinToCenter: (pin: boolean) => void;
  setEvalBarMode: (mode: BoardEvalBarMode) => void;
  setShowUciBar: (show: boolean) => void;
  setShowOnePlyBar: (show: boolean) => void;
  setShowMacroBar: (show: boolean) => void;
  setShowColorComplexStrip: (show: boolean) => void;
  setSpacerRect: (rect: SpacerRect | null) => void;
  commitFlexLayoutJson: (json: IJsonModel, validTabIds?: ReadonlySet<string>) => void;
  applyWorkspacePreset: (presetId: WorkspacePresetId) => void;
  resetWorkspaceLayout: () => void;
  importWorkspaceJson: (jsonText: string) => { ok: true } | { ok: false; error: string };
  exportWorkspaceJson: () => string;
  placeOverlayWidget: (widgetId: WidgetId, target: OverlayDropTarget) => void;
  dockWidgetToTopRail: (widgetId: WidgetId) => void;
  dockWidgetToStage: (widgetId: WidgetId, edge?: OverlayEdge, align?: OverlayAlign) => void;
  hideOverlayWidget: (widgetId: WidgetId) => void;
  toggleOverlayWidgetCollapse: (widgetId: WidgetId) => void;
}

export interface EngineSlice {
  engineConfig: EngineRuntimeConfig;
  configRevision: number;
  showEngineHints: boolean;
  maiaAutoMove: boolean;
  maiaElo: MaiaEloLevel;

  setShowEngineHints: (show: boolean) => void;
  setMaiaAutoMove: (enabled: boolean) => void;
  setMaiaElo: (elo: MaiaEloLevel) => void;
  saveEngineConfig: (draft: EngineRuntimeConfig) => { urlsChanged: boolean };
  resetEngineConfig: () => void;
}

export type WorkbenchState = GameSlice & AnalysisSlice & HudSlice & WorkspaceSlice & EngineSlice;

export type WorkbenchSliceCreator<TSlice> = StateCreator<WorkbenchState, [], [], TSlice>;

export interface WorkbenchPersistenceHelpers {
  persist: boolean;
  initialWorkspace: WorkspaceSnapshot;
  loadHudConfig: () => HudPipelineConfig;
  saveHudConfig: (config: HudPipelineConfig) => void;
  loadPieceSet: () => PieceSetId;
  savePieceSet: (pieceSet: PieceSetId) => void;
  loadReducedMotion: () => boolean;
  saveReducedMotion: (reduced: boolean) => void;
  persistWorkspaceFrom: (
    state: Pick<
      WorkbenchState,
      'workspacePresetId' | 'flexLayoutJson' | 'overlayWidgets' | 'boardStage'
    >,
  ) => void;
}
