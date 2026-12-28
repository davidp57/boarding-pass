"""Les réglages : le serveur lit son `.env`, les tests n'en lisent aucun."""

import os
import subprocess
import sys
from pathlib import Path

import pytest
from pydantic import ValidationError

from backend.config import ENV_FILE_VARIABLE, Settings

ROOT = Path(__file__).parent.parent
_PRINT = "from backend.config import get_settings as g; print(g().asr_enabled, g().asr_per_minute)"


def _settings_in(folder: Path, env_file: str | None) -> str:
    """Réglages lus par un processus neuf lancé dans `folder`, comme uvicorn à la main."""
    env = {k: v for k, v in os.environ.items() if k != ENV_FILE_VARIABLE}
    env["PYTHONPATH"] = str(ROOT)
    if env_file is not None:
        env[ENV_FILE_VARIABLE] = env_file
    result = subprocess.run(
        [sys.executable, "-c", _PRINT],
        cwd=folder,
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    return result.stdout.strip()


def test_le_serveur_lit_le_env_du_dossier_courant(tmp_path: Path) -> None:
    (tmp_path / ".env").write_text("ASR_ENABLED=false\nASR_PER_MINUTE=7\n", encoding="utf-8")
    assert _settings_in(tmp_path, None) == "False 7"


def test_variable_vide_aucun_env_lu(tmp_path: Path) -> None:
    (tmp_path / ".env").write_text("ASR_ENABLED=false\nASR_PER_MINUTE=7\n", encoding="utf-8")
    assert _settings_in(tmp_path, "") == "True 20"


def test_les_tests_ne_lisent_aucun_env(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    (tmp_path / ".env").write_text("ASR_ENABLED=false\nDEBUG=true\n", encoding="utf-8")
    monkeypatch.chdir(tmp_path)
    settings = Settings()
    assert settings.asr_enabled is True
    assert settings.debug is False


@pytest.mark.parametrize("name", ["events_per_minute", "events_max_per_user", "asr_per_minute"])
def test_une_limite_a_zero_est_refusee_au_demarrage(name: str) -> None:
    with pytest.raises(ValidationError):
        Settings.model_validate({name: 0})
