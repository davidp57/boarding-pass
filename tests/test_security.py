"""En-têtes de sécurité, origine des envois, adresse du client, jetons hors des journaux."""

import logging
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient, Response
from uvicorn.logging import AccessFormatter
from uvicorn.middleware.proxy_headers import ProxyHeadersMiddleware

from backend.config import get_settings
from backend.main import create_app
from backend.services.security import one_line, setup_logging, warn_about_settings

HSTS = "strict-transport-security"


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    (tmp_path / "index.html").write_text("<html>accueil</html>")
    return tmp_path


async def _request(
    dist: Path, method: str = "GET", path: str = "/", headers: dict[str, str] | None = None
) -> Response:
    transport = ASGITransport(app=create_app(frontend_dist=dist))
    async with AsyncClient(transport=transport, base_url="https://boarding.example.org") as c:
        return await c.request(method, path, headers=headers)


# --- En-têtes --------------------------------------------------------------------------


@pytest.mark.parametrize("path", ["/", "/reglages", "/api/health", "/api/auth/me", "/api/inconnu"])
async def test_en_tetes_sur_l_api_et_sur_le_front(dist: Path, path: str) -> None:
    headers = (await _request(dist, path=path)).headers
    csp = headers["content-security-policy"]
    assert "default-src 'self'" in csp
    assert "unsafe" not in csp
    for feature in ("microphone", "screen-wake-lock"):
        assert f"{feature}=(self)" in headers["permissions-policy"]
    assert headers[HSTS] == "max-age=31536000"
    assert headers["x-content-type-options"] == "nosniff"


async def test_hsts_seulement_avec_un_cookie_securise(
    dist: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "cookie_secure", False)
    headers = (await _request(dist)).headers
    assert HSTS not in headers
    assert "content-security-policy" in headers


