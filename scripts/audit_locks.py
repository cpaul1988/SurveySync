"""Audit every pinned platform branch, including Windows pins on Linux QA hosts."""

from __future__ import annotations

import os
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCKS = ("requirements.lock", "requirements-dev.lock", "requirements-windows-ai.lock")
PIN = re.compile(r"^([A-Za-z0-9_.-]+(?:\[[^]]+\])?==[^\s;\\]+)", re.MULTILINE)


def pinned_packages(text: str) -> set[str]:
    return set(PIN.findall(text))


def beta_test_exception(pins: set[str], now: datetime) -> list[str]:
    """Time-limited exception for the two PR 30 test installers only."""
    scope = {
        "GITHUB_REPOSITORY": "cpaul1988/SurveySync",
        "GITHUB_EVENT_NAME": "pull_request",
        "GITHUB_REF": "refs/pull/30/merge",
        "GITHUB_HEAD_REF": "fix/fieldbook-preview-progress",
        "GITHUB_BASE_REF": "main",
        "RUNNER_OS": "Windows",
    }
    if any(os.environ.get(k) != v for k, v in scope.items()):
        return []
    if os.environ.get("GITHUB_JOB") not in {"browser-ui-and-installer", "installed-windows"}:
        return []
    start = datetime(2026, 12, 24, tzinfo=timezone.utc)
    expiry = datetime(2026, 12, 26, 6, tzinfo=timezone.utc)
    if not start <= now < expiry:
        return []
    release = ROOT / "RELEASE_ID.txt"
    if not release.is_file() or release.read_text(encoding="utf-8-sig").strip() != "9.5.4-beta.4":
        return []
    pillow = {p.lower() for p in pins if re.match(r"^pillow(?:==|\[)", p, re.I)}
    if pillow != {"pillow==13.0.0"}:
        return []
    print(
        "::warning::PR 30 test installer only. Pillow 13.0.0 retains CVE-2026-137940. "
        "Exception ends 2026-12-26 06:00 UTC. Do not promote this artifact.",
        flush=True,
    )
    return ["--ignore-vuln", "CVE-2026-137940"]


def private_test_exception(pins: set[str], now: datetime) -> list[str]:
    """CP-approved, encrypted test artifact only; never a release or update."""
    scope = {
        "GITHUB_REPOSITORY": "cpaul1988/SurveySync",
        "GITHUB_EVENT_NAME": "pull_request",
        "GITHUB_HEAD_REF": "test/surveysync10-ae241ea-private-20261224",
        "GITHUB_BASE_REF": "feature/surveysync-10-workspace",
        "RUNNER_OS": "Windows",
        "GITHUB_JOB": "installed-windows",
    }
    if any(os.environ.get(k) != v for k, v in scope.items()):
        return []
    if not re.fullmatch(r"refs/pull/[1-9][0-9]*/merge", os.environ.get("GITHUB_REF", "")):
        return []
    start = datetime(2026, 12, 24, tzinfo=timezone.utc)
    expiry = datetime(2026, 12, 26, 6, tzinfo=timezone.utc)
    if not start <= now < expiry:
        return []
    release = ROOT / "RELEASE_ID.txt"
    if not release.is_file() or release.read_text(encoding="utf-8-sig").strip() != "9.5.4-beta.4":
        return []
    pillow = {p.lower() for p in pins if re.match(r"^pillow(?:==|\[)", p, re.I)}
    if pillow != {"pillow==13.0.0"}:
        return []
    print(
        "::warning::CP-authorized encrypted private SurveySync 10 test installer only. "
        "Pillow 13.0.0 retains CVE-2026-137940. "
        "Expires 2026-12-26 06:00 UTC. Do not merge, publish, or promote.",
        flush=True,
    )
    return ["--ignore-vuln", "CVE-2026-137940"]


def main() -> int:
    pins: set[str] = set()
    for name in LOCKS:
        found = pinned_packages((ROOT / name).read_text(encoding="utf-8"))
        if not found:
            raise ValueError(f"{name}: empty dependency lock")
        pins.update(found)
    with tempfile.TemporaryDirectory(prefix="surveysync-audit-") as folder:
        req = Path(folder) / "all-platform-pins.txt"
        req.write_text("\n".join(sorted(pins)) + "\n", encoding="utf-8")
        print(f"Auditing {len(pins)} exact pins across all platform branches.", flush=True)
        command = [sys.executable, "-m", "pip_audit", "--no-deps", "--disable-pip", "-r", str(req)]
        return subprocess.run(
            command
            + beta_test_exception(pins, datetime.now(timezone.utc))
            + private_test_exception(pins, datetime.now(timezone.utc)),
            check=False,
        ).returncode


if __name__ == "__main__":
    raise SystemExit(main())
