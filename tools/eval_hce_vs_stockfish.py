"""Ad hoc evaluation harness: sample random real-game positions, evaluate with
1-ply HCE (minotaur_telemetry.wasm via wasmtime) + Stockfish (local UCI subprocess or
dataset Stockfish evals), and write Markdown + JSONL logs for inspection.

Usage:
    uv run --project telemetry/python python tools/eval_hce_vs_stockfish.py --count 25 --source mixed
    just eval-sample
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import math
import os
import random
import re
import shutil
import statistics
import subprocess
import sys
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[1]
TELEMETRY_PY_SRC = REPO_ROOT / "telemetry" / "python" / "src"
if str(TELEMETRY_PY_SRC) not in sys.path:
    sys.path.insert(0, str(TELEMETRY_PY_SRC))

from minotaur_telemetry import TelemetryEngine, get_engine

HF_EVALS_ROWS = 1_000_000_000
HF_PUZZLES_ROWS = 6_150_000
USER_AGENT = "minotaur-chess-eval-harness/0.1"


@dataclass
class SampledPosition:
    fen: str
    source: str
    ref_id: str
    meta: str
    dataset_sf_cp: int | None = None
    dataset_sf_mate: int | None = None
    dataset_sf_depth: int | None = None
    dataset_sf_pv: str | None = None


@dataclass
class StockfishResult:
    mode: str  # "local-uci" | "dataset" | "unavailable"
    engine_name: str
    depth: int | None
    cp_white: int | None
    mate_white: int | None
    best_move: str | None
    pv: str | None


def normalize_fen(raw: str) -> str:
    parts = raw.strip().split()
    if len(parts) == 4:
        return f"{' '.join(parts)} 0 1"
    if len(parts) == 5:
        return f"{' '.join(parts)} 1"
    return " ".join(parts)


def http_get_json(url: str, timeout: int = 20) -> Any:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fetch_eval_positions(rng: random.Random, count: int) -> list[SampledPosition]:
    results: list[SampledPosition] = []
    seen: set[str] = set()
    attempts = 0
    while len(results) < count and attempts < max(10, count * 2):
        attempts += 1
        offset = rng.randint(0, HF_EVALS_ROWS - 10)
        batch_len = min(5, count - len(results) + 1)
        url = (
            "https://datasets-server.huggingface.co/rows"
            f"?dataset=Lichess/chess-position-evaluations&config=default&split=train"
            f"&offset={offset}&length={batch_len}"
        )
        data = http_get_json(url)
        rows = data.get("rows", [])
        if not rows:
            continue
        row = rows[0]["row"]
        fen = normalize_fen(row["fen"])
        if fen in seen:
            continue
        seen.add(fen)
        line = row.get("line") or ""
        results.append(
            SampledPosition(
                fen=fen,
                source="lichess-eval",
                ref_id=f"eval@{offset}",
                meta=f"d{row.get('depth')}",
                dataset_sf_cp=row.get("cp"),
                dataset_sf_mate=row.get("mate"),
                dataset_sf_depth=row.get("depth"),
                dataset_sf_pv=line,
            )
        )
    return results


def fetch_puzzle_positions(
    rng: random.Random, count: int, engine: TelemetryEngine
) -> list[SampledPosition]:
    results: list[SampledPosition] = []
    seen: set[str] = set()
    attempts = 0
    while len(results) < count and attempts < max(10, count * 2):
        attempts += 1
        offset = rng.randint(0, HF_PUZZLES_ROWS - 10)
        url = (
            "https://datasets-server.huggingface.co/rows"
            f"?dataset=Lichess/chess-puzzles&config=default&split=train"
            f"&offset={offset}&length=1"
        )
        data = http_get_json(url)
        rows = data.get("rows", [])
        if not rows:
            continue
        row = rows[0]["row"]
        moves = str(row.get("Moves") or "").split()
        raw_fen = normalize_fen(row["FEN"])
        fen = raw_fen
        if moves:
            prev = engine.preview_move(raw_fen, moves[0])
            if prev.get("legal") and prev.get("fen_after"):
                fen = prev["fen_after"]
        if fen in seen:
            continue
        seen.add(fen)
        themes = row.get("Themes") or []
        theme_str = ", ".join(themes[:4]) if isinstance(themes, list) else str(themes)
        results.append(
            SampledPosition(
                fen=fen,
                source="lichess-puzzle",
                ref_id=f"#{row.get('PuzzleId', offset)}",
                meta=f"elo {row.get('Rating', '?')} · {theme_str}".strip(" ·"),
            )
        )
    return results


def fetch_chesscom_positions(count: int) -> list[SampledPosition]:
    results: list[SampledPosition] = []
    seen: set[str] = set()
    attempts = 0
    while len(results) < count and attempts < max(6, count * 3):
        attempts += 1
        data = http_get_json("https://api.chess.com/pub/puzzle/random")
        raw_fen = data.get("fen")
        if not raw_fen:
            continue
        fen = normalize_fen(raw_fen)
        if fen in seen:
            continue
        seen.add(fen)
        title = str(data.get("title") or "Daily Puzzle").strip()
        url = str(data.get("url") or "").strip()
        slug = url.rstrip("/").split("/")[-1] if url else f"cc-{len(results) + 1}"
        results.append(
            SampledPosition(
                fen=fen,
                source="chesscom-puzzle",
                ref_id=slug,
                meta=title,
            )
        )
    return results


def load_fen_file(path: Path, count: int | None) -> list[SampledPosition]:
    results: list[SampledPosition] = []
    for idx, line in enumerate(path.read_text(encoding="utf-8").splitlines(), start=1):
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        fen = normalize_fen(stripped)
        results.append(
            SampledPosition(
                fen=fen,
                source="fen-file",
                ref_id=f"{path.name}:{idx}",
                meta="local file",
            )
        )
        if count is not None and len(results) >= count:
            break
    return results


def discover_stockfish(explicit_path: str) -> Path | None:
    if explicit_path:
        p = Path(explicit_path)
        if p.is_file():
            return p
        raise FileNotFoundError(f"Stockfish binary not found at: {explicit_path}")

    env_path = os.environ.get("STOCKFISH_PATH", "").strip()
    if env_path and Path(env_path).is_file():
        return Path(env_path)

    data_sf_dir = REPO_ROOT / "data" / "stockfish"
    if data_sf_dir.is_dir():
        patterns = ["*stockfish*.exe", "stockfish*.exe", "*stockfish*"]
        for pat in patterns:
            for cand in sorted(data_sf_dir.rglob(pat)):
                if cand.is_file() and cand.suffix.lower() not in (".zip", ".txt", ".md", ".pdf"):
                    return cand

    which = shutil.which("stockfish")
    if which:
        return Path(which)
    return None


class LocalStockfishUci:
    """Minimal pure-stdlib UCI subprocess wrapper for an external Stockfish binary."""

    def __init__(self, binary_path: Path, *, threads: int = 2, hash_mb: int = 64) -> None:
        self.binary_path = binary_path
        self.engine_name = binary_path.name
        self._proc = subprocess.Popen(
            [str(binary_path)],
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            text=True,
            bufsize=1,
        )
        self._send("uci")
        for line in self._read_until("uciok"):
            if line.startswith("id name "):
                self.engine_name = line[len("id name ") :].strip()
        self._send(f"setoption name Threads value {threads}")
        self._send(f"setoption name Hash value {hash_mb}")
        self._send("isready")
        self._read_until("readyok")

    def _send(self, cmd: str) -> None:
        assert self._proc.stdin is not None
        self._proc.stdin.write(cmd + "\n")
        self._proc.stdin.flush()

    def _read_until(self, token: str) -> list[str]:
        assert self._proc.stdout is not None
        lines: list[str] = []
        for raw in self._proc.stdout:
            line = raw.strip()
            lines.append(line)
            if line == token or line.startswith(token + " "):
                break
        return lines

    def analyze(self, fen: str, depth: int) -> StockfishResult:
        stm = fen.split()[1] if len(fen.split()) >= 2 else "w"
        stm_sign = 1 if stm == "w" else -1

        self._send("ucinewgame")
        self._send("isready")
        self._read_until("readyok")
        self._send(f"position fen {fen}")
        self._send(f"go depth {depth}")

        best_cp_stm: int | None = None
        best_mate_stm: int | None = None
        best_depth: int | None = None
        best_pv: str | None = None
        best_move: str | None = None

        score_re = re.compile(r"\bscore\s+(cp|mate)\s+(-?\d+)(?:\s+(lowerbound|upperbound))?")
        depth_re = re.compile(r"\bdepth\s+(\d+)")
        pv_re = re.compile(r"\bpv\s+(.+)$")

        for line in self._read_until("bestmove"):
            if line.startswith("info "):
                sm = score_re.search(line)
                if sm:
                    bound = sm.group(3)
                    # Prefer exact scores; accept bounded only if we don't have one yet.
                    if bound is None or (best_cp_stm is None and best_mate_stm is None):
                        kind, val = sm.group(1), int(sm.group(2))
                        if kind == "cp":
                            best_cp_stm = val
                            best_mate_stm = None
                        else:
                            best_mate_stm = val
                            best_cp_stm = None
                        dm = depth_re.search(line)
                        if dm:
                            best_depth = int(dm.group(1))
                        pm = pv_re.search(line)
                        if pm:
                            best_pv = pm.group(1).strip()
            elif line.startswith("bestmove "):
                parts = line.split()
                if len(parts) >= 2 and parts[1] != "(none)":
                    best_move = parts[1]

        cp_white = (best_cp_stm * stm_sign) if best_cp_stm is not None else None
        mate_white = (best_mate_stm * stm_sign) if best_mate_stm is not None else None
        return StockfishResult(
            mode="local-uci",
            engine_name=self.engine_name,
            depth=best_depth,
            cp_white=cp_white,
            mate_white=mate_white,
            best_move=best_move,
            pv=best_pv,
        )

    def close(self) -> None:
        try:
            self._send("quit")
            self._proc.wait(timeout=3)
        except Exception:  # noqa: BLE001
            self._proc.kill()


def format_cp(cp: int | None, mate: int | None = None) -> str:
    if mate is not None:
        return f"+M{mate}" if mate > 0 else f"-M{abs(mate)}"
    if cp is None:
        return "N/A"
    return f"{cp / 100.0:+.2f}"


def clamp_cp(val: int, limit: int = 1500) -> int:
    return max(-limit, min(limit, val))


def pearson_r(xs: list[float], ys: list[float]) -> float | None:
    if len(xs) < 2:
        return None
    mx = statistics.mean(xs)
    my = statistics.mean(ys)
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys, strict=True))
    dx = math.sqrt(sum((x - mx) ** 2 for x in xs))
    dy = math.sqrt(sum((y - my) ** 2 for y in ys))
    if dx == 0 or dy == 0:
        return None
    return num / (dx * dy)


def extract_top_terms(rep: dict[str, Any], limit: int = 6) -> list[str]:
    entries: list[tuple[int, str]] = []
    for p in rep.get("pieces", []):
        sign = 1 if p["color"] == "w" else -1
        for t in p["value"]["terms"]:
            w_cp = sign * t["cp"]
            if abs(w_cp) >= 10:
                entries.append((abs(w_cp), f"{p['color']}{p['type']}@{p['sq']} {t['id']} ({w_cp:+d})"))
    for side in ("w", "b"):
        sign = 1 if side == "w" else -1
        for t in rep["sides"][side]["terms"]:
            w_cp = sign * t["cp"]
            if abs(w_cp) >= 10:
                entries.append((abs(w_cp), f"{side} {t['id']} ({w_cp:+d})"))
    entries.sort(key=lambda item: item[0], reverse=True)
    return [label for _, label in entries[:limit]]


def evaluate_positions(
    positions: list[SampledPosition],
    *,
    engine: TelemetryEngine,
    sf_uci: LocalStockfishUci | None,
    sf_depth: int,
) -> list[dict[str, Any]]:
    records: list[dict[str, Any]] = []
    for idx, pos in enumerate(positions, start=1):
        rep = engine.analyze_fen(pos.fen)
        if "error" in rep:
            print(f"[{idx}/{len(positions)}] SKIP invalid FEN ({pos.ref_id}): {rep['error']}", file=sys.stderr)
            continue

        if sf_uci is not None:
            sf = sf_uci.analyze(pos.fen, sf_depth)
        elif pos.dataset_sf_cp is not None or pos.dataset_sf_mate is not None:
            pv_moves = (pos.dataset_sf_pv or "").split()
            sf = StockfishResult(
                mode="dataset",
                engine_name="Lichess dataset Stockfish",
                depth=pos.dataset_sf_depth,
                cp_white=pos.dataset_sf_cp,
                mate_white=pos.dataset_sf_mate,
                best_move=pv_moves[0] if pv_moves else None,
                pv=pos.dataset_sf_pv,
            )
        else:
            sf = StockfishResult(
                mode="unavailable",
                engine_name="none",
                depth=None,
                cp_white=None,
                mate_white=None,
                best_move=None,
                pv=None,
            )

        summary = rep["summary"]
        hce_total = int(summary["total_1ply_cp"])
        hce_static = round(
            (
                summary["material_cp"]
                + summary["positional_total_cp"]
                + summary["king_safety_cp"]
            )
            * summary["endgame_draw_scale"]
        )
        delta_cp = (hce_total - sf.cp_white) if sf.cp_white is not None else None
        hanging_sqs = [
            f"{p['color']}{p['type']}@{p['sq']}(-{p['tactics']['exposure_see_cp']}cp)"
            for p in rep["pieces"]
            if p["tactics"]["is_hanging"]
        ]
        pinned_sqs = [
            f"{p['color']}{p['type']}@{p['sq']}({p['tactics']['pin']['kind']})"
            for p in rep["pieces"]
            if p["tactics"]["pin"] is not None
        ]
        is_quiet = summary["tactical_see_adjustment_cp"] == 0 and not hanging_sqs

        record = {
            "index": len(records) + 1,
            "source": pos.source,
            "ref_id": pos.ref_id,
            "meta": pos.meta,
            "fen": pos.fen,
            "side_to_move": rep["side_to_move"],
            "status": rep["status"],
            "phase_mg_ratio": summary["phase_mg_ratio"],
            "is_quiet": is_quiet,
            "stockfish": {
                "mode": sf.mode,
                "engine": sf.engine_name,
                "depth": sf.depth,
                "cp_white": sf.cp_white,
                "mate_white": sf.mate_white,
                "best_move": sf.best_move,
                "pv": sf.pv,
            },
            "hce_1ply": {
                "total_1ply_cp": hce_total,
                "static_no_see_cp": hce_static,
                "material_cp": summary["material_cp"],
                "positional_total_cp": summary["positional_total_cp"],
                "king_safety_cp": summary["king_safety_cp"],
                "tactical_see_adjustment_cp": summary["tactical_see_adjustment_cp"],
                "max_see_cp": summary["max_see_cp"],
                "second_max_threat_cp": summary["second_max_threat_cp"],
                "endgame_draw_scale": summary["endgame_draw_scale"],
                "endgame_draw_reason": summary["endgame_draw_reason"],
            },
            "delta_1ply_minus_sf_cp": delta_cp,
            "top_terms": extract_top_terms(rep),
            "hanging": hanging_sqs,
            "pins": pinned_sqs,
            "king_danger": {
                "w": {
                    "danger_cp": rep["sides"]["w"]["king"]["danger_cp"],
                    "attackers": len(rep["sides"]["w"]["king"]["danger_attackers"]),
                    "mult": rep["sides"]["w"]["king"]["danger_multiplier"],
                },
                "b": {
                    "danger_cp": rep["sides"]["b"]["king"]["danger_cp"],
                    "attackers": len(rep["sides"]["b"]["king"]["danger_attackers"]),
                    "mult": rep["sides"]["b"]["king"]["danger_multiplier"],
                },
            },
        }
        records.append(record)
        sf_disp = format_cp(sf.cp_white, sf.mate_white)
        d_disp = f"{delta_cp:+d}cp" if delta_cp is not None else "—"
        print(
            f"[{len(records):2d}/{len(positions)}] {pos.source:15s} {pos.ref_id:14s} "
            f"SF={sf_disp:>7s}  1Ply={format_cp(hce_total):>7s}  Δ={d_disp:>8s}"
        )
    return records


def summarize_subset(rows: list[dict[str, Any]]) -> dict[str, Any]:
    paired = [r for r in rows if r["delta_1ply_minus_sf_cp"] is not None]
    if not paired:
        return {"n": 0}
    abs_deltas = [abs(r["delta_1ply_minus_sf_cp"]) for r in paired]
    static_abs = [abs(r["hce_1ply"]["static_no_see_cp"] - r["stockfish"]["cp_white"]) for r in paired]
    decisive = [r for r in paired if abs(r["stockfish"]["cp_white"]) >= 100]
    sign_ok = sum(
        1
        for r in decisive
        if (r["hce_1ply"]["total_1ply_cp"] > 0) == (r["stockfish"]["cp_white"] > 0)
    )
    xs = [float(clamp_cp(r["stockfish"]["cp_white"])) for r in paired]
    ys = [float(clamp_cp(r["hce_1ply"]["total_1ply_cp"])) for r in paired]
    return {
        "n": len(paired),
        "mae_cp": round(statistics.mean(abs_deltas), 1),
        "median_abs_cp": round(statistics.median(abs_deltas), 1),
        "static_mae_cp": round(statistics.mean(static_abs), 1),
        "sign_agree_pct": round(100.0 * sign_ok / len(decisive), 1) if decisive else None,
        "decisive_n": len(decisive),
        "pearson_r_clamped": round(r_val, 3) if (r_val := pearson_r(xs, ys)) is not None else None,
    }


def render_markdown_report(
    records: list[dict[str, Any]],
    *,
    timestamp: str,
    seed: int,
    source: str,
    wasm_version: str | None,
    sf_label: str,
    sf_depth: int,
) -> str:
    all_stats = summarize_subset(records)
    quiet_stats = summarize_subset([r for r in records if r["is_quiet"]])
    tactical_stats = summarize_subset([r for r in records if not r["is_quiet"]])
    mate_count = sum(1 for r in records if r["stockfish"]["mate_white"] is not None)

    lines: list[str] = [
        f"# 1-Ply HCE vs. Stockfish Ad Hoc Eval Log ({timestamp})",
        "",
        "All scores are **White-perspective** (`+` favors White, `-` favors Black; `1.00 = 100 cp`).",
        "",
        "## Run Metadata",
        f"- **Seed:** `{seed}`",
        f"- **Source:** `{source}` (`{len(records)}` positions evaluated; `{mate_count}` Stockfish mate positions)",
        f"- **1-Ply Telemetry Core:** `minotaur_telemetry.wasm` v`{wasm_version}` (`arasan@v22.3.0-port` + 1-ply SEE/tactics)",
        f"- **Stockfish Reference:** `{sf_label}` (target depth `{sf_depth}`)",
        "",
        "## Aggregate Summary (Non-Mate Paired Positions)",
        "",
        "| Bucket | N | MAE (1-Ply Total) | Median `|Δ|` | MAE (Static, No SEE) | Sign Agree (`|SF|≥1.00`) | Pearson `r` (clamped ±15) |",
        "| :--- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]

    for label, st in [
        ("**All Non-Mate**", all_stats),
        ("Quiet (`tac_see == 0`, no hanging)", quiet_stats),
        ("Tactical (`tac_see != 0` or hanging)", tactical_stats),
    ]:
        if st["n"] == 0:
            lines.append(f"| {label} | 0 | — | — | — | — | — |")
        else:
            sa = f"{st['sign_agree_pct']}% ({st['decisive_n']})" if st["sign_agree_pct"] is not None else "—"
            pr = f"{st['pearson_r_clamped']:.3f}" if st["pearson_r_clamped"] is not None else "—"
            lines.append(
                f"| {label} | {st['n']} | {st['mae_cp']:.1f} cp | {st['median_abs_cp']:.1f} cp | "
                f"{st['static_mae_cp']:.1f} cp | {sa} | {pr} |"
            )

    lines.extend(
        [
            "",
            "## Position Comparison Table",
            "",
            "| # | Source | Ref | Phase | SF | 1-Ply | Mat | Pos | KS | TacSEE | Scale | Δ(1Ply−SF) | SF Best | FEN |",
            "| ---: | :--- | :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | :--- | :--- |",
        ]
    )

    for r in records:
        sf = r["stockfish"]
        h = r["hce_1ply"]
        sf_str = format_cp(sf["cp_white"], sf["mate_white"])
        d_cp = r["delta_1ply_minus_sf_cp"]
        d_str = f"{d_cp:+d}" if d_cp is not None else "—"
        scale_str = (
            f"{h['endgame_draw_scale']:.2f}"
            if h["endgame_draw_scale"] != 1.0
            else "1.00"
        )
        lines.append(
            f"| {r['index']} | {r['source']} | `{r['ref_id']}` | {r['phase_mg_ratio']:.2f} | "
            f"`{sf_str}` | `{format_cp(h['total_1ply_cp'])}` | {h['material_cp']:+d} | "
            f"{h['positional_total_cp']:+d} | {h['king_safety_cp']:+d} | "
            f"{h['tactical_see_adjustment_cp']:+d} | {scale_str} | `{d_str}` | "
            f"`{sf['best_move'] or '—'}` | `{r['fen']}` |"
        )

    outliers = sorted(
        [r for r in records if r["delta_1ply_minus_sf_cp"] is not None],
        key=lambda r: abs(r["delta_1ply_minus_sf_cp"]),
        reverse=True,
    )[:10]

    if outliers:
        lines.extend(["", "## Top Outliers (Largest `|1-Ply − SF|`)", ""])
        for r in outliers:
            sf = r["stockfish"]
            h = r["hce_1ply"]
            lines.append(
                f"### #{r['index']} `{r['ref_id']}` ({r['source']} · {r['meta']}) — "
                f"SF `{format_cp(sf['cp_white'], sf['mate_white'])}` vs 1-Ply `{format_cp(h['total_1ply_cp'])}` "
                f"(Δ `{r['delta_1ply_minus_sf_cp']:+d} cp`)"
            )
            lines.append(f"- **FEN:** `{r['fen']}` (STM: `{r['side_to_move']}`, phase: `{r['phase_mg_ratio']:.2f}`)")
            if sf["pv"]:
                pv_short = " ".join(sf["pv"].split()[:8])
                lines.append(f"- **Stockfish (d={sf['depth']}):** `{format_cp(sf['cp_white'], sf['mate_white'])}` · PV `{pv_short}`")
            draw_note = (
                f", scale `{h['endgame_draw_scale']}` ({h['endgame_draw_reason']})"
                if h["endgame_draw_reason"]
                else ""
            )
            lines.append(
                f"- **1-Ply Breakdown:** mat `{h['material_cp']:+d}`, pos `{h['positional_total_cp']:+d}`, "
                f"king_safety `{h['king_safety_cp']:+d}`, tac_see `{h['tactical_see_adjustment_cp']:+d}` "
                f"(max_see `{h['max_see_cp']}`, 2nd_threat `{h['second_max_threat_cp']}`{draw_note})"
            )
            if r["top_terms"]:
                lines.append(f"- **Top HCE Terms:** {', '.join(r['top_terms'])}")
            if r["hanging"] or r["pins"]:
                lines.append(
                    f"- **Tactics:** hanging=[{', '.join(r['hanging']) or 'none'}] · "
                    f"pins=[{', '.join(r['pins']) or 'none'}]"
                )
            lines.append("")

    return "\n".join(lines).rstrip() + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Sample random positions and compare 1-Ply HCE vs Stockfish")
    parser.add_argument("--count", type=int, default=25, help="Number of positions to sample (default: 25)")
    parser.add_argument(
        "--source",
        choices=("mixed", "evals", "puzzles", "chesscom"),
        default="mixed",
        help="Random position source (default: mixed)",
    )
    parser.add_argument("--seed", type=int, default=None, help="Random seed for reproducible sampling")
    parser.add_argument("--fen-file", type=Path, default=None, help="Optional local file of FENs (one per line)")
    parser.add_argument("--stockfish", default="", help="Path to local Stockfish UCI executable")
    parser.add_argument(
        "--stockfish-mode",
        choices=("auto", "local", "dataset"),
        default="auto",
        help="auto: use local Stockfish if found, else dataset evals; local: require local binary; dataset: use HF evals",
    )
    parser.add_argument("--depth", type=int, default=16, help="Local Stockfish UCI search depth (default: 16)")
    parser.add_argument("--threads", type=int, default=2, help="Local Stockfish UCI threads (default: 2)")
    parser.add_argument("--hash-mb", type=int, default=64, help="Local Stockfish hash MB (default: 64)")
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=REPO_ROOT / "build" / "eval-logs",
        help="Directory to write .md and .jsonl logs (default: build/eval-logs)",
    )
    args = parser.parse_args()

    engine = get_engine()
    if not engine.loaded:
        print("FAIL: minotaur_telemetry.wasm not built. Run `just build-wasm` first.", file=sys.stderr)
        return 1

    seed = args.seed if args.seed is not None else random.SystemRandom().randint(1, 999_999)
    rng = random.Random(seed)

    sf_uci: LocalStockfishUci | None = None
    sf_label = "Lichess dataset Stockfish"
    if args.stockfish_mode in ("auto", "local"):
        sf_path = discover_stockfish(args.stockfish)
        if sf_path is not None:
            sf_uci = LocalStockfishUci(sf_path, threads=args.threads, hash_mb=args.hash_mb)
            sf_label = f"{sf_uci.engine_name} ({sf_path.name})"
            print(f"Using local Stockfish: {sf_label} @ depth {args.depth}")
        elif args.stockfish_mode == "local":
            print(
                "FAIL: No local Stockfish binary found. Run `just fetch-assets` or pass --stockfish <path>.",
                file=sys.stderr,
            )
            return 1
        else:
            print(
                "Note: No local Stockfish binary found (run `just fetch-assets` to install Stockfish 19 into data/stockfish/). "
                "Falling back to embedded Stockfish evals for Lichess eval positions."
            )

    try:
        if args.fen_file is not None:
            positions = load_fen_file(args.fen_file, args.count)
            source_label = f"fen-file:{args.fen_file.name}"
        elif args.source == "evals":
            positions = fetch_eval_positions(rng, args.count)
            source_label = "lichess-evals"
        elif args.source == "puzzles":
            positions = fetch_puzzle_positions(rng, args.count, engine)
            source_label = "lichess-puzzles"
        elif args.source == "chesscom":
            positions = fetch_chesscom_positions(args.count)
            source_label = "chesscom-puzzles"
        else:
            n_evals = max(1, round(args.count * 0.5))
            n_chesscom = min(max(1, round(args.count * 0.15)), 5) if args.count >= 6 else 0
            n_puzzles = max(0, args.count - n_evals - n_chesscom)
            positions = (
                fetch_eval_positions(rng, n_evals)
                + fetch_puzzle_positions(rng, n_puzzles, engine)
                + fetch_chesscom_positions(n_chesscom)
            )
            source_label = f"mixed (evals={n_evals}, puzzles={n_puzzles}, chesscom={n_chesscom})"

        print(f"Sampled {len(positions)} positions (seed={seed}, source={source_label}). Evaluating...")
        records = evaluate_positions(positions, engine=engine, sf_uci=sf_uci, sf_depth=args.depth)
    finally:
        if sf_uci is not None:
            sf_uci.close()

    ts = dt.datetime.now().strftime("%Y%m%d-%H%M%S")
    args.out_dir.mkdir(parents=True, exist_ok=True)
    md_path = args.out_dir / f"eval-{ts}.md"
    jsonl_path = args.out_dir / f"eval-{ts}.jsonl"

    md_text = render_markdown_report(
        records,
        timestamp=ts,
        seed=seed,
        source=source_label,
        wasm_version=engine.version(),
        sf_label=sf_label,
        sf_depth=args.depth,
    )
    md_path.write_text(md_text, encoding="utf-8")
    with jsonl_path.open("w", encoding="utf-8") as fh:
        for rec in records:
            fh.write(json.dumps(rec) + "\n")

    stats = summarize_subset(records)
    print(f"\nDone! Evaluated {len(records)} positions.")
    if stats["n"] > 0:
        print(
            f"Summary (n={stats['n']} non-mate): MAE={stats['mae_cp']} cp, "
            f"Median |Δ|={stats['median_abs_cp']} cp, "
            f"Static MAE={stats['static_mae_cp']} cp, "
            f"r={stats['pearson_r_clamped']}"
        )
    print(f"Markdown report: {md_path}")
    print(f"JSONL log:       {jsonl_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
