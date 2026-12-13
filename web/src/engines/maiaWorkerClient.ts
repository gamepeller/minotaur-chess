// BOUNDARY: Thin ONNX Runtime loader plumbing (do not add Maia policy steering or C2/C3 domain logic here).
// For backend bot steering or server integration, file an issue in issues/ instead.
import { fetchCachedArrayBuffer } from './assetCache';
import {
  decodeMaiaTopMoves,
  encodeMaiaBoardTensor,
  type MaiaMovePrediction,
  mapEloToMaiaCategory,
} from './maiaCodec';

export interface MaiaModelMetadata {
  url: string;
  byteLength: number;
  executionProvider: 'webgpu' | 'wasm';
  inputNames: readonly string[];
  outputNames: readonly string[];
}

export interface MaiaInferenceResult {
  moves: MaiaMovePrediction[];
  whiteWinProb: number | null;
}

type OrtModule = typeof import('onnxruntime-web');
type OrtSession = import('onnxruntime-web').InferenceSession;

export function isValidModelUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Browser-side Maia-2 ONNX Runtime loader & inference client (MIT onnxruntime-web).
 * Uses single-threaded WASM by default so it works inside sandbox iframes
 * without SharedArrayBuffer / COOP-COEP headers, with optional WebGPU acceleration.
 */
export class MaiaOnnxClient {
  private ort: OrtModule | null = null;
  private session: OrtSession | null = null;
  private metadata: MaiaModelMetadata | null = null;
  private inferenceQueue: Promise<unknown> = Promise.resolve();
  private useInt32Elo = false;

  get info(): MaiaModelMetadata | null {
    return this.metadata;
  }

  get isReady(): boolean {
    return this.session !== null;
  }

