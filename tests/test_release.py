"""Le numéro de version, le même partout : la release refuse une étiquette qui le contredit."""

import json
import re
import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

VERSION = tomllib.loads((ROOT / "pyproject.toml").read_text("utf-8"))["project"]["version"]


def test_front_and_back_have_the_same_version() -> None:
    package = json.loads((ROOT / "frontend" / "package.json").read_text("utf-8"))
    lock = json.loads((ROOT / "frontend" / "package-lock.json").read_text("utf-8"))

    assert package["version"] == VERSION
    assert lock["version"] == lock["packages"][""]["version"] == VERSION


def test_version_has_its_changelog_section_and_its_image_in_compose() -> None:
    changelog = (ROOT / "CHANGELOG.md").read_text("utf-8")
    compose = (ROOT / "docker-compose.yml").read_text("utf-8")

    assert re.search(rf"^## {re.escape(VERSION)}\b", changelog, re.MULTILINE)
    assert f"image: ghcr.io/davidp57/boarding-pass:{VERSION}\n" in compose
