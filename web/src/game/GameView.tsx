import {
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  BoardColorPicker,
  buildSdfWashDataUrl,
  ChessBoardView,
  EMPTY_EVAL_SNAPSHOT,
  EvalBar,
  formatEvalScore,
  formatSignedCp,
  loadBoardColors,
  saveBoardColors,
  SquareOverlay,
  SquareUnderlay,
  type BoardColors,
  type EvalBarDeltaBadge,
  type HudOverlayLine,
} from '@minotaur-chess/hud';
import type { MovePreview, PositionTelemetry } from '@minotaur-chess/telemetry';
import {
  BOARD_SIZE_PCT_STEP,
  boardSizePctToPx,
  clampBoardSizePct,
  computeMaxBoardSizeForViewport,
  computeMinBoardSizePct,
  computeResizedBoardSizePct,
  DEFAULT_BOARD_SIZE_PCT,
  loadBoardSizePct,
  pickMaiaAutoReplyMove,
  saveBoardSizePct,
  shouldTriggerMaiaAutoReply,
} from './boardLayout';
import {
  applyMoveToState,
  createGamePositionState,
  createInitialGamePositionState,
  undoMoveInState,
  type GamePositionState,
} from './gamePositionState';
import { MaiaMovesPanel } from './MaiaMovesPanel';
import {
  fetchRandomPosition,
  RANDOM_POSITION_SOURCES,
  type RandomPositionResult,
  type RandomPositionSource,
} from './randomFenClient';
import { UciEngineNotice } from './UciEngineNotice';
import {
  DEFAULT_UCI_SEARCH_DEPTH,
  clampUciSearchDepth,
} from '../engines/engineConfig';
import {
  applyUciScoreToSnapshot,
  EMPTY_UCI_EVAL_SNAPSHOT,
  type MaiaEloLevel,
  type MaiaMovePrediction,
  type UciEvalSnapshot,
} from '../engines/engineTypes';
import { analyzeFen, previewMove } from '../engines/telemetryRuntime';
import type { EngineRuntimeHandle } from '../engines/useEngineRuntime';
import {
  buildCandidateUci,
  buildDragPreviewLines,
  buildHoverLines,
  buildMinotaurBoardModel,
  buildMovesByFromSquare,
  buildSquareOverlayProps,
  buildSquareUnderlayProps,
  DEFAULT_HUD_LAYER_SETTINGS,
  resolveSdfWashMode,
  telemetryToEvalSnapshot,
  type HudLayerSettings,
  type HudSoloFilter,
} from '../minotaur/hudAdapter';
import { MinotaurInspectorPanel } from '../minotaur/MinotaurInspectorPanel';
import { TELEMETRY_PRESET_POSITIONS } from '../minotaur/presetPositions';

export interface GameViewProps {
  engines?: EngineRuntimeHandle;
  onOpenEngines?: () => void;
}

const FALLBACK_ENGINES: EngineRuntimeHandle = {
  uci: { status: 'idle', label: null, error: null, version: 0 },
  maia: { status: 'idle', label: null, error: null, version: 0 },
  uciSearchDepth: DEFAULT_UCI_SEARCH_DEPTH,
  getUciClient: () => null,
  getMaiaClient: () => null,
  loadUci: async () => null,
  loadMaia: async () => null,
  disposeEngines: () => {},
};

const MAIA_AUTO_REPLY_DELAY_MS = 320;

