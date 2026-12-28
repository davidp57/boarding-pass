"""Démarrage : clé de session obligatoire, premier admin depuis l'environnement."""

import pytest
from sqlalchemy import select

from backend.config import get_settings
from backend.database import get_session
from backend.main import create_app
from backend.models.profile import Profile
from backend.models.user import User, UserRole
from backend.services.accounts import ensure_first_admin
from tests.conftest import add_user


def test_cle_vide_empeche_le_demarrage_hors_debug(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "jwt_secret_key", "")
    monkeypatch.setattr(settings, "debug", False)
    with pytest.raises(RuntimeError, match="JWT_SECRET_KEY"):
        create_app()


def test_cle_vide_toleree_en_debug(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "jwt_secret_key", "")
    monkeypatch.setattr(settings, "debug", True)
    create_app()


async def test_premier_admin_cree_depuis_l_environnement(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "admin_username", "Chef")
    monkeypatch.setattr(settings, "admin_password", "mot-de-passe-admin")
    await ensure_first_admin()
    await ensure_first_admin()
    async with get_session() as db:
        users = list(await db.scalars(select(User)))
        assert [(u.username, u.role) for u in users] == [("chef", UserRole.ADMIN)]
        assert await db.get(Profile, users[0].id) is not None


async def test_pas_de_premier_admin_si_un_compte_existe(monkeypatch: pytest.MonkeyPatch) -> None:
    await add_user("apprenant")
    settings = get_settings()
    monkeypatch.setattr(settings, "admin_username", "chef")
    monkeypatch.setattr(settings, "admin_password", "mot-de-passe-admin")
    await ensure_first_admin()
    async with get_session() as db:
        assert [u.username for u in await db.scalars(select(User))] == ["apprenant"]


async def test_sans_variables_aucun_compte_cree() -> None:
    await ensure_first_admin()
    async with get_session() as db:
        assert list(await db.scalars(select(User))) == []


async def test_mot_de_passe_admin_invalide_sans_fuite(monkeypatch: pytest.MonkeyPatch) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "admin_username", "chef")
    monkeypatch.setattr(settings, "admin_password", "court")
    with pytest.raises(RuntimeError) as info:
        await ensure_first_admin()
    assert "court" not in str(info.value)
    assert info.value.__cause__ is None


@pytest.mark.parametrize("password", ["password123", "chef-du-serveur"])
async def test_mot_de_passe_admin_trop_facile(
    monkeypatch: pytest.MonkeyPatch, password: str
) -> None:
    settings = get_settings()
    monkeypatch.setattr(settings, "admin_username", "chef-du-serveur")
    monkeypatch.setattr(settings, "admin_password", password)
    with pytest.raises(RuntimeError, match="ADMIN_PASSWORD") as info:
        await ensure_first_admin()
    assert password not in str(info.value)
    async with get_session() as db:
        assert list(await db.scalars(select(User))) == []
