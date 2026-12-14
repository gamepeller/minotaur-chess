"""Stage a flattened standalone frontend + vendored workspace packages + compiled WASM
for Google AI Studio / Node sandboxes.

Usage:
    python tools/export_sandbox.py --out build/sandbox
"""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
WEB_DIR = REPO_ROOT / "web"
HUD_SRC_DIR = REPO_ROOT / "hud" / "src"
ARIADNE_SRC_DIR = REPO_ROOT / "ariadne" / "src"
TELEMETRY_TS_SRC_DIR = REPO_ROOT / "telemetry" / "ts" / "src"
CONTRACTS_DIR = REPO_ROOT / "telemetry" / "contracts"
FIXTURES_DIR = REPO_ROOT / "telemetry" / "fixtures"
TELEMETRY_WASM = REPO_ROOT / "telemetry" / "wasm" / "minotaur_telemetry.wasm"
PR_WORKFLOW_TEMPLATE = REPO_ROOT / "tools" / "sandbox_templates" / "pr-to-monorepo.yml"
SANDBOX_AGENTS_TEMPLATE = REPO_ROOT / "tools" / "sandbox_templates" / "SANDBOX_AGENTS.md"

EXCLUDED_WEB_DIRS = {
    "node_modules",
    "dist",
    ".vite",
    "coverage",
}
EXCLUDED_WEB_ROOT_FILES = {
    "pnpm-lock.yaml",
    "pnpm-workspace.yaml",
    ".env",
    ".env.local",
}

SANDBOX_ENV_KEYS: tuple[tuple[str, str], ...] = (
    ("VITE_UCI_ENGINE_JS_URL", "SANDBOX_UCI_ENGINE_JS_URL"),
    ("VITE_UCI_ENGINE_WASM_URL", "SANDBOX_UCI_ENGINE_WASM_URL"),
    ("VITE_MAIA_MODEL_URL", "SANDBOX_MAIA_MODEL_URL"),
    ("VITE_ONNX_WASM_BASE_URL", "SANDBOX_ONNX_WASM_BASE_URL"),
)

SANDBOX_VITE_CONFIG = """import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@minotaur-chess/telemetry': fileURLToPath(
        new URL('./packages/telemetry/src/index.ts', import.meta.url),
      ),
      '@minotaur-chess/ariadne': fileURLToPath(
        new URL('./packages/ariadne/src/index.ts', import.meta.url),
      ),
      '@minotaur-chess/hud/styles/hudAnimations.css': fileURLToPath(
        new URL('./packages/hud/src/styles/hudAnimations.css', import.meta.url),
      ),
      '@minotaur-chess/hud': fileURLToPath(
        new URL('./packages/hud/src/index.ts', import.meta.url),
      ),
    },
    dedupe: ['react', 'react-dom'],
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
    include: ['src/**/*.test.{ts,tsx}', 'packages/**/*.test.{ts,tsx}'],
  },
});
"""

SANDBOX_TSCONFIG = {
    "compilerOptions": {
        "target": "ES2022",
        "useDefineForClassFields": True,
        "lib": ["ES2022", "DOM", "DOM.Iterable"],
        "module": "ESNext",
        "skipLibCheck": True,
        "moduleResolution": "bundler",
        "resolveJsonModule": True,
        "isolatedModules": True,
        "moduleDetection": "force",
        "noEmit": True,
        "jsx": "react-jsx",
        "strict": True,
        "noUnusedLocals": True,
        "noUnusedParameters": True,
        "noFallthroughCasesInSwitch": True,
        "baseUrl": ".",
        "paths": {
            "@minotaur-chess/telemetry": ["./packages/telemetry/src/index.ts"],
            "@minotaur-chess/ariadne": ["./packages/ariadne/src/index.ts"],
            "@minotaur-chess/hud": ["./packages/hud/src/index.ts"],
        },
    },
    "include": ["src", "packages", "vite.config.ts"],
}


def render_sandbox_env(overrides: dict[str, str]) -> str:
    lines = [
        "# Sandbox runtime defaults for Google AI Studio and Node/browser sandboxes.",
        '# Edit these or use the in-app "Engines" drawer (persisted to localStorage).',
        "# Mirror-only file: blocked by the upstream valve from flowing into monorepo PRs.",
        "",
        "# Configurable remote engine URLs (CORS-enabled, single-threaded WASM / ONNX):",
    ]
    for vite_key, _env_key in SANDBOX_ENV_KEYS:
        val = overrides.get(vite_key, "").strip()
        if val:
            lines.append(f"{vite_key}={val}")
        else:
            lines.append(f"# {vite_key}=")
    return "\n".join(lines) + "\n"


SANDBOX_GITIGNORE = """node_modules/
dist/
.vite/
coverage/
.env.local
*.log
.DS_Store
Thumbs.db
"""

