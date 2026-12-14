import type { MovePreview } from '@minotaur-chess/telemetry';
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'react';
import { pickMaiaAutoReplyMove, shouldTriggerMaiaAutoReply } from '../game/boardLayout';
import { buildCandidateUci } from '../game/fenUtils';
import { getActiveDragFrom, getActiveHoveredSquare } from '../minotaur/interactionFsm';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';
import { clampUciSearchDepth, DEFAULT_UCI_SEARCH_DEPTH } from './engineConfig';
import { applyUciScoreToSnapshot, EMPTY_UCI_EVAL_SNAPSHOT } from './engineTypes';
import { analyzeFen, previewMove, resetTelemetryWasmCache } from './telemetryRuntime';
import { useEngineRuntime } from './useEngineRuntime';

const MAIA_AUTO_REPLY_DELAY_MS = 320;

export interface EngineCommands {
  loadUci: (overrideJsUrl?: string, overrideWasmUrl?: string) => Promise<string | null>;
  loadMaia: (overrideModelUrl?: string, overrideOnnxWasmBaseUrl?: string) => Promise<unknown>;
  disposeEngines: () => void;
  resetTelemetryCache: () => void;
  toggleMaiaAutoMove: (next: boolean) => void;
}

const NOOP_COMMANDS: EngineCommands = {
  loadUci: async () => null,
  loadMaia: async () => null,
  disposeEngines: () => {},
  resetTelemetryCache: () => {},
  toggleMaiaAutoMove: () => {},
};

const EngineCommandsContext = createContext<EngineCommands>(NOOP_COMMANDS);

export function useEngineCommands(): EngineCommands {
  return useContext(EngineCommandsContext);
}

/**
 * Headless root engine runtime bridge mounted ONCE above FlexLayout.
 * Runs 1-ply telemetry WASM, UCI Web Worker streaming, and Maia-2 inference + auto-reply
 * independently of panel lifecycles so closing/dragging/switching layouts never kills engines.
 */
