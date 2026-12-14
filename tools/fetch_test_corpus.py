"""Fetch a reproducible, provenance-tracked corpus of real Lichess positions.

Harvests CC0-1.0 real game & puzzle positions from Hugging Face Datasets Server
(`Lichess/chess-puzzles` and `Lichess/chess-position-evaluations`) and writes a
compact committed fixture at `telemetry/fixtures/lichess_corpus.json`.

Design goals:
- Zero invented/hand-typed FENs: every position comes verbatim from Lichess with
  exact provenance (`puzzle_id` + `game_id` + URL, or `eval_offset`).
- Unbiased broad sample (~80 diverse real middlegames, openings, puzzles, and
  endgames) so independent reference oracles in TS/Python tests catch real-game
  edge cases without circularity.
- Guaranteed coverage of named showcase/feature slots (pins, skewers, masked
  batteries, hanging pieces, mate-in-1, king attack, French bad bishop,
  fianchetto unopposed bishop, candidate passed pawns, connected rooks,
  outposts/holes, quiet middlegame, material imbalances, opposite-colored
  bishops, rook endgame passers, Rule of the Square, opposition, pawnless draw,
  broken-defense preview move).

Usage:
    uv run --project telemetry/python python tools/fetch_test_corpus.py
"""

from __future__ import annotations

import argparse
import json
import random
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
TELEMETRY_PY_SRC = REPO_ROOT / "telemetry" / "python" / "src"
if str(TELEMETRY_PY_SRC) not in sys.path:
    sys.path.insert(0, str(TELEMETRY_PY_SRC))

from minotaur_telemetry import TelemetryEngine, get_engine

USER_AGENT = "minotaur-chess-corpus-fetcher/0.4"
DEFAULT_OUT = REPO_ROOT / "telemetry" / "fixtures" / "lichess_corpus.json"
DEFAULT_SEED = 20260401
HF_EVALS_MAX_OFFSET = 50_000_000

# Deterministic search queries on Lichess/chess-puzzles (CC0-1.0) covering diverse
# openings, tactical motifs, and endgame types.
PUZZLE_QUERIES: tuple[tuple[str, int], ...] = (
    ("pin", 30),
    ("skewer", 40),
    ("discoveredAttack", 40),
    ("hangingPiece", 25),
    ("mateIn1", 20),
    ("kingsideAttack", 30),
    ("French_Defense", 45),
    ("Kings_Indian_Defense", 40),
    ("pawnEndgame", 60),
    ("bishopEndgame", 50),
    ("rookEndgame", 40),
    ("endgame", 40),
    ("middlegame", 35),
)


def normalize_fen(raw: str) -> str:
    parts = raw.strip().split()
    if len(parts) == 4:
        return f"{' '.join(parts)} 0 1"
    if len(parts) == 5:
        return f"{' '.join(parts)} 1"
    return " ".join(parts)


def http_get_json(url: str, timeout: int = 30, retries: int = 3) -> Any:
    last_err: Exception | None = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            last_err = exc
            time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def fetch_puzzle_search(query: str, length: int, offset: int = 0) -> list[dict[str, Any]]:
    q = urllib.parse.quote(query)
    url = (
        "https://datasets-server.huggingface.co/search"
        f"?dataset=Lichess/chess-puzzles&config=default&split=train"
        f"&query={q}&offset={offset}&length={length}"
    )
    data = http_get_json(url)
    return [item["row"] for item in data.get("rows", [])]


def fetch_eval_batch(offset: int, length: int = 25) -> list[tuple[int, dict[str, Any]]]:
    url = (
        "https://datasets-server.huggingface.co/rows"
        f"?dataset=Lichess/chess-position-evaluations&config=default&split=train"
        f"&offset={offset}&length={length}"
    )
    data = http_get_json(url)
    return [(int(item["row_idx"]), item["row"]) for item in data.get("rows", [])]


def advance_moves(
    engine: TelemetryEngine, start_fen: str, moves: list[str], plies: int
) -> tuple[str, list[str]] | None:
    fen = start_fen
    applied: list[str] = []
    for uci in moves[:plies]:
        prev = engine.preview_move(fen, uci)
        if not prev.get("legal") or not prev.get("fen_after"):
            return None
        fen = str(prev["fen_after"])
        applied.append(uci)
    return fen, applied


