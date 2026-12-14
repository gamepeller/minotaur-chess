import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const SRC_DIR = dirname(fileURLToPath(import.meta.url));
const FORBIDDEN_PACKAGES = [
  '@minotaur-chess/telemetry',
  '@minotaur-chess/ariadne',
  'onnxruntime-web',
  'react-chessboard',
] as const;

const FORBIDDEN_IMPORT_PATTERNS = [
  /(?:from|import|require\s*\()\s*['"]\.\.\/.*web\//,
  /(?:from|import|require\s*\()\s*['"]@minotaur-chess\/(telemetry|ariadne)['"]/,
  /\b(?:evalToWhitePercent|formatEvalScore|scoreCp|scoreMate)\b/,
] as const;

function collectSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (
      entry.isFile() &&
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      entry.name !== 'hudIsolation.test.ts'
    ) {
      out.push(full);
    }
  }
  return out;
}

describe('@minotaur-chess/hud data-model isolation & zero-runtime-dep guarantee', () => {
  it('contains zero imports or references to telemetry, ariadne, onnxruntime-web, react-chessboard, or web/ recursively across hud/src/**', () => {
    const files = collectSourceFiles(SRC_DIR);
    expect(files.length).toBeGreaterThan(10);

    for (const file of files) {
      const rel = relative(SRC_DIR, file).replace(/\\/g, '/');
      const content = readFileSync(file, 'utf-8');
      for (const pkg of FORBIDDEN_PACKAGES) {
        expect(
          content,
          `hud/src/${rel} must remain analysis-schema-agnostic and not reference "${pkg}"`,
        ).not.toContain(pkg);
      }
      for (const re of FORBIDDEN_IMPORT_PATTERNS) {
        expect(
          re.test(content),
          `hud/src/${rel} must not import from forbidden path matching ${re}`,
        ).toBe(false);
      }
    }
  });

  it('keeps hud/package.json at zero runtime dependencies and free of forbidden packages', () => {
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

    expect(Object.keys(pkg.dependencies ?? {})).toEqual([]);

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
