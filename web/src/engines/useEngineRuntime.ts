import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { EngineLoadStatus } from '@minotaur-chess/hud';
import type { EngineRuntimeConfig } from './engineConfig';
import { MaiaOnnxClient, type MaiaModelMetadata } from './maiaWorkerClient';
import { UciWorkerClient } from './uciWorkerClient';

export type { EngineLoadStatus };

export interface EngineChannelState {
  status: EngineLoadStatus;
  label: string | null;
  error: string | null;
  version: number;
}

export interface EngineRuntimeHandle {
  uci: EngineChannelState;
  maia: EngineChannelState;
  uciSearchDepth: number;
  getUciClient: () => UciWorkerClient | null;
  getMaiaClient: () => MaiaOnnxClient | null;
  loadUci: (overrideJsUrl?: string, overrideWasmUrl?: string) => Promise<string | null>;
  loadMaia: (
    overrideModelUrl?: string,
    overrideOnnxWasmBaseUrl?: string,
  ) => Promise<MaiaModelMetadata | null>;
  disposeEngines: () => void;
}

const INITIAL_CHANNEL: EngineChannelState = {
  status: 'idle',
  label: null,
  error: null,
  version: 0,
};

/**
 * Shared browser-side UCI + Maia-2 engine lifecycle manager.
 * Engines remain intentionally unloaded ('idle') until explicitly requested by the user,
 * allowing both the Eval Bar and Maia Moves panel to display clear unloaded notices first.
 */
export function useEngineRuntime(config: EngineRuntimeConfig): EngineRuntimeHandle {
  const [uci, setUci] = useState<EngineChannelState>(INITIAL_CHANNEL);
  const [maia, setMaia] = useState<EngineChannelState>(INITIAL_CHANNEL);

  const uciClientRef = useRef<UciWorkerClient | null>(null);
  const maiaClientRef = useRef<MaiaOnnxClient | null>(null);
  const uciLoadSeqRef = useRef(0);
  const maiaLoadSeqRef = useRef(0);
  const configRef = useRef(config);
  configRef.current = config;

  const disposeEngines = useCallback(() => {
    uciLoadSeqRef.current += 1;
    maiaLoadSeqRef.current += 1;
    uciClientRef.current?.dispose();
    uciClientRef.current = null;
    void maiaClientRef.current?.dispose();
    maiaClientRef.current = null;
    setUci(INITIAL_CHANNEL);
    setMaia(INITIAL_CHANNEL);
  }, []);

  useEffect(() => {
    return () => {
      uciLoadSeqRef.current += 1;
      maiaLoadSeqRef.current += 1;
      uciClientRef.current?.dispose();
      uciClientRef.current = null;
      void maiaClientRef.current?.dispose();
      maiaClientRef.current = null;
    };
  }, []);

  const loadUci = useCallback(
    async (overrideJsUrl?: string, overrideWasmUrl?: string): Promise<string | null> => {
      const cfg = configRef.current;
      const jsUrl = (overrideJsUrl ?? cfg.uciEngineJsUrl).trim();
      const wasmUrl = (overrideWasmUrl ?? cfg.uciEngineWasmUrl).trim() || undefined;

      if (!jsUrl && !wasmUrl) {
        setUci((prev) => ({
          status: 'error',
          label: null,
          error: 'No UCI engine URL is configured. Open Engines to set one.',
          version: prev.version,
        }));
        return null;
      }

      const seq = ++uciLoadSeqRef.current;
      setUci((prev) => ({
        status: 'loading',
        label: null,
        error: null,
        version: prev.version,
      }));

      uciClientRef.current?.dispose();
      const client = new UciWorkerClient();
      uciClientRef.current = client;

      try {
        const name = await client.init(jsUrl, wasmUrl);
        if (seq !== uciLoadSeqRef.current) {
          client.dispose();
          return null;
        }
        setUci((prev) => ({
          status: 'ready',
          label: name,
          error: null,
          version: prev.version + 1,
        }));
        return name;
      } catch (err) {
        if (uciClientRef.current === client) {
          client.dispose();
          uciClientRef.current = null;
        }
        if (seq !== uciLoadSeqRef.current) {
          return null;
        }
        const message = err instanceof Error ? err.message : String(err);
        setUci((prev) => ({
          status: 'error',
          label: null,
          error: message,
          version: prev.version,
        }));
        return null;
      }
    },
    [],
  );

  const loadMaia = useCallback(
    async (
      overrideModelUrl?: string,
      overrideOnnxWasmBaseUrl?: string,
    ): Promise<MaiaModelMetadata | null> => {
      const cfg = configRef.current;
      const modelUrl = (overrideModelUrl ?? cfg.maiaModelUrl).trim();
      const onnxWasmBaseUrl =
        (overrideOnnxWasmBaseUrl ?? cfg.onnxWasmBaseUrl).trim() || undefined;

      if (!modelUrl) {
        setMaia((prev) => ({
          status: 'error',
          label: null,
          error: 'No Maia-2 ONNX model URL is configured. Open Engines to set one.',
          version: prev.version,
        }));
        return null;
      }

      const seq = ++maiaLoadSeqRef.current;
      setMaia((prev) => ({
        status: 'loading',
        label: null,
        error: null,
        version: prev.version,
      }));

      await maiaClientRef.current?.dispose();
      const client = new MaiaOnnxClient();
      maiaClientRef.current = client;

      try {
        const meta = await client.load(modelUrl, onnxWasmBaseUrl);
        if (seq !== maiaLoadSeqRef.current) {
          await client.dispose();
          return null;
        }
        const mb = (meta.byteLength / (1024 * 1024)).toFixed(1);
        setMaia((prev) => ({
          status: 'ready',
          label: `Maia-2 (${meta.executionProvider.toUpperCase()}, ${mb} MB)`,
          error: null,
          version: prev.version + 1,
        }));
        return meta;
      } catch (err) {
        if (maiaClientRef.current === client) {
          await client.dispose();
          maiaClientRef.current = null;
        }
        if (seq !== maiaLoadSeqRef.current) {
          return null;
        }
        const message = err instanceof Error ? err.message : String(err);
        setMaia((prev) => ({
          status: 'error',
          label: null,
          error: message,
          version: prev.version,
        }));
        return null;
      }
    },
    [],
  );

  const getUciClient = useCallback(() => uciClientRef.current, []);
  const getMaiaClient = useCallback(() => maiaClientRef.current, []);

  const uciSearchDepth = config.uciSearchDepth;

  return useMemo(
    () => ({
      uci,
      maia,
      uciSearchDepth,
      getUciClient,
      getMaiaClient,
      loadUci,
      loadMaia,
      disposeEngines,
    }),
    [uci, maia, uciSearchDepth, getUciClient, getMaiaClient, loadUci, loadMaia, disposeEngines],
  );
}
