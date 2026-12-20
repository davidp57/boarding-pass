"""Journal d'événements : envoi idempotent, curseur, isolation entre comptes."""

from typing import Any
from uuid import uuid4

from httpx import AsyncClient

from backend.schemas.events import MAX_BATCH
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
