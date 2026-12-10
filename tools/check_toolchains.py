"""Toolchain version sync guardrail & local environment doctor.

Single source of truth: toolchains.json at repo root.
  - `python tools/check_toolchains.py`          -> fail if repo pin files drift from toolchains.json
  - `python tools/check_toolchains.py --doctor` -> also print Pinned vs Local Installed versions
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
TOOLCHAINS_PATH = REPO_ROOT / "toolchains.json"


def load_toolchains() -> dict[str, str]:
    data = json.loads(TOOLCHAINS_PATH.read_text(encoding="utf-8"))
    return {k: str(v) for k, v in data.items() if k not in ("schema_version", "notes")}


def check_repo_sync(pinned: dict[str, str]) -> list[str]:
    errors: list[str] = []

    py_ver_file = REPO_ROOT / "telemetry" / "python" / ".python-version"
    if not py_ver_file.is_file():
        errors.append("Missing telemetry/python/.python-version")
    else:
        actual = py_ver_file.read_text(encoding="utf-8").strip()
        if actual != pinned["python"]:
            errors.append(
                f"telemetry/python/.python-version ({actual}) != toolchains.json python ({pinned['python']})"
            )

    pkg = json.loads((REPO_ROOT / "package.json").read_text(encoding="utf-8"))
    expected_pm = f"pnpm@{pinned['pnpm']}"
    actual_pm = pkg.get("packageManager")
    if actual_pm != expected_pm:
        errors.append(
            f"package.json packageManager ({actual_pm}) != expected ({expected_pm})"
        )

    return errors


def _find_emsdk_emcc() -> tuple[str | None, bool]:
    """Locate `emcc`, falling back to EMSDK env / Windows User registry / ~/emsdk."""
    on_path = shutil.which("emcc")
    if on_path:
        return on_path, True

    candidate_roots: list[Path] = []
    if env_root := os.environ.get("EMSDK"):
        candidate_roots.append(Path(env_root))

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
                            candidate_roots.append(Path(str(val)))
                except OSError:
                    pass
        except ImportError:
            pass

    candidate_roots.extend([Path.home() / "emsdk", Path("C:/emsdk")])

    exe_names = ("emcc.exe", "emcc.bat", "emcc") if sys.platform == "win32" else ("emcc",)
    for root in candidate_roots:
        em_dir = root / "upstream" / "emscripten"
        for name in exe_names:
            candidate = em_dir / name
            if candidate.is_file():
                return str(candidate), False

    return None, False


def _probe_version(cmd: list[str], pattern: str) -> tuple[str, bool]:
    resolved_cmd = list(cmd)
    via_fallback = False

    if cmd[0] == "emcc":
        emcc_path, on_path = _find_emsdk_emcc()
        if emcc_path is None:
            return "NOT FOUND", False
        resolved_cmd[0] = emcc_path
        via_fallback = not on_path
    elif shutil.which(cmd[0]) is None:
        return "NOT FOUND", False

    try:
        out = subprocess.check_output(
            resolved_cmd, stderr=subprocess.STDOUT, text=True, timeout=10
        )
    except Exception as exc:  # noqa: BLE001
        return f"ERROR ({exc})", via_fallback
    match = re.search(pattern, out)
    return (match.group(1) if match else out.strip().splitlines()[0]), via_fallback


def run_doctor(pinned: dict[str, str]) -> int:
    probes = {
        "emscripten": (["emcc", "--version"], r"(\d+\.\d+\.\d+)"),
        "node": (["node", "--version"], r"v?(\d+\.\d+\.\d+)"),
        "pnpm": (["pnpm", "--version"], r"(\d+\.\d+\.\d+)"),
        "uv": (["uv", "--version"], r"(\d+\.\d+\.\d+)"),
        "python": (
            ["uv", "run", "--project", "telemetry/python", "python", "--version"],
            r"(\d+\.\d+\.\d+)",
        ),
        "cmake": (["cmake", "--version"], r"(\d+\.\d+\.\d+)"),
        "ninja": (["ninja", "--version"], r"(\d+\.\d+\.\d+)"),
        "just": (["just", "--version"], r"(\d+\.\d+\.\d+)"),
    }

    print(f"{'Tool':<12} {'Pinned':<12} {'Installed':<16} Status")
    print("-" * 54)
    mismatches = 0
    for tool, (cmd, regex) in probes.items():
        want = pinned[tool]
        got, via_fallback = _probe_version(cmd, regex)
        if got == want:
            status = "OK (via EMSDK; reload shell for PATH)" if via_fallback else "OK"
        elif got.startswith(want.split(".")[0] + "."):
            status = "DRIFT (same major)"
            mismatches += 1
        else:
            status = "MISMATCH"
            mismatches += 1
        print(f"{tool:<12} {want:<12} {got:<16} {status}")

    return 0 if mismatches == 0 else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="Verify toolchain version pins")
    parser.add_argument(
        "--doctor",
        action="store_true",
        help="Compare local installed tool versions against toolchains.json",
    )
    args = parser.parse_args()

    pinned = load_toolchains()
    errors = check_repo_sync(pinned)
    if errors:
        for err in errors:
            print(f"TOOLCHAIN SYNC FAIL: {err}", file=sys.stderr)
        return 1

    print("OK: Repo toolchain pin files match toolchains.json.")
    if args.doctor:
        return run_doctor(pinned)
    return 0


if __name__ == "__main__":
    sys.exit(main())
