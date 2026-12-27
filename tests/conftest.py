"""Environnement de test : base SQLite temporaire migrée par Alembic, client HTTPS."""

import os
import subprocess
import sys
import tempfile
from collections.abc import AsyncGenerator, Awaitable, Callable
from pathlib import Path

# Avant tout import de `backend` : la configuration est lue une fois puis mise en cache.
# Rien ne vient du poste : ni son `.env`, ni une variable d'environnement qui porte le nom
# d'un réglage. Un réglage absent d'ici garde donc la valeur par défaut du code.
os.environ["BOARDING_PASS_ENV_FILE"] = ""

from backend.config import Settings  # noqa: E402

for _name in list(os.environ):
    if _name.lower() in Settings.model_fields:
        del os.environ[_name]

_TMP = Path(tempfile.mkdtemp(prefix="bp-tests-"))
os.environ["DATABASE_URL"] = f"sqlite+aiosqlite:///{(_TMP / 'test.db').as_posix()}"
os.environ["JWT_SECRET_KEY"] = "test-secret-" + "x" * 32
os.environ["DEBUG"] = "false"
os.environ["COOKIE_SECURE"] = "true"
os.environ["ADMIN_USERNAME"] = ""
os.environ["ADMIN_PASSWORD"] = ""

import pytest  # noqa: E402
from httpx import ASGITransport, AsyncClient  # noqa: E402
from sqlalchemy import delete  # noqa: E402

from backend.database import Base, get_session  # noqa: E402
from backend.main import create_app  # noqa: E402
from backend.models.user import User, UserRole  # noqa: E402
from backend.services.accounts import create_user  # noqa: E402
from backend.services.rate_limit import (  # noqa: E402
    client_errors_limiter,
    events_limiter,
    login_limiter,
)
from backend.services.security import reset_reported_proxies  # noqa: E402

ROOT = Path(__file__).parent.parent
PASSWORD = "correct-horse-battery"


def run_alembic(*args: str, database_url: str | None = None) -> subprocess.CompletedProcess[str]:
    """Lance Alembic dans un processus à part (son env.py démarre sa propre boucle asyncio)."""
    env = dict(os.environ)
    if database_url:
        env["DATABASE_URL"] = database_url
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


@pytest.fixture(scope="session", autouse=True)
def migrated_db() -> None:
    result = run_alembic("upgrade", "head")
    assert result.returncode == 0, result.stderr


@pytest.fixture(autouse=True)
async def clean_db() -> AsyncGenerator[None]:
    login_limiter.reset()
    events_limiter.reset()
    client_errors_limiter.reset()
    reset_reported_proxies()
    yield
    async with get_session() as db:
        for table in reversed(Base.metadata.sorted_tables):
            await db.execute(delete(table))


@pytest.fixture
async def api() -> AsyncGenerator[AsyncClient]:
    """Client HTTPS (le cookie de session est `Secure`), sans front servi."""
    transport = ASGITransport(app=create_app(frontend_dist=_TMP / "pas-de-front"))
    async with AsyncClient(transport=transport, base_url="https://test") as client:
        yield client


MakeClient = Callable[[], Awaitable[AsyncClient]]


@pytest.fixture
def make_client() -> MakeClient:
    """Fabrique des clients indépendants (un par appareil ou par personne)."""
    return _new_client


async def _new_client() -> AsyncClient:
    transport = ASGITransport(app=create_app(frontend_dist=_TMP / "pas-de-front"))
    return AsyncClient(transport=transport, base_url="https://test")


async def add_user(username: str, role: UserRole = UserRole.LEARNER) -> User:
    async with get_session() as db:
        return await create_user(db, username, PASSWORD, role)


async def login(client: AsyncClient, username: str, password: str = PASSWORD) -> None:
    response = await client.post(
        "/api/auth/login", json={"username": username, "password": password}
    )
    assert response.status_code == 200, response.text