def build_puzzle_candidates(
    engine: TelemetryEngine, rows: list[dict[str, Any]], query: str
) -> list[dict[str, Any]]:
    candidates: list[dict[str, Any]] = []
    for row in rows:
        puzzle_id = str(row.get("PuzzleId") or "").strip()
        game_id = str(row.get("GameId") or "").strip()
        raw_fen = normalize_fen(str(row.get("FEN") or ""))
        moves = [m for m in str(row.get("Moves") or "").split() if m]
        if not puzzle_id or not raw_fen or not moves:
            continue

        # Standard Lichess puzzle position is after Moves[0] (the opponent's setup move).
        ply1 = advance_moves(engine, raw_fen, moves, 1)
        if ply1 is None:
            continue
        fen1, applied1 = ply1
        themes = list(row.get("Themes") or [])
        opening_tags = list(row.get("OpeningTags") or [])
        rating = row.get("Rating")

        base_entry = {
            "id": f"lichess-puzzle-{puzzle_id}",
            "source": "lichess-puzzle",
            "puzzle_id": puzzle_id,
            "game_id": game_id or None,
            "url": f"https://lichess.org/training/{puzzle_id}",
            "game_url": f"https://lichess.org/{game_id}" if game_id else None,
            "rating": int(rating) if isinstance(rating, int) else None,
            "themes": themes,
            "opening_tags": opening_tags,
            "query_tag": query,
            "setup_moves": applied1,
            "next_move": moves[1] if len(moves) >= 2 else None,
            "fen": fen1,
        }
        candidates.append(base_entry)

        # For skewer/discoveredAttack/pawnEndgame puzzles, the motif is often created on
        # Moves[1] (the winning tactic move itself), which is also a verbatim game position.
        if query in ("skewer", "discoveredAttack", "pawnEndgame") and len(moves) >= 2:
            ply2 = advance_moves(engine, fen1, moves[1:], 1)
            if ply2 is not None:
                fen2, applied2 = ply2
                candidates.append(
                    {
                        **base_entry,
                        "id": f"lichess-puzzle-{puzzle_id}-ply2",
                        "setup_moves": applied1 + applied2,
                        "next_move": moves[2] if len(moves) >= 3 else None,
                        "fen": fen2,
                    }
                )
    return candidates


def has_term(rep: dict[str, Any], term_id: str) -> bool:
    for p in rep.get("pieces", []):
        if any(t["id"] == term_id for t in p["value"]["terms"]):
            return True
    for side in ("w", "b"):
        if any(t["id"] == term_id for t in rep["sides"][side]["terms"]):
            return True
    for sq in rep.get("squares", []):
        if any(t["id"] == term_id for t in sq["terms"]):
            return True
    return False


