set windows-shell := ["powershell.exe", "-NoLogo", "-Command"]

# Show available recipes
default:
    @just --list

# Install JS workspace and Python binding dependencies
setup:
    pnpm install
    Set-Location telemetry/python; uv sync --dev

# Build standalone Emscripten WASM telemetry core and copy into telemetry/ts/dist/ and web/public/wasm/
build-wasm:
    $emsdk = if ($env:EMSDK) { $env:EMSDK } else { [Environment]::GetEnvironmentVariable("EMSDK", "User") }; if (-not (Get-Command emcmake -ErrorAction SilentlyContinue) -and $emsdk) { $env:Path = "$emsdk\upstream\emscripten;$emsdk;$env:Path" }; Set-Location telemetry/engine; emcmake cmake --preset wasm; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; cmake --build --preset wasm; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
    New-Item -ItemType Directory -Force -Path "telemetry/ts/dist" | Out-Null
    New-Item -ItemType Directory -Force -Path "web/public/wasm" | Out-Null
    Copy-Item "telemetry/engine/build-wasm/minotaur_telemetry.wasm" "telemetry/ts/dist/minotaur_telemetry.wasm" -Force
    Copy-Item "telemetry/engine/build-wasm/minotaur_telemetry.wasm" "web/public/wasm/minotaur_telemetry.wasm" -Force
    $size = (Get-Item "web/public/wasm/minotaur_telemetry.wasm").Length; $kb = [math]::Round($size / 1024, 1); Write-Host "WASM bundle size: $size bytes ($kb KB)"; if ($size -gt 2097152) { Write-Warning "WASM size ($kb KB) exceeds 2 MB soft threshold" }

# Typecheck and build library packages (telemetry, ariadne, hud)
build-libs:
    pnpm --filter @minotaur-chess/telemetry --filter @minotaur-chess/ariadne --filter @minotaur-chess/hud build

# Typecheck and build the Vite frontend bundle into web/dist/
build-web:
    pnpm --filter minotaur-web build

# Build standalone WASM core, all TS libraries, and web production bundle
build-all: build-wasm
    pnpm -r build

# Run permissive license check, toolchain sync check, Biome lint/format check, workspace typecheck/tests (WASM + Ajv), and Python wasmtime parity
test: check-licenses check-toolchains
    pnpm exec biome check .
    pnpm -r typecheck
    pnpm -r test
    Set-Location telemetry/python; uv run ruff check .
    Set-Location telemetry/python; uv run pytest

# Run permissive license guardrail
check-licenses:
    python tools/check_licenses.py

# Verify repo pin files match toolchains.json
check-toolchains:
    python tools/check_toolchains.py

# Compare local installed tool versions against toolchains.json
doctor:
    python tools/check_toolchains.py --doctor

# Start Vite dev server (HMR) for minotaur-web
dev:
    pnpm --filter minotaur-web dev

# Preview built web/dist/ bundle
preview:
    pnpm --filter minotaur-web preview

# Download and verify external static assets in data/ (e.g., Stockfish for ad hoc eval-sample)
fetch-assets:
    uv run --project telemetry/python python tools/fetch_assets.py

# Stage standalone flattened frontend + compiled WASM + contracts into build/sandbox/
export-sandbox: build-wasm
    python tools/export_sandbox.py --out build/sandbox

# Verify the exported standalone sandbox installs, typechecks, tests, and builds via npm
test-sandbox: export-sandbox
    Set-Location build/sandbox; npm.cmd install --no-audit --no-fund
    Set-Location build/sandbox; npm.cmd run typecheck
    Set-Location build/sandbox; npm.cmd test
    Set-Location build/sandbox; npm.cmd run build

# Sample random real-game positions, evaluate 1-Ply HCE vs Stockfish, and write logs to build/eval-logs/
eval-sample count="25" source="mixed" depth="16":
    uv run --project telemetry/python python tools/eval_hce_vs_stockfish.py --count {{count}} --source {{source}} --depth {{depth}}
