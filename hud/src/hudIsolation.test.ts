import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC_DIR = dirname(fileURLToPath(import.meta.url));
const FORBIDDEN_PACKAGES = [
  '@minotaur-chess/telemetry',
  '@minotaur-chess/ariadne',
  'chess.js',
  'onnxruntime-web',
] as const;

describe('@minotaur-chess/hud data-model isolation', () => {
  it('contains zero imports or references to telemetry, ariadne, chess.js, or onnxruntime-web in hud/src/', () => {
    const files = readdirSync(SRC_DIR).filter(
      (name) => (name.endsWith('.ts') || name.endsWith('.tsx')) && name !== 'hudIsolation.test.ts',
    );
    expect(files.length).toBeGreaterThan(0);

    for (const file of files) {
      const content = readFileSync(join(SRC_DIR, file), 'utf-8');
      for (const pkg of FORBIDDEN_PACKAGES) {
        expect(
          content,
          `hud/src/${file} must remain data-model-agnostic and not reference "${pkg}"`,
        ).not.toContain(pkg);
      }
    }
  });

  it('keeps hud/package.json free of telemetry, ariadne, and chess.js dependencies', () => {
    const pkgPath = join(SRC_DIR, '..', 'package.json');
    if (!existsSync(pkgPath)) {
      // Flattened sandbox mirrors only copy hud/src/ under packages/hud/src/ without package.json.
      return;
    }

    const pkg = JSON.parse(readFileSync(pkgPath, 'utf-8')) as {
      name?: string;
      dependencies?: Record<string, string>;
      peerDependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    if (pkg.name !== '@minotaur-chess/hud') {
      return;
    }

    const allDeps = {
      ...pkg.dependencies,
      ...pkg.peerDependencies,
      ...pkg.devDependencies,
    };
    for (const forbidden of FORBIDDEN_PACKAGES) {
      expect(
        allDeps[forbidden],
        `hud/package.json must not depend on "${forbidden}"`,
      ).toBeUndefined();
    }
  });
});