def match_slots(
    cand: dict[str, Any], rep: dict[str, Any], engine: TelemetryEngine
) -> tuple[list[str], dict[str, Any] | None]:
    """Identify which coverage slots this real Lichess position satisfies."""
    matched: list[str] = []
    preview_info: dict[str, Any] | None = None
    pieces = rep["pieces"]
    sides = rep["sides"]
    summary = rep["summary"]
    tactics = rep["tactics"]
    endgame = rep["endgame"]

    abs_pins = [p for p in pieces if p["tactics"]["pin"] and p["tactics"]["pin"]["kind"] == "abs"]
    rel_pins = [p for p in pieces if p["tactics"]["pin"] and p["tactics"]["pin"]["kind"] == "rel"]
    if abs_pins and rel_pins:
        matched.append("pins_abs_and_rel")
    if any(p["type"] == "P" for p in abs_pins):
        matched.append("pinned_pawn")
    if any(p["type"] in ("N", "B", "R") for p in abs_pins):
        matched.append("pinned_piece_hce")

    if any(
        p["tactics"]["is_hanging"] and p["tactics"]["exposure_see_cp"] >= 300 for p in pieces
    ) and abs(summary["tactical_see_adjustment_cp"]) >= 300:
        matched.append("hanging_piece")

    if any(m["mate"] for m in rep.get("moves", [])):
        matched.append("mate_in_1")

    for c in ("w", "b"):
        k = sides[c]["king"]
        if len(k["danger_attackers"]) >= 3 and k["danger_cp"] < -30:
            matched.append("king_attack")
            break

    if (
        any(
            p["tactics"]["overloaded"] and len(p["tactics"]["sole_defender_of"]) >= 2
            for p in pieces
        )
        and summary["second_max_threat_cp"] > 0
    ):
        matched.append("overloaded_multi_threat")

    if tactics["masked_batteries"]:
        matched.append("masked_battery")
        if any(b["targets_king"] for b in tactics["masked_batteries"]):
            matched.append("masked_battery_king")

    if tactics["skewers"]:
        matched.append("skewer")

    if any(p["tactics"]["xray_attackers"] for p in pieces):
        matched.append("xray_threat")

    if any(
        p["bishop_context"] is not None and len(p["bishop_context"]["same_color_fixed_pawns"]) >= 2
        for p in pieces
    ) and (len(sides["w"]["pawns"]["fixed"]) >= 2 or len(sides["b"]["pawns"]["fixed"]) >= 2):
        opening_tags = cand.get("opening_tags") or []
        if any("French" in tag for tag in opening_tags):
            matched.append("french_bad_bishop")
        else:
            matched.append("closed_center_bad_bishop")

    if any(
        p["bishop_context"] is not None
        and p["bishop_context"]["unopposed"]
        and p["bishop_context"]["on_long_diagonal"] is not None
        for p in pieces
    ):
        matched.append("fianchetto_unopposed_bishop")

    if sides["w"]["pawns"]["candidate_passed"] or sides["b"]["pawns"]["candidate_passed"]:
        matched.append("candidate_passed_pawn")

    if sides["w"]["development"]["rooks_connected"] != sides["b"]["development"]["rooks_connected"]:
        matched.append("connected_rooks_asymmetric")

    if any(
        (sq["flags"]["outpost_for_w"] and sq["flags"]["pawn_attacked_by_w"])
        or (sq["flags"]["outpost_for_b"] and sq["flags"]["pawn_attacked_by_b"])
        for sq in rep["squares"]
    ):
        matched.append("supported_outpost")

    if any(sq["flags"]["hole_for_w"] or sq["flags"]["hole_for_b"] for sq in rep["squares"]):
        matched.append("weak_hole")

    if (
        summary["tactical_see_adjustment_cp"] == 0
        and not any(p["tactics"]["is_hanging"] for p in pieces)
        and summary["phase_mg_ratio"] >= 0.45
        and len(pieces) >= 22
    ):
        matched.append("quiet_middlegame")

    if has_term(rep, "exchange_imbalance"):
        matched.append("material_imbalance_exchange")

    if summary["endgame_draw_reason"] == "opposite_colored_bishops":
        matched.append("opposite_bishops_endgame")

    if has_term(rep, "rook_behind_passer") and endgame["passed_pawns"]:
        matched.append("rook_endgame_passer")

    if any(
        not pp["rule_of_square"]["enemy_king_in_square"] and len(pp["key_squares"]) > 0
        for pp in endgame["passed_pawns"]
    ):
        matched.append("pawn_endgame_outside_square")

    if any(
        pp["rule_of_square"]["enemy_king_in_square"] and len(pp["key_squares"]) > 0
        for pp in endgame["passed_pawns"]
    ):
        matched.append("pawn_endgame_inside_square")

    if endgame["opposition"] != "none":
        matched.append("pawn_endgame_opposition")

    if summary["endgame_draw_reason"] in (
        "pawnless_kr_minor_vs_kr",
        "no_mating_material_minor_only",
        "wrong_bishop_rook_pawn",
    ):
        matched.append("pawnless_draw_endgame")

    next_move = cand.get("next_move")
    if isinstance(next_move, str) and len(next_move) >= 4 and len(pieces) >= 12:
        prev = engine.preview_move(cand["fen"], next_move)
        if prev.get("legal") and prev.get("broken_defenses") and prev.get("new_attacks"):
            matched.append("broken_defense_preview")
            preview_info = {
                "uci": next_move,
                "broken_defenses": prev["broken_defenses"],
                "new_attacks": prev["new_attacks"],
            }

    return matched, preview_info