SANDBOX_PR_NOTES_TEMPLATE = """<!-- sandbox-pr-notes-template -->
# PR Change Notes

> **Instructions for AI Studio / Contributors:** Before pushing UI changes to `main`, replace this template (and remove the HTML comment on line 1) with a concise summary of what changed, why, and how it was tested. Every manual push to `main` automatically opens or updates a PR in the monorepo using these notes.

## Summary
- 

## What Changed
- 

## Verification
- 
"""

SANDBOX_ISSUES_README = """# Monorepo Issue Outbox (`issues/`)

To raise a GitHub Issue on the main Minotaur Chess monorepo from Google AI Studio (for C++ WASM telemetry changes, contract updates, Ariadne synthesis features, or new dependencies):

1. Create a new Markdown file in this folder, e.g. `issues/missing-pin-ray.md`.
2. Optionally include YAML frontmatter for `title` and `labels`:

```markdown
---
title: Expose relative pin target square in PositionTelemetry
labels: [telemetry]
---

## Problem
Describe what is missing or broken.

## Context / Reproduction
Include FEN, expected behavior, or screenshots/notes.
```

3. Push to `main`—the valve workflow automatically files the GitHub Issue on the monorepo (deduplicated by filename) and cross-links it if your push also opens a UI PR.

Files in `issues/` never enter monorepo PRs and reset cleanly on the next monorepo sync.
"""

SANDBOX_README = """# Minotaur Chess — Standalone Sandbox Mirror

> **AI Studio / Coding Agents:** Read **[AGENTS.md](AGENTS.md)** before editing files. Focus UI iteration in `src/` (workbench app) and `packages/hud/src/` (modular HUD library); treat `packages/telemetry/`, `packages/ariadne/`, `contracts/`, and `public/wasm/` as read-only plumbing and file issues in `issues/` for changes outside UI.

This repository is an **automated one-way flattened mirror** of Minotaur Chess (`web/` + `hud/` + `ariadne/` + `telemetry/ts/` + `telemetry/contracts/` + compiled `public/wasm/minotaur_telemetry.wasm`).

It is structured as a flat Vite + React + TypeScript npm project so it opens and runs directly in **Google AI Studio**, StackBlitz, CodeSandbox, or any Node sandbox without needing CMake, Emscripten, pnpm workspaces, or Python.

## Quick Start

```bash
npm install
npm run dev
```

Run checks (including the full Draft 2020-12 JSON Schema & compiled `minotaur_telemetry.wasm` contract suite):

```bash
npm run typecheck
npm test
npm run build
```

## Unified One-Way Valve Workflow (AI Studio ↔ Monorepo)

- **Downstream (Monorepo → Mirror `main`):** Pushes to monorepo `main` automatically refresh this mirror with the committed `minotaur_telemetry.wasm`.
- **Upstream PRs (Manual Push to `main` → Monorepo PR):**
  - Edit `PR_NOTES.md` (removing the `<!-- sandbox-pr-notes-template -->` marker) before pushing.
  - Edits in `src/**` (except `src/engines/sandboxDefaults.json`) and `index.html` map to `web/`, and edits in `packages/hud/src/**` map to `hud/src/`.
- **Read-only / monorepo-owned paths** (stripped automatically on upstream PRs):
  - `packages/telemetry/**`, `packages/ariadne/**`, `contracts/**`, `fixtures/**`, `public/wasm/**`, `docs/**`
  - `issues/**`, `PR_NOTES.md`, `AGENTS.md`, `README.md`, `package.json`, `tsconfig.json`, `vite.config.ts`, `src/engines/sandboxDefaults.json`, `.env`, `.gitignore`, `.github/**`, `.mirror-manifest.json`, `package-lock.json`
"""


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(65536), b""):
            digest.update(chunk)
    return digest.hexdigest()


def git_probe(args: list[str], fallback: str) -> str:
    try:
        out = subprocess.check_output(
            ["git", *args],
            cwd=REPO_ROOT,
            stderr=subprocess.DEVNULL,
            text=True,
            timeout=5,
        ).strip()
        return out or fallback
    except Exception:  # noqa: BLE001
        return fallback


