"""Comptes : connexion, session, inscription sur invitation, réinitialisation."""

from datetime import timedelta

import jwt
import pytest
from httpx import AsyncClient
from sqlalchemy import delete, update

from backend.config import get_settings
from backend.database import get_session, utcnow
from backend.models.user import Invitation, ResetLink, User, UserRole
from backend.services.auth import SECURE_SESSION_COOKIE, SESSION_COOKIE, hash_token
from tests.conftest import PASSWORD, MakeClient, add_user, login


async def _invite(client: AsyncClient, role: str = "learner") -> str:
    await add_user("admin", UserRole.ADMIN)
    await login(client, "admin")
    response = await client.post("/api/admin/invitations", json={"role": role})
    assert response.status_code == 201
    client.cookies.clear()
    return str(response.json()["token"])


def _forge(claims: dict[str, object], key: str | None = None) -> str:
    settings = get_settings()
    return jwt.encode(claims, key or settings.jwt_secret_key, algorithm=settings.jwt_algorithm)


# --- Connexion et session ---------------------------------------------------------------


async def test_login_pose_un_cookie_httponly_secure_lax(api: AsyncClient) -> None:
    await add_user("apprenant")
    response = await api.post(
        "/api/auth/login", json={"username": "Apprenant", "password": PASSWORD}
    )
    assert response.status_code == 200
    assert response.json()["username"] == "apprenant"
    cookie = response.headers.get_list("set-cookie")[0].lower()
    # `__Host-` exige `Secure`, `Path=/` et aucun `Domain`, sinon le navigateur refuse le cookie
    assert cookie.startswith("__host-bp_session=")
    assert "path=/;" in cookie
    assert "domain" not in cookie
    assert "httponly" in cookie
    assert "secure" in cookie
    assert "samesite=lax" in cookie
    assert f"max-age={90 * 86400}" in cookie
    me = await api.get("/api/auth/me")
    assert me.status_code == 200
    assert me.json()["role"] == "learner"


async def test_mauvais_mot_de_passe_ou_compte_inconnu_401(api: AsyncClient) -> None:
    await add_user("apprenant")
    for username, password in (("apprenant", "mauvais-mot"), ("inconnu", PASSWORD)):
        response = await api.post(
            "/api/auth/login", json={"username": username, "password": password}
        )
        assert response.status_code == 401
        assert SECURE_SESSION_COOKIE not in response.cookies


async def test_sans_cookie_401(api: AsyncClient) -> None:
    assert (await api.get("/api/auth/me")).status_code == 401