export function EngineRuntimeProvider({ children }: { children: ReactNode }) {
  const storeApi = useWorkbenchStoreApi();
  const engineConfig = useWorkbenchStore((s) => s.engineConfig);
  const configRevision = useWorkbenchStore((s) => s.configRevision);
  const fen = useWorkbenchStore((s) => s.game.fen);
  const rootFen = useWorkbenchStore((s) => s.game.rootFen);
  const uciMoves = useWorkbenchStore((s) => s.game.uciMoves);
  const terminalOutcome = useWorkbenchStore((s) => s.game.terminalOutcome);
  const telemetry = useWorkbenchStore((s) => s.telemetry);
  const telemetryFen = useWorkbenchStore((s) => s.telemetryFen);
  const hudEnabled = useWorkbenchStore((s) => s.hudConfig.enabled);
  const dragDiffEnabled = useWorkbenchStore(
    (s) => s.hudConfig.techniques['dynamic.dragDiff']?.enabled ?? true,
  );
  const dragFrom = useWorkbenchStore((s) => getActiveDragFrom(s.interaction));
  const dragHoveredSquare = useWorkbenchStore((s) =>
    getActiveDragFrom(s.interaction) ? getActiveHoveredSquare(s.interaction) : null,
  );
  const showEngineHints = useWorkbenchStore((s) => s.showEngineHints);
  const maiaAutoMove = useWorkbenchStore((s) => s.maiaAutoMove);
  const pendingMaiaReplyFen = useWorkbenchStore((s) => s.pendingMaiaReplyFen);
  const maiaElo = useWorkbenchStore((s) => s.maiaElo);
  const maiaPredictions = useWorkbenchStore((s) => s.maiaPredictions);

  const engines = useEngineRuntime(engineConfig);
  const previewCacheRef = useRef<Map<string, MovePreview>>(new Map());
  const prevConfigRevRef = useRef(configRevision);

  const isGameOver = terminalOutcome !== null;
  const moveHistoryKey = uciMoves.join(' ');
  const uciTargetDepth = clampUciSearchDepth(engines.uciSearchDepth, DEFAULT_UCI_SEARCH_DEPTH);

  // Dispose engines & reset telemetry WASM cache whenever URL config revision bumps.
  useEffect(() => {
    if (prevConfigRevRef.current !== configRevision) {
      prevConfigRevRef.current = configRevision;
      engines.disposeEngines();
      resetTelemetryWasmCache();
      previewCacheRef.current.clear();
    }
  }, [configRevision, engines]);

  // Mirror engine load channels into store so any panel/widget can read status reactively.
  useEffect(() => {
    storeApi.getState().setUciChannel(engines.uci);
  }, [engines.uci, storeApi]);

  useEffect(() => {
    storeApi.getState().setMaiaChannel(engines.maia);
  }, [engines.maia, storeApi]);

  // 1. 1-Ply Telemetry WASM analysis (once per ply)
  useEffect(() => {
    void configRevision;
    let active = true;
    previewCacheRef.current.clear();
    storeApi.getState().setDragPreview(null);

    const requestedFen = fen;
    analyzeFen(requestedFen)
      .then((result) => {
        if (active) {
          storeApi.getState().setTelemetry(result, requestedFen);
        }
      })
      .catch((err) => {
        console.error('[EngineControllers] Failed to analyze FEN via telemetry WASM:', err);
        if (active) {
          storeApi.getState().setTelemetry(null, requestedFen);
        }
      });

    return () => {
      active = false;
    };
  }, [fen, configRevision, storeApi]);

  // 2. On-demand 0 ms WASM drag-preview diff (cached per fen + candidate UCI)
  useEffect(() => {
    if (
      !dragFrom ||
      !dragHoveredSquare ||
      dragFrom === dragHoveredSquare ||
      !hudEnabled ||
      !dragDiffEnabled ||
      !telemetry ||
      telemetryFen !== fen
    ) {
      storeApi.getState().setDragPreview(null);
      return;
    }

    const uci = buildCandidateUci(telemetry, dragFrom, dragHoveredSquare);
    const cacheKey = `${fen}|${uci}`;
    const cached = previewCacheRef.current.get(cacheKey);
    if (cached) {
      storeApi.getState().setDragPreview(cached);
      return;
    }

    let active = true;
    previewMove(fen, uci)
      .then((result) => {
        if (!active) return;
        if (result) {
          previewCacheRef.current.set(cacheKey, result);
        }
        storeApi.getState().setDragPreview(result);
      })
      .catch((err) => {
        console.error('[EngineControllers] Failed to preview candidate move:', err);
        if (active) {
          storeApi.getState().setDragPreview(null);
        }
      });

    return () => {
      active = false;
    };
  }, [
    fen,
    dragFrom,
    dragHoveredSquare,
    telemetry,
    telemetryFen,
    hudEnabled,
    dragDiffEnabled,
    storeApi,
  ]);

  // 3. Live streaming UCI Web Worker evaluation
  const { getUciClient, getMaiaClient } = engines;
  const uciStatus = engines.uci.status;
  const uciVersion = engines.uci.version;
  const maiaStatus = engines.maia.status;
  const maiaVersion = engines.maia.version;

  useEffect(() => {
    void uciVersion;
    const uciClient = getUciClient();

    if (!showEngineHints) {
      uciClient?.stop();
      storeApi.getState().setUciEval(EMPTY_UCI_EVAL_SNAPSHOT);
      return;
    }

    if (uciStatus !== 'ready' || !uciClient || !uciClient.isReady) {
      storeApi.getState().setUciEval(EMPTY_UCI_EVAL_SNAPSHOT);
      return;
    }

    if (terminalOutcome !== null) {
      uciClient.stop();
      storeApi.getState().setUciEval({
        ...EMPTY_UCI_EVAL_SNAPSHOT,
        fen,
        targetDepth: uciTargetDepth,
        terminalOutcome,
      });
      return;
    }

    let active = true;
    const activeTurn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const searchMoves = moveHistoryKey ? moveHistoryKey.split(' ') : [];
    const timeoutMs = Math.max(25_000, uciTargetDepth * 3_000);

    // Clear stale score from any previous FEN immediately so Disagreement Eval Bar never mixes FENs.
    storeApi.getState().setUciEval({
      ...EMPTY_UCI_EVAL_SNAPSHOT,
      fen,
      isSearching: true,
      targetDepth: uciTargetDepth,
    });

    uciClient
      .analyzeFen(rootFen, {
        depth: uciTargetDepth,
        moves: searchMoves,
        clearHash: true,
        timeoutMs,
        onInfo: (info) => {
          if (!active) return;
          if (info.scoreCp === undefined && info.scoreMate === undefined) return;
          storeApi.getState().setUciEval((prev) =>
            applyUciScoreToSnapshot(prev, activeTurn, {
              fen,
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
        storeApi.getState().setUciEval((prev) => {
          if (!topLine) {
            return {
              ...prev,
              fen,
              targetDepth: uciTargetDepth,
              bestMove: res.bestMove ?? prev.bestMove,
              isSearching: false,
            };
          }
          return applyUciScoreToSnapshot(prev, activeTurn, {
            fen,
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
        console.error('[EngineControllers] UCI evaluation search failed:', err);
        if (active) {
          storeApi.getState().setUciEval(EMPTY_UCI_EVAL_SNAPSHOT);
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
    storeApi,
  ]);

  // 4. Top 5 Maia-2 ONNX move predictions
  useEffect(() => {
    void maiaVersion;
    storeApi.getState().dispatchInteraction({ type: 'MAIA_HOVER', move: null });

    if (maiaStatus !== 'ready' || isGameOver) {
      storeApi.getState().setMaiaPredictions(null, []);
      storeApi.getState().setMaiaInferring(false);
      storeApi.getState().setMaiaInferenceError(null);
      return;
    }

    const needsInference = showEngineHints || (maiaAutoMove && pendingMaiaReplyFen === fen);
    if (!needsInference) {
      storeApi.getState().setMaiaInferring(false);
      return;
    }

    const maiaClient = getMaiaClient();
    if (!maiaClient?.isReady) {
      storeApi.getState().setMaiaPredictions(null, []);
      storeApi.getState().setMaiaInferring(false);
      return;
    }

    let active = true;
    const requestedFen = fen;
    storeApi.getState().setMaiaInferring(true);
    storeApi.getState().setMaiaInferenceError(null);

    maiaClient
      .predictTopMoves(requestedFen, maiaElo, maiaElo, 5)
      .then((result) => {
        if (!active) return;
        storeApi.getState().setMaiaPredictions(requestedFen, result.moves);
        storeApi.getState().setMaiaInferring(false);
      })
      .catch((err) => {
        if (!active) return;
        storeApi.getState().setMaiaInferenceError(err instanceof Error ? err.message : String(err));
        storeApi.getState().setMaiaPredictions(null, []);
        storeApi.getState().setMaiaInferring(false);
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
    storeApi,
  ]);

  // 5. Delayed Maia auto-reply after a manual user move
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
      const latest = storeApi.getState();
      if (latest.game.fen !== expectedFen) return;

      latest.setPendingMaiaReplyFen(null);
      latest.playMove(
        {
          from: replyMove.from,
          to: replyMove.to,
          promotion: replyMove.promotion ?? 'q',
        },
        { triggerMaiaAutoReply: false },
      );
    }, MAIA_AUTO_REPLY_DELAY_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [maiaAutoMove, pendingMaiaReplyFen, fen, maiaPredictions, isGameOver, maiaStatus, storeApi]);

  const toggleMaiaAutoMove = useCallback(
    (next: boolean) => {
      storeApi.getState().setMaiaAutoMove(next);
      if (next && engines.maia.status === 'idle') {
        void engines.loadMaia();
      }
    },
    [engines, storeApi],
  );

  const commands = useMemo<EngineCommands>(
    () => ({
      loadUci: engines.loadUci,
      loadMaia: engines.loadMaia,
      disposeEngines: engines.disposeEngines,
      resetTelemetryCache: resetTelemetryWasmCache,
      toggleMaiaAutoMove,
    }),
    [engines.loadUci, engines.loadMaia, engines.disposeEngines, toggleMaiaAutoMove],
  );

  return (
    <EngineCommandsContext.Provider value={commands}>{children}</EngineCommandsContext.Provider>
  );
}
