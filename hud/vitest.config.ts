import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    conditions: ['@minotaur-chess/source'],
  },
  ssr: {
    resolve: {
      conditions: ['@minotaur-chess/source'],
    },
  },
  test: {
    environment: 'node',
  },
});
