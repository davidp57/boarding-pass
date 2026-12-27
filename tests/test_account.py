"""Mon compte : mot de passe, autres appareils, suppression ; règle des nouveaux mots de passe."""

import asyncio
import sqlite3
from datetime import timedelta
from typing import Any
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from backend.api import admin as admin_api
from backend.api import auth as auth_api
from backend.config import get_settings
from backend.database import Base, get_session, utcnow
from backend.models.event import Event
from backend.models.profile import Profile
from backend.models.user import Invitation, ResetLink, User, UserRole
from backend.services.accounts import create_user, delete_account, disable_account, renew_sessions
from backend.services.auth import new_token
from backend.services.passwords import _common, fingerprint
from tests.conftest import PASSWORD, MakeClient, add_user, login

NEW_PASSWORD = "nouveau-mot-de-passe"


async def fill_account(username: str, role: UserRole = UserRole.LEARNER) -> User:
    """Un compte avec tout ce qui peut lui appartenir, en base."""
    user = await add_user(username, role)
    in_a_week = utcnow() + timedelta(days=7)
    async with get_session() as db:
        db.add_all(
            Event(
                id=str(uuid4()),
                user_id=user.id,
                ts="2026-12-20T18:04:11+01:00",
                type="session_completed",
                payload={},
            )
            for _ in range(30)
        )
        db.add(ResetLink(token_hash=f"r-{username}", user_id=user.id, expires_at=in_a_week))
        for kind in ("created_by", "used_by"):
            db.add(
                Invitation(
                    token_hash=f"{kind}-{username}",
                    role=UserRole.LEARNER,
                    expires_at=in_a_week,
                    **{kind: user.id},
                )
            )
    return user


async def dump() -> dict[str, list[tuple[Any, ...]]]:
    async with get_session() as db:
        return {
            table.name: [tuple(row) for row in await db.execute(select(table))]
            for table in Base.metadata.sorted_tables
        }


def without(user: User, tables: dict[str, list[tuple[Any, ...]]]) -> dict[str, list[Any]]:
    """`dump` attendu après la suppression de `user` : ses lignes en moins, rien d'autre."""
    # Les liens de mot de passe d'un apprenant : pour un admin, tous ceux en cours partent
    assert user.role == UserRole.LEARNER
    owner = {"users": "id", "profiles": "user_id", "events": "user_id", "reset_links": "user_id"}
    expected: dict[str, list[Any]] = {}
    for table in Base.metadata.sorted_tables:
        names = [c.name for c in table.columns]
        rows = [dict(zip(names, row, strict=True)) for row in tables[table.name]]
        if table.name == "invitations":
            # Celles qu'il a créées et qui pourraient encore servir partent avec lui
            rows = [r for r in rows if r["created_by"] != user.id or r["used_at"] is not None]
            for row in rows:
                for column in ("created_by", "used_by"):
                    row[column] = None if row[column] == user.id else row[column]
        else:
            rows = [row for row in rows if row[owner[table.name]] != user.id]
        expected[table.name] = [tuple(row.values()) for row in rows]
    return expected


async def _change(client: AsyncClient, current: str = PASSWORD, new: str = NEW_PASSWORD) -> Any:
    return await client.post(
        "/api/auth/password", json={"currentPassword": current, "newPassword": new}
    )


async def _delete(client: AsyncClient, password: str = PASSWORD) -> Any:
    return await client.request("DELETE", "/api/auth/me", json={"password": password})


# --- Mot de passe et autres appareils ----------------------------------------------------


async def test_changer_de_mot_de_passe_deconnecte_les_autres_appareils(
    api: AsyncClient, make_client: MakeClient
) -> None:
    await add_user("apprenant")
    async with await make_client() as phone:
        await login(phone, "apprenant")
        await login(api, "apprenant")
        assert (await _change(api)).status_code == 200
        assert (await api.get("/api/auth/me")).status_code == 200
        assert (await phone.get("/api/auth/me")).status_code == 401
        old = {"username": "apprenant", "password": PASSWORD}
        assert (await phone.post("/api/auth/login", json=old)).status_code == 401
        await login(phone, "apprenant", NEW_PASSWORD)