def build_flat_package_json() -> dict[str, object]:
    web_pkg = json.loads((WEB_DIR / "package.json").read_text(encoding="utf-8"))
    deps: dict[str, str] = {}
    dev_deps: dict[str, str] = {}

    for rel in ("telemetry/ts/package.json", "ariadne/package.json", "hud/package.json", "web/package.json"):
        pkg = json.loads((REPO_ROOT / rel).read_text(encoding="utf-8"))
        for name, version in pkg.get("dependencies", {}).items():
            if name.startswith("@minotaur-chess/") or str(version).startswith("workspace:"):
                continue
            deps[name] = version
        for name, version in pkg.get("devDependencies", {}).items():
            if name.startswith("@minotaur-chess/") or str(version).startswith("workspace:"):
                continue
            dev_deps[name] = version

    # Avoid duplicating runtime deps in devDependencies
    for name in list(dev_deps):
        if name in deps:
            del dev_deps[name]

    flat_pkg: dict[str, object] = {
        "name": "minotaur-chess-sandbox",
        "version": web_pkg.get("version", "0.1.0"),
        "private": True,
        "type": "module",
        "license": "MIT",
        "scripts": web_pkg.get("scripts", {}),
        "dependencies": dict(sorted(deps.items())),
        "devDependencies": dict(sorted(dev_deps.items())),
    }
    return flat_pkg


def export_sandbox(
    out_dir: Path,
    *,
    source_repo: str,
    source_ref: str,
    source_sha: str,
    allow_missing_wasm: bool,
    env_overrides: dict[str, str] | None = None,
) -> dict[str, object]:
    if not TELEMETRY_WASM.is_file() and not allow_missing_wasm:
        raise FileNotFoundError(
            f"Missing canonical WASM binary at {TELEMETRY_WASM}. Run `just build-wasm` first."
        )

    if out_dir.exists():
        shutil.rmtree(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    # 1. Copy web/ source tree (excluding local deps, build artifacts, gitignored public/wasm, and pnpm-only files).
    for src in WEB_DIR.rglob("*"):
        if not src.is_file():
            continue
        rel = src.relative_to(WEB_DIR)
        if rel.parts and rel.parts[0] in EXCLUDED_WEB_DIRS:
            continue
        if len(rel.parts) >= 2 and rel.parts[0] == "public" and rel.parts[1] == "wasm":
            continue
        if len(rel.parts) == 1 and rel.parts[0] in EXCLUDED_WEB_ROOT_FILES:
            continue
        dst = out_dir / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)

    # 2. Vendor internal workspace package sources under packages/{telemetry,ariadne,hud}/src/.
    shutil.copytree(TELEMETRY_TS_SRC_DIR, out_dir / "packages" / "telemetry" / "src", dirs_exist_ok=True)
    shutil.copytree(ARIADNE_SRC_DIR, out_dir / "packages" / "ariadne" / "src", dirs_exist_ok=True)
    shutil.copytree(HUD_SRC_DIR, out_dir / "packages" / "hud" / "src", dirs_exist_ok=True)

    # 3. Restrict Tailwind v4 scanning in src/index.css strictly to src/ and vendored packages/hud/src
    #    (avoids scanning contracts/*.json, package-lock.json, or public/wasm/).
    css_path = out_dir / "src" / "index.css"
    if css_path.is_file():
        css_text = css_path.read_text(encoding="utf-8")
        needle = '@import "tailwindcss";\n@source "../../hud/src";'
        if needle not in css_text:
            raise RuntimeError(
                f"Expected Tailwind @source header in {css_path} for sandbox rewrite, got:\n{css_text[:200]}"
            )
        css_text = css_text.replace(
            needle,
            '@import "tailwindcss" source("../src");\n@source "../index.html";\n@source "../packages/hud/src";',
        )
        css_path.write_text(css_text, encoding="utf-8")

    # 4. Write flattened npm package.json, standalone tsconfig.json, and aliased vite.config.ts.
    (out_dir / "package.json").write_text(
        json.dumps(build_flat_package_json(), indent=2) + "\n", encoding="utf-8"
    )
    (out_dir / "tsconfig.json").write_text(
        json.dumps(SANDBOX_TSCONFIG, indent=2) + "\n", encoding="utf-8"
    )
    (out_dir / "vite.config.ts").write_text(SANDBOX_VITE_CONFIG, encoding="utf-8")

    # 5. Copy canonical telemetry WASM into public/wasm/ and record manifest metadata.
    wasm_files: dict[str, dict[str, object]] = {}
    out_wasm_dir = out_dir / "public" / "wasm"
    if TELEMETRY_WASM.is_file():
        out_wasm_dir.mkdir(parents=True, exist_ok=True)
        shutil.copy2(TELEMETRY_WASM, out_wasm_dir / "minotaur_telemetry.wasm")
    if out_wasm_dir.is_dir():
        for artifact in sorted(out_wasm_dir.rglob("*")):
            if not artifact.is_file():
                continue
            rel_posix = artifact.relative_to(out_dir).as_posix()
            wasm_files[rel_posix] = {
                "bytes": artifact.stat().st_size,
                "sha256": sha256_file(artifact),
            }

    # 6. Copy shared telemetry contracts & real Lichess test fixtures so `npm test` runs standalone.
    if CONTRACTS_DIR.is_dir():
        shutil.copytree(CONTRACTS_DIR, out_dir / "contracts", dirs_exist_ok=True)
    if FIXTURES_DIR.is_dir():
        shutil.copytree(FIXTURES_DIR, out_dir / "fixtures", dirs_exist_ok=True)

    # 7. Copy project docs if present (read-only reference; stripped on upstream PRs).
    docs_src = REPO_ROOT / "docs"
    if docs_src.is_dir():
        shutil.copytree(docs_src, out_dir / "docs", dirs_exist_ok=True)

    # 8. Write sandbox runtime config, gitignore, README, templates, workflow, and manifest.
    resolved_env = env_overrides or {}
    sandbox_defaults = {
        "telemetryWasmUrl": "",
        "uciEngineJsUrl": resolved_env.get("VITE_UCI_ENGINE_JS_URL", "").strip(),
        "uciEngineWasmUrl": resolved_env.get("VITE_UCI_ENGINE_WASM_URL", "").strip(),
        "maiaModelUrl": resolved_env.get("VITE_MAIA_MODEL_URL", "").strip(),
        "onnxWasmBaseUrl": resolved_env.get("VITE_ONNX_WASM_BASE_URL", "").strip(),
    }
    sandbox_defaults_path = out_dir / "src" / "engines" / "sandboxDefaults.json"
    sandbox_defaults_path.parent.mkdir(parents=True, exist_ok=True)
    sandbox_defaults_path.write_text(
        json.dumps(sandbox_defaults, indent=2) + "\n", encoding="utf-8"
    )
    (out_dir / ".env").write_text(render_sandbox_env(resolved_env), encoding="utf-8")
    (out_dir / ".gitignore").write_text(SANDBOX_GITIGNORE, encoding="utf-8")
    (out_dir / "README.md").write_text(SANDBOX_README, encoding="utf-8")
    (out_dir / "PR_NOTES.md").write_text(SANDBOX_PR_NOTES_TEMPLATE, encoding="utf-8")
    issues_dir = out_dir / "issues"
    issues_dir.mkdir(parents=True, exist_ok=True)
    (issues_dir / "README.md").write_text(SANDBOX_ISSUES_README, encoding="utf-8")

    if SANDBOX_AGENTS_TEMPLATE.is_file():
        shutil.copy2(SANDBOX_AGENTS_TEMPLATE, out_dir / "AGENTS.md")

    if PR_WORKFLOW_TEMPLATE.is_file():
        dst_workflow = out_dir / ".github" / "workflows" / "pr-to-monorepo.yml"
        dst_workflow.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(PR_WORKFLOW_TEMPLATE, dst_workflow)

    manifest: dict[str, object] = {
        "schema_version": 2,
        "source_repo": source_repo,
        "source_ref": source_ref,
        "source_sha": source_sha,
        "wasm_files": wasm_files,
    }
    (out_dir / ".mirror-manifest.json").write_text(
        json.dumps(manifest, indent=2) + "\n", encoding="utf-8"
    )
    return manifest


