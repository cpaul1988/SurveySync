"""The beta installer exception must never apply to release, push, or general CI."""
from datetime import datetime, timezone
import os
from pathlib import Path
import tempfile
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from scripts import audit_locks as audit


class BetaAuditTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.release = self.root / "RELEASE_ID.txt"
        self.release.write_text("9.5.4-beta.4", encoding="utf-8")
        self.env = dict(GITHUB_REPOSITORY="cpaul1988/SurveySync", GITHUB_EVENT_NAME="pull_request",
                        GITHUB_REF="refs/pull/30/merge", GITHUB_HEAD_REF="fix/fieldbook-preview-progress",
                        GITHUB_BASE_REF="main", RUNNER_OS="Windows", GITHUB_JOB="installed-windows")
        self.now = datetime(2026, 12, 24, 20, tzinfo=timezone.utc)
        self.pins = {"pillow==13.0.0", "example==1.0"}

    def flags(self, **changes):
        with patch.dict(os.environ, {**self.env, **changes}), patch.object(audit, "ROOT", self.root):
            return audit.beta_test_exception(self.pins, self.now)

    def test_restricted_to_windows_pr_installers(self):
        expected = ["--ignore-vuln", "CVE-2026-137940"]
        for job in ("browser-ui-and-installer", "installed-windows"):
            self.assertEqual(self.flags(GITHUB_JOB=job), expected)
        for key in self.env:
            self.assertEqual(self.flags(**{key: "different"}), [])
        for event in ("push", "workflow_dispatch", "pull_request_target"):
            self.assertEqual(self.flags(GITHUB_EVENT_NAME=event), [])
        self.assertEqual(self.flags(GITHUB_JOB="quality"), [])
        self.release.write_text("9.5.4", encoding="utf-8")
        self.assertEqual(self.flags(), [])
        self.release.unlink()
        self.assertEqual(self.flags(), [])

    def test_expires_and_never_follows_an_upgrade(self):
        self.now = datetime(2026, 12, 26, 6, tzinfo=timezone.utc)
        self.assertEqual(self.flags(), [])
        self.now = datetime(2026, 12, 25, tzinfo=timezone.utc)
        self.pins.add("Pillow==13.0.1")
        self.assertEqual(self.flags(), [])
        self.pins.remove("pillow==13.0.0")
        self.assertEqual(self.flags(), [])

    def test_other_audit_failures_and_windows_pins_are_preserved(self):
        for name in audit.LOCKS:
            (self.root / name).write_text("pillow==13.0.0\n", encoding="utf-8")
        (self.root / audit.LOCKS[2]).write_text("example==1.0 ; sys_platform == 'win32'\n", encoding="utf-8")

        def run(command, check):
            self.assertFalse(check)
            self.assertEqual(command[-2:], ["--ignore-vuln", "CVE-2026-137940"])
            requirements = Path(command[command.index("-r")+1])
            self.assertEqual(set(requirements.read_text().splitlines()), self.pins)
            return SimpleNamespace(returncode=1)

        with patch.object(audit, "ROOT", self.root), patch.dict(os.environ, self.env), \
             patch.object(audit, "subprocess", SimpleNamespace(run=run)), \
             patch.object(audit, "datetime", wraps=datetime) as clock:
            clock.now.return_value = self.now
            self.assertEqual(audit.main(), 1)


    def private_flags(self, **changes):
        env = {
            **self.env,
            "GITHUB_REF": "refs/pull/34/merge",
            "GITHUB_HEAD_REF": "test/surveysync10-ae241ea-private-20261224",
            "GITHUB_BASE_REF": "feature/surveysync-10-workspace",
            **changes,
        }
        with patch.dict(os.environ, env), patch.object(audit, "ROOT", self.root):
            return audit.private_test_exception(self.pins, self.now)

    def test_private_exception_only_on_encrypted_test_job(self):
        expected = ["--ignore-vuln", "CVE-2026-137940"]
        self.assertEqual(self.private_flags(), expected)
        for key in self.env:
            self.assertEqual(self.private_flags(**{key: "different"}), [])
        for job in ("quality", "browser-ui-and-installer", "connected-desktop"):
            self.assertEqual(self.private_flags(GITHUB_JOB=job), [])
        for event in ("push", "workflow_dispatch", "pull_request_target"):
            self.assertEqual(self.private_flags(GITHUB_EVENT_NAME=event), [])
        self.pins.add("Pillow==13.0.1")
        self.assertEqual(self.private_flags(), [])
        self.pins.remove("Pillow==13.0.1")
        self.release.write_text("9.5.4", encoding="utf-8")
        self.assertEqual(self.private_flags(), [])
        self.release.write_text("9.5.4-beta.4", encoding="utf-8")
        self.now = datetime(2026, 12, 26, 6, tzinfo=timezone.utc)
        self.assertEqual(self.private_flags(), [])