def main() -> int:
    parser = argparse.ArgumentParser(description="Harvest real Lichess test corpus")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--seed", type=int, default=DEFAULT_SEED)
    parser.add_argument("--broad-count", type=int, default=75)
    args = parser.parse_args()

    engine = get_engine()
    if not engine.loaded:
        print("FAIL: minotaur_telemetry.wasm not built. Run `just build-wasm` first.", file=sys.stderr)
        return 1

    rng = random.Random(args.seed)
    raw_candidates: list[dict[str, Any]] = []
    seen_fens: set[str] = set()

    def add_candidate(cand: dict[str, Any]) -> None:
        fen = cand["fen"]
        if fen in seen_fens:
            return
        seen_fens.add(fen)
        raw_candidates.append(cand)

    print("Fetching real Lichess puzzle positions by theme/opening...")
    for query, count in PUZZLE_QUERIES:
        rows = fetch_puzzle_search(query, count)
        built = build_puzzle_candidates(engine, rows, query)
        for cand in built:
            add_candidate(cand)
        print(f"  {query:22s}: +{len(built)} candidates (unique total: {len(raw_candidates)})")

    print("Fetching real Lichess position-evaluation rows across deterministic offsets...")
    eval_offsets = [rng.randint(0, HF_EVALS_MAX_OFFSET) for _ in range(10)]
    for offset in eval_offsets:
        batch = fetch_eval_batch(offset, length=25)
        for row_idx, row in batch:
            fen = normalize_fen(str(row.get("fen") or ""))
            if not fen:
                continue
            line_moves = str(row.get("line") or "").split()
            add_candidate(
                {
                    "id": f"lichess-eval-{row_idx}",
                    "source": "lichess-eval",
                    "eval_offset": row_idx,
                    "url": (
                        "https://huggingface.co/datasets/Lichess/chess-position-evaluations"
                        f"#row={row_idx}"
                    ),
                    "depth": row.get("depth"),
                    "dataset_cp": row.get("cp"),
                    "dataset_mate": row.get("mate"),
                    "themes": [],
                    "opening_tags": [],
                    "setup_moves": [],
                    "next_move": line_moves[0] if line_moves else None,
                    "fen": fen,
                }
            )
    print(f"Total unique real Lichess candidates gathered: {len(raw_candidates)}")

    # Evaluate candidates and assign coverage slots
    desired_slots = [
        "pins_abs_and_rel",
        "pinned_pawn",
        "pinned_piece_hce",
        "hanging_piece",
        "mate_in_1",
        "king_attack",
        "overloaded_multi_threat",
        "masked_battery",
        "masked_battery_king",
        "skewer",
        "xray_threat",
        "french_bad_bishop",
        "closed_center_bad_bishop",
        "fianchetto_unopposed_bishop",
        "candidate_passed_pawn",
        "connected_rooks_asymmetric",
        "supported_outpost",
        "weak_hole",
        "quiet_middlegame",
        "material_imbalance_exchange",
        "opposite_bishops_endgame",
        "rook_endgame_passer",
        "pawn_endgame_outside_square",
        "pawn_endgame_inside_square",
        "pawn_endgame_opposition",
        "pawnless_draw_endgame",
        "broken_defense_preview",
    ]

    slot_owners: dict[str, str] = {}
    selected_by_id: dict[str, dict[str, Any]] = {}
    valid_pool: list[dict[str, Any]] = []

    for cand in raw_candidates:
        rep = engine.analyze_fen(cand["fen"])
        if "error" in rep:
            continue
        if rep["status"] in ("checkmate", "stalemate"):
            continue
        matched, preview_info = match_slots(cand, rep, engine)
        entry = {
            "id": cand["id"],
            "source": cand["source"],
            "fen": cand["fen"],
            "url": cand["url"],
            "puzzle_id": cand.get("puzzle_id"),
            "game_id": cand.get("game_id"),
            "game_url": cand.get("game_url"),
            "eval_offset": cand.get("eval_offset"),
            "rating": cand.get("rating"),
            "themes": cand.get("themes", []),
            "opening_tags": cand.get("opening_tags", []),
            "setup_moves": cand.get("setup_moves", []),
            "slots": [],
        }
        if preview_info is not None:
            entry["preview_uci"] = preview_info["uci"]
        # Strip null optional keys for a clean compact JSON fixture
        entry = {k: v for k, v in entry.items() if v is not None}

        took_slot = False
        for slot in matched:
            if slot in desired_slots and slot not in slot_owners:
                slot_owners[slot] = entry["id"]
                entry["slots"].append(slot)
                took_slot = True
        if took_slot:
            selected_by_id[entry["id"]] = entry
        else:
            valid_pool.append(entry)

    # Also grab extra unbiased broad positions across both puzzles and evals
    eval_pool = [e for e in valid_pool if e["source"] == "lichess-eval"]
    puzzle_pool = [e for e in valid_pool if e["source"] == "lichess-puzzle"]
    rng.shuffle(eval_pool)
    rng.shuffle(puzzle_pool)

    n_eval_extra = min(len(eval_pool), args.broad_count // 2)
    n_puzzle_extra = min(len(puzzle_pool), args.broad_count - n_eval_extra)
    for entry in eval_pool[:n_eval_extra] + puzzle_pool[:n_puzzle_extra]:
        selected_by_id[entry["id"]] = entry

    # Ensure every selected position has its slot list accurate and deterministic order
    positions = sorted(selected_by_id.values(), key=lambda e: e["id"])
    missing_slots = [s for s in desired_slots if s not in slot_owners]

    corpus = {
        "schema_version": 1,
        "license": "CC0-1.0",
        "sources": [
            "https://huggingface.co/datasets/Lichess/chess-puzzles",
            "https://huggingface.co/datasets/Lichess/chess-position-evaluations",
        ],
        "seed": args.seed,
        "count": len(positions),
        "slots": dict(sorted(slot_owners.items())),
        "positions": positions,
    }

    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(corpus, indent=2) + "\n", encoding="utf-8")

    print(f"\nWrote {len(positions)} real Lichess positions to {args.out}")
    print(f"Covered {len(slot_owners)}/{len(desired_slots)} feature slots.")
    if missing_slots:
        print(f"Missing slots (may need wider search): {missing_slots}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