  async load(modelUrl: string, onnxWasmBaseUrl?: string): Promise<MaiaModelMetadata> {
    const trimmedUrl = modelUrl.trim();
    if (!isValidModelUrl(trimmedUrl)) {
      throw new Error(`Invalid Maia ONNX model URL: "${modelUrl}"`);
    }

    await this.dispose();

    const modelBytes = new Uint8Array(await fetchCachedArrayBuffer(trimmedUrl));
    const ort = await import('onnxruntime-web');

    // Single-threaded WASM works inside sandbox iframes without SharedArrayBuffer.
    ort.env.wasm.numThreads = 1;
    // Silence non-fatal ORT warnings such as VerifyEachNodeIsAssignedToAnEp when
    // shape ops fall back to CPU/WASM while keeping real runtime errors visible.
    ort.env.logLevel = 'error';
    if (onnxWasmBaseUrl && onnxWasmBaseUrl.trim().length > 0) {
      ort.env.wasm.wasmPaths = onnxWasmBaseUrl.trim();
    }

    let executionProvider: 'webgpu' | 'wasm' = 'wasm';
    let session: OrtSession;
    try {
      session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['webgpu', 'wasm'],
        logSeverityLevel: 3,
      });
      executionProvider = 'webgpu';
    } catch {
      session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ['wasm'],
        logSeverityLevel: 3,
      });
      executionProvider = 'wasm';
    }

    this.ort = ort;
    this.session = session;
    this.useInt32Elo = false;
    this.metadata = {
      url: trimmedUrl,
      byteLength: modelBytes.byteLength,
      executionProvider,
      inputNames: [...session.inputNames],
      outputNames: [...session.outputNames],
    };
    return this.metadata;
  }

  async predictTopMoves(
    fen: string,
    eloSelf: number,
    eloOppo: number = eloSelf,
    topK = 5,
  ): Promise<MaiaInferenceResult> {
    // Serialize ONNX session.run() calls because single-threaded WASM EP throws if overlapped.
    const runTask = this.inferenceQueue.then(() =>
      this.runInferenceInternal(fen, eloSelf, eloOppo, topK),
    );
    this.inferenceQueue = runTask.catch(() => undefined);
    return runTask;
  }

  private async runInferenceInternal(
    fen: string,
    eloSelf: number,
    eloOppo: number,
    topK: number,
  ): Promise<MaiaInferenceResult> {
    const session = this.session;
    const ort = this.ort;
    if (!session || !ort) {
      throw new Error('Maia ONNX model is not loaded');
    }

    const { data, dims, mirrored } = encodeMaiaBoardTensor(fen);
    const selfCat = mapEloToMaiaCategory(eloSelf);
    const oppoCat = mapEloToMaiaCategory(eloOppo);

    const inputNames = session.inputNames;
    const boardKey =
      inputNames.find((n) => n.toLowerCase().includes('board')) ?? inputNames[0] ?? 'boards';
    const eloSelfKey =
      inputNames.find((n) => n.toLowerCase().includes('self')) ?? inputNames[1] ?? 'elo_self';
    const eloOppoKey =
      inputNames.find((n) => n.toLowerCase().includes('oppo')) ?? inputNames[2] ?? 'elo_oppo';

    const buildFeeds = (asInt32: boolean) => {
      const boardTensor = new ort.Tensor('float32', data, dims);
      const selfTensor = asInt32
        ? new ort.Tensor('int32', Int32Array.from([selfCat]), [1])
        : new ort.Tensor('int64', BigInt64Array.from([BigInt(selfCat)]), [1]);
      const oppoTensor = asInt32
        ? new ort.Tensor('int32', Int32Array.from([oppoCat]), [1])
        : new ort.Tensor('int64', BigInt64Array.from([BigInt(oppoCat)]), [1]);

      const feeds: Record<string, import('onnxruntime-web').Tensor> = {
        [boardKey]: boardTensor,
      };
      if (inputNames.length >= 2) feeds[eloSelfKey] = selfTensor;
      if (inputNames.length >= 3) feeds[eloOppoKey] = oppoTensor;
      return feeds;
    };

    let outputs: Record<string, import('onnxruntime-web').Tensor>;
    try {
      outputs = await session.run(buildFeeds(this.useInt32Elo));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (!this.useInt32Elo && /int32|tensor\(int32\)/i.test(msg)) {
        this.useInt32Elo = true;
        outputs = await session.run(buildFeeds(true));
      } else {
        throw err;
      }
    }

    const outputNames = session.outputNames;
    const policyKey =
      outputNames.find(
        (n) => n.toLowerCase().includes('maia') && !n.toLowerCase().includes('value'),
      ) ??
      outputNames.find((n) => n.toLowerCase().includes('policy')) ??
      outputNames.find((n) => {
        const t = outputs[n];
        return t && t.data.length === 1880;
      }) ??
      outputNames[0];

    const policyTensor = policyKey ? outputs[policyKey] : undefined;
    if (!policyTensor) {
      throw new Error(`Unexpected Maia ONNX outputs: [${outputNames.join(', ')}]`);
    }

    const moves = decodeMaiaTopMoves(fen, policyTensor.data as ArrayLike<number>, topK);

    const valueKey = outputNames.find((n) => n.toLowerCase().includes('value'));
    let whiteWinProb: number | null = null;
    if (valueKey && outputs[valueKey] && outputs[valueKey].data.length > 0) {
      const rawVal = Number(outputs[valueKey].data[0]);
      if (Number.isFinite(rawVal)) {
        const clamped = Math.min(1, Math.max(0, rawVal / 2 + 0.5));
        whiteWinProb = mirrored ? 1 - clamped : clamped;
      }
    }

    return { moves, whiteWinProb };
  }

  async dispose(): Promise<void> {
    // Wait for any in-flight run to finish before releasing the WASM session.
    try {
      await this.inferenceQueue;
    } catch {
      // Ignore prior inference error.
    }
    if (this.session?.release) {
      try {
        await this.session.release();
      } catch {
        // Ignore release errors.
      }
    }
    this.session = null;
    this.ort = null;
    this.metadata = null;
  }
}