def main() -> int:
    parser = argparse.ArgumentParser(description="Export flattened standalone Minotaur Chess sandbox")
    parser.add_argument(
        "--out",
        type=Path,
        default=REPO_ROOT / "build" / "sandbox",
        help="Destination directory for exported sandbox tree",
    )
    parser.add_argument("--source-repo", default="", help="Source repo slug (owner/name)")
    parser.add_argument("--source-ref", default="", help="Source branch or ref name")
    parser.add_argument("--source-sha", default="", help="Source commit SHA")
    parser.add_argument(
        "--allow-missing-wasm",
        action="store_true",
        help="Allow export without committed telemetry/wasm/minotaur_telemetry.wasm",
    )
    args = parser.parse_args()

    source_repo = args.source_repo or git_probe(["config", "--get", "remote.origin.url"], "local")
    source_ref = args.source_ref or git_probe(["rev-parse", "--abbrev-ref", "HEAD"], "unknown")
    source_sha = args.source_sha or git_probe(["rev-parse", "HEAD"], "working-tree")

    env_overrides = {
        vite_key: os.environ.get(env_key, "").strip()
        for vite_key, env_key in SANDBOX_ENV_KEYS
    }

    try:
        manifest = export_sandbox(
            args.out.resolve(),
            source_repo=source_repo,
            source_ref=source_ref,
            source_sha=source_sha,
            allow_missing_wasm=args.allow_missing_wasm,
            env_overrides=env_overrides,
        )
    except FileNotFoundError as exc:
        print(f"EXPORT FAIL: {exc}", file=sys.stderr)
        return 1

    wasm_count = len(manifest["wasm_files"]) if isinstance(manifest["wasm_files"], dict) else 0
    print(f"OK: Exported standalone sandbox to {args.out.resolve()} ({wasm_count} WASM artifact(s)).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
