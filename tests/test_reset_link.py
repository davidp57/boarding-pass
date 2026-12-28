"""Commande de secours : lien de mot de passe créé dans le conteneur."""

import logging
import os
import subprocess
import sys
from pathlib import Path

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select

from backend.database import get_session
from backend.models.user import ResetLink, UserRole
from backend.reset_link import CommandError, clean_site, create_link, main, message
from backend.services.accounts import disable_account
from tests.conftest import ROOT, add_user, login

NEW_PASSWORD = "encore-un-long-secret"


async def _links() -> int:
    async with get_session() as db:
        return await db.scalar(select(func.count()).select_from(ResetLink)) or 0


async def test_le_lien_change_le_mot_de_passe(api: AsyncClient) -> None:
    await add_user("admin", UserRole.ADMIN)
    link = await create_link(" Admin ")
    response = await api.post(
        "/api/auth/reset", json={"token": link.token, "password": NEW_PASSWORD}
    )
    assert response.status_code == 200, response.text
    await login(api, "admin", NEW_PASSWORD)


async def test_un_nouveau_lien_remplace_l_ancien(api: AsyncClient) -> None:
    """Y compris celui créé depuis l'écran « Comptes »."""
    admin = await add_user("admin", UserRole.ADMIN)
    await login(api, "admin")
    old = (await api.post(f"/api/admin/users/{admin.id}/reset-link")).json()["token"]
    new = (await create_link("admin")).token
    assert await _links() == 1
    assert (await api.get(f"/api/auth/reset-links/{old}")).status_code == 404
    assert (await api.get(f"/api/auth/reset-links/{new}")).status_code == 204


async def test_compte_inconnu() -> None:
    with pytest.raises(CommandError, match="Aucun compte « absent »"):
        await create_link("absent")


async def test_compte_desactive() -> None:
    user = await add_user("apprenant")
    async with get_session() as db:
        assert await disable_account(db, user.id)
    with pytest.raises(CommandError, match="désactivé"):
        await create_link("apprenant")
    assert await _links() == 0


async def test_le_jeton_n_est_dans_aucun_journal(caplog: pytest.LogCaptureFixture) -> None:
    await add_user("admin", UserRole.ADMIN)
    with caplog.at_level(logging.DEBUG):
        link = await create_link("admin")
    assert link.token not in caplog.text


async def test_l_adresse_vient_de_l_option_ou_du_reglage() -> None:
    await add_user("admin", UserRole.ADMIN)
    link = await create_link("admin")
    full = message(link, clean_site(" https://boarding.example.org/ "))
    assert f"  https://boarding.example.org/reinitialisation/{link.token}\n" in full
    assert "--site" not in full
    # Sans adresse, la fin du lien et ce qu'il faut en faire
    assert f"  /reinitialisation/{link.token}\n" in message(link, "")
    assert "--site" in message(link, "")
    with pytest.raises(CommandError, match="https://"):
        clean_site("boarding.example.org")


def _command(*args: str, **env: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, "-m", "backend.reset_link", *args],
        cwd=ROOT,
        env={**os.environ, "PYTHONUTF8": "1", **env},
        capture_output=True,
        encoding="utf-8",
        check=False,
    )


@pytest.mark.skipif(getattr(os, "geteuid", lambda: 1)() == 0, reason="refusée à root")
async def test_la_commande_affiche_le_lien_une_fois() -> None:
    await add_user("admin", UserRole.ADMIN)
    done = _command("admin", SITE_URL="https://boarding.example.org")
    assert done.returncode == 0, done.stderr
    assert done.stdout.count("https://boarding.example.org/reinitialisation/") == 1
    assert done.stderr == ""


def test_sans_base_la_commande_n_en_cree_pas(tmp_path: Path) -> None:
    missing = tmp_path / "absente.db"
    done = _command("admin", DATABASE_URL=f"sqlite+aiosqlite:///{missing.as_posix()}")
    assert done.returncode == 1
    assert done.stdout == ""
    assert not missing.exists()


def test_refuse_root(monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(os, "geteuid", lambda: 0, raising=False)
    assert main(["admin"]) == 1
    assert "sans root" in capsys.readouterr().err
