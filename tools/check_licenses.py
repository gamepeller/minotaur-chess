"""Permissive license guardrail for all JS packages, telemetry/python/, and telemetry/engine/third_party/.

Blocks known copyleft/restricted chess packages from entering distributed code.
"""

from __future__ import annotations

import json
import re
import sys
import tomllib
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
    "stockfish.js",
    "stockfish.wasm",
    "lila-stockfish-web",
    "maia3",
    "shakmaty",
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

    lockfile = REPO_ROOT / "pnpm-lock.yaml"
    if lockfile.is_file():
        lock_text = lockfile.read_text(encoding="utf-8")
        # Match package headers like `  chessground@9.0.0:` or `  '@lichess-org/chessground@9.0.0':`
        for pkg_name in re.findall(r"^\s{2}'?(@?[A-Za-z0-9_.-]+(?:/[A-Za-z0-9_.-]+)?)@", lock_text, re.M):
            if pkg_name.lower() in FORBIDDEN_NPM:
                errors.append(f"pnpm-lock.yaml contains forbidden transitive copyleft package: {pkg_name}")


def _extract_pep508_name(spec: str) -> str:
    m = re.match(r"^\s*([A-Za-z0-9_.-]+)", spec)
    return m.group(1).lower().replace("_", "-") if m else ""


def check_python_package(errors: list[str]) -> None:
    pyproject_path = REPO_ROOT / "telemetry" / "python" / "pyproject.toml"
    if not pyproject_path.is_file():
        errors.append("Missing telemetry/python/pyproject.toml")
        return
    data = tomllib.loads(pyproject_path.read_text(encoding="utf-8"))
    dep_lists: list[list[str]] = []
    project = data.get("project", {})
    if isinstance(project.get("dependencies"), list):
        dep_lists.append(project["dependencies"])
    opt_deps = project.get("optional-dependencies", {})
    if isinstance(opt_deps, dict):
        for group_deps in opt_deps.values():
            if isinstance(group_deps, list):
                dep_lists.append(group_deps)
    dep_groups = data.get("dependency-groups", {})
    if isinstance(dep_groups, dict):
        for group_deps in dep_groups.values():
            if isinstance(group_deps, list):
                dep_lists.append([d for d in group_deps if isinstance(d, str)])

    for deps in dep_lists:
        for spec in deps:
            normalized = _extract_pep508_name(spec)
            if normalized in FORBIDDEN_PYTHON:
                errors.append(f"telemetry/python/pyproject.toml contains forbidden copyleft dep: {spec}")

    uv_lock = REPO_ROOT / "telemetry" / "python" / "uv.lock"
    if uv_lock.is_file():
        lock_data = tomllib.loads(uv_lock.read_text(encoding="utf-8"))
        for pkg in lock_data.get("package", []):
            name = str(pkg.get("name", "")).lower().replace("_", "-")
            if name in FORBIDDEN_PYTHON:
                errors.append(f"telemetry/python/uv.lock contains forbidden copyleft package: {name}")


def check_restricted_artwork(errors: list[str]) -> None:
    for rel_dir in ("hud/src/board/pieceSets", "web/public"):
        target = REPO_ROOT / rel_dir
        if not target.is_dir():
            continue
        for item in target.rglob("*"):
            lowered = item.name.lower()
            if "cburnett" in lowered:
                errors.append(
                    f"{item.relative_to(REPO_ROOT).as_posix()} references restricted CC BY-SA Cburnett artwork"
                )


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
    check_restricted_artwork(errors)

    if errors:
        for err in errors:
            print(f"LICENSE GUARDRAIL FAIL: {err}", file=sys.stderr)
        return 1

    print("OK: Permissive license guardrail passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
