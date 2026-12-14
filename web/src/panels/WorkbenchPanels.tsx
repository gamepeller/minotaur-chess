import type { BoardOrientation } from '@minotaur-chess/hud';
import { Check, Copy, FlipVertical2, Shuffle } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { MinotaurBoardSurface } from '../components/MinotaurBoardSurface';
import { CompactSwitch, PanelShell } from '../components/WorkbenchPrimitives';
import { clearEngineAssetCache } from '../engines/assetCache';
import { useEngineCommands } from '../engines/EngineControllers';
import { clampUciSearchDepth, type EngineRuntimeConfig } from '../engines/engineConfig';
import type { MaiaMovePrediction } from '../engines/engineTypes';
import { MaiaMovesPanel } from '../game/MaiaMovesPanel';
import { fetchRandomPosition, RANDOM_POSITION_SOURCES } from '../game/randomFenClient';
import { UciEngineNotice } from '../game/UciEngineNotice';
import { TELEMETRY_PRESET_POSITIONS } from '../minotaur/presetPositions';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';
import { ColorComplexGaugeWidget } from '../widgets/ColorComplexGaugeWidget';
import { useWorkspaceActions } from '../workspace/WorkspaceActionsContext';
import { DisagreementEvalBarView, OnePlyEvalBarView, UciEvalBarView } from './EvalBarWidgets';

/**
 * Synced dockable Board Mirror panel for presets that obscure the global Sovereign Board
 * (or for keeping an independently flipped secondary view in a corner).
 */
