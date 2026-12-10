# ADR-0002: One-Way Valve Mirror for Stateless Frontend Sandboxes

- **Status:** Accepted
- **Date:** 2026-12-10
- **Related:** [ADR-0001](0001-minotaur-architecture-and-provenance.md)

---

## 1. Context

Rapid visual and architectural iteration on `hud/` and `web/` benefits from browser/Node sandboxes such as **Google AI Studio**, StackBlitz, and CodeSandbox. Those environments expect a flat Vite/npm repository root (`package.json`, `index.html`, `src/`, `public/wasm/*.wasm`) synced to the repository's default branch, and cannot run CMake, Emscripten, or Python tooling.

At the same time, the Minotaur Chess monorepo must preserve:
1. **Clean Git history:** Compiled `.wasm` binaries remain gitignored in the monorepo (`web/public/wasm/`, `telemetry/ts/dist/`).
2. **Strict permissive licensing:** No copyleft packages or CC BY-SA assets may slip into `hud/` or `web/` unchecked.
3. **Human-gated merges:** Scratchpad edits pushed from Google AI Studio must enter monorepo `main` strictly via a reviewed Pull Request guarded by full monorepo CI.

---

## 2. Decision

Maintain an automated **one-way valve** between `minotaur-chess` and a dedicated sandbox mirror repository (e.g., `minotaur-sandbox`, linked to a fresh Google AI Studio project):

### 1. Downstream Sync (Monorepo → Sandbox Mirror `main`)
- **Exporter:** `tools/export_sandbox.py` (`just export-sandbox` / `just test-sandbox`) stages a self-contained flat Vite/npm project containing:
  - `web/` copied to root (`src/`, `index.html`, `public/wasm/minotaur_telemetry.wasm`).
  - Internal workspace package sources vendored under `packages/{telemetry,ariadne,hud}/src/` and wired via Vite/TS path aliases (`@minotaur-chess/{telemetry,ariadne,hud}`).
  - Read-only `contracts/` (copied from `telemetry/contracts/` so the full `Ajv2020` + WASM Vitest suite runs identically in the sandbox) and read-only `docs/`.
  - Synthesized flat `package.json` (npm-compatible, no `pnpm` pin), `tsconfig.json`, `vite.config.ts`, `AGENTS.md` (from `tools/sandbox_templates/SANDBOX_AGENTS.md`), `PR_NOTES.md`, `issues/README.md`, `.mirror-manifest.json`, and `.github/workflows/pr-to-monorepo.yml`.
- **Tailwind CSS v4 scan scoping:** `export_sandbox.py` rewrites `web/src/index.css` from `@import "tailwindcss";` + `@source "../../hud/src";` to:
  ```css
  @import "tailwindcss" source("../src");
  @source "../index.html";
  @source "../packages/hud/src";
  ```
  Without restricting `source("../src")`, Tailwind v4 scans `contracts/*.json` and `package-lock.json` in the flattened sandbox root, bloating CSS output and slowing builds dramatically. The upstream PR workflow reverses this rewrite cleanly so sandbox and monorepo production builds stay byte-identical.
- **Workflow:** `.github/workflows/sync-to-sandbox.yml` compiles `minotaur_telemetry.wasm` with pinned Emscripten from `toolchains.json` and pushes a **fast-forward tree-replace commit** onto mirror `main` (avoiding force-push divergence prompts in AI Studio):
  - **Automatic:** on push to monorepo `main` modifying `web/**`, `hud/**`, `ariadne/**`, `telemetry/{ts,engine,contracts}/**`, `docs/**`, `toolchains.json`, `tools/export_sandbox.py`, or `tools/sandbox_templates/**`.
  - **Manual (`workflow_dispatch`):** supports pushing any branch or performing a clean `force_reset`.

### 2. Upstream Valve (Sandbox Mirror `main` / `pr/**` → Monorepo PR & Issues)
- **Trigger:** `tools/sandbox_templates/pr-to-monorepo.yml` runs on any non-bot push to mirror `main` or `pr/**` (skipping `minotaur-valve[bot]` / `mirror: sync ...` commits to prevent loops).
- **Allowlisted Edit Firewall:**
  - `src/**` (excluding `src/engines/sandboxDefaults.json`) + `index.html` → maps to `monorepo/web/` (restoring monorepo `src/index.css` `@source` directives).
  - `packages/hud/src/**` → maps to `monorepo/hud/src/`.
  - **Explicitly stripped / read-only:** `packages/telemetry/**`, `packages/ariadne/**`, `contracts/**`, `public/wasm/**`, `docs/**`, `issues/**`, `PR_NOTES.md`, `AGENTS.md`, `README.md`, `src/engines/sandboxDefaults.json`, synthesized root configs (`package.json`, `tsconfig.json`, `vite.config.ts`), `.env`, `.github/**`, `.mirror-manifest.json`, and npm lockfiles.
