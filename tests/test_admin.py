"""Routes admin : réservées au rôle admin."""

import pytest
from httpx import AsyncClient

from backend.models.user import UserRole
from tests.conftest import add_user, login

ADMIN_ROUTES = [
    ("GET", "/api/admin/users"),
    ("POST", "/api/admin/invitations"),
    ("POST", "/api/admin/users/1/reset-link"),
]


@pytest.mark.parametrize(("method", "path"), ADMIN_ROUTES)
async def test_routes_admin_refusent_un_learner(api: AsyncClient, method: str, path: str) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    assert (await api.request(method, path)).status_code == 403


@pytest.mark.parametrize(("method", "path"), ADMIN_ROUTES)
async def test_routes_admin_sans_session_401(api: AsyncClient, method: str, path: str) -> None:
    assert (await api.request(method, path)).status_code == 401


async def test_admin_liste_les_comptes(api: AsyncClient) -> None:
    await add_user("admin", UserRole.ADMIN)
    await add_user("apprenant")
    await login(api, "admin")
    response = await api.get("/api/admin/users")
    assert response.status_code == 200
    assert [u["username"] for u in response.json()] == ["admin", "apprenant"]
    assert "passwordHash" not in response.json()[0]


async def test_invitation_par_defaut_learner_7_jours(api: AsyncClient) -> None:
    from datetime import datetime, timedelta

    from backend.database import utcnow

    await add_user("admin", UserRole.ADMIN)
    await login(api, "admin")
    response = await api.post("/api/admin/invitations")
    assert response.status_code == 201
    expires = datetime.fromisoformat(response.json()["expiresAt"])
    assert timedelta(days=6, hours=23) < expires - utcnow() <= timedelta(days=7)


async def test_lien_de_reinitialisation_compte_inconnu_404(api: AsyncClient) -> None:
    await add_user("admin", UserRole.ADMIN)
    await login(api, "admin")
    assert (await api.post("/api/admin/users/9999/reset-link")).status_code == 404
