"""The Windows UI runner installs Playwright and Chromium before pytest."""
import os
from pathlib import Path

import pytest


def test_guided_review():
    playwright = pytest.importorskip("playwright.sync_api")
    from scripts.check_guided_review import check

    with playwright.sync_playwright() as pw:
        executable = os.getenv("CHROMIUM_PATH")
        if not executable and not Path(pw.chromium.executable_path).is_file():
            pytest.skip("Requires the Chromium UI test runner")
        browser = pw.chromium.launch(executable_path=executable or None)
        try:
            check(browser)
        finally:
            browser.close()