async def test_cookie_altere_401(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    token = api.cookies[SECURE_SESSION_COOKIE]
    api.cookies.set(
        SECURE_SESSION_COOKIE, token[:-2] + ("AA" if not token.endswith("AA") else "BB")
    )
    assert (await api.get("/api/auth/me")).status_code == 401


async def test_cookie_signe_avec_une_autre_cle_401(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    now = utcnow()
    claims = {
        "sub": str(user.id),
        "ver": 0,
        "typ": "session",
        "iat": now,
        "exp": now + timedelta(days=1),
    }
    api.cookies.set(SECURE_SESSION_COOKIE, _forge(claims, key="autre-cle-" + "y" * 32))
    assert (await api.get("/api/auth/me")).status_code == 401


async def test_session_expiree_401(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    now = utcnow()
    claims = {
        "sub": str(user.id),
        "ver": 0,
        "typ": "session",
        "iat": now - timedelta(days=91),
        "exp": now - timedelta(seconds=1),
    }
    api.cookies.set(SECURE_SESSION_COOKIE, _forge(claims))
    assert (await api.get("/api/auth/me")).status_code == 401


async def test_session_renouvelee_sous_60_jours(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    now = utcnow()
    claims = {
        "sub": str(user.id),
        "ver": 0,
        "typ": "session",
        "iat": now - timedelta(days=40),
        "exp": now + timedelta(days=50),
    }
    api.cookies.set(SECURE_SESSION_COOKIE, _forge(claims))
    response = await api.get("/api/auth/me")
    assert response.status_code == 200
    assert SECURE_SESSION_COOKIE in response.cookies
    renewed = jwt.decode(
        response.cookies[SECURE_SESSION_COOKIE], get_settings().jwt_secret_key, algorithms=["HS256"]
    )
    assert renewed["exp"] > (now + timedelta(days=89)).timestamp()


async def test_session_recente_pas_renouvelee(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    response = await api.get("/api/auth/me")
    assert response.status_code == 200
    assert "set-cookie" not in response.headers


async def test_logout_efface_le_cookie(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    response = await api.post("/api/auth/logout")
    assert response.status_code == 204
    assert (await api.get("/api/auth/me")).status_code == 401


# --- Changement de nom du cookie -------------------------------------------------------


def _session(user: User, days_left: int, version: int = 0) -> str:
    now = utcnow()
    return _forge(
        {
            "sub": str(user.id),
            "ver": version,
            "typ": "session",
            "iat": now - timedelta(days=90 - days_left),
            "exp": now + timedelta(days=days_left),
        }
    )


async def test_ancien_cookie_accepte_et_renomme_sans_etre_efface(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    # Une session de la veille : loin de son renouvellement, elle prend quand même le nouveau nom
    api.cookies.set(SESSION_COOKIE, _session(user, days_left=89))
    response = await api.get("/api/auth/me")
    assert response.status_code == 200
    # L'ancien reste, pour un retour à la version précédente
    assert [c.split("=")[0] for c in response.headers.get_list("set-cookie")] == [
        SECURE_SESSION_COOKIE
    ]
    # Avec les deux, plus rien n'est réémis ; avec le nouveau seul, la session tient
    assert "set-cookie" not in (await api.get("/api/auth/me")).headers
    api.cookies.delete(SESSION_COOKIE)
    assert (await api.get("/api/auth/me")).status_code == 200


async def test_deconnexion_avec_les_deux_cookies(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    api.cookies.set(SESSION_COOKIE, _session(user, days_left=89), domain="test.local", path="/")
    assert (await api.get("/api/auth/me")).status_code == 200
    assert {SESSION_COOKIE, SECURE_SESSION_COOKIE} <= set(api.cookies)
    response = await api.post("/api/auth/logout")
    assert len(response.headers.get_list("set-cookie")) == 2
    assert not api.cookies
    assert (await api.get("/api/auth/me")).status_code == 401


async def test_connexion_retire_l_ancien_cookie_d_un_autre_compte(api: AsyncClient) -> None:
    before = await add_user("avant")
    await add_user("apres")
    api.cookies.set(SESSION_COOKIE, _session(before, days_left=89), domain="test.local", path="/")
    await login(api, "apres")
    assert SESSION_COOKIE not in api.cookies
    assert (await api.get("/api/auth/me")).json()["username"] == "apres"


async def test_le_nouveau_cookie_passe_avant_l_ancien(api: AsyncClient) -> None:
    current, planted = await add_user("actuel"), await add_user("autre")
    api.cookies.set(SECURE_SESSION_COOKIE, _session(current, days_left=80))
    api.cookies.set(SESSION_COOKIE, _session(planted, days_left=80))
    assert (await api.get("/api/auth/me")).json()["username"] == "actuel"


async def test_ancien_cookie_encore_bon_quand_le_nouveau_ne_l_est_plus(api: AsyncClient) -> None:
    # Retour à l'ancien serveur, mot de passe réinitialisé là-bas, puis nouvelle mise à jour
    user = await add_user("apprenant")
    async with get_session() as db:
        await db.execute(update(User).where(User.id == user.id).values(session_version=1))
    api.cookies.set(SECURE_SESSION_COOKIE, _session(user, days_left=80, version=0))
    api.cookies.set(SESSION_COOKIE, _session(user, days_left=80, version=1))
    assert (await api.get("/api/auth/me")).status_code == 200


async def test_ancien_cookie_revoque_refuse(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    api.cookies.set(SESSION_COOKIE, _session(user, days_left=80, version=7))
    assert (await api.get("/api/auth/me")).status_code == 401


@pytest.mark.parametrize("name", [SECURE_SESSION_COOKIE, SESSION_COOKIE])
async def test_compte_desactive_refuse_sous_les_deux_noms(api: AsyncClient, name: str) -> None:
    user = await add_user("apprenant")
    api.cookies.set(name, _session(user, days_left=80))
    assert (await api.get("/api/auth/me")).status_code == 200
    # La date seule, sans toucher au numéro de session : c'est elle qui doit suffire
    async with get_session() as db:
        await db.execute(update(User).where(User.id == user.id).values(disabled_at=utcnow()))
    api.cookies.clear()
    api.cookies.set(name, _session(user, days_left=80))
    assert (await api.get("/api/auth/me")).status_code == 401


@pytest.mark.parametrize(
    ("path", "body"),
    [
        (
            "/api/auth/password",
            {"currentPassword": PASSWORD, "newPassword": "nouveau-mot-de-passe"},
        ),
        ("/api/auth/logout-others", None),
    ],
)
async def test_fermer_les_sessions_retire_l_ancien_cookie_et_perime_ses_copies(
    api: AsyncClient, make_client: MakeClient, path: str, body: dict[str, str] | None
) -> None:
    user = await add_user("apprenant")
    copied = _session(user, days_left=80)
    api.cookies.set(SESSION_COOKIE, copied, domain="test.local", path="/")
    response = await api.post(path, json=body)
    assert response.status_code == 200
    # Seul le cookie neuf reste, et il ouvre la session
    assert list(api.cookies) == [SECURE_SESSION_COOKIE]
    assert (await api.get("/api/auth/me")).status_code == 200
    for name in (SESSION_COOKIE, SECURE_SESSION_COOKIE):
        async with await make_client() as thief:
            thief.cookies.set(name, copied)
            assert (await thief.get("/api/auth/me")).status_code == 401


async def test_supprimer_son_compte_efface_les_deux_cookies(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    api.cookies.set(SESSION_COOKIE, _session(user, days_left=80), domain="test.local", path="/")
    assert (await api.get("/api/auth/me")).status_code == 200
    assert {SESSION_COOKIE, SECURE_SESSION_COOKIE} <= set(api.cookies)
    response = await api.request("DELETE", "/api/auth/me", json={"password": PASSWORD})
    assert response.status_code == 204
    assert not api.cookies


async def test_session_recente_refusee_sous_l_ancien_nom(api: AsyncClient) -> None:
    # Un sous-domaine voisin peut poser `bp_session` : une session d'aujourd'hui n'y vaut rien
    await add_user("intrus")
    await login(api, "intrus")
    token = api.cookies[SECURE_SESSION_COOKIE]
    api.cookies.clear()
    api.cookies.set(SESSION_COOKIE, token)
    assert (await api.get("/api/auth/me")).status_code == 401


async def test_sans_https_le_cookie_garde_son_nom_court(
    api: AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "cookie_secure", False)
    await add_user("apprenant")
    await login(api, "apprenant")
    assert list(api.cookies) == [SESSION_COOKIE]
    assert (await api.get("/api/auth/me")).status_code == 200
    await api.post("/api/auth/logout")
    assert not api.cookies


async def test_trop_d_echecs_429_puis_bloque_meme_le_bon_mot_de_passe(api: AsyncClient) -> None:
    await add_user("apprenant")
    for _ in range(get_settings().login_max_failures_per_user):
        response = await api.post(
            "/api/auth/login", json={"username": "apprenant", "password": "mauvais-mot"}
        )
        assert response.status_code == 401
    response = await api.post(
        "/api/auth/login", json={"username": "apprenant", "password": PASSWORD}
    )
    assert response.status_code == 429
    assert int(response.headers["retry-after"]) > 0


async def test_limite_par_ip_sur_plusieurs_comptes(api: AsyncClient) -> None:
    for i in range(get_settings().login_max_failures_per_ip):
        await api.post("/api/auth/login", json={"username": f"compte{i}", "password": "x"})
    response = await api.post("/api/auth/login", json={"username": "autre", "password": "x"})
    assert response.status_code == 429


# --- Inscription sur invitation ---------------------------------------------------------


async def test_inscription_avec_invitation_valide(api: AsyncClient) -> None:
    token = await _invite(api)
    response = await api.post(
        "/api/auth/register", json={"token": token, "username": "Nouveau", "password": PASSWORD}
    )
    assert response.status_code == 201
    assert response.json()["username"] == "nouveau"
    assert response.json()["role"] == "learner"
    assert (await api.get("/api/auth/me")).json()["username"] == "nouveau"


async def test_inscription_sans_invitation_valide_refusee(api: AsyncClient) -> None:
    response = await api.post(
        "/api/auth/register",
        json={"token": "x" * 43, "username": "nouveau", "password": PASSWORD},
    )
    assert response.status_code == 400


async def test_invitation_ne_sert_qu_une_fois(api: AsyncClient) -> None:
    token = await _invite(api)
    first = await api.post(
        "/api/auth/register", json={"token": token, "username": "nouveau", "password": PASSWORD}
    )
    assert first.status_code == 201
    second = await api.post(
        "/api/auth/register", json={"token": token, "username": "troisieme", "password": PASSWORD}
    )
    assert second.status_code == 400


async def test_invitation_expiree_refusee(api: AsyncClient) -> None:
    token = await _invite(api)
    async with get_session() as db:
        await db.execute(
            update(Invitation)
            .where(Invitation.token_hash == hash_token(token))
            .values(expires_at=utcnow() - timedelta(seconds=1))
        )
    response = await api.post(
        "/api/auth/register", json={"token": token, "username": "nouveau", "password": PASSWORD}
    )
    assert response.status_code == 400


async def test_identifiant_pris_ne_consomme_pas_l_invitation(api: AsyncClient) -> None:
    token = await _invite(api)
    taken = await api.post(
        "/api/auth/register", json={"token": token, "username": "admin", "password": PASSWORD}
    )
    assert taken.status_code == 409
    ok = await api.post(
        "/api/auth/register", json={"token": token, "username": "nouveau", "password": PASSWORD}
    )
    assert ok.status_code == 201


async def test_invitation_admin_donne_le_role_admin(api: AsyncClient) -> None:
    token = await _invite(api, role="admin")
    response = await api.post(
        "/api/auth/register", json={"token": token, "username": "nouveau", "password": PASSWORD}
    )
    assert response.json()["role"] == "admin"


async def test_mot_de_passe_trop_court_ou_trop_long_422(api: AsyncClient) -> None:
    token = await _invite(api)
    for password in ("court", "é" * 37):
        response = await api.post(
            "/api/auth/register", json={"token": token, "username": "nouveau", "password": password}
        )
        assert response.status_code == 422


async def test_jeton_stocke_hache(api: AsyncClient) -> None:
    token = await _invite(api)
    async with get_session() as db:
        from sqlalchemy import select

        stored = list(await db.scalars(select(Invitation.token_hash)))
    assert stored == [hash_token(token)]
    assert token not in stored


# --- Réinitialisation -------------------------------------------------------------------


async def _reset_token(client: AsyncClient, user_id: int) -> str:
    await add_user("admin", UserRole.ADMIN)
    await login(client, "admin")
    response = await client.post(f"/api/admin/users/{user_id}/reset-link")
    assert response.status_code == 201
    client.cookies.clear()
    return str(response.json()["token"])


async def test_reinitialisation_change_le_mot_de_passe_et_coupe_les_sessions(
    api: AsyncClient, make_client: MakeClient
) -> None:
    user = await add_user("apprenant")
    async with await make_client() as phone:
        await login(phone, "apprenant")
        token = await _reset_token(api, user.id)
        response = await api.post(
            "/api/auth/reset", json={"token": token, "password": "nouveau-mot-de-passe"}
        )
        assert response.status_code == 200
        assert (await api.get("/api/auth/me")).status_code == 200
        # L'appareil connecté avec l'ancien mot de passe perd sa session
        assert (await phone.get("/api/auth/me")).status_code == 401
    api.cookies.clear()
    old = await api.post("/api/auth/login", json={"username": "apprenant", "password": PASSWORD})
    assert old.status_code == 401
    await login(api, "apprenant", "nouveau-mot-de-passe")


async def test_lien_de_reinitialisation_consomme_refuse(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    token = await _reset_token(api, user.id)
    body = {"token": token, "password": "nouveau-mot-de-passe"}
    assert (await api.post("/api/auth/reset", json=body)).status_code == 200
    assert (await api.post("/api/auth/reset", json=body)).status_code == 400


async def test_lien_de_reinitialisation_expire_refuse(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    token = await _reset_token(api, user.id)
    async with get_session() as db:
        await db.execute(
            update(ResetLink)
            .where(ResetLink.token_hash == hash_token(token))
            .values(expires_at=utcnow() - timedelta(seconds=1))
        )
    response = await api.post(
        "/api/auth/reset", json={"token": token, "password": "nouveau-mot-de-passe"}
    )
    assert response.status_code == 400


async def test_nouveau_lien_remplace_l_ancien(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    first = await _reset_token(api, user.id)
    await login(api, "admin")
    second = (await api.post(f"/api/admin/users/{user.id}/reset-link")).json()["token"]
    api.cookies.clear()
    body = {"password": "nouveau-mot-de-passe"}
    assert (await api.post("/api/auth/reset", json={**body, "token": first})).status_code == 400
    assert (await api.post("/api/auth/reset", json={**body, "token": second})).status_code == 200


# --- Vérification d'un lien avant le formulaire --------------------------------------------


async def test_invitation_verifiee_dix_fois_sert_encore(api: AsyncClient) -> None:
    token = await _invite(api)
    for _ in range(10):
        response = await api.get(f"/api/auth/invitations/{token}")
        assert response.status_code == 204
        assert response.content == b""
    body = {"token": token, "username": "nouveau", "password": PASSWORD}
    assert (await api.post("/api/auth/register", json=body)).status_code == 201
    # Consommée par l'inscription
    assert (await api.get(f"/api/auth/invitations/{token}")).status_code == 404


async def test_invitation_expiree_ou_inconnue_meme_404(api: AsyncClient) -> None:
    token = await _invite(api)
    async with get_session() as db:
        await db.execute(
            update(Invitation)
            .where(Invitation.token_hash == hash_token(token))
            .values(expires_at=utcnow() - timedelta(seconds=1))
        )
    expired = await api.get(f"/api/auth/invitations/{token}")
    unknown = await api.get(f"/api/auth/invitations/{'x' * 43}")
    # Un jeton mal formé n'a pas droit à une autre réponse
    malformed = await api.get("/api/auth/invitations/x")
    assert expired.status_code == unknown.status_code == malformed.status_code == 404
    assert expired.json() == unknown.json() == malformed.json()


async def test_lien_de_reinitialisation_verifie_dix_fois_sert_encore(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    token = await _reset_token(api, user.id)
    for _ in range(10):
        assert (await api.get(f"/api/auth/reset-links/{token}")).status_code == 204
    # Un jeton de réinitialisation n'est pas une invitation
    assert (await api.get(f"/api/auth/invitations/{token}")).status_code == 404
    body = {"token": token, "password": "nouveau-mot-de-passe"}
    assert (await api.post("/api/auth/reset", json=body)).status_code == 200
    assert (await api.get(f"/api/auth/reset-links/{token}")).status_code == 404


async def test_lien_de_reinitialisation_expire_ou_inconnu_404(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    token = await _reset_token(api, user.id)
    async with get_session() as db:
        await db.execute(
            update(ResetLink)
            .where(ResetLink.token_hash == hash_token(token))
            .values(expires_at=utcnow() - timedelta(seconds=1))
        )
    assert (await api.get(f"/api/auth/reset-links/{token}")).status_code == 404
    assert (await api.get(f"/api/auth/reset-links/{'x' * 43}")).status_code == 404


# --- Limiteur ----------------------------------------------------------------------------


async def test_essais_simultanes_comptes_avant_la_verification(api: AsyncClient) -> None:
    import asyncio

    await add_user("apprenant")
    bad = {"username": "apprenant", "password": "mauvais-mot"}
    responses = await asyncio.gather(*(api.post("/api/auth/login", json=bad) for _ in range(12)))
    codes = sorted(r.status_code for r in responses)
    limit = get_settings().login_max_failures_per_user
    assert codes == [401] * limit + [429] * (12 - limit)


async def test_mot_de_passe_de_plus_de_72_octets_401(api: AsyncClient) -> None:
    await add_user("apprenant")
    for username in ("apprenant", "inconnu"):
        response = await api.post(
            "/api/auth/login", json={"username": username, "password": "a" * 100}
        )
        assert response.status_code == 401


def test_essais_refuses_ne_font_pas_grossir_le_limiteur() -> None:
    from backend.services.rate_limit import LoginLimiter

    limiter = LoginLimiter()
    for i in range(get_settings().login_max_failures_per_ip):
        assert limiter.acquire("1.2.3.4", f"compte{i}") == 0
    for i in range(1000):
        assert limiter.acquire("1.2.3.4", f"autre{i}") > 0
    assert len(limiter._by_pair) == get_settings().login_max_failures_per_ip


async def test_numero_d_un_compte_supprime_jamais_reutilise(api: AsyncClient) -> None:
    first = await add_user("premier")
    last = await add_user("dernier")
    async with get_session() as db:
        await db.execute(delete(User).where(User.id == last.id))
    created = await add_user("suivant")
    assert created.id > last.id
    assert len({first.public_id, last.public_id, created.public_id}) == 3


async def test_public_id_renvoye_partout_le_meme(api: AsyncClient) -> None:
    user = await add_user("apprenant")
    response = await api.post(
        "/api/auth/login", json={"username": "apprenant", "password": PASSWORD}
    )
    assert response.json()["publicId"] == user.public_id
    assert (await api.get("/api/auth/me")).json()["publicId"] == user.public_id
