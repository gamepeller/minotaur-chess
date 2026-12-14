import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const TELEMETRY_WASM_PATH = fileURLToPath(
  new URL('../telemetry/wasm/minotaur_telemetry.wasm', import.meta.url),
);

function telemetryWasmPlugin(): Plugin {
  let base = '/';
  return {
    name: 'minotaur-telemetry-wasm',
    configResolved(config) {
      base = config.base.endsWith('/') ? config.base : `${config.base}/`;
    },
    configureServer(server) {
      const targetPath = `${base}wasm/minotaur_telemetry.wasm`;
      server.middlewares.use((req, res, next) => {
        const pathname = req.url?.split('?')[0];
        if (pathname !== targetPath || (req.method !== 'GET' && req.method !== 'HEAD')) {
          next();
          return;
        }
        if (!existsSync(TELEMETRY_WASM_PATH)) {
          next();
          return;
        }
        const bytes = readFileSync(TELEMETRY_WASM_PATH);
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/wasm');
        res.setHeader('Content-Length', bytes.byteLength);
        res.setHeader('Cache-Control', 'no-cache');
        res.end(req.method === 'HEAD' ? undefined : bytes);
      });
    },
    generateBundle() {
      if (!existsSync(TELEMETRY_WASM_PATH)) {
        throw new Error(
          `Missing canonical telemetry WASM at ${TELEMETRY_WASM_PATH}. Run \`just build-wasm\`.`,
        );
      }
      this.emitFile({
        type: 'asset',
        fileName: 'wasm/minotaur_telemetry.wasm',
        source: readFileSync(TELEMETRY_WASM_PATH),
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), telemetryWasmPlugin()],
  resolve: {
    conditions: ['@minotaur-chess/source'],
    dedupe: ['react', 'react-dom'],
  },
  ssr: {
    resolve: {
      conditions: ['@minotaur-chess/source'],
    },
  },
  optimizeDeps: {
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      'chess.js',
      'flexlayout-react',
      'zustand',
      '@base-ui/react',
      'lucide-react',
    ],
    exclude: ['onnxruntime-web'],
  },
  server: {
    port: 5173,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  test: {
    environment: 'node',
  },
});
