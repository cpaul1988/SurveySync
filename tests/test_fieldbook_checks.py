"""Exercise the local review logic on the same Node runtime used for browser QA."""

import os
from pathlib import Path
import shutil
import subprocess

import pytest


def test_fieldbook_review_rules():
    node = shutil.which("node") or os.environ.get("CODEX_PRIMARY_RUNTIME_NODE")
    if not node:
        pytest.skip("Node is required for the field-book rules")
    root = Path(__file__).resolve().parents[1]
    cases = sorted(str(p.relative_to(root)) for p in (root / "tests").glob("fieldbook*.test.cjs"))
    assert "tests/fieldbook_checks.test.cjs" in [Path(p).as_posix() for p in cases]
    subprocess.run([node, "--test", *cases], cwd=root, check=True, timeout=45)
