"""Jugement d'un mot isolé : le classement contre les voisins, et la route avec `?word=`."""

import importlib.util
import json
import re
import sys
from collections.abc import Generator, Sequence
from pathlib import Path
from types import ModuleType
from typing import Any

import numpy as np
import pytest
from httpx import AsyncClient

from backend.services.asr import SAMPLE_RATE, Audio, WhisperTranscriber, asr_service
from backend.services.word_asr import (
    MAX_MARGIN,
    Neighbors,
    WordScores,
    WordVerdict,
    judge_word,
    neighbors_of,
    plain,
)
from tests.conftest import ROOT, add_user, login

WEBM = (ROOT / "tests/fixtures/asr/phrase.webm").read_bytes()
SHEEP = Neighbors(same=(), others=("ship", "shape"))


def scores(heard: Sequence[str], **values: float) -> WordScores:
    return WordScores(tuple(heard), {k.replace("_", " "): v for k, v in values.items()})


def test_word_ahead_of_its_neighbors() -> None:
    result = scores(["Sheep."], sheep=-1.0, ship=-6.0, shape=-4.0)
    assert judge_word("sheep", SHEEP, result) == WordVerdict(3.0, "sheep")


def test_neighbor_ahead_is_named_with_a_negative_margin() -> None:
    result = scores(["Ship."], sheep=-6.0, ship=-1.0, shape=-9.0)
    assert judge_word("sheep", SHEEP, result) == WordVerdict(-5.0, "ship")


def test_invented_sentence_does_not_beat_the_word() -> None:
    """« Touch it. » : ce que Whisper invente sur un mot seul ne le fait pas refuser."""
    result = scores(["Sheep it."], sheep=-7.0, ship=-10.0, sheep_it=-0.5)
    assert judge_word("sheep", SHEEP, result) == WordVerdict(3.0, "sheep")


def test_word_heard_freely_is_one_more_rival_with_a_handicap() -> None:
    """« pick » mal capté, entendu « puck » : « pig » ne passe pas de justesse."""
    result = scores(["Cheap."], sheep=-4.5, ship=-9.0, cheap=-1.5)
    assert judge_word("sheep", SHEEP, result) == WordVerdict(-1.0, "cheap")
    result = scores(["Cheap."], sheep=-2.5, ship=-9.0, cheap=-1.5)
    assert judge_word("sheep", SHEEP, result) == WordVerdict(1.0, "sheep")


@pytest.mark.parametrize(
    ("heard", "values"),
    [
        ("Window.", {"sheep": -12.0, "ship": -15.0, "window": -1.0}),
        ("How are you?", {"sheep": -12.0, "ship": -15.0, "how are you": -1.0}),
    ],
    ids=["autre-mot", "phrase"],
)
def test_something_else_is_not_forced_into_the_list(heard: str, values: dict[str, float]) -> None:
    # Le mot attendu bat tous ses voisins, et pourtant ce n'est pas lui
    result = WordScores((heard,), values)
    assert judge_word("sheep", SHEEP, result) == WordVerdict(None, heard)


def test_homophones_count_for_the_word() -> None:
    result = scores(["See."], sea=-9.0, see=-1.0, she=-4.0)
    assert judge_word("sea", Neighbors(("see",), ("she",)), result) == WordVerdict(3.0, "sea")


def test_margin_is_finite_without_any_neighbor() -> None:
    result = scores(["Accident."], accident=-1.0)
    verdict = judge_word("accident", Neighbors(), result)
    assert verdict == WordVerdict(MAX_MARGIN, "accident")


def test_plain_drops_case_and_punctuation() -> None:
    assert plain(" That\u2019s it! ") == "that's it"


# ── Fichier des voisins ──────────────────────────────────────────────────────


def _load(name: str) -> ModuleType:
    folder = str(ROOT / "scripts")
    sys.path.insert(0, folder)
    try:
        spec = importlib.util.spec_from_file_location(name, Path(folder) / f"{name}.py")
        assert spec is not None and spec.loader is not None
        module = importlib.util.module_from_spec(spec)
        sys.modules[name] = module
        spec.loader.exec_module(module)
        return module
    finally:
        sys.path.remove(folder)


