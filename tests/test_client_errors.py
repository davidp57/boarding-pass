"""Erreurs du front : une ligne de journal bornée, sans donnée de l'apprenant."""

import json
import logging

import pytest
from httpx import AsyncClient

from backend.config import get_settings
from tests.conftest import add_user, login

ERROR = {
    "message": "TypeError: x is undefined",
    "stack": "at a (/assets/a.js:1:2)\nat b (/assets/b.js:3:4)",
    "route": "session",
    "version": "0.2.0",
    "commit": "a1b2c3d",
}


def _lines(caplog: pytest.LogCaptureFixture) -> list[str]:
    return [
        r.getMessage()
        for r in caplog.records
        if r.name == "backend.api.client_errors" and r.levelno == logging.WARNING
    ]


async def test_erreur_ecrite_au_journal_avec_le_numero_du_compte(
    api: AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    user = await add_user("apprenant")
    await login(api, "apprenant")
    response = await api.post("/api/client-errors", json=ERROR)
    assert response.status_code == 204
    (line,) = _lines(caplog)
    assert f"compte {user.id}," in line
    for part in ("session", "0.2.0", "a1b2c3d", "TypeError: x is undefined", "/assets/b.js:3:4"):
        assert part in line
    assert "apprenant" not in line
    assert user.public_id not in line


async def test_une_erreur_ne_fabrique_pas_de_fausse_ligne(
    api: AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    forged = {**ERROR, "message": 'x\r\nINFO: "POST /api/auth/login" 200\u2028\x1b[2J'}
    await api.post("/api/client-errors", json=forged)
    (line,) = _lines(caplog)
    assert line.isprintable()


async def test_jeton_masque_meme_si_le_front_l_envoie(
    api: AsyncClient, caplog: pytest.LogCaptureFixture
) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    leak = {**ERROR, "stack": "at https://boarding.example.org/invitation/s3cret-token:1:2"}
    await api.post("/api/client-errors", json=leak)
    assert "s3cret" not in _lines(caplog)[0]


async def test_sans_session_401(api: AsyncClient, caplog: pytest.LogCaptureFixture) -> None:
    assert (await api.post("/api/client-errors", json=ERROR)).status_code == 401
    assert _lines(caplog) == []


async def test_corps_trop_gros_413(api: AsyncClient, caplog: pytest.LogCaptureFixture) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    fits = {**ERROR, "stack": ""}
    fits["stack"] = "x" * (4096 - len(json.dumps(fits)))
    for body, status in ((fits, 204), ({**fits, "stack": fits["stack"] + "x"}, 413)):
        response = await api.post("/api/client-errors", content=json.dumps(body))
        assert response.status_code == status
    assert len(_lines(caplog)) == 1


@pytest.mark.parametrize(
    "change", [{"route": "/invitation/abc"}, {"route": "a\nb"}, {"message": ""}, {"field": "x"}]
)
async def test_corps_mal_forme_422(
    api: AsyncClient, caplog: pytest.LogCaptureFixture, change: dict[str, str]
) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    response = await api.post("/api/client-errors", json={**ERROR, **change})
    assert response.status_code == 422
    assert _lines(caplog) == []


async def test_rythme_limite_429(api: AsyncClient, caplog: pytest.LogCaptureFixture) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    limit = get_settings().client_errors_per_minute
    codes = [
        (await api.post("/api/client-errors", json=ERROR)).status_code for _ in range(limit + 1)
    ]
    assert codes == [204] * limit + [429]
    assert len(_lines(caplog)) == limit
