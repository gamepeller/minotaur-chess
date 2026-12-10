"""Thin wasmtime binding tests for minotaur_telemetry.wasm.

Full Draft 2020-12 JSON Schema validation, accounting invariants, color-mirror
symmetry, and Arasan HCE rule regressions live canonically in
telemetry/ts/src/telemetry.test.ts.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from minotaur_telemetry import (
    DEFAULT_STARTPOS_FEN,
    TELEMETRY_FLAG_INCLUDE_MOVES,
    TELEMETRY_FLAG_RAW_MGEG,
    EngineNotAvailableError,
    TelemetryEngine,
    get_engine,
)

CONTRACTS_DIR = Path(__file__).resolve().parents[2] / "contracts"

SAMPLE_POSITIONS = (
    ("startpos", DEFAULT_STARTPOS_FEN),
    ("pinned-piece", "2r1k1nr/4pp1p/pqn3p1/8/Q2bP3/3P1P2/1B3P1P/2R1KB1R w Kk - 0 18"),
    ("hanging-piece", "3r3k/ppp3p1/6rp/2P5/1n1P1p2/1Q3P1q/P3R2P/4RN1K w - - 0 32"),
    ("mate-in-1", "8/5k2/Q1b1p1r1/2B2r2/1P3n2/6P1/P4P1P/4RRK1 b - - 2 32"),
    ("king-attack", "6rk/pp3prp/5p2/3B4/1P3P2/P3Q2q/6N1/R4NK1 b - - 0 26"),
    ("pawnless-draw", "8/6R1/2N4p/8/8/4k3/7r/4K3 b - - 0 45"),
)


def test_engine_loaded_version_and_term_ids() -> None:
    engine = get_engine()
    assert engine.loaded, f"WASM not loaded: {engine.info()}"
    assert engine.version() == "0.3.0"
    assert engine.info()["runtime"] == "wasmtime"

    reg_doc = json.loads((CONTRACTS_DIR / "terms.json").read_text(encoding="utf-8"))
    expected_terms = [
        {
            "id": term["id"],
            "scope": term["scope"],
            "in_tev": term["in_tev"],
            "provenance": term["provenance"],
        }
        for term in reg_doc["terms"]
    ]
    assert len(expected_terms) == 39
    assert engine.term_ids() == expected_terms


@pytest.mark.parametrize(("label", "fen"), SAMPLE_POSITIONS)
def test_analyze_fen_smoke_and_envelope(label: str, fen: str) -> None:
    engine = get_engine()
    assert engine.loaded
    result = engine.analyze_fen(fen)
    assert result["schema_version"] == "0.3.0", label
    assert result["engine"]["core"] == "minotaur_telemetry", label
    assert result["engine"]["hce"] == "arasan@v22.3.0-port", label
    assert result["fen"] == fen, label
    assert len(result["squares"]) == 64, label
    assert set(result["sides"].keys()) == {"w", "b"}, label
    assert "total_1ply_cp" in result["summary"], label


def test_preview_move_broken_defense() -> None:
    engine = get_engine()
    assert engine.loaded
    fen = "r1bqkb1r/pppp1ppp/2n2n2/4p3/3PP3/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 4"
    preview = engine.preview_move(fen, "f3e5")
    assert preview["schema_version"] == "0.3.0"
    assert preview["kind"] == "preview"
    assert preview["legal"] is True
    assert preview["broken_defenses"] == [{"from": "f3", "to": "d4"}]


def test_flags_and_error_payloads() -> None:
    engine = get_engine()
    assert engine.loaded

    no_moves = engine.analyze_fen(DEFAULT_STARTPOS_FEN, flags=0)
    assert no_moves["moves"] == []

    raw_mgeg = engine.analyze_fen(
        DEFAULT_STARTPOS_FEN,
        flags=TELEMETRY_FLAG_INCLUDE_MOVES | TELEMETRY_FLAG_RAW_MGEG,
    )
    g1 = next(p for p in raw_mgeg["pieces"] if p["sq"] == "g1")
    assert g1["value"]["terms"]
    assert all("mg_cp" in t and "eg_cp" in t for t in g1["value"]["terms"])

    bad_fen = engine.analyze_fen("not a valid fen")
    assert bad_fen["error"]["code"] == "invalid_fen"

    bad_uci = engine.preview_move(DEFAULT_STARTPOS_FEN, "zzzz")
    assert bad_uci["error"]["code"] == "invalid_uci"

    illegal = engine.preview_move(DEFAULT_STARTPOS_FEN, "e2e5")
    assert illegal["legal"] is False
    assert illegal["fen_after"] is None


def test_missing_wasm_raises_engine_not_available(tmp_path: Path) -> None:
    missing = TelemetryEngine(wasm_path=tmp_path / "does-not-exist.wasm")
    assert not missing.loaded
    assert missing.version() is None
    with pytest.raises(EngineNotAvailableError):
        missing.analyze_fen(DEFAULT_STARTPOS_FEN)
    with pytest.raises(EngineNotAvailableError):
        missing.preview_move(DEFAULT_STARTPOS_FEN, "e2e4")
    with pytest.raises(EngineNotAvailableError):
        missing.term_ids()
