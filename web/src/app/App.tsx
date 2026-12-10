import { useState } from 'react';
import { GameView } from '../game/GameView';
import {
  clampUciSearchDepth,
  getEngineConfig,
  resetEngineConfigOverrides,
  saveEngineConfigOverrides,
  type EngineRuntimeConfig,
} from '../engines/engineConfig';
import { clearEngineAssetCache } from '../engines/assetCache';
import { resetTelemetryWasmCache } from '../engines/telemetryRuntime';
import { useEngineRuntime } from '../engines/useEngineRuntime';

const UCI_DEPTH_OPTIONS = [
  { value: 12, label: 'Depth 12 — Fast' },
  { value: 14, label: 'Depth 14 — Quick' },
  { value: 16, label: 'Depth 16 — Balanced' },
  { value: 18, label: 'Depth 18 — Standard (Default)' },
  { value: 20, label: 'Depth 20 — Deep' },
  { value: 22, label: 'Depth 22 — Very Deep' },
] as const;

/**
 * Standalone Minotaur Chess workbench shell.
 * Composes <GameView /> with a collapsible browser engine configuration drawer
 * managing 1-ply telemetry WASM, UCI Web Worker, and Maia-2 ONNX runtimes.
 */
export function App() {
  const [config, setConfig] = useState<EngineRuntimeConfig>(() => getEngineConfig());
  const [draft, setDraft] = useState<EngineRuntimeConfig>(config);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [configRevision, setConfigRevision] = useState(0);

  const engines = useEngineRuntime(config);

  const handleSaveConfig = () => {
    const next = saveEngineConfigOverrides({
      telemetryWasmUrl: draft.telemetryWasmUrl,
      uciEngineJsUrl: draft.uciEngineJsUrl,
      uciEngineWasmUrl: draft.uciEngineWasmUrl,
      uciSearchDepth: clampUciSearchDepth(draft.uciSearchDepth),
      maiaModelUrl: draft.maiaModelUrl,
      onnxWasmBaseUrl: draft.onnxWasmBaseUrl,
    });
    const urlsChanged =
      next.telemetryWasmUrl !== config.telemetryWasmUrl ||
      next.uciEngineJsUrl !== config.uciEngineJsUrl ||
      next.uciEngineWasmUrl !== config.uciEngineWasmUrl ||
      next.maiaModelUrl !== config.maiaModelUrl ||
      next.onnxWasmBaseUrl !== config.onnxWasmBaseUrl;

    if (urlsChanged) {
      engines.disposeEngines();
      resetTelemetryWasmCache();
      setConfigRevision((rev) => rev + 1);
    }
    setConfig(next);
    setDraft(next);
  };

  const handleResetConfig = () => {
    const next = resetEngineConfigOverrides();
    engines.disposeEngines();
    resetTelemetryWasmCache();
    setConfig(next);
    setDraft(next);
    setConfigRevision((rev) => rev + 1);
  };

  const handleLoadUciFromDrawer = async () => {
    await engines.loadUci(draft.uciEngineJsUrl, draft.uciEngineWasmUrl);
  };

  const handleLoadMaiaFromDrawer = async () => {
    await engines.loadMaia(draft.maiaModelUrl, draft.onnxWasmBaseUrl);
  };

  const uciStatusSummary =
    engines.uci.status === 'ready'
      ? (engines.uci.label ?? 'ready')
      : engines.uci.status === 'loading'
        ? 'loading…'
        : engines.uci.status === 'error'
          ? `error: ${engines.uci.error ?? 'failed'}`
          : 'not loaded';

  const maiaStatusSummary =
    engines.maia.status === 'ready'
      ? (engines.maia.label ?? 'ready')
      : engines.maia.status === 'loading'
        ? 'loading…'
        : engines.maia.status === 'error'
          ? `error: ${engines.maia.error ?? 'failed'}`
          : 'not loaded';

  return (
    <div className="min-h-screen px-4 py-5 sm:px-6">
      <header className="mx-auto mb-5 flex w-full items-center justify-between gap-4 border-b border-neutral-800 pb-3.5">
        <h1 className="whitespace-nowrap text-lg font-semibold tracking-tight text-neutral-100">
          Minotaur Chess
        </h1>

        <div className="flex items-center gap-4">
          <div className="hidden items-center gap-2 font-mono text-xs text-neutral-400 sm:flex">
            <span>Browser WASM</span>
            <span aria-hidden="true">·</span>
            <span>UCI: {engines.uci.status === 'ready' ? 'Ready' : 'Off'}</span>
            <span aria-hidden="true">·</span>
            <span>Maia: {engines.maia.status === 'ready' ? 'Ready' : 'Off'}</span>
          </div>

          <button
            type="button"
            onClick={() => setDrawerOpen((open) => !open)}
            className="whitespace-nowrap rounded-lg border border-neutral-700/80 bg-neutral-900 px-3 py-1.5 text-xs font-medium text-neutral-100 transition-colors hover:bg-neutral-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-neutral-400"
          >
            {drawerOpen ? 'Hide Engines' : 'Engines'}
          </button>
        </div>
      </header>

      {drawerOpen && (
        <section className="mx-auto mb-5 w-full rounded-xl border border-neutral-800 bg-neutral-900/80 p-4 text-xs sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-neutral-100">Configurable Engine URLs</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleSaveConfig}
                className="whitespace-nowrap rounded-md bg-emerald-700 px-3 py-1.5 font-medium text-white transition-colors hover:bg-emerald-600"
              >
                Apply
              </button>
              <button
                type="button"
                onClick={handleResetConfig}
                className="whitespace-nowrap rounded-md bg-neutral-800 px-3 py-1.5 text-neutral-200 transition-colors hover:bg-neutral-700"
              >
                Reset Defaults
              </button>
              <button
                type="button"
                onClick={() => {
                  void clearEngineAssetCache();
                }}
                className="whitespace-nowrap rounded-md bg-neutral-800 px-3 py-1.5 text-neutral-300 transition-colors hover:bg-neutral-700"
              >
                Clear Cache
              </button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <label className="flex flex-col gap-1">
              <span className="text-neutral-400">1-Ply Telemetry WASM URL</span>
              <input
                type="text"
                value={draft.telemetryWasmUrl}
                onChange={(e) => setDraft({ ...draft, telemetryWasmUrl: e.target.value })}
                className="rounded-md border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 font-mono text-neutral-200"
                placeholder="/wasm/minotaur_telemetry.wasm"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-neutral-400">UCI Search Depth (deterministic per move)</span>
              <select
                aria-label="UCI Search Depth"
                value={draft.uciSearchDepth}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    uciSearchDepth: clampUciSearchDepth(Number.parseInt(e.target.value, 10)),
                  })
                }
                className="rounded-md border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 font-mono text-neutral-200 focus-visible:outline-2 focus-visible:outline-neutral-400"
              >
                {UCI_DEPTH_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-neutral-400">UCI Engine URL (.wasm WASI or .js Worker)</span>
              <input
                type="text"
                value={draft.uciEngineJsUrl}
                onChange={(e) => setDraft({ ...draft, uciEngineJsUrl: e.target.value })}
                className="rounded-md border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 font-mono text-neutral-200"
                placeholder="https://.../caissa-2.0.wasm or .../uci-engine.js"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-neutral-400">Companion WASM URL (optional, .js workers only)</span>
              <input
                type="text"
                value={draft.uciEngineWasmUrl}
                onChange={(e) => setDraft({ ...draft, uciEngineWasmUrl: e.target.value })}
                className="rounded-md border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 font-mono text-neutral-200"
                placeholder="Auto-inferred for .js workers (unused for .wasm WASI)"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-neutral-400">Maia-2 ONNX Model URL (.onnx)</span>
              <input
                type="text"
                value={draft.maiaModelUrl}
                onChange={(e) => setDraft({ ...draft, maiaModelUrl: e.target.value })}
                className="rounded-md border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 font-mono text-neutral-200"
                placeholder="https://.../maia2.onnx"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-neutral-400">ONNX Runtime WASM Base URL (optional)</span>
              <input
                type="text"
                value={draft.onnxWasmBaseUrl}
                onChange={(e) => setDraft({ ...draft, onnxWasmBaseUrl: e.target.value })}
                className="rounded-md border border-neutral-800 bg-neutral-950 px-2.5 py-1.5 font-mono text-neutral-200"
                placeholder="Leave blank for bundled onnxruntime-web"
              />
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-neutral-800 pt-3">
            <button
              type="button"
              onClick={() => void handleLoadUciFromDrawer()}
              disabled={engines.uci.status === 'loading'}
              className="whitespace-nowrap rounded-md bg-neutral-800 px-3 py-1.5 font-medium text-neutral-100 transition-colors hover:bg-neutral-700 disabled:opacity-50"
            >
              {engines.uci.status === 'ready' ? 'Reload UCI Engine' : 'Load UCI Engine'}
            </button>
            <span className="font-mono text-neutral-400">{uciStatusSummary}</span>

            <button
              type="button"
              onClick={() => void handleLoadMaiaFromDrawer()}
              disabled={engines.maia.status === 'loading'}
              className="whitespace-nowrap rounded-md bg-neutral-800 px-3 py-1.5 font-medium text-neutral-100 transition-colors hover:bg-neutral-700 disabled:opacity-50"
            >
              {engines.maia.status === 'ready' ? 'Reload Maia ONNX' : 'Load Maia ONNX'}
            </button>
            <span className="font-mono text-neutral-400">{maiaStatusSummary}</span>
          </div>
        </section>
      )}

      <main className="mx-auto w-full">
        <GameView
          key={configRevision}
          engines={engines}
          onOpenEngines={() => setDrawerOpen(true)}
        />
      </main>
    </div>
  );
}