function ToggleSwitch({
  id,
  label,
  description,
  checked,
  onChange,
}: {
  id: string;
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <label htmlFor={id} className="block cursor-pointer text-xs font-medium text-neutral-100">
          {label}
        </label>
        <p className="text-[11px] leading-snug text-neutral-400">{description}</p>
      </div>
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
          checked
            ? 'border-sky-500/70 bg-sky-500/80'
            : 'border-neutral-700 bg-neutral-800'
        }`}
      >
        <span
          aria-hidden="true"
          className={`pointer-events-none inline-block h-3.5 w-3.5 rounded-full bg-white shadow-sm transition-transform duration-150 motion-reduce:transition-none ${
            checked ? 'translate-x-4' : 'translate-x-0.5'
          }`}
        />
      </button>
    </div>
  );
}

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`h-3.5 w-3.5 shrink-0 text-neutral-400 transition-transform duration-150 motion-reduce:transition-none ${
        open ? 'rotate-90' : ''
      }`}
      aria-hidden="true"
    >
      <path d="M6 3.5 10.5 8 6 12.5" />
    </svg>
  );
}

function ResizeCornerIcon() {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      className="h-3 w-3"
      aria-hidden="true"
    >
      <path d="M12.5 5.5 5.5 12.5" />
      <path d="M12.5 9.5 9.5 12.5" />
    </svg>
  );
}

/**
 * Pluggable Compartment 1 per-game view:
 * - Left: Black-Box Engines container (SF/UCI + Maia-2 + hints & auto-move toggles)
 * - Center: Aligned SF EvalBar + Resizable Chessboard + Aligned 1-Ply EvalBar + Collapsible Position & Controls below
 * - Right: Dedicated fixed-size 1-Ply Telemetry HUD Inspector (no layout shift on hover/drag)
 */
export function GameView({ engines = FALLBACK_ENGINES, onOpenEngines }: GameViewProps) {
  const previewCacheRef = useRef<Map<string, MovePreview>>(new Map());
  const resizeDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    startSize: number;
  } | null>(null);

  // Single immutable source of truth for board position, turn, move history, and terminal status.
  const [gameState, setGameState] = useState<GamePositionState>(() =>
    createInitialGamePositionState(),
  );
  // Read-only mirror ref solely for reading the committed snapshot synchronously inside drag/timer callbacks.
  const gameStateRef = useRef<GamePositionState>(gameState);
  gameStateRef.current = gameState;

  const { fen, rootFen, uciMoves, turn, terminalOutcome, gameOverReason } = gameState;
  const moveCount = uciMoves.length;
  const isGameOver = terminalOutcome !== null;

  const [orientation, setOrientation] = useState<'white' | 'black'>('white');
  const [boardColors, setBoardColors] = useState<BoardColors>(() => loadBoardColors());
  const [boardSizePct, setBoardSizePct] = useState<number>(() => loadBoardSizePct());
  const [isResizingBoard, setIsResizingBoard] = useState(false);
  const [viewport, setViewport] = useState<{ width: number; height: number }>(() =>
    typeof window === 'undefined'
      ? { width: 1440, height: 900 }
      : { width: window.innerWidth, height: window.innerHeight },
  );
  const [isControlsOpen, setIsControlsOpen] = useState(false);

  const [dragFrom, setDragFrom] = useState<string | null>(null);
  const [hoveredSquare, setHoveredSquare] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<PositionTelemetry | null>(null);
  const [dragPreview, setDragPreview] = useState<MovePreview | null>(null);
  const [hudSettings, setHudSettings] = useState<HudLayerSettings>(DEFAULT_HUD_LAYER_SETTINGS);
  const [soloOverlay, setSoloOverlay] = useState<HudSoloFilter | null>(null);
  const [selectedPreset, setSelectedPreset] = useState<string>('startpos');
  const [fenInput, setFenInput] = useState<string>(() => gameState.fen);
  const [fenError, setFenError] = useState<string | null>(null);
  const [fenNotice, setFenNotice] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [fenCopied, setFenCopied] = useState(false);
  const [randomSource, setRandomSource] = useState<RandomPositionSource>('lichess-game');
  const [isLoadingRandom, setIsLoadingRandom] = useState(false);
  const [randomError, setRandomError] = useState<string | null>(null);
  const [randomMeta, setRandomMeta] = useState<RandomPositionResult | null>(null);

  // Black-box engine display & sparring toggles
  const [showEngineHints, setShowEngineHints] = useState(true);
  const [maiaAutoMove, setMaiaAutoMove] = useState(false);
  const [pendingMaiaReplyFen, setPendingMaiaReplyFen] = useState<string | null>(null);

  const [evalState, setEvalState] = useState<UciEvalSnapshot>(EMPTY_UCI_EVAL_SNAPSHOT);
  const [maiaElo, setMaiaElo] = useState<MaiaEloLevel>(1500);
  const [maiaPredictions, setMaiaPredictions] = useState<{
    fen: string | null;
    moves: MaiaMovePrediction[];
  }>({ fen: null, moves: [] });
  const [isMaiaInferring, setIsMaiaInferring] = useState(false);
  const [maiaInferenceError, setMaiaInferenceError] = useState<string | null>(null);
  const [hoveredMaiaMove, setHoveredMaiaMove] = useState<MaiaMovePrediction | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleResize = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const maxViewportBoardSizePx = useMemo(
    () =>
      computeMaxBoardSizeForViewport(viewport.width, viewport.height, showEngineHints),
    [viewport.width, viewport.height, showEngineHints],
  );
  const minBoardSizePct = useMemo(
    () => computeMinBoardSizePct(maxViewportBoardSizePx),
    [maxViewportBoardSizePx],
  );
  const effectiveBoardSizePct = clampBoardSizePct(boardSizePct, maxViewportBoardSizePx);
  const effectiveBoardSize = boardSizePctToPx(effectiveBoardSizePct, maxViewportBoardSizePx);
  const isDesktopThreeCol = viewport.width >= 1280;
  const inspectorHeight = isDesktopThreeCol ? Math.max(460, effectiveBoardSize) : 420;

  // Board cluster width = optional SF EvalBar + gap + board + gap + 1-Ply EvalBar
  const boardClusterWidth =
    effectiveBoardSize + (showEngineHints ? 46 : 0) + 50;
  const controlsContainerWidth = Math.max(
    Math.min(460, viewport.width - 32),
    boardClusterWidth,
  );

  // 1-Ply WASM telemetry analysis (once per ply, cached in state)
  useEffect(() => {
    let active = true;
    previewCacheRef.current.clear();
    setDragPreview(null);
    analyzeFen(fen)
      .then((result) => {
        if (active) setTelemetry(result);
      })
      .catch((err) => {
        console.error('[GameView] Failed to analyze FEN via telemetry engine:', err);
        if (active) setTelemetry(null);
      });
    return () => {
      active = false;
    };
  }, [fen]);

  // On-demand 0 ms WASM drag-preview diff (cached per fen + candidate UCI)
  useEffect(() => {
    if (!dragFrom || !hoveredSquare || dragFrom === hoveredSquare || !hudSettings.enabled) {
      setDragPreview(null);
      return;
    }

    const uci = buildCandidateUci(telemetry, dragFrom, hoveredSquare);
    const cacheKey = `${fen}|${uci}`;
    const cached = previewCacheRef.current.get(cacheKey);
    if (cached) {
      setDragPreview(cached);
      return;
    }

    let active = true;
    previewMove(fen, uci)
      .then((result) => {
        if (!active) return;
        if (result) {
          previewCacheRef.current.set(cacheKey, result);
        }
        setDragPreview(result);
      })
      .catch((err) => {
        console.error('[GameView] Failed to preview candidate move:', err);
        if (active) setDragPreview(null);
      });

    return () => {
      active = false;
    };
  }, [fen, dragFrom, hoveredSquare, telemetry, hudSettings.enabled]);

  const { getUciClient, getMaiaClient } = engines;
  const uciStatus = engines.uci.status;
  const uciVersion = engines.uci.version;
  const maiaStatus = engines.maia.status;
  const maiaVersion = engines.maia.version;
  const uciTargetDepth = clampUciSearchDepth(engines.uciSearchDepth, DEFAULT_UCI_SEARCH_DEPTH);
  const moveHistoryKey = uciMoves.join(' ');

  // Live streaming UCI evaluation for the left SF Eval Bar (paused while hints are hidden)
  useEffect(() => {
    const uciClient = getUciClient();

    if (!showEngineHints) {
      uciClient?.stop();
      setEvalState((prev) => ({ ...prev, isSearching: false }));
      return;
    }

    if (uciStatus !== 'ready' || !uciClient || !uciClient.isReady) {
      setEvalState(EMPTY_UCI_EVAL_SNAPSHOT);
      return;
    }

    if (terminalOutcome !== null) {
      uciClient.stop();
      setEvalState({
        ...EMPTY_UCI_EVAL_SNAPSHOT,
        targetDepth: uciTargetDepth,
        terminalOutcome,
      });
      return;
    }

    let active = true;
    const activeTurn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const searchMoves = moveHistoryKey ? moveHistoryKey.split(' ') : [];
    const timeoutMs = Math.max(25_000, uciTargetDepth * 3_000);

    setEvalState((prev) => ({
      ...prev,
      isSearching: true,
      terminalOutcome: null,
      depth: null,
      targetDepth: uciTargetDepth,
    }));

    uciClient
      .analyzeFen(rootFen, {
        depth: uciTargetDepth,
        moves: searchMoves,
        clearHash: true,
        timeoutMs,
        onInfo: (info) => {
          if (!active) return;
          if (info.scoreCp === undefined && info.scoreMate === undefined) return;
          setEvalState((prev) =>
            applyUciScoreToSnapshot(prev, activeTurn, {
              scoreCp: info.scoreCp,
              scoreMate: info.scoreMate,
              depth: info.depth ?? prev.depth,
              targetDepth: uciTargetDepth,
              bestMove: info.pv[0] ?? prev.bestMove,
              isSearching: true,
            }),
          );
        },
      })
      .then((res) => {
        if (!active || res.aborted) return;
        const topLine = res.lines[0];
        setEvalState((prev) => {
          if (!topLine) {
            return {
              ...prev,
              targetDepth: uciTargetDepth,
              bestMove: res.bestMove ?? prev.bestMove,
              isSearching: false,
            };
          }
          return applyUciScoreToSnapshot(prev, activeTurn, {
            scoreCp: topLine.scoreCp,
            scoreMate: topLine.scoreMate,
            depth: topLine.depth ?? prev.depth,
            targetDepth: uciTargetDepth,
            bestMove: res.bestMove ?? topLine.pv[0] ?? prev.bestMove,
            isSearching: false,
          });
        });
      })
      .catch((err) => {
        console.error('[GameView] UCI evaluation search failed:', err);
        if (active) {
          setEvalState((prev) => ({ ...prev, isSearching: false }));
        }
      });

    return () => {
      active = false;
      uciClient.stop();
    };
  }, [
    showEngineHints,
    rootFen,
    moveHistoryKey,
    fen,
    terminalOutcome,
    uciTargetDepth,
    getUciClient,
    uciStatus,
    uciVersion,
  ]);

  // Top 5 Maia-2 move predictions (runs when hints are shown OR auto-move needs a reply)
  useEffect(() => {
    setHoveredMaiaMove(null);

    if (maiaStatus !== 'ready' || isGameOver) {
      setMaiaPredictions({ fen: null, moves: [] });
      setIsMaiaInferring(false);
      setMaiaInferenceError(null);
      return;
    }

    const needsInference =
      showEngineHints || (maiaAutoMove && pendingMaiaReplyFen === fen);
    if (!needsInference) {
      setIsMaiaInferring(false);
      return;
    }

    const maiaClient = getMaiaClient();
    if (!maiaClient || !maiaClient.isReady) {
      setMaiaPredictions({ fen: null, moves: [] });
      setIsMaiaInferring(false);
      return;
    }

    let active = true;
    const requestedFen = fen;
    setIsMaiaInferring(true);
    setMaiaInferenceError(null);

    maiaClient
      .predictTopMoves(requestedFen, maiaElo, maiaElo, 5)
      .then((result) => {
        if (!active) return;
        setMaiaPredictions({ fen: requestedFen, moves: result.moves });
        setIsMaiaInferring(false);
      })
      .catch((err) => {
        if (!active) return;
        setMaiaInferenceError(err instanceof Error ? err.message : String(err));
        setMaiaPredictions({ fen: null, moves: [] });
        setIsMaiaInferring(false);
      });

    return () => {
      active = false;
    };
  }, [
    fen,
    maiaElo,
    isGameOver,
    showEngineHints,
    maiaAutoMove,
    pendingMaiaReplyFen,
    getMaiaClient,
    maiaStatus,
    maiaVersion,
  ]);

  const commitGameState = useCallback((next: GamePositionState) => {
    gameStateRef.current = next;
    setGameState(next);
    setFenInput(next.fen);
    setFenError(null);
    setMoveError(null);
  }, []);

  // Automatically play Maia's top predicted reply after a manual user move
  useEffect(() => {
    const readyToReply = shouldTriggerMaiaAutoReply({
      autoMoveEnabled: maiaAutoMove,
      pendingReplyFen: pendingMaiaReplyFen,
      currentFen: fen,
      predictionsFen: maiaPredictions.fen,
      isGameOver,
      maiaStatus,
      movesCount: maiaPredictions.moves.length,
    });

    if (!readyToReply) return;

    const replyMove = pickMaiaAutoReplyMove(maiaPredictions.moves);
    if (!replyMove) return;

    const expectedFen = pendingMaiaReplyFen;
    const timer = window.setTimeout(() => {
      const latest = gameStateRef.current;
      if (latest.fen !== expectedFen) return;

      const transition = applyMoveToState(latest, {
        from: replyMove.from,
        to: replyMove.to,
        promotion: replyMove.promotion ?? 'q',
      });
      setPendingMaiaReplyFen(null);

      if (!transition.ok) {
        if (transition.kind === 'error') {
          console.error('[GameView] Maia auto-reply failed:', transition.message);
          setMoveError(`Maia auto-reply failed: ${transition.message}`);
        } else {
          console.warn('[GameView] Maia suggested an illegal reply move:', replyMove.uci);
          setMoveError(`Maia suggested an illegal reply (${replyMove.san}).`);
        }
        return;
      }

      setHoveredMaiaMove(null);
      setDragFrom(null);
      setDragPreview(null);
      setFenNotice(null);
      commitGameState(transition.state);
    }, MAIA_AUTO_REPLY_DELAY_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    maiaAutoMove,
    pendingMaiaReplyFen,
    fen,
    maiaPredictions,
    isGameOver,
    maiaStatus,
    commitGameState,
  ]);

  const isMaiaAutoReplying =
    maiaAutoMove && !isGameOver && pendingMaiaReplyFen !== null && pendingMaiaReplyFen === fen;

  const currentMaiaMoves = maiaPredictions.fen === fen ? maiaPredictions.moves : [];

  const boardModel = useMemo(
    () => buildMinotaurBoardModel(telemetry, orientation),
    [telemetry, orientation],
  );
  const movesByFrom = useMemo(() => buildMovesByFromSquare(telemetry), [telemetry]);
  const activeDragMoves = useMemo(
    () => (dragFrom ? movesByFrom.get(dragFrom) : undefined),
    [dragFrom, movesByFrom],
  );
  const newlyHangingSet = useMemo(() => {
    if (!dragPreview?.legal) return new Set<string>();
    return new Set(dragPreview.newly_hanging);
  }, [dragPreview]);

  const overlayLines = useMemo<HudOverlayLine[]>(() => {
    const lines: HudOverlayLine[] = [];

    if (showEngineHints && hoveredMaiaMove) {
      lines.push({
        id: `maia-arrow-${hoveredMaiaMove.uci}`,
        from: hoveredMaiaMove.from,
        to: hoveredMaiaMove.to,
        color: '#38bdf8',
        kind: 'arrow',
        opacity: 0.9,
        strokeWidth: 14,
      });
    }

    if (soloOverlay !== null) {
      return lines;
    }

    if (dragFrom && hoveredSquare && dragFrom !== hoveredSquare) {
      lines.push(...buildDragPreviewLines(dragFrom, hoveredSquare, dragPreview, hudSettings));
    } else if (!dragFrom && hoveredSquare) {
      lines.push(...buildHoverLines(telemetry, hoveredSquare, hudSettings, orientation));
    }

    return lines;
  }, [
    showEngineHints,
    dragFrom,
    hoveredSquare,
    hoveredMaiaMove,
    dragPreview,
    telemetry,
    hudSettings,
    orientation,
    soloOverlay,
  ]);

  const sdfWashMode = resolveSdfWashMode(hudSettings, soloOverlay);
  const controlSdfUrl = useMemo(
    () =>
      boardModel ? buildSdfWashDataUrl(boardModel.sdfSamples, orientation, sdfWashMode) : null,
    [boardModel, orientation, sdfWashMode],
  );

  const renderSquareUnderlay = useCallback(
    (square: string) => (
      <SquareUnderlay
        {...buildSquareUnderlayProps({
          square,
          boardOrientation: orientation,
          sdfWashUrl: controlSdfUrl,
          ambient: boardModel?.squares.get(square),
          settings: hudSettings,
          soloFilter: soloOverlay,
          isHovered: hoveredSquare === square,
          isNewlyHangingInDrag: newlyHangingSet.has(square),
        })}
      />
    ),
    [
      orientation,
      controlSdfUrl,
      boardModel,
      hudSettings,
      soloOverlay,
      hoveredSquare,
      newlyHangingSet,
    ],
  );

  const renderSquareOverlay = useCallback(
    (square: string) => (
      <SquareOverlay
        {...buildSquareOverlayProps({
          ambient: boardModel?.squares.get(square),
          settings: hudSettings,
          soloFilter: soloOverlay,
          legalMoveTarget: activeDragMoves?.get(square),
          isDragHoveredTarget:
            dragFrom !== null && hoveredSquare === square && dragFrom !== square,
          dragPreview,
        })}
      />
    ),
    [boardModel, hudSettings, soloOverlay, activeDragMoves, dragFrom, hoveredSquare, dragPreview],
  );

  const loadPositionFen = useCallback(
    (
      nextFen: string,
      presetId: string,
      meta: RandomPositionResult | null = null,
    ): { ok: true } | { ok: false; error: string } => {
      const loaded = createGamePositionState(nextFen);
      if (!loaded.ok) {
        console.error('[GameView] Failed to load position FEN:', loaded.error);
        return { ok: false, error: loaded.error };
      }

      const combinedNotes = [
        ...(meta?.sanitizedNotes ?? []),
        ...loaded.sanitizedNotes,
      ].filter((note, idx, arr) => arr.indexOf(note) === idx);

      setSelectedPreset(presetId);
      setRandomMeta(meta);
      setRandomError(null);
      setPendingMaiaReplyFen(null);
      setHoveredMaiaMove(null);
      setDragFrom(null);
      setDragPreview(null);
      setHoveredSquare(null);
      setFenNotice(
        combinedNotes.length > 0 ? `Auto-corrected FEN: ${combinedNotes.join('; ')}.` : null,
      );
      commitGameState(loaded.state);
      return { ok: true };
    },
    [commitGameState],
  );

  const handleMoveDrop = (sourceSquare: string, targetSquare: string): boolean => {
    const transition = applyMoveToState(gameStateRef.current, {
      from: sourceSquare,
      to: targetSquare,
      promotion: 'q',
    });

    if (!transition.ok) {
      if (transition.kind === 'error') {
        console.error('[GameView] Unexpected error executing drop move:', transition.message);
        setMoveError(`Could not execute move: ${transition.message}`);
      }
      return false;
    }

    const nextIsOver = transition.state.terminalOutcome !== null;
    setPendingMaiaReplyFen(maiaAutoMove && !nextIsOver ? transition.state.fen : null);
    setHoveredMaiaMove(null);
    setDragPreview(null);
    setFenNotice(null);
    commitGameState(transition.state);
    return true;
  };

  const handlePlayMaiaMove = (move: MaiaMovePrediction) => {
    const transition = applyMoveToState(gameStateRef.current, {
      from: move.from,
      to: move.to,
      promotion: move.promotion ?? 'q',
    });

    if (!transition.ok) {
      if (transition.kind === 'error') {
        console.error('[GameView] Unexpected error playing Maia move:', transition.message);
        setMoveError(`Could not play ${move.san}: ${transition.message}`);
      }
      return;
    }

    setPendingMaiaReplyFen(null);
    setHoveredMaiaMove(null);
    setDragFrom(null);
    setDragPreview(null);
    setFenNotice(null);
    commitGameState(transition.state);
  };

  const handleUndo = () => {
    const result = undoMoveInState(gameStateRef.current);
    if (!result.ok) {
      if (result.kind === 'error') {
        console.error('[GameView] Unexpected error undoing move:', result.message);
        setMoveError(`Could not undo move: ${result.message}`);
      }
      return;
    }

    setPendingMaiaReplyFen(null);
    setHoveredMaiaMove(null);
    setDragFrom(null);
    setDragPreview(null);
    setFenNotice(null);
    commitGameState(result.state);
  };

  const handleReset = () => {
    const initial = createInitialGamePositionState();
    setSelectedPreset('startpos');
    setRandomMeta(null);
    setRandomError(null);
    setPendingMaiaReplyFen(null);
    setHoveredMaiaMove(null);
    setDragFrom(null);
    setDragPreview(null);
    setHoveredSquare(null);
    setFenNotice(null);
    commitGameState(initial);
  };

  const handleSelectPreset = (presetId: string) => {
    const preset = TELEMETRY_PRESET_POSITIONS.find((p) => p.id === presetId);
    if (!preset) return;
    const loaded = loadPositionFen(preset.fen, preset.id, null);
    if (!loaded.ok) {
      setMoveError(`Failed to load preset "${preset.label}": ${loaded.error}`);
    }
  };

  const handleLoadCustomFen = (e?: FormEvent) => {
    e?.preventDefault();
    const loaded = loadPositionFen(fenInput, 'custom', null);
    if (!loaded.ok) {
      setFenError(loaded.error);
    }
  };

  const handleCopyFen = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(fen).then(() => {
      setFenCopied(true);
      window.setTimeout(() => setFenCopied(false), 1200);
    });
  };

  const handleLoadRandomPosition = async () => {
    setIsLoadingRandom(true);
    setRandomError(null);
    try {
      const result = await fetchRandomPosition(randomSource);
      const loaded = loadPositionFen(result.fen, 'custom', result);
      if (!loaded.ok) {
        setRandomError(loaded.error);
      }
    } catch (err) {
      setRandomError(err instanceof Error ? err.message : 'Failed to fetch random position.');
    } finally {
      setIsLoadingRandom(false);
    }
  };

  const handleBoardColorsChange = useCallback((next: BoardColors) => {
    setBoardColors(next);
    saveBoardColors(next);
  }, []);

  const handleToggleEngineHints = (next: boolean) => {
    setShowEngineHints(next);
    if (!next) {
      setHoveredMaiaMove(null);
    }
  };

  const handleToggleMaiaAutoMove = (next: boolean) => {
    setMaiaAutoMove(next);
    if (!next) {
      setPendingMaiaReplyFen(null);
    } else if (engines.maia.status === 'idle') {
      void engines.loadMaia();
    }
  };

  const handleCommitBoardSizePct = useCallback(
    (nextPct: number) => {
      const clamped = clampBoardSizePct(nextPct, maxViewportBoardSizePx);
      setBoardSizePct(clamped);
      saveBoardSizePct(clamped);
    },
    [maxViewportBoardSizePx],
  );

  const handleResizePointerDown = (e: ReactPointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    resizeDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startSize: effectiveBoardSize,
    };
    setIsResizingBoard(true);
  };

  const handleResizePointerMove = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const nextPct = computeResizedBoardSizePct(
      drag.startSize,
      e.clientX - drag.startX,
      e.clientY - drag.startY,
      maxViewportBoardSizePx,
    );
    setBoardSizePct(nextPct);
  };

  const handleResizePointerEnd = (e: ReactPointerEvent<HTMLButtonElement>) => {
    const drag = resizeDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const finalPct = computeResizedBoardSizePct(
      drag.startSize,
      e.clientX - drag.startX,
      e.clientY - drag.startY,
      maxViewportBoardSizePx,
    );
    resizeDragRef.current = null;
    setIsResizingBoard(false);
    setBoardSizePct(finalPct);
    saveBoardSizePct(finalPct);
  };

  const handleResizeKeyDown = (e: ReactKeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      handleCommitBoardSizePct(effectiveBoardSizePct + BOARD_SIZE_PCT_STEP);
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      handleCommitBoardSizePct(effectiveBoardSizePct - BOARD_SIZE_PCT_STEP);
    } else if (e.key === 'Home') {
      e.preventDefault();
      handleCommitBoardSizePct(minBoardSizePct);
    } else if (e.key === 'End') {
      e.preventDefault();
      handleCommitBoardSizePct(100);
    }
  };

  const activePositionLabel =
    selectedPreset === 'custom'
      ? (randomMeta?.label ?? 'Custom FEN')
      : (TELEMETRY_PRESET_POSITIONS.find((p) => p.id === selectedPreset)?.label ?? 'Startpos');

  // Derive generic EvalBar props for both flanking vertical meters
  const uciBarTooltip =
    engines.uci.status === 'error'
      ? `UCI engine error: ${engines.uci.error ?? 'Failed to load'}. Click to retry.`
      : engines.uci.status === 'idle'
        ? 'No UCI engine loaded. Click to load UCI engine.'
        : engines.uci.status === 'loading'
          ? 'Loading UCI evaluation engine'
          : `Position evaluation ${formatEvalScore(evalState)}${evalState.depth ? ` at depth ${evalState.depth}` : ''}`;

  const onePlySnapshot = telemetry ? telemetryToEvalSnapshot(telemetry) : EMPTY_EVAL_SNAPSHOT;
  const onePlyDeltaCp =
    telemetry && dragPreview?.legal ? dragPreview.summary_delta.total_1ply_cp : null;
  const onePlyPreviewSnapshot =
    telemetry && onePlyDeltaCp !== null
      ? telemetryToEvalSnapshot(telemetry, telemetry.summary.total_1ply_cp + onePlyDeltaCp)
      : null;
  const onePlyPreviewDelta: EvalBarDeltaBadge | null =
    onePlyDeltaCp !== null
      ? {
          text: formatSignedCp(onePlyDeltaCp),
          tone: onePlyDeltaCp > 0 ? 'positive' : onePlyDeltaCp < 0 ? 'negative' : 'neutral',
        }
      : null;
  const onePlyTooltip = telemetry
    ? [
        `1-Ply Evaluation: ${formatEvalScore(onePlySnapshot)} (${formatSignedCp(telemetry.summary.total_1ply_cp)} cp)`,
        `MAT ${formatSignedCp(telemetry.summary.material_cp)}`,
        `POS ${formatSignedCp(telemetry.summary.positional_total_cp)}`,
        `KNG ${formatSignedCp(telemetry.summary.king_safety_cp)}`,
        `SEE ${formatSignedCp(telemetry.summary.tactical_see_adjustment_cp)}`,
      ].join(' · ')
    : 'Loading 1-ply static evaluation';

  return (
    <div className="flex flex-col items-center gap-4 xl:flex-row xl:items-start xl:justify-center xl:gap-5">
      {/* Container 1 (Left): Black-Box Engines (Stockfish/UCI + Maia-2 + Visibility & Auto-Move Toggles) */}
      <aside
        aria-label="Black-Box Engines"
        className="w-full max-w-[640px] rounded-xl border border-neutral-800 bg-neutral-900/75 p-4 text-sm xl:w-[268px] xl:max-w-none xl:shrink-0 2xl:w-72"
      >
        <h2 className="text-xs font-semibold tracking-tight text-neutral-100">
          Black-Box Engines
        </h2>

        <div className="mt-3 space-y-3">
          <ToggleSwitch
            id="toggle-engine-hints"
            label="SF Eval & Maia Hints"
            description="Show Stockfish bar and move probabilities"
            checked={showEngineHints}
            onChange={handleToggleEngineHints}
          />
          <ToggleSwitch
            id="toggle-maia-auto-move"
            label="Maia Auto-Move"
            description="Play Maia's reply after your manual move"
            checked={maiaAutoMove}
            onChange={handleToggleMaiaAutoMove}
          />
        </div>

        <div className="my-3.5 border-t border-neutral-800/90" />

        <div className="space-y-2">
          <h3 className="text-xs font-semibold tracking-tight text-neutral-300">
            Stockfish / UCI
          </h3>
          <UciEngineNotice
            uciStatus={engines.uci.status}
            uciLabel={engines.uci.label}
            uciError={engines.uci.error}
            evalState={evalState}
            hideEvalScore={!showEngineHints}
            onLoadUci={() => void engines.loadUci()}
            onOpenEngines={onOpenEngines}
          />
        </div>

        <div className="my-3.5 border-t border-neutral-800/90" />

        <MaiaMovesPanel
          maiaStatus={engines.maia.status}
          maiaLabel={engines.maia.label}
          maiaError={engines.maia.error}
          elo={maiaElo}
          onEloChange={setMaiaElo}
          moves={currentMaiaMoves}
          isInferring={isMaiaInferring}
          inferenceError={maiaInferenceError}
          isGameOver={isGameOver}
          gameOverReason={gameOverReason}
          showProbabilities={showEngineHints}
          isAutoReplying={isMaiaAutoReplying}
          hoveredMoveUci={hoveredMaiaMove?.uci ?? null}
          onHoverMove={setHoveredMaiaMove}
          onPlayMove={handlePlayMaiaMove}
          onLoadMaia={() => void engines.loadMaia()}
          onOpenEngines={onOpenEngines}
        />
      </aside>

      {/* Container 2 (Center): Aligned SF EvalBar + Resizable Chessboard + Aligned 1-Ply EvalBar + Collapsible Position & Controls */}
      <div className="flex w-full flex-col items-center gap-3 xl:w-auto xl:shrink-0">
        {/* Board + flanking height-aligned evaluation bars */}
        <div
          className="flex items-stretch justify-center gap-2 sm:gap-2.5"
          style={{ height: effectiveBoardSize }}
        >
          {showEngineHints && (
            <EvalBar
              boardOrientation={orientation}
              snapshot={evalState}
              status={engines.uci.status}
              unloadedLabel="NO UCI"
              tooltip={uciBarTooltip}
              onUnloadedClick={() => void engines.loadUci()}
            />
          )}

          <div
            className="relative shrink-0"
            style={{ width: effectiveBoardSize, height: effectiveBoardSize }}
          >
            <ChessBoardView
              position={fen}
              boardOrientation={orientation}
              boardColors={boardColors}
              hudLines={overlayLines}
              renderSquareUnderlay={renderSquareUnderlay}
              renderSquareOverlay={renderSquareOverlay}
              onMoveDrop={handleMoveDrop}
              onDragStart={(sq) => {
                setSoloOverlay(null);
                setDragFrom(sq);
              }}
              onDragCancel={() => {
                setDragFrom(null);
                setDragPreview(null);
              }}
              onSquareHover={(sq) => {
                if (sq !== null) {
                  setSoloOverlay(null);
                }
                setHoveredSquare(sq);
              }}
            />

            {/* Bottom-right board resize handle (drag or keyboard, double-click resets) */}
            <button
              type="button"
              role="slider"
              aria-label="Resize chessboard"
              aria-valuemin={minBoardSizePct}
              aria-valuemax={100}
              aria-valuenow={effectiveBoardSizePct}
              aria-valuetext={`${effectiveBoardSizePct}% of available space`}
              title="Drag to resize board (double-click to reset)"
              onPointerDown={handleResizePointerDown}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerEnd}
              onPointerCancel={handleResizePointerEnd}
              onDoubleClick={() => handleCommitBoardSizePct(DEFAULT_BOARD_SIZE_PCT)}
              onKeyDown={handleResizeKeyDown}
              className={`absolute -bottom-2 -right-2 z-20 flex h-5 w-5 touch-none cursor-nwse-resize items-center justify-center rounded-sm border transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-sky-400 ${
                isResizingBoard
                  ? 'border-sky-400 bg-sky-950 text-sky-200'
                  : 'border-neutral-700/90 bg-neutral-900/95 text-neutral-400 hover:border-neutral-500 hover:text-neutral-100'
              }`}
            >
              <ResizeCornerIcon />
            </button>

            {isResizingBoard && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute bottom-3 right-3 z-20 rounded-md border border-neutral-700/90 bg-neutral-950/90 px-2 py-0.5 font-mono text-[11px] font-medium tabular-nums text-neutral-100 shadow-lg"
              >
                {effectiveBoardSizePct}%
              </div>
            )}
          </div>

          {/* 1-Ply Static + SEE Eval Bar strictly aligned to the right edge and height of the board */}
          <EvalBar
            boardOrientation={orientation}
            snapshot={onePlySnapshot}
            status={telemetry ? 'ready' : 'loading'}
            previewSnapshot={onePlyPreviewSnapshot}
            previewDelta={onePlyPreviewDelta}
            tag="1-PLY"
            accent="sky"
            tooltip={onePlyTooltip}
          />
        </div>

        {/* Container 3 (Under Board): Collapsible Position & Controls */}
        <section
          aria-label="Position and controls"
          className="max-w-full rounded-xl border border-neutral-800 bg-neutral-900/75 text-xs"
          style={{ width: controlsContainerWidth }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
            <button
              type="button"
              onClick={() => setIsControlsOpen((open) => !open)}
              aria-expanded={isControlsOpen}
              aria-controls="position-controls-panel"
              className="flex min-w-0 items-center gap-2 rounded-md py-1 pr-2 text-left transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-400"
            >
              <ChevronIcon open={isControlsOpen} />
              <span className="whitespace-nowrap font-semibold text-neutral-100">
                Position & Controls
              </span>
              <span className="hidden items-center gap-1.5 truncate text-[11px] text-neutral-400 sm:inline-flex">
                <span aria-hidden="true">·</span>
                <span className="font-mono">
                  {turn === 'w' ? 'White' : 'Black'}
                  {isGameOver ? ' (Over)' : ''}
                </span>
                <span aria-hidden="true">·</span>
                <span className="max-w-[140px] truncate">{activePositionLabel}</span>
              </span>
            </button>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={moveCount === 0}
                className="whitespace-nowrap rounded-md border border-neutral-800 bg-neutral-800/80 px-2.5 py-1 text-xs font-medium text-neutral-100 transition-colors hover:bg-neutral-700 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-400"
              >
                Undo
              </button>
              <button
                type="button"
                onClick={() =>
                  setOrientation((prev) => (prev === 'white' ? 'black' : 'white'))
                }
                className="whitespace-nowrap rounded-md border border-neutral-800 bg-neutral-800/80 px-2.5 py-1 text-xs font-medium text-neutral-100 transition-colors hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-400"
              >
                Flip
              </button>
              <button
                type="button"
                onClick={handleReset}
                className="whitespace-nowrap rounded-md border border-neutral-800 bg-neutral-800/80 px-2.5 py-1 text-xs font-medium text-neutral-100 transition-colors hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-400"
              >
                Reset
              </button>
              <BoardColorPicker colors={boardColors} onChange={handleBoardColorsChange} />
            </div>
          </div>

          {moveError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 border-t border-rose-500/30 bg-rose-950/40 px-3 py-1.5 text-[11px] text-rose-200"
            >
              <span className="min-w-0 break-words">{moveError}</span>
              <button
                type="button"
                onClick={() => setMoveError(null)}
                className="shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium text-rose-300 transition-colors hover:bg-rose-900/50 hover:text-rose-100"
              >
                Dismiss
              </button>
            </div>
          )}

          {isControlsOpen && (
            <div
              id="position-controls-panel"
              className="grid gap-4 border-t border-neutral-800/80 p-3.5 sm:grid-cols-2 sm:p-4"
            >
              {/* Left column: Preset + Custom FEN/EPD */}
              <div className="space-y-3">
                <div className="space-y-1">
                  <label
                    htmlFor="position-preset-select"
                    className="block text-[11px] font-medium text-neutral-400"
                  >
                    Position Preset
                  </label>
                  <select
                    id="position-preset-select"
                    aria-label="Load test position"
                    value={selectedPreset}
                    onChange={(e) => handleSelectPreset(e.target.value)}
                    className="w-full rounded-md border border-neutral-700 bg-neutral-950 px-2.5 py-1.5 text-xs text-neutral-200 focus-visible:outline-2 focus-visible:outline-neutral-400"
                  >
                    {selectedPreset === 'custom' && (
                      <option value="custom">
                        {randomMeta ? randomMeta.label : 'Custom FEN'}
                      </option>
                    )}
                    {TELEMETRY_PRESET_POSITIONS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <form onSubmit={handleLoadCustomFen} className="space-y-1.5">
                  <label
                    htmlFor="fen-input"
                    className="block text-[11px] font-medium text-neutral-400"
                  >
                    FEN / EPD
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="fen-input"
                      type="text"
                      value={fenInput}
                      onChange={(e) => {
                        setFenInput(e.target.value);
                        if (fenError) setFenError(null);
                      }}
                      spellCheck={false}
                      placeholder="Paste any FEN or 4-field EPD…"
                      className="min-w-0 flex-1 rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 font-mono text-[11px] text-neutral-200 focus-visible:outline-2 focus-visible:outline-neutral-400"
                    />
                    <button
                      type="submit"
                      className="whitespace-nowrap rounded-md border border-neutral-700 bg-neutral-800 px-2.5 py-1 text-xs font-medium text-neutral-100 transition-colors hover:bg-neutral-700 focus-visible:outline-2 focus-visible:outline-neutral-400"
                    >
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={handleCopyFen}
                      title="Copy current FEN"
                      className="whitespace-nowrap rounded-md border border-neutral-800 bg-neutral-900 px-2 py-1 text-xs text-neutral-300 transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-neutral-400"
                    >
                      {fenCopied ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  {fenError && (
                    <p role="alert" className="text-[11px] text-rose-400">
                      {fenError}
                    </p>
                  )}
                  {!fenError && fenNotice && (
                    <p role="status" className="text-[11px] text-neutral-400">
                      {fenNotice}
                    </p>
                  )}
                </form>
              </div>

              {/* Right column: 3-source Random Position + Board Size slider */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-neutral-400">
                      Random Position
                    </span>
                    <div
                      role="group"
                      aria-label="Random position source"
                      className="inline-flex rounded-md border border-neutral-800 bg-neutral-950 p-0.5"
                    >
                      {RANDOM_POSITION_SOURCES.map((src) => {
                        const active = randomSource === src.id;
                        return (
                          <button
                            key={src.id}
                            type="button"
                            title={src.description}
                            onClick={() => {
                              setRandomSource(src.id);
                              setRandomError(null);
                            }}
                            className={`rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
                              active
                                ? 'bg-neutral-700 text-neutral-100'
                                : 'text-neutral-400 hover:text-neutral-200'
                            }`}
                          >
                            {src.shortLabel}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleLoadRandomPosition()}
                    disabled={isLoadingRandom}
                    className="w-full whitespace-nowrap rounded-lg border border-sky-800/70 bg-sky-950/60 px-3 py-1.5 text-xs font-medium text-sky-200 transition-colors hover:bg-sky-900/60 disabled:cursor-wait disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400"
                  >
                    {isLoadingRandom
                      ? 'Fetching position…'
                      : `Random (${RANDOM_POSITION_SOURCES.find((s) => s.id === randomSource)?.shortLabel ?? 'Position'})`}
                  </button>

                  {randomMeta && (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-neutral-800/80 bg-neutral-950/70 px-2 py-1 text-[11px] text-neutral-300">
                      <span
                        className="truncate"
                        title={`${randomMeta.label} · ${randomMeta.detail}`}
                      >
                        <strong className="font-medium text-neutral-200">
                          {randomMeta.label}
                        </strong>
                        {randomMeta.detail ? ` · ${randomMeta.detail}` : ''}
                      </span>
                      {randomMeta.externalUrl && (
                        <a
                          href={randomMeta.externalUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="shrink-0 text-sky-400 hover:underline"
                        >
                          Open
                        </a>
                      )}
                    </div>
                  )}
                  {randomError && (
                    <p role="alert" className="text-[11px] text-rose-400">
                      {randomError}
                    </p>
                  )}
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="board-size-slider"
                      className="text-[11px] font-medium text-neutral-400"
                    >
                      Board Size
                    </label>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] tabular-nums text-neutral-300">
                        {effectiveBoardSizePct}%
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCommitBoardSizePct(DEFAULT_BOARD_SIZE_PCT)}
                        disabled={
                          effectiveBoardSizePct ===
                          clampBoardSizePct(DEFAULT_BOARD_SIZE_PCT, maxViewportBoardSizePx)
                        }
                        className="rounded px-1.5 py-0.5 text-[10px] font-medium text-neutral-400 transition-colors hover:bg-neutral-800 hover:text-neutral-200 disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        Default
                      </button>
                    </div>
                  </div>
                  <input
                    id="board-size-slider"
                    type="range"
                    min={minBoardSizePct}
                    max={100}
                    step={1}
                    value={effectiveBoardSizePct}
                    onChange={(e) =>
                      handleCommitBoardSizePct(Number.parseInt(e.target.value, 10))
                    }
                    className="w-full cursor-pointer accent-sky-400"
                  />
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Container 4 (Right): Fixed-size 1-Ply Telemetry HUD Inspector ONLY (never shifts size) */}
      <aside
        aria-label="1-Ply Telemetry Inspector"
        className="flex w-full max-w-[640px] flex-col overflow-hidden rounded-xl border border-neutral-800 bg-neutral-900/75 p-4 text-sm sm:p-5 xl:w-[320px] xl:max-w-none xl:shrink-0 2xl:w-[344px]"
        style={{ height: inspectorHeight }}
      >
        <MinotaurInspectorPanel
          boardModel={boardModel}
          boardOrientation={orientation}
          hoveredSquare={hoveredSquare}
          dragFrom={dragFrom}
          dragPreview={dragPreview}
          settings={hudSettings}
          onSettingsChange={setHudSettings}
          soloOverlay={soloOverlay}
          onSoloOverlayChange={setSoloOverlay}
        />
      </aside>
    </div>
  );
}
