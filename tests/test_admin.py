"""Routes admin : réservées au rôle admin."""

import pytest
from httpx import AsyncClient

from backend.models.user import UserRole
from tests.conftest import PASSWORD, MakeClient, add_user, login
from tests.test_account import dump, fill_account, without

ADMIN_ROUTES = [
    ("GET", "/api/admin/users"),
    ("POST", "/api/admin/invitations"),
    ("POST", "/api/admin/users/1/reset-link"),
    ("POST", "/api/admin/users/1/disable"),
    ("POST", "/api/admin/users/1/enable"),
    ("DELETE", "/api/admin/users/1"),
    ("GET", "/api/admin/invitations"),
    ("DELETE", "/api/admin/invitations/1"),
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


# --- Activité, désactivation, suppression --------------------------------------------------


async def test_derniere_activite(api: AsyncClient) -> None:
    await add_user("chef", UserRole.ADMIN)
    await fill_account("apprenant")
    await login(api, "chef")
    users = {u["username"]: u for u in (await api.get("/api/admin/users")).json()}
    assert users["chef"]["lastActivityAt"] is None
    assert users["apprenant"]["lastActivityAt"] is not None
    assert users["apprenant"]["disabledAt"] is None


async def test_compte_desactive_puis_reactive(api: AsyncClient, make_client: MakeClient) -> None:
    await add_user("chef", UserRole.ADMIN)
    user = await fill_account("apprenant")
    await login(api, "chef")
    path = f"/api/admin/users/{user.id}"
    link = (await api.post(f"{path}/reset-link")).json()["token"]
    async with await make_client() as phone:
        await login(phone, "apprenant")
        assert (await api.post(f"{path}/disable")).status_code == 204
        assert (await phone.get("/api/auth/me")).status_code == 401
        good = {"username": "apprenant", "password": PASSWORD}
        refused = await phone.post("/api/auth/login", json=good)
        wrong = await phone.post("/api/auth/login", json={**good, "password": "mauvais-mot"})
        assert refused.status_code == wrong.status_code == 401
        assert refused.json() == wrong.json()
        # Ni l'ancien lien de réinitialisation ni un nouveau ne rouvrent le compte
        body = {"token": link, "password": "nouveau-mot-de-passe"}
        assert (await phone.post("/api/auth/reset", json=body)).status_code == 400
        assert (await api.post(f"{path}/reset-link")).status_code == 409

        assert (await api.post(f"{path}/enable")).status_code == 204
        # Les sessions d'avant restent fermées : un cookie volé ne revit pas
        assert (await phone.get("/api/auth/me")).status_code == 401
        await login(phone, "apprenant")
        assert len((await phone.get("/api/events")).json()["events"]) == 30


async def test_supprimer_un_compte_n_efface_que_ses_lignes(api: AsyncClient) -> None:
    await fill_account("chef", UserRole.ADMIN)
    await fill_account("voisin")
    user = await fill_account("apprenant")
    before = await dump()
    await login(api, "chef")
    assert (await api.delete(f"/api/admin/users/{user.id}")).status_code == 204
    assert await dump() == without(user, before)
    assert (await api.delete(f"/api/admin/users/{user.id}")).status_code == 404


async def test_l_admin_ne_se_retire_pas_lui_meme(api: AsyncClient) -> None:
    chief = await add_user("chef", UserRole.ADMIN)
    other = await add_user("adjoint", UserRole.ADMIN)
    await login(api, "chef")
    assert (await api.post(f"/api/admin/users/{chief.id}/disable")).status_code == 409
    assert (await api.delete(f"/api/admin/users/{chief.id}")).status_code == 409
    assert (await api.post(f"/api/admin/users/{other.id}/disable")).status_code == 204
    assert (await api.delete(f"/api/admin/users/{other.id}")).status_code == 204


# --- Invitations en cours --------------------------------------------------------------------


async def test_invitations_en_cours_et_retrait(api: AsyncClient) -> None:
    await add_user("chef", UserRole.ADMIN)
    await login(api, "chef")
    created = await api.post("/api/admin/invitations")
    token = created.json()["token"]
    listed = (await api.get("/api/admin/invitations")).json()
    assert [set(i) for i in listed] == [{"id", "role", "createdAt", "expiresAt"}]
    path = f"/api/admin/invitations/{listed[0]['id']}"
    assert (await api.delete(path)).status_code == 204
    assert (await api.delete(path)).status_code == 404
    assert (await api.get("/api/admin/invitations")).json() == []
    body = {"username": "nouveau", "password": PASSWORD}
    removed = await api.post("/api/auth/register", json={**body, "token": token})
    unknown = await api.post("/api/auth/register", json={**body, "token": "x" * 43})
    assert removed.status_code == unknown.status_code == 400
    assert removed.json() == unknown.json()


async def test_invitation_utilisee_ou_expiree_hors_de_la_liste(api: AsyncClient) -> None:
    from datetime import timedelta

    from sqlalchemy import update

    from backend.database import get_session, utcnow
    from backend.models.user import Invitation

    await add_user("chef", UserRole.ADMIN)
    await login(api, "chef")
    used = (await api.post("/api/admin/invitations")).json()["token"]
    invitation_id = (await api.get("/api/admin/invitations")).json()[0]["id"]
    body = {"token": used, "username": "nouveau", "password": PASSWORD}
    assert (await api.post("/api/auth/register", json=body)).status_code == 201
    await login(api, "chef")
    assert (await api.get("/api/admin/invitations")).json() == []
    # Trace de l'inscription : une invitation utilisée ne se retire pas
    assert (await api.delete(f"/api/admin/invitations/{invitation_id}")).status_code == 404
    await api.post("/api/admin/invitations")
    async with get_session() as db:
        await db.execute(update(Invitation).values(expires_at=utcnow() - timedelta(seconds=1)))
    assert (await api.get("/api/admin/invitations")).json() == []
