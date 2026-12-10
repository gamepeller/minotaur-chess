"""Wasmtime bridge to the standalone minotaur_telemetry.wasm module.

Both the TypeScript SDK (telemetry/ts/) and this Python binding execute the exact
same compiled minotaur_telemetry.wasm artifact for bit-for-bit identical telemetry.
"""

from __future__ import annotations

import json
import os
import threading
from pathlib import Path
from typing import Any

import wasmtime

DEFAULT_STARTPOS_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"

TELEMETRY_FLAG_INCLUDE_MOVES = 1 << 0
TELEMETRY_FLAG_RAW_MGEG = 1 << 1
TELEMETRY_FLAGS_DEFAULT = TELEMETRY_FLAG_INCLUDE_MOVES

WASM_ENV_VAR = "MINOTAUR_TELEMETRY_WASM"
WASM_FILENAME = "minotaur_telemetry.wasm"


class EngineNotAvailableError(RuntimeError):
    """Raised when minotaur_telemetry.wasm has not been built or found."""


def default_wasm_candidates() -> list[Path]:
    """Return ordered candidate locations for minotaur_telemetry.wasm."""
    candidates: list[Path] = []
    env_override = os.environ.get(WASM_ENV_VAR)
    if env_override:
        candidates.append(Path(env_override).expanduser())

    # Packaged wasm alongside module if bundled
    pkg_dir = Path(__file__).resolve().parent
    candidates.append(pkg_dir / WASM_FILENAME)

    # Monorepo layout: telemetry/python/src/minotaur_telemetry/engine.py -> parents[3] == telemetry/
    telemetry_dir = pkg_dir.parents[2]
    repo_root = telemetry_dir.parent
    candidates.extend(
        [
            telemetry_dir / "engine" / "build-wasm" / WASM_FILENAME,
            telemetry_dir / "ts" / "dist" / WASM_FILENAME,
            repo_root / "web" / "public" / "wasm" / WASM_FILENAME,
        ]
    )

    # Working-directory fallbacks
    cwd = Path.cwd()
    candidates.extend(
        [
            cwd / "telemetry" / "engine" / "build-wasm" / WASM_FILENAME,
            cwd / "telemetry" / "ts" / "dist" / WASM_FILENAME,
            cwd / "web" / "public" / "wasm" / WASM_FILENAME,
        ]
    )

    deduped: list[Path] = []
    seen: set[Path] = set()
    for path in candidates:
        resolved = path.resolve()
        if resolved not in seen:
            seen.add(resolved)
            deduped.append(resolved)
    return deduped


def _read_c_string(store: wasmtime.Store, memory: wasmtime.Memory, ptr: int) -> str:
    if ptr <= 0:
        return ""
    total_len = memory.data_len(store)
    chunk_size = 4096
    chunks: list[bytes] = []
    offset = ptr
    while offset < total_len:
        end = min(offset + chunk_size, total_len)
        buf = bytes(memory.read(store, offset, end))
        nul = buf.find(b"\x00")
        if nul != -1:
            chunks.append(buf[:nul])
            break
        chunks.append(buf)
        offset = end
    return b"".join(chunks).decode("utf-8")