async def test_documentation_de_l_api_hors_csp_quand_elle_est_ouverte(
    dist: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert "content-security-policy" in (await _request(dist, path="/api/docs")).headers
    monkeypatch.setattr(get_settings(), "swagger_enabled", True)
    response = await _request(dist, path="/api/docs")
    assert response.status_code == 200
    assert "content-security-policy" not in response.headers


# --- Origine ---------------------------------------------------------------------------


async def _logout(dist: Path, origin: str | None, host: str | None = None) -> int:
    headers = {k: v for k, v in (("Origin", origin), ("Host", host)) if v is not None}
    return (await _request(dist, "POST", "/api/auth/logout", headers)).status_code


@pytest.mark.parametrize(
    ("origin", "host"),
    [
        (None, None),
        ("https://boarding.example.org", None),
        ("https://boarding.example.org", "boarding.example.org:443"),
        ("https://boarding.example.org", "BOARDING.example.org"),
        ("https://boarding.example.org:8443", "boarding.example.org:8443"),
        ("http://192.0.2.4:8000", "192.0.2.4:8000"),
        ("http://[::1]:8000", "[::1]:8000"),
    ],
)
async def test_origine_du_site_acceptee(dist: Path, origin: str | None, host: str | None) -> None:
    assert await _logout(dist, origin, host) == 204


@pytest.mark.parametrize(
    ("origin", "host"),
    [
        ("https://autre.example.org", None),
        ("https://boarding.example.org.evil.example", None),
        ("https://boarding.example.org:8443", None),
        ("https://boarding.example.org", "boarding.example.org:8443"),
        ("null", None),
        ("", None),
        ("https://", None),
        ("https://boarding.example.org:port", None),
        ("http://localhost:5173", None),
    ],
)
async def test_origine_etrangere_refusee(dist: Path, origin: str, host: str | None) -> None:
    assert await _logout(dist, origin, host) == 403


async def test_origine_refusee_pour_toute_methode_qui_modifie(dist: Path) -> None:
    headers = {"Origin": "https://autre.example.org"}
    for method in ("POST", "PUT", "PATCH", "DELETE"):
        response = await _request(dist, method, "/api/profile", headers)
        assert response.status_code == 403
        assert "content-security-policy" in response.headers
    assert (await _request(dist, "GET", "/api/health", headers)).status_code == 200


async def test_origine_autorisee_par_le_reglage(
    dist: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "cors_allowed_origins", ["https://autre.example.org"])
    assert await _logout(dist, "https://autre.example.org") == 204
    assert await _logout(dist, "https://encore-un.example.org") == 403


async def test_debug_ouvert_au_seul_poste_local(
    dist: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "debug", True)
    cors = "access-control-allow-origin"
    for origin in ("http://localhost:5173", "http://127.0.0.1:4173"):
        response = await _request(dist, path="/api/health", headers={"Origin": origin})
        assert response.headers[cors] == origin
        assert await _logout(dist, origin) == 204
    for origin in ("https://autre.example.org", "http://localhost.evil.example"):
        response = await _request(dist, path="/api/health", headers={"Origin": origin})
        assert cors not in response.headers
        assert await _logout(dist, origin) == 403


# --- Adresse du client -----------------------------------------------------------------


@pytest.mark.parametrize(
    ("trusted", "warned"),
    [("", True), ("172.30.0.0/24", False), ("172.30.0.2", False), ("192.0.2.0/24", True)],
)
async def test_proxy_non_reconnu_signale_une_seule_fois(
    dist: Path, caplog: pytest.LogCaptureFixture, trusted: str, warned: bool
) -> None:
    app = ProxyHeadersMiddleware(create_app(frontend_dist=dist), trusted_hosts=trusted)  # type: ignore[arg-type]
    transport = ASGITransport(app=app, client=("172.30.0.2", 40000))  # type: ignore[arg-type]
    async with AsyncClient(transport=transport, base_url="https://test") as c:
        for _ in range(3):
            await c.get("/api/health", headers={"X-Forwarded-For": "203.0.113.7"})
    messages = [r.getMessage() for r in caplog.records if "Reverse proxy" in r.getMessage()]
    assert len(messages) == (1 if warned else 0)
    assert all("172.30.0.2" in m and "FORWARDED_ALLOW_IPS" in m for m in messages)


@pytest.mark.parametrize(
    ("changes", "expected"),
    [
        ({"forwarded_allow_ips": "172.30.0.0/24"}, []),
        ({"forwarded_allow_ips": ""}, ["FORWARDED_ALLOW_IPS est vide"]),
        ({"forwarded_allow_ips": "*"}, ["FORWARDED_ALLOW_IPS=*"]),
        # Essai en HTTP simple, sans proxy
        ({"forwarded_allow_ips": "", "cookie_secure": False}, []),
        ({"forwarded_allow_ips": "", "debug": True}, ["DEBUG=true"]),
    ],
)
def test_avertissements_au_demarrage(
    caplog: pytest.LogCaptureFixture, changes: dict[str, object], expected: list[str]
) -> None:
    warn_about_settings(get_settings().model_copy(update=changes))
    messages = [r.getMessage() for r in caplog.records]
    assert len(messages) == len(expected)
    assert all(m.startswith(e) for m, e in zip(messages, expected, strict=True))


# --- Journaux --------------------------------------------------------------------------


@pytest.mark.parametrize(
    "path",
    [
        "/invitation/{}",
        "/reinitialisation/{}?x=1",
        "/api/auth/invitations/{}",
        "/api/auth/reset-links/{}",
    ],
)
def test_jeton_masque_dans_le_journal_d_acces(path: str) -> None:
    setup_logging()
    token = "Zm9v-YmFy_" * 4
    records: list[logging.LogRecord] = []
    logger = logging.getLogger("uvicorn.access")
    handler = logging.Handler()
    handler.emit = records.append  # type: ignore[method-assign,assignment]
    logger.addHandler(handler)
    level = logger.level
    logger.setLevel(logging.INFO)
    try:
        # L'appel exact d'uvicorn
        logger.info(
            '%s - "%s %s HTTP/%s" %d', "203.0.113.7:0", "GET", path.format(token), "1.1", 204
        )
    finally:
        logger.removeHandler(handler)
        logger.setLevel(level)
    line = AccessFormatter('%(client_addr)s "%(request_line)s" %(status_code)s').format(records[0])
    assert token not in line
    assert path.split("{}")[0] + "***" in line
    assert "203.0.113.7:0" in line and "204" in line


def test_journaux_regles_une_seule_fois() -> None:
    setup_logging()
    setup_logging()
    assert len(logging.getLogger("uvicorn.access").filters) == 1
    assert len(logging.getLogger("backend").handlers) == 1


def test_texte_d_un_client_sur_une_seule_ligne() -> None:
    assert one_line("a\r\nb\x1b[31m\u2028\x85\u202e\ud800é") == (
        "a\\r\\nb\\x1b[31m\\u2028\\x85\\u202e\\ud800é"
    )
