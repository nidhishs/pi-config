#!/usr/bin/env -S uv run --script
# /// script
# requires-python = ">=3.11"
# dependencies = ["tenacity"]
# ///
"""Verify TOML references by DOI or arXiv ID, without modifying files.

[vaswani2017]
id = "arxiv:1706.03762"
title = "Attention Is All You Need"

Use --check DOC [DOC ...] to check Markdown citations like [@vaswani2017].
Exit 0: all checks passed; 1: unverified reference or citation; 2: invalid input.
"""

import argparse
import json
import re
import tomllib
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import Request, urlopen

from tenacity import (
    retry,
    retry_if_exception,
    stop_after_attempt,
    wait_exponential_jitter,
)

KEY = r"\w+(?:[.:-]\w+)*"
TRANSIENT_HTTP_CODES = frozenset({429, 500, 502, 503, 504})


def is_transient_error(exc: BaseException) -> bool:
    if isinstance(exc, HTTPError):
        return exc.code in TRANSIENT_HTTP_CODES
    return isinstance(exc, (URLError, TimeoutError, HTTPException))


def as_doi(identifier: str) -> str:
    if match := re.fullmatch(r"doi:(10\.\S+/\S+)", identifier, re.I):
        return match[1]
    # All versions of an arXiv paper share the same DOI.
    if match := re.fullmatch(r"arxiv:(\S+?)(?:v\d+)?", identifier, re.I):
        return f"10.48550/arXiv.{match[1]}"
    raise ValueError(f"expected doi:10... or arxiv:..., got {identifier!r}")


def load_references(path: Path) -> dict[str, tuple[str, str]]:
    with path.open("rb") as stream:
        entries = tomllib.load(stream)
    if not entries:
        raise ValueError("expected at least one [citation_key] table")

    references = {}
    for key, entry in entries.items():
        if not re.fullmatch(KEY, key):
            raise ValueError(f"invalid citation key {key!r}; use e.g. smith2024a")
        if not isinstance(entry, dict):
            raise ValueError(f"{key}: expected a TOML table with id and title")
        for field in ("id", "title"):
            value = entry.get(field)
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{key}: expected a nonempty string for {field}")
        references[key] = as_doi(entry["id"].strip()), entry["title"].strip()
    return references


def normalize_title(title: str) -> str:
    folded = unicodedata.normalize("NFKC", title).casefold()
    return "".join(char for char in folded if char.isalnum())


@retry(
    retry=retry_if_exception(is_transient_error),
    stop=stop_after_attempt(4),
    wait=wait_exponential_jitter(multiplier=0.5, max=8.0),
    reraise=True,
)
def fetch_metadata(doi: str) -> tuple[str, str, str]:
    """Return the registry DOI, main title and title including any subtitles."""
    headers = {"Accept": "application/vnd.citationstyles.csl+json"}
    request = Request(f"https://doi.org/{quote(doi)}", headers=headers)
    with urlopen(request, timeout=15) as response:
        data = json.load(response)

    match data:
        case {"DOI": str(found), "title": str(title)} if normalize_title(title):
            parts = data.get("subtitle") or []
        case _:
            raise ValueError("missing or invalid registry DOI or title")

    if isinstance(parts, str):
        parts = [parts]
    if not isinstance(parts, list) or not all(isinstance(s, str) for s in parts):
        raise ValueError("invalid registry subtitle")
    return found, title, ": ".join([title, *parts])


def verify(doi: str, expected: str) -> tuple[bool, str]:
    try:
        found, title, full = fetch_metadata(doi)
    except TimeoutError:
        return False, f"{doi}: request timed out"
    except (OSError, HTTPException, ValueError) as exc:
        return False, f"{doi}: {exc}"

    if found.casefold() != doi.casefold():
        return False, f"{doi}: DOI mismatch: registry returned {found}"
    if normalize_title(expected) not in (normalize_title(title), normalize_title(full)):
        return False, f"{doi}: title mismatch: expected {expected!r}, found {full!r}"
    return True, full


def check_document(path: Path, keys: set[str]) -> bool:
    seen: set[str] = set()
    fenced = False
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if line.lstrip().startswith(("```", "~~~")):
            fenced = not fenced
            continue
        if fenced:
            continue
        prose = re.sub(r"`[^`]*`", "", line)
        for key in re.findall(rf"(?<![\w@])@({KEY})", prose):
            if key not in keys and key not in seen:
                print(f"{path}:{number}: undefined citation @{key}")
            seen.add(key)
    if not seen:
        print(f"{path}: no citations found (expected [@key])")
        return False
    print(f"{path}: {len(seen & keys)}/{len(seen)} distinct citation keys defined")
    return seen <= keys


def main() -> int:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("sources", type=Path, help="TOML references file")
    parser.add_argument("--check", type=Path, nargs="+", default=[], metavar="DOC")
    parser.add_argument(
        "--max-workers",
        type=int,
        default=4,
        help="max concurrent requests (default: 4)",
    )
    args = parser.parse_args()

    assert args.max_workers >= 1, "--max-workers must be at least 1"

    try:
        refs = load_references(args.sources)
        keys = set(refs)
        checks = [check_document(path, keys) for path in args.check]
    except (OSError, ValueError) as exc:
        parser.error(str(exc))

    verified = 0
    dois, titles = (
        [doi for doi, _ in refs.values()],
        [title for _, title in refs.values()],
    )
    with ThreadPoolExecutor(max_workers=args.max_workers) as pool:
        results = pool.map(verify, dois, titles)
        for key, (ok, detail) in zip(refs, results, strict=True):
            status = "VERIFIED" if ok else "UNVERIFIED"
            print(f"{status}\t{key}\t{detail}", flush=True)
            verified += ok

    print(f"{verified}/{len(refs)} references verified")
    return 0 if all(checks) and verified == len(refs) else 1


if __name__ == "__main__":
    raise SystemExit(main())
