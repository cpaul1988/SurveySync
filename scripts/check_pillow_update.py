"""Stage a Pillow-only candidate outside the checkout. Never publish or change locks."""

from __future__ import annotations

import argparse
import difflib
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOCKS = ("requirements.lock", "requirements-dev.lock")
BLOCK = re.compile(r"^pillow==(\d+\.\d+\.\d+) \\\n(?:    --hash=sha256:[0-9a-f]{64} \\\n)*"
                   r"    --hash=sha256:[0-9a-f]{64}$", re.MULTILINE)
INDEX = "https://pypi.org/simple"


def one_block(text):
    matches = list(BLOCK.finditer(text))
    if len(matches) != 1 or len(re.findall(r"^pillow\b", text, re.I | re.M)) != 1:
        raise ValueError("Expected exactly one hashed Pillow pin.")
    return matches[0]


def replace_pin(original, candidate):
    old, new = one_block(original), one_block(candidate)
    version = tuple(map(int, new[1].split(".")))
    if version[0] != 13 or version <= max((13, 0, 0), tuple(map(int, old[1].split(".")))):
        raise ValueError("No newer stable Pillow 13 candidate. Keep packaging blocked.")
    return original[:old.start()] + new[0] + original[old.end():]


def stage(folder, run=subprocess.run):
    # Resolve only Pillow, using the project's actual supported range. Keep every
    # other pin, marker, annotation and hash byte-for-byte inside the candidate.
    specs = re.findall(r"^Pillow[^\n]+", (ROOT / "requirements.in").read_text("utf-8"), re.M)
    if specs != ["Pillow>=13,<14"]:
        raise ValueError("Review changed Pillow requirements before staging an upgrade.")
    (folder / "candidate.in").write_text(specs[0] + "\n", encoding="utf-8")
    env = {k: v for k, v in os.environ.items() if not k.upper().startswith(("UV_", "PIP_"))}
    env["PIP_CONFIG_FILE"] = os.devnull

    def check(*args):
        run(list(args), cwd=folder, check=True, env=env)

    check("uv", "pip", "compile", "candidate.in", "--no-config", "--refresh", "--no-build",
          "--default-index", INDEX, "--universal", "--python-version", "3.12",
          "--generate-hashes", "-o", "candidate.lock")
    candidate = (folder / "candidate.lock").read_text("utf-8")
    new = one_block(candidate)
    patch = []
    for name in LOCKS:
        old = (ROOT / name).read_text("utf-8")
        updated = replace_pin(old, candidate)
        (folder / name).write_text(updated, encoding="utf-8")
        patch.extend(difflib.unified_diff(old.splitlines(True), updated.splitlines(True),
                                         fromfile="a/" + name, tofile="b/" + name))
    # Check the exact CPython/Windows binary without installing or executing it.
    (folder / "wheel.txt").write_text(new[0] + "\n", encoding="utf-8")
    check(sys.executable, "-m", "pip", "download", "--index-url", INDEX, "--no-cache-dir",
          "--require-hashes", "--no-deps", "--only-binary=:all:", "--platform", "win_amd64",
          "--python-version", "3.12", "--implementation", "cp", "--abi", "cp312", "-r", "wheel.txt")
    shutil.copyfile(ROOT / "requirements-windows-ai.lock", folder / "requirements-windows-ai.lock")
    (folder / "scripts").mkdir()
    shutil.copyfile(ROOT / "scripts/audit_locks.py", folder / "scripts/audit_locks.py")
    check(sys.executable, "scripts/audit_locks.py")
    return new[1], "".join(patch)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--patch", type=Path, help="Create a new review patch only after all checks pass")
    args = parser.parse_args()
    try:
        with tempfile.TemporaryDirectory(prefix="surveysync-pillow-") as temp:
            version, patch = stage(Path(temp))
        if args.patch:
            with args.patch.open("x", encoding="utf-8", newline="\n") as out:
                out.write(patch)
    except (ValueError, OSError, subprocess.CalledProcessError) as exc:
        print(f"Candidate check stopped. {exc}", file=sys.stderr)
        return 1
    print(f"Pillow {version} candidate checked. Verify the advisory and rerun the full Windows gate before release.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