class TelemetryEngine:
    def __init__(self, wasm_path: str | Path | None = None) -> None:
        self._lock = threading.Lock()
        self._wasm_path: Path | None = None
        self._load_error: str | None = None
        self._store: wasmtime.Store | None = None
        self._memory: wasmtime.Memory | None = None
        self._fn_version: wasmtime.Func | None = None
        self._fn_term_ids: wasmtime.Func | None = None
        self._fn_alloc: wasmtime.Func | None = None
        self._fn_analyze: wasmtime.Func | None = None
        self._fn_analyze_fen: wasmtime.Func | None = None
        self._fn_preview_move: wasmtime.Func | None = None
        self._fn_free: wasmtime.Func | None = None
        candidates = (
            [Path(wasm_path).expanduser().resolve()]
            if wasm_path is not None
            else default_wasm_candidates()
        )
        self._try_load(candidates)

    def _try_load(self, candidates: list[Path]) -> None:
        for candidate in candidates:
            if not candidate.is_file():
                continue
            try:
                engine = wasmtime.Engine()
                module = wasmtime.Module.from_file(engine, str(candidate))
                store = wasmtime.Store(engine)
                store.set_wasi(wasmtime.WasiConfig())
                linker = wasmtime.Linker(engine)
                linker.define_wasi()
                notify_growth = wasmtime.Func(
                    store,
                    wasmtime.FuncType([wasmtime.ValType.i32()], []),
                    lambda _memory_index: None,
                )
                linker.define(store, "env", "emscripten_notify_memory_growth", notify_growth)
                instance = linker.instantiate(store, module)
                exports = instance.exports(store)

                init_fn = exports.get("_initialize")
                if isinstance(init_fn, wasmtime.Func):
                    init_fn(store)

                memory = exports.get("memory")
                fn_version = exports.get("telemetry_version")
                fn_term_ids = exports.get("telemetry_term_ids")
                fn_alloc = exports.get("telemetry_alloc")
                fn_analyze = exports.get("telemetry_analyze")
                fn_analyze_fen = exports.get("telemetry_analyze_fen")
                fn_preview_move = exports.get("telemetry_preview_move")
                fn_free = exports.get("telemetry_free")

                if not (
                    isinstance(memory, wasmtime.Memory)
                    and isinstance(fn_version, wasmtime.Func)
                    and isinstance(fn_term_ids, wasmtime.Func)
                    and isinstance(fn_alloc, wasmtime.Func)
                    and isinstance(fn_analyze, wasmtime.Func)
                    and isinstance(fn_analyze_fen, wasmtime.Func)
                    and isinstance(fn_preview_move, wasmtime.Func)
                    and isinstance(fn_free, wasmtime.Func)
                ):
                    raise RuntimeError(
                        f"Missing required exports in {candidate}; found {list(exports.keys())}"
                    )

                self._store = store
                self._memory = memory
                self._fn_version = fn_version
                self._fn_term_ids = fn_term_ids
                self._fn_alloc = fn_alloc
                self._fn_analyze = fn_analyze
                self._fn_analyze_fen = fn_analyze_fen
                self._fn_preview_move = fn_preview_move
                self._fn_free = fn_free
                self._wasm_path = candidate
                self._load_error = None
                return
            except Exception as exc:  # noqa: BLE001
                self._load_error = f"{candidate}: {exc}"

    @property
    def loaded(self) -> bool:
        return self._store is not None

    def version(self) -> str | None:
        if not self.loaded:
            return None
        with self._lock:
            assert self._store is not None
            assert self._memory is not None
            assert self._fn_version is not None
            ptr = int(self._fn_version(self._store))
            return _read_c_string(self._store, self._memory, ptr)

    def term_ids(self) -> list[dict[str, Any]]:
        if not self.loaded:
            raise EngineNotAvailableError(
                "minotaur_telemetry.wasm not found. Run `just build-wasm` first."
            )
        with self._lock:
            assert self._store is not None
            assert self._memory is not None
            assert self._fn_term_ids is not None
            ptr = int(self._fn_term_ids(self._store))
            raw = _read_c_string(self._store, self._memory, ptr)
        return json.loads(raw)

    def info(self) -> dict[str, Any]:
        return {
            "loaded": self.loaded,
            "runtime": "wasmtime",
            "version": self.version(),
            "wasm_path": str(self._wasm_path) if self._wasm_path else None,
            "load_error": self._load_error,
        }

    def analyze_fen(
        self,
        fen: str = DEFAULT_STARTPOS_FEN,
        flags: int = TELEMETRY_FLAGS_DEFAULT,
    ) -> dict[str, Any]:
        if not self.loaded:
            raise EngineNotAvailableError(
                "minotaur_telemetry.wasm not found. Run `just build-wasm` first."
            )
        fen_bytes = fen.encode("utf-8") + b"\x00"
        with self._lock:
            assert self._store is not None
            assert self._memory is not None
            assert self._fn_alloc is not None
            assert self._fn_analyze is not None
            assert self._fn_free is not None

            in_ptr = int(self._fn_alloc(self._store, len(fen_bytes)))
            if not in_ptr:
                raise RuntimeError("telemetry_alloc returned NULL")
            try:
                self._memory.write(self._store, fen_bytes, in_ptr)
                out_ptr = int(self._fn_analyze(self._store, in_ptr, flags))
            finally:
                self._fn_free(self._store, in_ptr)

            if not out_ptr:
                raise RuntimeError("telemetry_analyze returned NULL (OOM)")
            try:
                raw = _read_c_string(self._store, self._memory, out_ptr)
            finally:
                self._fn_free(self._store, out_ptr)

        return json.loads(raw)

    def preview_move(self, fen: str, uci: str) -> dict[str, Any]:
        if not self.loaded:
            raise EngineNotAvailableError(
                "minotaur_telemetry.wasm not found. Run `just build-wasm` first."
            )
        fen_bytes = fen.encode("utf-8") + b"\x00"
        uci_bytes = uci.encode("utf-8") + b"\x00"
        with self._lock:
            assert self._store is not None
            assert self._memory is not None
            assert self._fn_alloc is not None
            assert self._fn_preview_move is not None
            assert self._fn_free is not None

            fen_ptr = int(self._fn_alloc(self._store, len(fen_bytes)))
            if not fen_ptr:
                raise RuntimeError("telemetry_alloc returned NULL")
            uci_ptr = 0
            try:
                self._memory.write(self._store, fen_bytes, fen_ptr)
                uci_ptr = int(self._fn_alloc(self._store, len(uci_bytes)))
                if not uci_ptr:
                    raise RuntimeError("telemetry_alloc returned NULL")
                self._memory.write(self._store, uci_bytes, uci_ptr)
                out_ptr = int(self._fn_preview_move(self._store, fen_ptr, uci_ptr))
            finally:
                if uci_ptr:
                    self._fn_free(self._store, uci_ptr)
                self._fn_free(self._store, fen_ptr)

            if not out_ptr:
                raise RuntimeError("telemetry_preview_move returned NULL (OOM)")
            try:
                raw = _read_c_string(self._store, self._memory, out_ptr)
            finally:
                self._fn_free(self._store, out_ptr)

        return json.loads(raw)


_singleton: TelemetryEngine | None = None


def get_engine() -> TelemetryEngine:
    global _singleton
    if _singleton is None:
        _singleton = TelemetryEngine()
    return _singleton
