"""Thin wasmtime binding tests for minotaur_telemetry.wasm.

Consumes the single provenance-tracked real Lichess corpus
(`telemetry/fixtures/lichess_corpus.json`) — zero hand-typed FENs.
Full Draft 2020-12 JSON Schema validation, accounting invariants, color-mirror
symmetry, and the independent chess.js geometric oracle live canonically in
telemetry/ts/src/telemetry.test.ts.
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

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
CORPUS_PATH = Path(__file__).resolve().parents[2] / "fixtures" / "lichess_corpus.json"


def load_corpus() -> dict[str, Any]:
    return json.loads(CORPUS_PATH.read_text(encoding="utf-8"))


CORPUS = load_corpus()
CORPUS_BY_ID: dict[str, dict[str, Any]] = {p["id"]: p for p in CORPUS["positions"]}


def get_slot(slot: str) -> dict[str, Any]:
    return CORPUS_BY_ID[CORPUS["slots"][slot]]


SMOKE_SLOTS = (
    "pins_abs_and_rel",
    "hanging_piece",
    "mate_in_1",
    "king_attack",
    "french_bad_bishop",
    "fianchetto_unopposed_bishop",
    "masked_battery_king",
    "skewer",
    "opposite_bishops_endgame",
    "pawn_endgame_outside_square",
    "pawn_endgame_inside_square",
    "pawn_endgame_opposition",
    "pawnless_draw_endgame",
)


def test_engine_loaded_version_and_term_ids() -> None:
    engine = get_engine()
    assert engine.loaded, f"WASM not loaded: {engine.info()}"
    assert engine.version() == "0.4.0"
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


@pytest.mark.parametrize("slot", SMOKE_SLOTS)
def test_analyze_fen_smoke_and_envelope(slot: str) -> None:
    engine = get_engine()
    assert engine.loaded
    entry = get_slot(slot)
    fen = entry["fen"]
    result = engine.analyze_fen(fen)
    assert result["schema_version"] == "0.4.0", slot
    assert result["engine"]["core"] == "minotaur_telemetry", slot
    assert result["engine"]["hce"] == "arasan@v22.3.0-port", slot
    assert result["fen"] == fen, slot
    assert len(result["squares"]) == 64, slot
    assert set(result["sides"].keys()) == {"w", "b"}, slot
    assert "tactics" in result and "masked_batteries" in result["tactics"], slot
    assert "endgame" in result and "opposition" in result["endgame"], slot
    assert "total_1ply_cp" in result["summary"], slot


def test_preview_move_broken_defense() -> None:
    engine = get_engine()
    assert engine.loaded

    # Real Lichess puzzle move with broken defenses & new attacks
    entry = get_slot("broken_defense_preview")
    preview = engine.preview_move(entry["fen"], entry["preview_uci"])
    assert preview["schema_version"] == "0.4.0"
    assert preview["kind"] == "preview"
    assert preview["legal"] is True
    assert len(preview["broken_defenses"]) >= 1
    assert len(preview["new_attacks"]) >= 1

    # Programmatically constructed Scotch Game sequence from startpos (1.e4 e5 2.Nf3 Nc6 3.d4 Nf6)
    fen = DEFAULT_STARTPOS_FEN
    for uci in ("e2e4", "e7e5", "g1f3", "b8c6", "d2d4", "g8f6"):
        step = engine.preview_move(fen, uci)
        assert step["legal"] is True
        fen = step["fen_after"]
    scotch = engine.preview_move(fen, "f3e5")
    assert scotch["legal"] is True
    assert scotch["broken_defenses"] == [{"from": "f3", "to": "d4"}]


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


def test_v04_geometry_and_tactics_parity_on_lichess_corpus() -> None:
    engine = get_engine()
    assert engine.loaded
    assert CORPUS["license"] == "CC0-1.0"
    assert len(CORPUS["positions"]) >= 80

    # Real French Defense position: fixed pawns + same-color bishop context
    french = engine.analyze_fen(get_slot("french_bad_bishop")["fen"])
    assert (
        len(french["sides"]["w"]["pawns"]["fixed"])
        + len(french["sides"]["b"]["pawns"]["fixed"])
        >= 2
    )
    assert any(
        p["bishop_context"] is not None
        and len(p["bishop_context"]["same_color_fixed_pawns"]) >= 2
        for p in french["pieces"]
    )
    assert (
        french["sides"]["w"]["color_complex"]["light"]["control_net"]
        == -french["sides"]["b"]["color_complex"]["light"]["control_net"]
    )

    # Real Lichess pawn endgames: Rule of the Square (outside & inside) + opposition
    outside = engine.analyze_fen(get_slot("pawn_endgame_outside_square")["fen"])
    assert any(
        not pp["rule_of_square"]["enemy_king_in_square"] and len(pp["key_squares"]) > 0
        for pp in outside["endgame"]["passed_pawns"]
    )

    inside = engine.analyze_fen(get_slot("pawn_endgame_inside_square")["fen"])
    assert any(
        pp["rule_of_square"]["enemy_king_in_square"] and len(pp["key_squares"]) > 0
        for pp in inside["endgame"]["passed_pawns"]
    )

    opp = engine.analyze_fen(get_slot("pawn_endgame_opposition")["fen"])
    assert opp["endgame"]["opposition"] != "none"

    # Real Lichess skewer & masked battery aimed at king
    skewer_pos = engine.analyze_fen(get_slot("skewer")["fen"])
    assert len(skewer_pos["tactics"]["skewers"]) >= 1

    battery_pos = engine.analyze_fen(get_slot("masked_battery_king")["fen"])
    assert any(b["targets_king"] for b in battery_pos["tactics"]["masked_batteries"])

    # Connected rooks & candidate passed pawns
    conn = engine.analyze_fen(get_slot("connected_rooks_asymmetric")["fen"])
    assert (
        conn["sides"]["w"]["development"]["rooks_connected"]
        != conn["sides"]["b"]["development"]["rooks_connected"]
    )

    cand = engine.analyze_fen(get_slot("candidate_passed_pawn")["fen"])
    assert (
        len(cand["sides"]["w"]["pawns"]["candidate_passed"])
        + len(cand["sides"]["b"]["pawns"]["candidate_passed"])
        >= 1
    )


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