export function BoardMirrorPanel({ tabId }: { tabId?: string }) {
  const storeOrientation = useWorkbenchStore((s) => s.orientation);
  const [invertOrientation, setInvertOrientation] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const [fitSize, setFitSize] = useState(240);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const side = Math.max(140, Math.floor(Math.min(rect.width, rect.height) - 8));
      setFitSize(side);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const effectiveOrientation: BoardOrientation = invertOrientation
    ? storeOrientation === 'white'
      ? 'black'
      : 'white'
    : storeOrientation;

  return (
    <PanelShell
      ariaLabel="Board Mirror"
      tight
      header={
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-mono text-neutral-400">Synced Mirror ({effectiveOrientation})</span>
          <button
            type="button"
            onClick={() => setInvertOrientation((v) => !v)}
            className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] transition-colors ${
              invertOrientation
                ? 'border-sky-500/50 bg-sky-950/60 text-sky-200'
                : 'border-neutral-800 bg-neutral-900 text-neutral-300 hover:border-neutral-700'
            }`}
          >
            <FlipVertical2 className="h-2.5 w-2.5" />
            <span>{invertOrientation ? 'Inverted' : 'Invert'}</span>
          </button>
        </div>
      }
    >
      <div
        ref={containerRef}
        className="flex h-full min-h-[160px] w-full items-center justify-center"
      >
        <div style={{ width: fitSize, height: fitSize }}>
          <MinotaurBoardSurface
            boardId={`board-mirror-${tabId ?? 'default'}`}
            orientationOverride={effectiveOrientation}
          />
        </div>
      </div>
    </PanelShell>
  );
}

export function DisagreementEvalPanel() {
  const evalBarMode = useWorkbenchStore((s) => s.boardStage.evalBarMode);
  const setEvalBarMode = useWorkbenchStore((s) => s.setEvalBarMode);

  return (
    <PanelShell
      ariaLabel="Combined UCI vs 1-Ply Disagreement Eval Bar"
      tight
      header={
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-mono text-emerald-300">Δ UCI vs 1-Ply</span>
          <button
            type="button"
            onClick={() =>
              setEvalBarMode(evalBarMode === 'disagreement' ? 'split' : 'disagreement')
            }
            title="Switch board frame between combined Disagreement bar and split UCI/1P bars"
            className="rounded border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 text-[9px] text-neutral-300 hover:border-neutral-700"
          >
            Board: {evalBarMode}
          </button>
        </div>
      }
    >
      <div className="flex h-full min-h-[180px] items-stretch justify-center py-1">
        <DisagreementEvalBarView widthClassName="w-11" />
      </div>
    </PanelShell>
  );
}

export function ColorComplexPanel() {
  const showStrip = useWorkbenchStore((s) => s.boardStage.showColorComplexStrip);
  const setShowStrip = useWorkbenchStore((s) => s.setShowColorComplexStrip);

  return (
    <PanelShell
      ariaLabel="Color Complex and Bishop Quality"
      header={
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-mono text-sky-300">Light / Dark Complex</span>
          <button
            type="button"
            onClick={() => setShowStrip(!showStrip)}
            title="Toggle bottom board-frame Color Complex strip"
            className="rounded border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 text-[9px] text-neutral-300 hover:border-neutral-700"
          >
            Board Rail: {showStrip ? 'On' : 'Off'}
          </button>
        </div>
      }
    >
      <ColorComplexGaugeWidget variant="panel" />
    </PanelShell>
  );
}

export function UciEvalPanel() {
  const showUciBar = useWorkbenchStore((s) => s.boardStage.showUciBar);
  const setShowUciBar = useWorkbenchStore((s) => s.setShowUciBar);

  return (
    <PanelShell
      ariaLabel="UCI Evaluation Bar"
      tight
      header={
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-mono text-neutral-400">UCI Eval</span>
          <button
            type="button"
            onClick={() => setShowUciBar(!showUciBar)}
            title="Toggle duplicate UCI bar strip attached to the Sovereign Board"
            className="rounded border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 text-[9px] text-neutral-300 hover:border-neutral-700"
          >
            Board Strip: {showUciBar ? 'On' : 'Off'}
          </button>
        </div>
      }
    >
      <div className="flex h-full min-h-[180px] items-stretch justify-center py-1">
        <UciEvalBarView widthClassName="w-10" />
      </div>
    </PanelShell>
  );
}

export function OnePlyEvalPanel() {
  const showOnePlyBar = useWorkbenchStore((s) => s.boardStage.showOnePlyBar);
  const setShowOnePlyBar = useWorkbenchStore((s) => s.setShowOnePlyBar);

  return (
    <PanelShell
      ariaLabel="1-Ply Evaluation Bar"
      tight
      header={
        <div className="flex items-center justify-between gap-2 text-[10px]">
          <span className="font-mono text-sky-300">1-Ply Eval</span>
          <button
            type="button"
            onClick={() => setShowOnePlyBar(!showOnePlyBar)}
            title="Toggle duplicate 1-Ply bar strip attached to the Sovereign Board"
            className="rounded border border-neutral-800 bg-neutral-900 px-1.5 py-0.5 text-[9px] text-neutral-300 hover:border-neutral-700"
          >
            Board Strip: {showOnePlyBar ? 'On' : 'Off'}
          </button>
        </div>
      }
    >
      <div className="flex h-full min-h-[180px] items-stretch justify-center py-1">
        <OnePlyEvalBarView widthClassName="w-10" />
      </div>
    </PanelShell>
  );
}

export function PositionPanel() {
  const fen = useWorkbenchStore((s) => s.game.fen);
  const turn = useWorkbenchStore((s) => s.game.turn);
  const moveCount = useWorkbenchStore((s) => s.game.uciMoves.length);
  const isGameOver = useWorkbenchStore((s) => s.game.terminalOutcome !== null);
  const selectedPreset = useWorkbenchStore((s) => s.selectedPreset);
  const fenNotice = useWorkbenchStore((s) => s.fenNotice);
  const randomSource = useWorkbenchStore((s) => s.randomSource);
  const randomMeta = useWorkbenchStore((s) => s.randomMeta);
  const loadFenPosition = useWorkbenchStore((s) => s.loadFenPosition);
  const selectPresetPosition = useWorkbenchStore((s) => s.selectPresetPosition);
  const setRandomSource = useWorkbenchStore((s) => s.setRandomSource);

  const [fenDraft, setFenDraft] = useState(fen);
  const [fenError, setFenError] = useState<string | null>(null);
  const [fenCopied, setFenCopied] = useState(false);
  const [isLoadingRandom, setIsLoadingRandom] = useState(false);
  const [randomError, setRandomError] = useState<string | null>(null);

  useEffect(() => {
    setFenDraft(fen);
    setFenError(null);
  }, [fen]);

  const handleLoadFen = (e: FormEvent) => {
    e.preventDefault();
    const res = loadFenPosition(fenDraft, 'custom', null);
    if (!res.ok) {
      setFenError(res.error);
    } else {
      setFenError(null);
    }
  };

  const handleCopyFen = () => {
    if (typeof navigator === 'undefined' || !navigator.clipboard) return;
    void navigator.clipboard.writeText(fen).then(() => {
      setFenCopied(true);
      window.setTimeout(() => setFenCopied(false), 1200);
    });
  };

  const handleLoadRandom = async () => {
    setIsLoadingRandom(true);
    setRandomError(null);
    try {
      const result = await fetchRandomPosition(randomSource);
      const res = loadFenPosition(result.fen, 'custom', result);
      if (!res.ok) {
        setRandomError(res.error);
      }
    } catch (err) {
      setRandomError(err instanceof Error ? err.message : 'Failed to fetch random position.');
    } finally {
      setIsLoadingRandom(false);
    }
  };

  return (
    <PanelShell
      ariaLabel="Position and FEN"
      header={
        <div className="flex items-center justify-between gap-2 font-mono text-[10px] text-neutral-400">
          <span>
            {turn === 'w' ? 'White to move' : 'Black to move'}
            {isGameOver ? ' · Over' : ''}
          </span>
          <span>{moveCount} ply</span>
        </div>
      }
    >
      <div className="space-y-2.5 text-xs">
        <div className="space-y-1">
          <label
            htmlFor="position-preset-select"
            className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-500"
          >
            Position Preset
          </label>
          <select
            id="position-preset-select"
            aria-label="Load test position"
            value={selectedPreset}
            onChange={(e) => selectPresetPosition(e.target.value)}
            className="w-full rounded border border-neutral-800 bg-[#121216] px-2 py-1 text-[11px] text-neutral-200 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            {selectedPreset === 'custom' && (
              <option value="custom">{randomMeta ? randomMeta.label : 'Custom FEN'}</option>
            )}
            {TELEMETRY_PRESET_POSITIONS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={handleLoadFen} className="space-y-1">
          <label
            htmlFor="fen-input"
            className="block text-[10px] font-semibold uppercase tracking-wider text-neutral-500"
          >
            FEN / EPD
          </label>
          <div className="flex gap-1">
            <input
              id="fen-input"
              type="text"
              value={fenDraft}
              onChange={(e) => {
                setFenDraft(e.target.value);
                if (fenError) setFenError(null);
              }}
              spellCheck={false}
              placeholder="Paste any FEN or 4-field EPD…"
              className="min-w-0 flex-1 rounded border border-neutral-800 bg-[#121216] px-2 py-1 font-mono text-[10px] text-neutral-200 focus-visible:outline-2 focus-visible:outline-sky-400"
            />
            <button
              type="submit"
              className="whitespace-nowrap rounded border border-neutral-700 bg-neutral-800 px-2 py-1 text-[11px] font-medium text-neutral-100 hover:bg-neutral-700"
            >
              Load
            </button>
            <button
              type="button"
              onClick={handleCopyFen}
              title="Copy current FEN"
              className="inline-flex items-center rounded border border-neutral-800 bg-neutral-900 px-1.5 py-1 text-neutral-300 hover:bg-neutral-800"
            >
              {fenCopied ? (
                <Check className="h-3 w-3 text-emerald-400" />
              ) : (
                <Copy className="h-3 w-3" />
              )}
            </button>
          </div>
          {fenError && (
            <p role="alert" className="text-[10px] text-rose-400">
              {fenError}
            </p>
          )}
          {!fenError && fenNotice && (
            <p role="status" className="text-[10px] text-neutral-400">
              {fenNotice}
            </p>
          )}
        </form>

        <div className="space-y-1.5 border-t border-neutral-800/80 pt-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-neutral-500">
              Random Position
            </span>
            <div
              role="group"
              aria-label="Random position source"
              className="inline-flex rounded border border-neutral-800 bg-[#121216] p-0.5"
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
                    className={`rounded-xs px-1.5 py-0.5 text-[10px] font-medium transition-colors ${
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
            onClick={() => void handleLoadRandom()}
            disabled={isLoadingRandom}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded border border-sky-800/70 bg-sky-950/60 px-2.5 py-1 text-[11px] font-medium text-sky-200 transition-colors hover:bg-sky-900/60 disabled:cursor-wait disabled:opacity-60"
          >
            <Shuffle className="h-3 w-3" />
            <span>
              {isLoadingRandom
                ? 'Fetching…'
                : `Random (${RANDOM_POSITION_SOURCES.find((s) => s.id === randomSource)?.shortLabel ?? 'Position'})`}
            </span>
          </button>

          {randomMeta && (
            <div className="flex items-center justify-between gap-2 rounded border border-neutral-800/80 bg-[#121216] px-2 py-1 text-[10px] text-neutral-300">
              <span className="truncate" title={`${randomMeta.label} · ${randomMeta.detail}`}>
                <strong className="font-medium text-neutral-200">{randomMeta.label}</strong>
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
            <p role="alert" className="text-[10px] text-rose-400">
              {randomError}
            </p>
          )}
        </div>
      </div>
    </PanelShell>
  );
}

export function UciEnginePanel() {
  const uciChannel = useWorkbenchStore((s) => s.uciChannel);
  const uciEval = useWorkbenchStore((s) => s.uciEval);
  const showEngineHints = useWorkbenchStore((s) => s.showEngineHints);
  const setShowEngineHints = useWorkbenchStore((s) => s.setShowEngineHints);
  const { loadUci } = useEngineCommands();
  const { openPanel } = useWorkspaceActions();

  return (
    <PanelShell ariaLabel="UCI Engine">
      <div className="space-y-2.5">
        <CompactSwitch
          id="panel-toggle-engine-hints"
          label="Show UCI & Maia Hints"
          description="Live eval bar and human move probabilities"
          checked={showEngineHints}
          onChange={setShowEngineHints}
        />
        <div className="border-t border-neutral-800/80 pt-2">
          <UciEngineNotice
            uciStatus={uciChannel.status}
            uciLabel={uciChannel.label}
            uciError={uciChannel.error}
            evalState={uciEval}
            hideEvalScore={!showEngineHints}
            onLoadUci={() => void loadUci()}
            onOpenEngines={() => openPanel('engine-settings')}
          />
        </div>
      </div>
    </PanelShell>
  );
}

export function MaiaPanel() {
  const storeApi = useWorkbenchStoreApi();
  const fen = useWorkbenchStore((s) => s.game.fen);
  const isGameOver = useWorkbenchStore((s) => s.game.terminalOutcome !== null);
  const gameOverReason = useWorkbenchStore((s) => s.game.gameOverReason);
  const maiaChannel = useWorkbenchStore((s) => s.maiaChannel);
  const maiaElo = useWorkbenchStore((s) => s.maiaElo);
  const maiaPredictions = useWorkbenchStore((s) => s.maiaPredictions);
  const isMaiaInferring = useWorkbenchStore((s) => s.isMaiaInferring);
  const maiaInferenceError = useWorkbenchStore((s) => s.maiaInferenceError);
  const showEngineHints = useWorkbenchStore((s) => s.showEngineHints);
  const maiaAutoMove = useWorkbenchStore((s) => s.maiaAutoMove);
  const pendingMaiaReplyFen = useWorkbenchStore((s) => s.pendingMaiaReplyFen);
  const hoveredMaiaMove = useWorkbenchStore((s) => s.interaction.hoveredMaiaMove);
  const setMaiaElo = useWorkbenchStore((s) => s.setMaiaElo);
  const { loadMaia, toggleMaiaAutoMove } = useEngineCommands();
  const { openPanel } = useWorkspaceActions();

  const currentMoves = maiaPredictions.fen === fen ? maiaPredictions.moves : [];
  const isAutoReplying =
    maiaAutoMove && !isGameOver && pendingMaiaReplyFen !== null && pendingMaiaReplyFen === fen;

  const handlePlayMaiaMove = (move: MaiaMovePrediction) => {
    storeApi
      .getState()
      .playMove(
        { from: move.from, to: move.to, promotion: move.promotion ?? 'q' },
        { triggerMaiaAutoReply: false },
      );
  };

  return (
    <PanelShell ariaLabel="Maia-2 Moves">
      <div className="space-y-2.5">
        <CompactSwitch
          id="panel-toggle-maia-auto"
          label="Maia Auto-Move"
          description="Automatically reply after your manual move"
          checked={maiaAutoMove}
          onChange={toggleMaiaAutoMove}
        />
        <div className="border-t border-neutral-800/80 pt-2">
          <MaiaMovesPanel
            maiaStatus={maiaChannel.status}
            maiaLabel={maiaChannel.label}
            maiaError={maiaChannel.error}
            elo={maiaElo}
            onEloChange={setMaiaElo}
            moves={currentMoves}
            isInferring={isMaiaInferring}
            inferenceError={maiaInferenceError}
            isGameOver={isGameOver}
            gameOverReason={gameOverReason}
            showProbabilities={showEngineHints}
            isAutoReplying={isAutoReplying}
            hoveredMoveUci={hoveredMaiaMove?.uci ?? null}
            onHoverMove={(move) =>
              storeApi.getState().dispatchInteraction({ type: 'MAIA_HOVER', move })
            }
            onPlayMove={handlePlayMaiaMove}
            onLoadMaia={() => void loadMaia()}
            onOpenEngines={() => openPanel('engine-settings')}
          />
        </div>
      </div>
    </PanelShell>
  );
}

const UCI_DEPTH_OPTIONS = [
  { value: 12, label: 'Depth 12 — Fast' },
  { value: 14, label: 'Depth 14 — Quick' },
  { value: 16, label: 'Depth 16 — Balanced' },
  { value: 18, label: 'Depth 18 — Standard (Default)' },
  { value: 20, label: 'Depth 20 — Deep' },
  { value: 22, label: 'Depth 22 — Very Deep' },
] as const;

export function EngineSettingsPanel() {
  const engineConfig = useWorkbenchStore((s) => s.engineConfig);
  const uciChannel = useWorkbenchStore((s) => s.uciChannel);
  const maiaChannel = useWorkbenchStore((s) => s.maiaChannel);
  const saveEngineConfig = useWorkbenchStore((s) => s.saveEngineConfig);
  const resetEngineConfig = useWorkbenchStore((s) => s.resetEngineConfig);
  const { loadUci, loadMaia, disposeEngines, resetTelemetryCache } = useEngineCommands();

  const [draft, setDraft] = useState<EngineRuntimeConfig>(engineConfig);

  useEffect(() => {
    setDraft(engineConfig);
  }, [engineConfig]);

  const handleApply = () => {
    const { urlsChanged } = saveEngineConfig(draft);
    if (urlsChanged) {
      disposeEngines();
      resetTelemetryCache();
    }
  };

  const handleReset = () => {
    disposeEngines();
    resetTelemetryCache();
    resetEngineConfig();
  };

  const statusText = (ch: typeof uciChannel) =>
    ch.status === 'ready'
      ? (ch.label ?? 'ready')
      : ch.status === 'loading'
        ? 'loading…'
        : ch.status === 'error'
          ? `error: ${ch.error ?? 'failed'}`
          : 'not loaded';

  return (
    <PanelShell ariaLabel="Engine Configuration">
      <div className="space-y-3 text-[11px]">
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={handleApply}
            className="rounded bg-emerald-700 px-2.5 py-1 font-medium text-white hover:bg-emerald-600"
          >
            Apply
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="rounded bg-neutral-800 px-2.5 py-1 text-neutral-200 hover:bg-neutral-700"
          >
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={() => void clearEngineAssetCache()}
            className="rounded bg-neutral-800 px-2.5 py-1 text-neutral-300 hover:bg-neutral-700"
          >
            Clear Cache
          </button>
        </div>

        <div className="space-y-2">
          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-neutral-400">1-Ply Telemetry WASM URL</span>
            <input
              type="text"
              value={draft.telemetryWasmUrl}
              onChange={(e) => setDraft({ ...draft, telemetryWasmUrl: e.target.value })}
              className="rounded border border-neutral-800 bg-[#121216] px-2 py-1 font-mono text-[10px] text-neutral-200"
              placeholder="/wasm/minotaur_telemetry.wasm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-neutral-400">UCI Search Depth</span>
            <select
              aria-label="UCI Search Depth"
              value={draft.uciSearchDepth}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  uciSearchDepth: clampUciSearchDepth(Number.parseInt(e.target.value, 10)),
                })
              }
              className="rounded border border-neutral-800 bg-[#121216] px-2 py-1 font-mono text-[10px] text-neutral-200"
            >
              {UCI_DEPTH_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-neutral-400">
              UCI Engine URL (.wasm WASI or .js Worker)
            </span>
            <input
              type="text"
              value={draft.uciEngineJsUrl}
              onChange={(e) => setDraft({ ...draft, uciEngineJsUrl: e.target.value })}
              className="rounded border border-neutral-800 bg-[#121216] px-2 py-1 font-mono text-[10px] text-neutral-200"
              placeholder="https://.../caissa-2.0.wasm"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-neutral-400">
              Companion WASM URL (optional, .js workers only)
            </span>
            <input
              type="text"
              value={draft.uciEngineWasmUrl}
              onChange={(e) => setDraft({ ...draft, uciEngineWasmUrl: e.target.value })}
              className="rounded border border-neutral-800 bg-[#121216] px-2 py-1 font-mono text-[10px] text-neutral-200"
              placeholder="Auto-inferred for .js workers"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-neutral-400">Maia-2 ONNX Model URL (.onnx)</span>
            <input
              type="text"
              value={draft.maiaModelUrl}
              onChange={(e) => setDraft({ ...draft, maiaModelUrl: e.target.value })}
              className="rounded border border-neutral-800 bg-[#121216] px-2 py-1 font-mono text-[10px] text-neutral-200"
              placeholder="https://.../maia2.onnx"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-[10px] text-neutral-400">ONNX Runtime WASM Base URL</span>
            <input
              type="text"
              value={draft.onnxWasmBaseUrl}
              onChange={(e) => setDraft({ ...draft, onnxWasmBaseUrl: e.target.value })}
              className="rounded border border-neutral-800 bg-[#121216] px-2 py-1 font-mono text-[10px] text-neutral-200"
              placeholder="Leave blank for bundled onnxruntime-web"
            />
          </label>
        </div>

        <div className="space-y-1.5 border-t border-neutral-800/80 pt-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void loadUci(draft.uciEngineJsUrl, draft.uciEngineWasmUrl)}
              disabled={uciChannel.status === 'loading'}
              className="rounded bg-neutral-800 px-2 py-1 font-medium text-neutral-100 hover:bg-neutral-700 disabled:opacity-50"
            >
              {uciChannel.status === 'ready' ? 'Reload UCI' : 'Load UCI'}
            </button>
            <span className="truncate font-mono text-[10px] text-neutral-400">
              {statusText(uciChannel)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => void loadMaia(draft.maiaModelUrl, draft.onnxWasmBaseUrl)}
              disabled={maiaChannel.status === 'loading'}
              className="rounded bg-neutral-800 px-2 py-1 font-medium text-neutral-100 hover:bg-neutral-700 disabled:opacity-50"
            >
              {maiaChannel.status === 'ready' ? 'Reload Maia' : 'Load Maia'}
            </button>
            <span className="truncate font-mono text-[10px] text-neutral-400">
              {statusText(maiaChannel)}
            </span>
          </div>
        </div>
      </div>
    </PanelShell>
  );
}
