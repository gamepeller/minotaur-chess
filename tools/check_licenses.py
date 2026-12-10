"""Permissive license guardrail for all JS packages, telemetry/python/, and telemetry/engine/third_party/.

Blocks known copyleft/restricted chess packages from entering distributed code.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]

JS_PACKAGE_JSONS = (
    "package.json",
    "telemetry/ts/package.json",
    "ariadne/package.json",
    "hud/package.json",
    "web/package.json",
)

FORBIDDEN_NPM = {
    "chessground",
    "@lichess-org/chessground",
    "chessops",
    "stockfish",
    "stockfish.wasm",
}

FORBIDDEN_PYTHON = {
    "python-chess",
    "chess",
    "maia3",
}

FORBIDDEN_VENDOR_NAMES = {
    "chessground",
    "chessops",
    "shakmaty",
    "stockfish",
    "ethereal",
    "sunfish",
    "lozza",
    "gull",
    "ippolit",
    "sirius",
    "facon",
    "cburnett",
}


def check_js_packages(errors: list[str]) -> None:
    for rel in JS_PACKAGE_JSONS:
        pkg_path = REPO_ROOT / rel
        if not pkg_path.is_file():
            errors.append(f"Missing expected package manifest: {rel}")
            continue
        pkg = json.loads(pkg_path.read_text(encoding="utf-8"))
        for section in ("dependencies", "devDependencies", "peerDependencies", "optionalDependencies"):
            for dep in pkg.get(section, {}):
                if dep.lower() in FORBIDDEN_NPM:
                    errors.append(f"{rel} ({section}) contains forbidden copyleft dep: {dep}")


def check_python_package(errors: list[str]) -> None:
    pyproject_path = REPO_ROOT / "telemetry" / "python" / "pyproject.toml"
    if not pyproject_path.is_file():
        errors.append("Missing telemetry/python/pyproject.toml")
        return
    text = pyproject_path.read_text(encoding="utf-8")
    quoted = re.findall(r'"([A-Za-z0-9_.-]+)(?:[\[\]<>=!~;][^"]*)?"', text)
    for dep in quoted:
        normalized = dep.lower().replace("_", "-")
        if normalized in FORBIDDEN_PYTHON:
            errors.append(f"telemetry/python/pyproject.toml contains forbidden copyleft dep: {dep}")


def check_engine_vendor(errors: list[str]) -> None:
    vendor_dir = REPO_ROOT / "telemetry" / "engine" / "third_party"
    licenses_doc = vendor_dir / "LICENSES.md"
    if not licenses_doc.is_file():
        errors.append("Missing telemetry/engine/third_party/LICENSES.md provenance log")
        return

    licenses_text = licenses_doc.read_text(encoding="utf-8").lower()
    for child in vendor_dir.iterdir():
        if child.name == "LICENSES.md":
            continue
        lowered = child.name.lower()
        if lowered in FORBIDDEN_VENDOR_NAMES:
            errors.append(
                f"telemetry/engine/third_party/{child.name} matches forbidden copyleft/restricted name"
            )
        if lowered not in licenses_text:
            errors.append(
                f"telemetry/engine/third_party/{child.name} is not documented in telemetry/engine/third_party/LICENSES.md"
            )


def main() -> int:
    errors: list[str] = []
    check_js_packages(errors)
    check_python_package(errors)
    check_engine_vendor(errors)

    if errors:
        for err in errors:
            print(f"LICENSE GUARDRAIL FAIL: {err}", file=sys.stderr)
        return 1

    print("OK: Permissive license guardrail passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
