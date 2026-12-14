set windows-shell := ["powershell.exe", "-NoLogo", "-Command"]

python := if os_family() == "windows" { "python" } else { "python3" }
npm    := if os_family() == "windows" { "npm.cmd" } else { "npm" }

# Show available recipes
default:
    @just --list

# Install JS workspace and Python binding dependencies
setup:
    pnpm install
    uv sync --directory telemetry/python --dev

# Build standalone Emscripten WASM telemetry core into telemetry/wasm/minotaur_telemetry.wasm
build-wasm:
    {{python}} tools/build_wasm.py

# Rebuild telemetry/engine/ and verify bit-for-bit parity with committed telemetry/wasm/minotaur_telemetry.wasm
check-wasm:
    {{python}} tools/build_wasm.py --check

# Typecheck and build library packages (telemetry, ariadne, hud)
build-libs:
    pnpm --filter @minotaur-chess/telemetry --filter @minotaur-chess/ariadne --filter @minotaur-chess/hud build

# Typecheck and build the Vite frontend bundle into web/dist/
build-web:
    pnpm --filter minotaur-web build

# Build all TS libraries and web production bundle (using committed telemetry/wasm/minotaur_telemetry.wasm)
build-all:
    pnpm -r build

# Run Biome lint/format check, workspace typecheck, and JS/WASM/Ajv tests
test-js:
    pnpm exec biome check .
    pnpm -r typecheck
    pnpm -r test

# Run Ruff lint and Python wasmtime parity tests
[working-directory: 'telemetry/python']
test-py:
    uv run ruff check .
    uv run pytest

# Run full local verification suite (licenses, toolchains, JS/TS/WASM, Python)
test: check-licenses check-toolchains test-js test-py

# Run permissive license guardrail
check-licenses:
    {{python}} tools/check_licenses.py

# Verify repo pin files match toolchains.json
check-toolchains:
    {{python}} tools/check_toolchains.py

# Compare local installed tool versions against toolchains.json
doctor:
    {{python}} tools/check_toolchains.py --doctor

# Start Vite dev server (HMR) for minotaur-web
dev:
    pnpm --filter minotaur-web dev

# Preview built web/dist/ bundle
preview:
    pnpm --filter minotaur-web preview

# Download and verify external static assets in data/ (e.g., Stockfish for ad hoc eval-sample)
fetch-assets:
    uv run --project telemetry/python python tools/fetch_assets.py

# Stage standalone flattened frontend + committed WASM + contracts into build/sandbox/
export-sandbox:
    {{python}} tools/export_sandbox.py --out build/sandbox

# Install, typecheck, test, and build the staged sandbox in build/sandbox/
[working-directory: 'build/sandbox']
verify-sandbox:
    {{npm}} install --no-audit --no-fund
    {{npm}} run typecheck
    {{npm}} test
    {{npm}} run build

# Export and verify the standalone sandbox via npm
test-sandbox: export-sandbox verify-sandbox

# Sample random real-game positions, evaluate 1-Ply HCE vs Stockfish, and write logs to build/eval-logs/
eval-sample count="25" source="mixed" depth="16":
    uv run --project telemetry/python python tools/eval_hce_vs_stockfish.py --count {{count}} --source {{source}} --depth {{depth}}
