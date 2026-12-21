from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from backend.config import get_settings
from backend.main import create_app


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>accueil</html>")
    (tmp_path / "sw.js").write_text("// service worker")
    (tmp_path / "assets" / "app-abc123.js").write_text("console.log(1)")
    (tmp_path / "audio").mkdir()
    (tmp_path / "audio" / "0123456789abcdef0123.mp3").write_bytes(b"ID3" + bytes(97))
    return tmp_path


@pytest.fixture
async def client(dist: Path) -> AsyncGenerator[AsyncClient]:
    transport = ASGITransport(app=create_app(frontend_dist=dist))
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


async def test_health_répond_ok(client: AsyncClient) -> None:
    response = await client.get("/api/health")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["version"]
    assert body["commit"] == "dev"

    assert "no-store" in response.headers["cache-control"]


async def test_health_donne_le_commit_de_l_image(
    dist: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("GIT_SHA", "0123456789abcdef")
    get_settings.cache_clear()
    try:
        transport = ASGITransport(app=create_app(frontend_dist=dist))
        async with AsyncClient(transport=transport, base_url="http://test") as c:
            response = await c.get("/api/health")
    finally:
        get_settings.cache_clear()
    assert response.json()["commit"] == "0123456789abcdef"


async def test_accueil_servi_sans_cache(client: AsyncClient) -> None:
    response = await client.get("/")
    assert response.status_code == 200
    assert "accueil" in response.text
    assert "no-store" in response.headers["cache-control"]


async def test_route_vue_retombe_sur_index(client: AsyncClient) -> None:
    response = await client.get("/profil/reglages")
    assert response.status_code == 200
    assert "accueil" in response.text


async def test_service_worker_sans_cache(client: AsyncClient) -> None:
    response = await client.get("/sw.js")
    assert response.status_code == 200
    assert "no-store" in response.headers["cache-control"]


async def test_fichier_a_empreinte_en_cache_long(client: AsyncClient) -> None:
    response = await client.get("/assets/app-abc123.js")
    assert response.status_code == 200
    assert "immutable" in response.headers["cache-control"]


async def test_audio_en_cache_long_et_lu_par_morceaux(client: AsyncClient) -> None:
    # Safari lit l'audio par requêtes partielles : le serveur doit répondre 206
    response = await client.get("/audio/0123456789abcdef0123.mp3", headers={"Range": "bytes=0-9"})
    assert response.status_code == 206
    assert len(response.content) == 10
    assert "immutable" in response.headers["cache-control"]


async def test_api_inconnue_ne_renvoie_pas_index(client: AsyncClient) -> None:
    response = await client.get("/api/inconnu")
    assert response.status_code == 404


async def test_traversee_de_dossier_refusee(client: AsyncClient) -> None:
    response = await client.get("/%2e%2e/%2e%2e/pyproject.toml")
    assert "boarding-pass" not in response.text


async def test_head_sur_accueil_accepte(client: AsyncClient) -> None:
    response = await client.head("/")
    assert response.status_code == 200
    assert "no-store" in response.headers["cache-control"]