- **Documented PRs & Issue Outbox:**
  - Replacing the template in `PR_NOTES.md` promotes structured change notes + non-bot commit history into the monorepo PR description (reset on the next downstream sync).
  - Dropping Markdown files into `issues/*.md` (optional `title` / `labels` YAML frontmatter) opens deduplicated GitHub Issues directly on `minotaur-chess` and cross-links them on any PR opened in the same push — allowing sandbox sessions to request C++ telemetry, contract, or Ariadne changes cleanly.
- **CI Parity:** Because PRs are opened with a GitHub App installation token, monorepo `ci.yml` (`check_licenses.py`, `check_toolchains.py`, real Emscripten WASM build, Vitest + Ajv, standalone sandbox export/build verification, Ruff, and `wasmtime` pytest) executes automatically before merge.

### 3. Unified Permissive Browser Engines (`Arasan` + `Maia-2`)
- `web/src/engines/` provides engine-agnostic runtime configuration (`engineConfig.ts`, `localStorage` overrides + in-app **Engines** drawer), a generic single-threaded UCI Web Worker loader (`uciWorkerClient.ts`, Blob bootstrapper + Cache Storage requiring no `SharedArrayBuffer` / COOP-COEP headers), and a MIT `onnxruntime-web` loader (`maiaWorkerClient.ts`).
- **Permissive defaults everywhere:** `Maia-2` (`renatospc/maia2-rapid` MIT ONNX on Hugging Face) is pre-configured as the default model URL (loaded on demand), and Phase 1.4 adds a permissive single-threaded UCI WASM engine default (**Arasan** MIT target) across both `minotaur-web` and the sandbox mirror — while keeping all custom UCI/Maia URLs runtime-configurable. No GPL Stockfish CDN URLs are shipped in public defaults or sandbox variables.

### 4. Non-Expiring, Rename-Proof Cross-Repo Auth
- Both workflows read partner slugs from repository variables (`vars.MIRROR_REPO` in monorepo, `vars.MONOREPO_REPO` in mirror) and authenticate via a private personal GitHub App (`vars.VALVE_APP_ID` + `secrets.VALVE_APP_PRIVATE_KEY`) minting ephemeral 1-hour installation tokens via `actions/create-github-app-token@v2`.

---

## 3. One-Time GitHub App Setup Checklist (Fresh Repos)

1. Create (or reuse) a private personal GitHub App at **GitHub Settings → Developer settings → GitHub Apps**:
   - **Webhook:** Uncheck **Active**
   - **Repository permissions:** `Contents: Read and write`, `Issues: Read and write`, `Pull requests: Read and write`, `Workflows: Read and write`
   - **Installation:** *Only select repositories* → select both `<owner>/minotaur-chess` and `<owner>/minotaur-sandbox`.
2. Configure repository variables & secrets on both repos:
   ```powershell
   gh variable set MIRROR_REPO --repo <owner>/minotaur-chess --body "<owner>/minotaur-sandbox"
   gh variable set MONOREPO_REPO --repo <owner>/minotaur-sandbox --body "<owner>/minotaur-chess"
   gh variable set VALVE_APP_ID --repo <owner>/minotaur-chess --body "<APP_ID>"
   gh variable set VALVE_APP_ID --repo <owner>/minotaur-sandbox --body "<APP_ID>"
   gh secret set VALVE_APP_PRIVATE_KEY --repo <owner>/minotaur-chess < path\to\private-key.pem
   gh secret set VALVE_APP_PRIVATE_KEY --repo <owner>/minotaur-sandbox < path\to\private-key.pem
   ```
3. Optional sandbox default overrides (permissive URLs only): `SANDBOX_UCI_ENGINE_JS_URL`, `SANDBOX_UCI_ENGINE_WASM_URL`, `SANDBOX_MAIA_MODEL_URL`, `SANDBOX_ONNX_WASM_BASE_URL` on `<owner>/minotaur-chess`.

---

## 4. Consequences

- Google AI Studio and other Node sandboxes open `minotaur-sandbox` directly with `npm install && npm run dev`, 0 ms in-browser `minotaur_telemetry.wasm`, full Vitest + Ajv contract tests, and instant edits to both `web/` and `@minotaur-chess/hud`.
- Monorepo `telemetry/`, `ariadne/`, `hud/`, `web/`, and `docs/` maintain a single source of truth with full license and CI enforcement on every sandbox PR.
