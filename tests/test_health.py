from collections.abc import AsyncGenerator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient

from backend.main import create_app


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    (tmp_path / "assets").mkdir()
    (tmp_path / "index.html").write_text("<html>accueil</html>")
    (tmp_path / "sw.js").write_text("// service worker")
    (tmp_path / "assets" / "app-abc123.js").write_text("console.log(1)")
    return tmp_path


@pytest.fixture
async def client(dist: Path) -> AsyncGenerator[AsyncClient]:
    transport = ASGITransport(app=create_app(frontend_dist=dist))
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


async def test_health_répond_ok(client: AsyncClient) -> None:
    response = await client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
    assert "no-store" in response.headers["cache-control"]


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