def test_every_single_word_of_the_dictionary_has_its_neighbors() -> None:
    words = json.loads((ROOT / "content/vocabulary.json").read_text(encoding="utf-8"))["words"]
    single = [w["en"] for w in words if re.fullmatch(r"[A-Za-z]+", w["en"])]
    unknown = [w for w in single if neighbors_of(w) is None]
    assert unknown == [], "relancer scripts/word_neighbors.py"
    death = neighbors_of("death")
    assert death is not None and {"debt", "deaf"} <= set(death.others)


def test_traps_change_one_sound() -> None:
    module = _load("word_neighbors")
    text = "sheep SH IY1 P\nship SH IH1 P\nshop SH AA1 P\nhair HH EH1 R\nair EH1 R\nheir EH1 R\n"
    lexicon = module.Lexicon(module.read_pronunciations(text, lambda _word: True))
    assert lexicon.traps("sheep") == ["ship"]
    assert lexicon.near("sheep") == ["shop"]
    assert lexicon.traps("air") == ["hair"]
    assert lexicon.homophones("air") == ["heir"]


# ── Route ────────────────────────────────────────────────────────────────────


class FakeTranscriber:
    def __init__(self) -> None:
        self.words: list[Sequence[str]] = []
        self.result: WordScores | None = scores(["Debt."], death=-6.0, debt=-1.0)

    def transcribe(self, audio: Audio) -> list[str]:
        return ["Thank you."]

    def score_word(self, audio: Audio, words: Sequence[str]) -> WordScores | None:
        self.words.append(words)
        return self.result


@pytest.fixture
def fake() -> Generator[FakeTranscriber]:
    transcriber = FakeTranscriber()
    asr_service.set_transcriber(transcriber)
    asr_service.limiter.reset()
    yield transcriber
    asr_service.set_transcriber(None)
    asr_service.limiter.reset()


async def post(api: AsyncClient, word: str | None) -> Any:
    return await api.post(
        "/api/asr",
        params={} if word is None else {"word": word},
        content=WEBM,
        headers={"Content-Type": "audio/webm"},
    )


async def test_route_judges_a_dictionary_word(api: AsyncClient, fake: FakeTranscriber) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")

    response = await post(api, "Death")
    assert response.status_code == 200, response.text
    assert response.json() == {
        "alternatives": ["debt"],
        "word": {"margin": -5.0, "heard": "debt"},
    }
    assert fake.words[0][0] == "Death"
    assert "debt" in fake.words[0]

    # Sans parole : rien d'entendu, et pas de jugement
    fake.result = None
    assert (await post(api, "death")).json() == {"alternatives": [], "word": None}

    # Une phrase, ou un mot hors dictionnaire : la transcription ordinaire
    for word in (None, "xyzzy"):
        assert (await post(api, word)).json() == {"alternatives": ["Thank you."], "word": None}
    assert len(fake.words) == 2


@pytest.mark.parametrize("word", ["", "a" * 41, "thank you", "<b>", "thank\n", "été", "12"])
async def test_route_refuses_what_is_not_a_word(
    api: AsyncClient, fake: FakeTranscriber, word: str
) -> None:
    await add_user("apprenant")
    await login(api, "apprenant")
    assert (await post(api, word)).status_code == 422
    assert fake.words == []


@pytest.mark.slow
def test_real_model_tells_a_word_from_its_neighbor_and_from_silence() -> None:
    """Vrai modèle : `pytest -m slow`. « death » et « debt », dits par une voix Kokoro."""
    from backend.config import get_settings
    from backend.services.asr import decode_audio

    settings = get_settings()
    transcriber = WhisperTranscriber(settings.asr_model, settings.asr_threads)
    neighbors = neighbors_of("death")
    assert neighbors is not None
    words = ["death", *neighbors.same, *neighbors.others]

    def judge(audio: Audio) -> WordVerdict | None:
        result = transcriber.score_word(audio, words)
        return judge_word("death", neighbors, result) if result else None

    def take(word: str) -> Audio:
        data = (ROOT / f"tests/fixtures/asr/word-{word}.webm").read_bytes()
        return decode_audio(data, max_seconds=15, container_format="matroska")

    right, wrong = judge(take("death")), judge(take("debt"))
    assert right is not None and right.margin is not None and right.margin > 2
    assert wrong is not None and wrong.heard.lower().startswith("debt")
    assert wrong.margin is None or wrong.margin < -2
    assert judge(np.zeros(SAMPLE_RATE, np.float32)) is None