async def test_mauvais_mot_de_passe_actuel_compte_comme_un_essai(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    codes = [(await _change(api, current="mauvais-mot")).status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]
    # Le même compteur que la connexion, et que la suppression
    assert (await _delete(api)).status_code == 429
    again = await api.post("/api/auth/login", json={"username": "apprenant", "password": PASSWORD})
    assert again.status_code == 429
    assert int(again.headers["retry-after"]) > 0


async def test_un_changement_reussi_remet_le_compteur_a_zero(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    for _ in range(get_settings().login_max_failures_per_user - 1):
        assert (await _change(api, current="mauvais-mot")).status_code == 401
    assert (await _change(api)).status_code == 200
    assert (await _change(api, current="mauvais-mot")).status_code == 401


async def test_deconnecter_les_autres_appareils(api: AsyncClient, make_client: MakeClient) -> None:
    await add_user("apprenant")
    async with await make_client() as phone:
        await login(phone, "apprenant")
        await login(api, "apprenant")
        assert (await api.post("/api/auth/logout-others")).status_code == 200
        assert (await api.get("/api/auth/me")).status_code == 200
        assert (await phone.get("/api/auth/me")).status_code == 401
        # Le mot de passe n'a pas changé
        await login(phone, "apprenant")


async def test_deux_fermetures_simultanees_une_seule_garde_sa_session() -> None:
    user = await add_user("apprenant")

    async def renew() -> bool:
        async with get_session() as db:
            seen = await db.get(User, user.id)
            assert seen is not None
            # Les deux ont lu la même version avant que l'une écrive
            await asyncio.sleep(0.05)
            return await renew_sessions(db, seen)

    assert sorted(await asyncio.gather(renew(), renew())) == [False, True]


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("POST", "/api/auth/password"),
        ("POST", "/api/auth/logout-others"),
        ("DELETE", "/api/auth/me"),
    ],
)
async def test_mon_compte_sans_session_401(api: AsyncClient, method: str, path: str) -> None:
    body = {"password": PASSWORD, "currentPassword": PASSWORD, "newPassword": NEW_PASSWORD}
    assert (await api.request(method, path, json=body)).status_code == 401


# --- Suppression ---------------------------------------------------------------------------


async def test_supprimer_mon_compte_n_efface_que_ses_lignes(api: AsyncClient) -> None:
    await fill_account("chef", UserRole.ADMIN)
    await fill_account("voisin")
    user = await fill_account("apprenant")
    before = await dump()
    assert len(before["events"]) == 90
    await login(api, "apprenant")
    response = await _delete(api)
    assert response.status_code == 204
    after = await dump()
    assert after == without(user, before)
    assert len(after["users"]) == len(after["profiles"]) == len(after["reset_links"]) == 2
    assert len(after["events"]) == 60
    assert len(after["invitations"]) == 5
    assert (await api.get("/api/auth/me")).status_code == 401
    # L'identifiant redevient libre, et le numéro ne ressert pas
    again = await add_user("apprenant")
    assert again.id > user.id


async def test_un_ancien_cookie_n_ouvre_pas_le_compte_suivant(
    api: AsyncClient, make_client: MakeClient
) -> None:
    await add_user("apprenant")
    async with await make_client() as phone:
        await login(phone, "apprenant")
        await login(api, "apprenant")
        assert (await _delete(api)).status_code == 204
        await add_user("apprenant")
        assert (await phone.get("/api/auth/me")).status_code == 401


