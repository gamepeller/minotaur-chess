"""Cross-platform build helper for standalone minotaur_telemetry.wasm.

Compiles telemetry/engine/ with Emscripten (CMake + Ninja preset `wasm`),
updates the committed canonical binary at telemetry/wasm/minotaur_telemetry.wasm
(or verifies bit-for-bit parity with `--check`), and logs bundle size against
the 2 MB soft threshold.

Usage:
    python tools/build_wasm.py [--reconfigure] [--check]
"""

from __future__ import annotations

import argparse
import hashlib
import os
import shutil
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
ENGINE_DIR = REPO_ROOT / "telemetry" / "engine"
BUILD_WASM_DIR = ENGINE_DIR / "build-wasm"
WASM_OUTPUT = BUILD_WASM_DIR / "minotaur_telemetry.wasm"
CANONICAL_WASM = REPO_ROOT / "telemetry" / "wasm" / "minotaur_telemetry.wasm"
SOFT_SIZE_CAP_BYTES = 2 * 1024 * 1024


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _candidate_emsdk_roots() -> list[Path]:
    roots: list[Path] = []
    if env_root := os.environ.get("EMSDK"):
        roots.append(Path(env_root))

    if sys.platform == "win32":
        try:
            import winreg

            for hive, subkey in (
                (winreg.HKEY_CURRENT_USER, "Environment"),
                (
                    winreg.HKEY_LOCAL_MACHINE,
                    r"SYSTEM\CurrentControlSet\Control\Session Manager\Environment",
                ),
            ):
                try:
                    with winreg.OpenKey(hive, subkey) as key:
                        val, _ = winreg.QueryValueEx(key, "EMSDK")
                        if val:
                            roots.append(Path(str(val)))
                except OSError:
                    pass
        except ImportError:
            pass

    roots.extend([Path.home() / "emsdk", Path("C:/emsdk")])
    return roots


def _resolve_emcmake(env: dict[str, str]) -> str:
    on_path = shutil.which("emcmake", path=env.get("PATH"))
    if on_path:
        return on_path

    exe_names = ("emcmake.bat", "emcmake.exe", "emcmake") if sys.platform == "win32" else ("emcmake",)
    for root in _candidate_emsdk_roots():
        em_dir = root / "upstream" / "emscripten"
        for name in exe_names:
            candidate = em_dir / name
            if candidate.is_file():
                extra = os.pathsep.join([str(em_dir), str(root)])
                env["PATH"] = f"{extra}{os.pathsep}{env.get('PATH', '')}"
                env.setdefault("EMSDK", str(root))
                return str(candidate)

    raise FileNotFoundError(
        "Could not locate `emcmake` on PATH or under EMSDK / ~/emsdk. "
        "Activate Emscripten or set EMSDK before running `just build-wasm`."
    )


def _run(cmd: list[str], *, cwd: Path, env: dict[str, str]) -> None:
    result = subprocess.run(cmd, cwd=cwd, env=env, check=False)
    if result.returncode != 0:
        raise SystemExit(result.returncode)


def main() -> int:
    parser = argparse.ArgumentParser(description="Build standalone minotaur_telemetry.wasm")
    parser.add_argument(
        "--reconfigure",
        action="store_true",
        help="Force running `emcmake cmake --preset wasm` even when already configured",
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Rebuild and verify bit-for-bit parity with committed telemetry/wasm/minotaur_telemetry.wasm",
    )
    args = parser.parse_args()

    env = os.environ.copy()
    try:
        emcmake = _resolve_emcmake(env)
    except FileNotFoundError as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1

    cmake = shutil.which("cmake", path=env.get("PATH"))
    if not cmake:
        print("FAIL: `cmake` not found on PATH.", file=sys.stderr)
        return 1

    ninja_file = BUILD_WASM_DIR / "build.ninja"
    if args.reconfigure or not ninja_file.is_file():
        _run([emcmake, "cmake", "--preset", "wasm"], cwd=ENGINE_DIR, env=env)

    _run([cmake, "--build", "--preset", "wasm"], cwd=ENGINE_DIR, env=env)

    if not WASM_OUTPUT.is_file():
        print(f"FAIL: Expected WASM output not found at {WASM_OUTPUT}", file=sys.stderr)
        return 1

    built_bytes = WASM_OUTPUT.read_bytes()
    built_sha = _sha256_bytes(built_bytes)
    size_bytes = len(built_bytes)
    size_kb = round(size_bytes / 1024, 1)

    if args.check:
        if not CANONICAL_WASM.is_file():
            print(
                f"FAIL: Committed WASM missing at {CANONICAL_WASM.relative_to(REPO_ROOT)}. "
                "Run `just build-wasm` and commit it.",
                file=sys.stderr,
            )
            return 1
        committed_bytes = CANONICAL_WASM.read_bytes()
        committed_sha = _sha256_bytes(committed_bytes)
        if built_bytes != committed_bytes:
            print(
                "FAIL: Committed telemetry/wasm/minotaur_telemetry.wasm is out of sync with telemetry/engine/.\n"
                f"  committed: {len(committed_bytes)} bytes, sha256={committed_sha}\n"
                f"  built:     {size_bytes} bytes, sha256={built_sha}\n"
                "Run `just build-wasm` with the Emscripten version pinned in toolchains.json and commit the updated binary.",
                file=sys.stderr,
            )
            return 1
        print(
            f"OK: Committed telemetry/wasm/minotaur_telemetry.wasm matches freshly built engine "
            f"({size_bytes} bytes / {size_kb} KB, sha256={built_sha})."
        )
    else:
        CANONICAL_WASM.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(WASM_OUTPUT, CANONICAL_WASM)
        print(f"WASM bundle size: {size_bytes} bytes ({size_kb} KB), sha256={built_sha}")

    if size_bytes > SOFT_SIZE_CAP_BYTES:
        msg = f"WASM bundle size ({size_kb} KB) exceeds 2 MB soft threshold"
        if env.get("GITHUB_ACTIONS") == "true":
            print(f"::warning::{msg}")
        else:
            print(f"WARNING: {msg}", file=sys.stderr)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
