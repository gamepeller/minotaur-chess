import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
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
      'react-chessboard',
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
