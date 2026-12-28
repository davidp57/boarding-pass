"""Profil : un par compte, en dernier qui écrit gagne."""

from datetime import timedelta
from typing import Any

from httpx import AsyncClient

from backend.database import utcnow
from backend.models.user import UserRole
from tests.conftest import PASSWORD, MakeClient, add_user, login


def _profile(**changes: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "displayName": "Pilote",
        "timezone": "Asia/Seoul",
        "level": "beginner",
        "activeThemes": ["travel-airport-hotel", "kdramas"],
        "voice": "en-GB",
        "slowSpeech": True,
        "genre": "f",
        "soundsEnabled": False,
        "pronunciation": "strict",
        "rewards": [{"id": "resto", "label": "Soirée resto", "xp": 1000}],
        "updatedAt": utcnow().isoformat(),
    }
    body.update(changes)
    return body


async def test_profil_par_defaut(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    response = await api.get("/api/profile")
    assert response.status_code == 200
    data = response.json()
    assert data["voice"] == "en-US"
    assert data["genre"] == "neutre"
    assert data["pronunciation"] == "auto"
    assert data["activeThemes"] == []
    assert data["rewards"] == []
    assert data["themeLevels"] == {}
    assert data["dismissedLevelUps"] == []
    assert data["callsign"] is None
    assert "updatedAt" in data


async def test_profil_cree_a_l_inscription(api: AsyncClient) -> None:
    await add_user("admin", UserRole.ADMIN)
    await login(api, "admin")
    token = (await api.post("/api/admin/invitations")).json()["token"]
    api.cookies.clear()
    await api.post(
        "/api/auth/register", json={"token": token, "username": "nouveau", "password": PASSWORD}
    )
    assert (await api.get("/api/profile")).json()["level"] == "beginner"


async def test_put_puis_get(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    body = _profile()
    response = await api.put("/api/profile", json=body)
    assert response.status_code == 200
    data = (await api.get("/api/profile")).json()
    for key in (
        "displayName",
        "timezone",
        "activeThemes",
        "voice",
        "slowSpeech",
        "genre",
        "pronunciation",
    ):
        assert data[key] == body[key]
    assert data["rewards"] == [{"id": "resto", "label": "Soirée resto", "xp": 1000}]


async def test_ecriture_plus_ancienne_ignoree(api: AsyncClient, make_client: MakeClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    async with await make_client() as tablet:
        await login(tablet, "apprenant")
        before = utcnow() - timedelta(minutes=5)
        await api.put("/api/profile", json=_profile(displayName="Récent"))
        # La tablette, restée hors ligne, envoie une modification faite avant
        response = await tablet.put(
            "/api/profile", json=_profile(displayName="Ancien", updatedAt=before.isoformat())
        )
    assert response.status_code == 200
    assert response.json()["displayName"] == "Récent"


async def test_horloge_en_avance_ramenee_a_l_heure_du_serveur(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    future = utcnow() + timedelta(days=365)
    await api.put("/api/profile", json=_profile(displayName="Futur", updatedAt=future.isoformat()))
    # Une écriture faite après, à l'heure juste, gagne quand même
    response = await api.put("/api/profile", json=_profile(displayName="Maintenant"))
    assert response.json()["displayName"] == "Maintenant"


async def test_valeurs_invalides_422(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    invalid: list[dict[str, Any]] = [
        {"voice": "fr-FR"},
        {"genre": "x"},
        {"timezone": "Mars/Olympus"},
        {"level": "expert"},
        {"pronunciation": "parfaite"},
        {"activeThemes": ["Travel Hotel"]},
        {"activeThemes": ["kdramas", "kdramas"]},
        {"themeLevels": {"kdramas": "expert"}},
        {"themeLevels": {"Kdramas": "advanced"}},
        {"callsign": "Archer One"},
        {"dismissedLevelUps": ["kdramas"]},
        {"dismissedLevelUps": ["kdramas:beginner", "kdramas:beginner"]},
        {"rewards": [{"id": "r1", "label": "", "xp": 10}]},
        {"rewards": [{"id": "r1", "label": "Resto", "xp": 0}]},
        {"rewards": [{"label": "Resto", "xp": 10}]},
        {"rewards": [{"id": "r1", "label": "A", "xp": 10}, {"id": "r1", "label": "B", "xp": 20}]},
        {"updatedAt": "2026-12-20T18:00:00"},
        {"inconnu": True},
    ]
    for change in invalid:
        response = await api.put("/api/profile", json=_profile(**change))
        assert response.status_code == 422, change


async def test_profil_d_un_autre_jamais_visible(api: AsyncClient, make_client: MakeClient) -> None:
    await add_user("apprenant")
    await add_user("nouveau")
    await login(api, "apprenant")
    await api.put("/api/profile", json=_profile(displayName="Apprenant A"))
    async with await make_client() as other:
        await login(other, "nouveau")
        assert (await other.get("/api/profile")).json()["displayName"] == ""
        await other.put("/api/profile", json=_profile(displayName="Apprenant B"))
    assert (await api.get("/api/profile")).json()["displayName"] == "Apprenant A"


async def test_profil_sans_session_401(api: AsyncClient) -> None:
    assert (await api.get("/api/profile")).status_code == 401
    assert (await api.put("/api/profile", json=_profile())).status_code == 401


async def test_premier_put_gagne_meme_avec_une_horloge_en_retard(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    await api.get("/api/profile")
    late = utcnow() - timedelta(minutes=2)
    response = await api.put(
        "/api/profile", json=_profile(displayName="Onboarding", updatedAt=late.isoformat())
    )
    assert response.json()["displayName"] == "Onboarding"


async def test_niveaux_par_theme_et_refus(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    body = _profile(
        themeLevels={"kdramas": "intermediate"},
        dismissedLevelUps=["sport-solo:beginner", "kdramas:intermediate"],
    )
    await api.put("/api/profile", json=body)
    data = (await api.get("/api/profile")).json()
    assert data["themeLevels"] == {"kdramas": "intermediate"}
    assert data["dismissedLevelUps"] == ["sport-solo:beginner", "kdramas:intermediate"]


async def test_ancienne_app_ne_vide_pas_les_niveaux_par_theme(api: AsyncClient) -> None:
    """Une app d'avant le lot NIVEAUX n'envoie pas ces champs : ils restent tels quels."""
    await add_user("apprenant")
    await login(api, "apprenant")
    await api.put(
        "/api/profile",
        json=_profile(themeLevels={"kdramas": "advanced"}, dismissedLevelUps=["kdramas:beginner"]),
    )
    old = _profile(displayName="Ancienne app")
    response = await api.put("/api/profile", json=old)
    assert response.json()["displayName"] == "Ancienne app"
    assert response.json()["themeLevels"] == {"kdramas": "advanced"}
    assert response.json()["dismissedLevelUps"] == ["kdramas:beginner"]


async def test_indicatif_garde_et_inconnu_accepte(api: AsyncClient) -> None:
    """Une patrouille retirée de la liste ne fait pas refuser le profil : l'app s'en arrange."""
    await add_user("apprenant")
    await login(api, "apprenant")
    for callsign in ("archer", "patrouille-dissoute"):
        response = await api.put("/api/profile", json=_profile(callsign=callsign))
        assert response.status_code == 200
        assert (await api.get("/api/profile")).json()["callsign"] == callsign


async def test_ancienne_app_n_efface_pas_l_indicatif(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    await api.put("/api/profile", json=_profile(callsign="archer"))
    response = await api.put("/api/profile", json=_profile(displayName="Ancienne app"))
    assert response.json()["displayName"] == "Ancienne app"
    assert response.json()["callsign"] == "archer"