async def test_supprimer_demande_le_bon_mot_de_passe(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    response = await _delete(api, "mauvais-mot")
    assert response.status_code == 401
    assert response.json()["detail"] == "mot de passe incorrect"
    assert (await api.get("/api/auth/me")).status_code == 200


async def test_l_admin_seul_ne_peut_pas_supprimer_son_compte(api: AsyncClient) -> None:
    await add_user("chef", UserRole.ADMIN)
    await add_user("apprenant")
    # Un admin désactivé ne compte pas : personne ne pourrait plus administrer
    retired = await add_user("ancien", UserRole.ADMIN)
    async with get_session() as db:
        assert await disable_account(db, retired.id)
    await login(api, "chef")
    assert (await _delete(api)).status_code == 409
    assert (await api.get("/api/auth/me")).status_code == 200
    await add_user("adjoint", UserRole.ADMIN)
    assert (await _delete(api)).status_code == 204


@pytest.mark.parametrize("remove", [delete_account, disable_account])
async def test_deux_admins_retires_en_meme_temps_il_en_reste_un(remove: Any) -> None:
    for turn in range(5):
        admins = [await add_user(f"chef{turn}-{i}", UserRole.ADMIN) for i in range(2)]

        async def one(user_id: int) -> bool:
            async with get_session() as db:
                # Lue d'abord, comme dans la route : l'écriture ne doit pas en rester là
                assert await db.get(User, user_id) is not None
                return bool(await remove(db, user_id))

        assert sorted(await asyncio.gather(*(one(a.id) for a in admins))) == [False, True]
        async with get_session() as db:
            left = list(
                await db.scalars(
                    select(User).where(User.role == UserRole.ADMIN, User.disabled_at.is_(None))
                )
            )
            assert len(left) == 1
            await db.delete(left[0])


async def test_dire_si_un_compte_existe_encore(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    path = f"/api/auth/accounts/{user.public_id}"
    assert (await api.get(path)).json() == {"exists": True}
    await login(api, "apprenant")
    assert (await _delete(api)).status_code == 204
    response = await api.get(path)
    assert response.status_code == 200
    assert response.json() == {"exists": False}


# --- Règle des nouveaux mots de passe ------------------------------------------------------


def _reason(response: Any) -> str:
    assert response.status_code == 422, response.text
    return str(response.json()["detail"][0]["type"])


REFUSED = [
    ("12345678", "password_too_short"),
    ("password123", "password_too_common"),
    ("PassWord123", "password_too_common"),
    ("un-apprenant", "password_is_username"),
    ("Un-Apprenant", "password_is_username"),
    ("é" * 37, "password_too_long"),
]


@pytest.mark.parametrize(("password", "reason"), REFUSED)
async def test_mots_de_passe_refuses_partout(api: AsyncClient, password: str, reason: str) -> None:
    await add_user("chef", UserRole.ADMIN)
    user = await add_user("un-apprenant")
    await login(api, "chef")
    reset = (await api.post(f"/api/admin/users/{user.id}/reset-link")).json()["token"]
    invitation = (await api.post("/api/admin/invitations")).json()["token"]
    assert _reason(await api.post("/api/auth/reset", json={"token": reset, "password": password}))
    # Le refus ne consomme pas le lien
    assert (await api.get(f"/api/auth/reset-links/{reset}")).status_code == 204
    await login(api, "un-apprenant")
    assert _reason(await _change(api, new=password)) == reason

    name = "un-apprenant" if reason == "password_is_username" else "nouveau"
    body = {"token": invitation, "username": name, "password": password}
    assert _reason(await api.post("/api/auth/register", json=body)) == reason
    assert (await api.get(f"/api/auth/invitations/{invitation}")).status_code == 204


async def test_dix_caracteres_hors_liste_acceptes(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    assert (await _change(api, new="tulipe-7km")).status_code == 200


async def test_un_compte_existant_garde_son_mot_de_passe_court(api: AsyncClient) -> None:
    async with get_session() as db:
        await create_user(db, "ancien", "12345678", UserRole.LEARNER)
    await login(api, "ancien", "12345678")
    assert (await _change(api, current="12345678")).status_code == 200


def test_la_liste_porte_dix_mille_empreintes() -> None:
    assert len(_common()) == 10_000
    assert fingerprint("PASSWORD123") in _common()


async def test_le_profil_et_le_journal_ont_bien_disparu() -> None:
    """Garde-fou de `dump` : sans les clés étrangères, les lignes resteraient, orphelines."""
    user = await fill_account("apprenant")
    async with get_session() as db:
        assert await delete_account(db, user.id)
        for model in (Profile, Event, ResetLink):
            count = select(func.count()).select_from(model).where(model.user_id == user.id)
            assert await db.scalar(count) == 0


# --- Liens gardés de côté ----------------------------------------------------------------


@pytest.mark.parametrize("remove", [disable_account, delete_account])
async def test_un_admin_ecarte_ne_revient_pas_par_un_lien(remove: Any) -> None:
    kept = await fill_account("chef", UserRole.ADMIN)
    gone = await fill_account("ancien", UserRole.ADMIN)
    async with get_session() as db:
        used = Invitation(
            token_hash="deja-servie",
            role=UserRole.LEARNER,
            created_by=gone.id,
            used_at=utcnow(),
            expires_at=utcnow(),
        )
        db.add(used)
    async with get_session() as db:
        assert await remove(db, gone.id)
    async with get_session() as db:
        hashes = set(await db.scalars(select(Invitation.token_hash)))
        links = await db.scalar(select(func.count()).select_from(ResetLink))
    assert "created_by-ancien" not in hashes
    assert {"created_by-chef", "used_by-ancien", "deja-servie"} <= hashes
    # Y compris celui d'un autre compte, qu'il a pu créer et garder
    assert links == 0
    assert kept.id != gone.id


@pytest.mark.parametrize("remove", [disable_account, delete_account])
@pytest.mark.parametrize("target", ["invitations", "users/{id}/reset-link"])
async def test_un_admin_ecarte_pendant_sa_requete_ne_cree_rien(
    api: AsyncClient, monkeypatch: pytest.MonkeyPatch, remove: Any, target: str
) -> None:
    await add_user("chef", UserRole.ADMIN)
    gone = await add_user("ancien", UserRole.ADMIN)
    learner = await add_user("lou")
    await login(api, "ancien")
    hold = admin_api.hold_admin

    async def removed_first(db: AsyncSession, admin: User) -> bool:
        # Sa session a été vérifiée : il est écarté juste avant d'écrire
        async with get_session() as other:
            assert await remove(other, gone.id)
        return await hold(db, admin)

    monkeypatch.setattr(admin_api, "hold_admin", removed_first)
    response = await api.post(f"/api/admin/{target.format(id=learner.id)}")
    assert response.status_code == 401
    after = await dump()
    assert after["invitations"] == after["reset_links"] == []


@pytest.mark.parametrize("remove", [disable_account, delete_account])
async def test_le_dernier_admin_refuse_garde_ses_liens(remove: Any) -> None:
    admin = await fill_account("chef", UserRole.ADMIN)
    before = await dump()
    async with get_session() as db:
        assert not await remove(db, admin.id)
    assert await dump() == before


async def test_changer_de_mot_de_passe_retire_le_lien_en_cours(api: AsyncClient) -> None:
    user = await fill_account("lou")
    await fill_account("sam")
    await login(api, "lou")
    assert (await _change(api)).status_code == 200
    async with get_session() as db:
        assert list(await db.scalars(select(ResetLink.token_hash))) == ["r-sam"]
    assert user.username == "lou"


async def test_la_version_du_cookie_est_celle_de_sa_propre_requete(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Une autre fermeture juste après l'écriture ne donne pas sa version à ce cookie."""
    user = await add_user("lou")
    async with get_session() as db:
        mine = await db.get(User, user.id)
        assert mine is not None
        commit = db.commit

        async def commit_then_other() -> None:
            await commit()
            async with get_session() as other_db:
                other = await other_db.get(User, user.id)
                assert other is not None
                assert await renew_sessions(other_db, other)

        monkeypatch.setattr(db, "commit", commit_then_other)
        assert await renew_sessions(db, mine)
        monkeypatch.undo()
        assert mine.session_version == user.session_version + 1
    async with get_session() as db:
        stored = await db.get(User, user.id)
        assert stored is not None
        assert stored.session_version == user.session_version + 2


async def test_reinitialiser_pendant_une_fermeture_de_sessions(
    api: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Les deux fermetures comptent : le cookie de l'autre ne vaut plus rien."""
    user = await add_user("lou")
    token, token_hash = new_token()
    async with get_session() as db:
        expires_at = utcnow() + timedelta(hours=1)
        db.add(ResetLink(token_hash=token_hash, user_id=user.id, expires_at=expires_at))

    # Appelée entre la lecture du compte et l'écriture : l'autre appareil passe à ce moment-là
    check = auth_api._refuse_username
    others: list[Any] = []

    def close_meanwhile(password: str, username: str) -> None:
        check(password, username)
        with sqlite3.connect(get_settings().database_url.split("///")[1]) as other:
            others.append(other.execute("UPDATE users SET session_version = session_version + 1"))

    monkeypatch.setattr(auth_api, "_refuse_username", close_meanwhile)
    response = await api.post("/api/auth/reset", json={"token": token, "password": NEW_PASSWORD})
    assert response.status_code == 200
    assert others
    async with get_session() as db:
        stored = await db.get(User, user.id)
        assert stored is not None
        assert stored.session_version == user.session_version + 2
    assert (await api.get("/api/auth/me")).status_code == 200
