import subprocess
from unittest.mock import patch

from scripts import check_pillow_update as candidate


def pin(version):
    return f"pillow=={version} \\\n    --hash=sha256:" + "a" * 64 + " \\\n    --hash=sha256:" + "b" * 64 + "\n"


def test_only_new_hashed_pillow_13_can_replace_the_pin():
    before = pin("13.0.0")
    for invalid in (before, pin("12.0.0"), pin("14.0.0"), pin("13.0.1rc1"),
                    pin("13.0.1") * 2, "pillow==13.0.1\n", pin("13.0.1")[:-3]):
        try:
            candidate.replace_pin(before, invalid)
        except ValueError:
            continue
        raise AssertionError("Unsafe candidate accepted")


def test_isolated_wheel_check_and_audit_are_required(tmp_path):
    root = tmp_path / "source"
    root.mkdir()
    (root / "scripts").mkdir()
    (root / "requirements.in").write_text("Pillow>=13,<14\n", encoding="utf-8")
    (root / "scripts/audit_locks.py").write_text("# fixture\n", encoding="utf-8")
    (root / "requirements-windows-ai.lock").write_text("test==1\n", encoding="utf-8")
    original = "# retained\n" + pin("13.0.0") + "    # via example\nother==2\n"
    for name in candidate.LOCKS:
        (root / name).write_text(original, encoding="utf-8")

    def run(cmd, *, cwd, check, env):
        assert check and cwd != root
        calls.append(cmd)
        if cmd[0] == "uv":
            (cwd / "candidate.lock").write_text(pin("13.0.1"), encoding="utf-8")
        elif "download" in cmd:
            assert "win_amd64" in cmd and "--require-hashes" in cmd
        else:
            assert cmd[-1] == "scripts/audit_locks.py"
            assert (cwd / "requirements-windows-ai.lock").read_text() == "test==1\n"
            for name in candidate.LOCKS:
                assert (cwd / name).read_text() == original.replace("13.0.0", "13.0.1")
        if len(calls) == fail_at:
            raise subprocess.CalledProcessError(1, cmd)

    with patch.object(candidate, "ROOT", root):
        for fail_at in (1, 2, 3, 0):
            calls = []
            folder = tmp_path / str(fail_at)
            folder.mkdir()
            try:
                version, diff = candidate.stage(folder, run)
            except subprocess.CalledProcessError:
                assert len(calls) == fail_at
            else:
                assert not fail_at and version == "13.0.1" and len(calls) == 3
                assert diff.count("+pillow==13.0.1") == 2
            for name in candidate.LOCKS:
                assert (root / name).read_text() == original
