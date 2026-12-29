"""Journal d'événements : envoi idempotent, curseur, isolation entre comptes."""

from typing import Any
from uuid import uuid4

import pytest
from httpx import AsyncClient

from backend.config import get_settings
from backend.schemas.events import MAX_BATCH, MAX_PAYLOAD_BYTES, PAYLOADS
from tests.conftest import MakeClient, add_user, login


def _event(type_: str = "word_said", **payload: Any) -> dict[str, Any]:
    return {
        "id": str(uuid4()),
        "ts": "2026-12-20T18:04:11+01:00",
        "type": type_,
        "payload": payload
        or {"themeId": "travel-airport-hotel", "wordId": "breakfast", "ok": True},
    }


async def _all(client: AsyncClient, after: int = 0) -> list[dict[str, Any]]:
    response = await client.get("/api/events", params={"after": after})
    assert response.status_code == 200
    return list(response.json()["events"])


async def test_meme_lot_envoye_deux_fois_sans_doublon(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    batch = {"events": [_event(), _event("quiz_answered", ok=False)]}
    first = await api.post("/api/events", json=batch)
    second = await api.post("/api/events", json=batch)
    ids = [e["id"] for e in batch["events"]]
    assert first.json() == {"accepted": ids, "rejected": []}
    assert second.json() == {"accepted": ids, "rejected": []}
    events = await _all(api)
    assert [e["id"] for e in events] == ids
    assert events[0]["ts"] == "2026-12-20T18:04:11+01:00"
    assert events[0]["payload"] == batch["events"][0]["payload"]


async def test_id_double_dans_un_meme_lot(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    event = _event()
    response = await api.post("/api/events", json={"events": [event, event]})
    assert response.json()["accepted"] == [event["id"]]
    assert len(await _all(api)) == 1


async def test_deux_appareils_se_retrouvent_par_le_curseur(
    api: AsyncClient, make_client: MakeClient
) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    async with await make_client() as tablet:
        await login(tablet, "apprenant")
        phone_event, tablet_event = _event(), _event("scene_played", sceneId="seoul")
        await api.post("/api/events", json={"events": [phone_event]})
        phone_cursor = (await api.get("/api/events")).json()["nextAfter"]
        await tablet.post("/api/events", json={"events": [tablet_event]})

        from_tablet = await _all(api, after=phone_cursor)
        assert [e["id"] for e in from_tablet] == [tablet_event["id"]]
        from_phone = await _all(tablet)
        assert {e["id"] for e in from_phone} == {phone_event["id"], tablet_event["id"]}


async def test_pagination(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    sent = [_event() for _ in range(5)]
    await api.post("/api/events", json={"events": sent})
    seen: list[str] = []
    after = 0
    while True:
        page = (await api.get("/api/events", params={"after": after, "limit": 2})).json()
        seen += [e["id"] for e in page["events"]]
        after = page["nextAfter"]
        if not page["hasMore"]:
            break
    assert seen == [e["id"] for e in sent]
    empty = (await api.get("/api/events", params={"after": after})).json()
    assert empty == {"events": [], "nextAfter": after, "hasMore": False}


async def test_seq_strictement_croissant(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    for _ in range(3):
        await api.post("/api/events", json={"events": [_event(), _event()]})
    seqs = [e["seq"] for e in await _all(api)]
    assert seqs == sorted(seqs)
    assert len(set(seqs)) == len(seqs)


async def test_type_inconnu_et_payload_trop_gros_rejetes_sans_bloquer_le_lot(
    api: AsyncClient,
) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    good, unknown, big = _event(), _event("xp_granted"), _event(blob="x" * 5000)
    response = await api.post("/api/events", json={"events": [good, unknown, big]})
    assert response.status_code == 200
    assert response.json()["accepted"] == [good["id"]]
    assert {r["id"]: r["reason"] for r in response.json()["rejected"]} == {
        unknown["id"]: "type inconnu",
        big["id"]: "payload trop gros",
    }
    assert [e["id"] for e in await _all(api)] == [good["id"]]


async def test_evenement_mal_forme_422(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    for change in (
        {"id": "pas-un-uuid"},
        {"ts": "2026-12-20T18:04:11"},
        {"ts": "hier"},
        {"payload": [1, 2]},
    ):
        response = await api.post("/api/events", json={"events": [{**_event(), **change}]})
        assert response.status_code == 422, change


async def test_lot_trop_gros_422(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    response = await api.post("/api/events", json={"events": [_event()] * (MAX_BATCH + 1)})
    assert response.status_code == 422


async def test_un_compte_ne_lit_jamais_les_evenements_d_un_autre(
    api: AsyncClient, make_client: MakeClient
) -> None:
    await add_user("apprenant")
    await add_user("nouveau")
    await login(api, "apprenant")
    alice_event = _event()
    await api.post("/api/events", json={"events": [alice_event]})
    async with await make_client() as other:
        await login(other, "nouveau")
        assert await _all(other) == []
        # Le même id envoyé par un autre compte est stocké pour lui, sans toucher au premier
        response = await other.post("/api/events", json={"events": [alice_event]})
        assert response.json()["accepted"] == [alice_event["id"]]
        assert len(await _all(other)) == 1
    assert len(await _all(api)) == 1


async def test_journal_sans_session_401(api: AsyncClient) -> None:
    assert (await api.get("/api/events")).status_code == 401
    assert (await api.post("/api/events", json={"events": []})).status_code == 401


async def test_id_en_majuscules_renvoye_tel_quel(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    event = {**_event(), "id": str(uuid4()).upper()}
    response = await api.post("/api/events", json={"events": [event]})
    assert response.json()["accepted"] == [event["id"]]
    assert (await _all(api))[0]["id"] == event["id"]


_THEME = {"themeId": "travel-airport-hotel"}
_WORD = {**_THEME, "wordId": "breakfast", "ok": True}
VALID_PAYLOADS: dict[str, dict[str, Any]] = {
    "word_said": {**_WORD, "selfAssessed": True},
    "word_reviewed": _WORD,
    "quiz_answered": {**_THEME, "quizId": "q", "questionId": "q1", "ok": False, "givenUp": True},
    "quiz_completed": {**_THEME, "quizId": "q", "correct": 3, "total": 4},
    "dialogue_completed": {**_THEME, "dialogueId": "d"},
    "scene_played": {**_THEME, "dialogueId": "d"},
    "challenge_completed": _THEME,
    "session_completed": {},
    "reward_claimed": {"rewardId": "resto"},
    "sprint_said": {**_THEME, "wordId": "breakfast", "ms": 1234, "sentence": True},
    "sprint_completed": _THEME,
    "shadowing_completed": _WORD,
    "couch_completed": {**_THEME, "heard": ["breakfast", "room"]},
    "chain_completed": {**_THEME, "chainId": "c"},
    "chat_completed": {**_THEME, "chatId": "c", "selfAssessed": False},
    "quest_completed": {**_THEME, "dialogueId": "d", "endingId": "e"},
    "notebook_added": {"themeId": "dictionary", "wordId": "dico-house"},
    "notebook_removed": {"themeId": "dictionary", "wordId": "dico-house"},
}


def test_chaque_type_a_son_exemple() -> None:
    assert set(VALID_PAYLOADS) == set(PAYLOADS)


@pytest.mark.parametrize("type_", sorted(VALID_PAYLOADS))
async def test_contenu_controle_par_type(api: AsyncClient, type_: str) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    valid = VALID_PAYLOADS[type_]
    # Un champ inconnu ou absent vient d'une autre version de l'app : l'action est gardée
    kept = [valid, {**valid, "nouveau": {"x": [1]}}, {}]
    # Aucun champ n'accepte un objet, ni un nul
    wrong = [{**valid, field: bad} for field in valid for bad in ({"x": 1}, None)]
    events = [{**_event(type_), "payload": p} for p in [*kept, *wrong]]
    response = await api.post("/api/events", json={"events": events})
    assert response.status_code == 200
    ids = [e["id"] for e in events]
    assert response.json()["accepted"] == ids[: len(kept)]
    assert [r["id"] for r in response.json()["rejected"]] == ids[len(kept) :]
    assert [e["payload"] for e in await _all(api)] == kept


async def test_types_proches_refuses(api: AsyncClient) -> None:
    """Un texte n'est pas un booléen, un booléen n'est pas un nombre : rien n'est converti."""
    await add_user("apprenant")
    await login(api, "apprenant")
    events = [
        _event("word_said", **{**_WORD, "ok": "true"}),
        _event("word_said", **{**_WORD, "ok": 1}),
        _event("quiz_completed", **{**_THEME, "quizId": "q", "correct": True, "total": 4}),
        _event("sprint_said", **{**_THEME, "wordId": "w", "ms": "12"}),
        _event("couch_completed", **{**_THEME, "heard": [1]}),
    ]
    response = await api.post("/api/events", json={"events": events})
    assert [r["reason"] for r in response.json()["rejected"]] == [
        "payload invalide : ok",
        "payload invalide : ok",
        "payload invalide : correct",
        "payload invalide : ms",
        "payload invalide : heard",
    ]


async def test_taille_du_contenu_a_la_limite(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    # {"blob":"…"} : 11 octets autour du texte
    fits = _event(blob="x" * (MAX_PAYLOAD_BYTES - 11))
    over = _event(blob="x" * (MAX_PAYLOAD_BYTES - 10))
    response = await api.post("/api/events", json={"events": [fits, over]})
    assert response.json()["accepted"] == [fits["id"]]
    assert response.json()["rejected"] == [{"id": over["id"], "reason": "payload trop gros"}]


async def test_aucun_evenement_refuse_pour_sa_date(api: AsyncClient) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    dates = ["1970-01-01T00:00:00.000+01:00", "2001-02-03T04:05:06Z", "2099-12-31T23:59:59-11:00"]
    events = [{**_event(), "ts": ts} for ts in dates]
    response = await api.post("/api/events", json={"events": events})
    assert response.json() == {"accepted": [e["id"] for e in events], "rejected": []}


async def test_rythme_limite_par_compte(
    api: AsyncClient, make_client: MakeClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "events_per_minute", 3)
    await add_user("apprenant")
    await add_user("nouveau")
    await login(api, "apprenant")
    sent = [_event(), _event()]
    for event in sent:
        assert (await api.post("/api/events", json={"events": [event]})).status_code == 200
    # Un envoi mal formé compte aussi
    assert (await api.post("/api/events", json={"events": [{}]})).status_code == 422
    refused = await api.post("/api/events", json={"events": [_event()]})
    assert refused.status_code == 429
    assert 1 <= int(refused.headers["Retry-After"]) <= 61
    # La lecture passe toujours, et un autre compte n'est pas freiné
    assert [e["id"] for e in await _all(api)] == [e["id"] for e in sent]
    async with await make_client() as other:
        await login(other, "nouveau")
        assert (await other.post("/api/events", json={"events": [_event()]})).status_code == 200


async def test_journal_plein_507(
    api: AsyncClient, make_client: MakeClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "events_max_per_user", 3)
    await add_user("apprenant")
    await add_user("nouveau")
    await login(api, "apprenant")
    stored = [_event(), _event()]
    await api.post("/api/events", json={"events": stored})

    # Le lot dépasse le total : rien n'est stocké, et rien n'est annoncé refusé
    full = await api.post("/api/events", json={"events": [_event(), _event(), _event("inconnu")]})
    assert full.status_code == 507
    assert full.json() == {"detail": "journal plein"}
    assert [e["id"] for e in await _all(api)] == [e["id"] for e in stored]

    # Le total lui-même est permis ; au-delà, un renvoi de ce qui est déjà stocké reste accepté
    last = _event()
    assert (await api.post("/api/events", json={"events": [last]})).status_code == 200
    assert (await api.post("/api/events", json={"events": [_event()]})).status_code == 507
    again = await api.post("/api/events", json={"events": [*stored, last]})
    assert again.json()["accepted"] == [e["id"] for e in [*stored, last]]

    # Le total est par compte
    async with await make_client() as other:
        await login(other, "nouveau")
        assert (await other.post("/api/events", json={"events": [_event()]})).status_code == 200


async def test_des_jours_hors_ligne_passent_sous_la_limite(api: AsyncClient) -> None:
    """10 000 actions en attente (des mois d'usage) : 20 envois, bien moins que 60."""
    await add_user("apprenant")
    await login(api, "apprenant")
    for _ in range(20):
        batch = {"events": [_event() for _ in range(MAX_BATCH)]}
        assert (await api.post("/api/events", json=batch)).status_code == 200
