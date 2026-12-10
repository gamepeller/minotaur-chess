"""Download and SHA-256 verify large static assets listed in tools/assets.manifest.json."""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import ssl
import subprocess
import sys
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
MANIFEST_PATH = REPO_ROOT / "tools" / "assets.manifest.json"
DATA_DIR = REPO_ROOT / "data"
USER_AGENT = "minotaur-chess-fetch-assets/0.1"


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        for chunk in iter(lambda: fh.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def download_file(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp, dest.open("wb") as out:
            shutil.copyfileobj(resp, out, length=1024 * 1024)
        return
    except urllib.error.URLError as exc:
        if not isinstance(exc.reason, ssl.SSLCertVerificationError):
            raise

    # Windows Python OpenSSL builds occasionally miss AIA intermediate certs used by
    # GitHub/Azure release redirects; fall back to system curl (native OS TLS store, verified).
    curl_bin = shutil.which("curl.exe") or shutil.which("curl")
    if not curl_bin:
        raise RuntimeError(
            "TLS verification failed in Python urllib and system curl was not found."
        )
    subprocess.run(
        [curl_bin, "-fsSL", "-A", USER_AGENT, "-o", str(dest), url],
        check=True,
    )


def safe_extract_zip(archive_path: Path, dest_dir: Path) -> None:
    dest_resolved = dest_dir.resolve()
    dest_resolved.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(archive_path, "r") as zf:
        for member in zf.infolist():
            member_path = (dest_resolved / member.filename).resolve()
            if not member_path.is_relative_to(dest_resolved):
                raise ValueError(f"Unsafe zip member path: {member.filename}")
        zf.extractall(dest_resolved)


def main() -> int:
    parser = argparse.ArgumentParser(description="Download and verify assets from assets.manifest.json")
    parser.add_argument(
        "--asset",
        default="",
        help="Optional asset name to fetch (default: all assets matching current platform)",
    )
    parser.add_argument(
        "--all-platforms",
        action="store_true",
        help="Fetch assets regardless of platform filter",
    )
    args = parser.parse_args()

    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    assets = manifest.get("assets", [])
    DATA_DIR.mkdir(parents=True, exist_ok=True)

    if not assets:
        print("OK: assets.manifest.json has no assets registered yet.")
        return 0

    matched = 0
    for item in assets:
        name = item["name"]
        if args.asset and name != args.asset:
            continue
        platform_filter = item.get("platform")
        if platform_filter and not args.all_platforms and platform_filter != sys.platform:
            print(f"SKIP: {name} (platform={platform_filter}, current={sys.platform})")
            continue

        matched += 1
        url = item["url"]
        expected_sha = item["sha256"].lower()
        target = DATA_DIR / item["target"]
        target.parent.mkdir(parents=True, exist_ok=True)
        extract_rel = item.get("extract_to")
        extract_dir = (DATA_DIR / extract_rel) if extract_rel else None

        already_verified = target.is_file() and sha256_file(target) == expected_sha
        if already_verified:
            print(f"CACHED: {name} -> {target}")
        else:
            print(f"DOWNLOADING: {name} from {url} ...")
            tmp_path = target.with_suffix(target.suffix + ".part")
            try:
                download_file(url, tmp_path)
            except Exception as exc:  # noqa: BLE001
                tmp_path.unlink(missing_ok=True)
                print(f"FAIL: Could not download {name}: {exc}", file=sys.stderr)
                return 1

            actual_sha = sha256_file(tmp_path)
            if actual_sha != expected_sha:
                tmp_path.unlink(missing_ok=True)
                print(
                    f"FAIL: SHA-256 mismatch for {name}: expected {expected_sha}, got {actual_sha}",
                    file=sys.stderr,
                )
                return 1
            tmp_path.replace(target)
            print(f"VERIFIED: {name} -> {target}")

        if extract_dir is not None:
            marker = extract_dir / f".extracted-{expected_sha[:12]}"
            if marker.is_file():
                print(f"EXTRACTED (cached): {name} -> {extract_dir}")
            else:
                if extract_dir.exists():
                    shutil.rmtree(extract_dir)
                print(f"EXTRACTING: {target.name} -> {extract_dir} ...")
                safe_extract_zip(target, extract_dir)
                marker.write_text(f"{name}\n{expected_sha}\n", encoding="utf-8")
                print(f"EXTRACTED: {name} -> {extract_dir}")

    if args.asset and matched == 0:
        print(f"FAIL: No asset named {args.asset!r} in {MANIFEST_PATH}", file=sys.stderr)
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
