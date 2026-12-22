"""Reconnaissance vocale sur le serveur (`POST /api/asr`), avec un modèle simulé.

Les enregistrements de `tests/fixtures/asr/` sont une phrase Kokoro (« Excuse me, is this seat
free? »), avec 0,3 s de silence avant et 1 s après, encodée comme Chrome (WebM/Opus) et Safari
(MP4/AAC).
"""

import builtins
import logging
import tempfile
from collections.abc import Generator, Sequence
from pathlib import Path
from typing import Any

import numpy as np
import pytest
from httpx import AsyncClient

from backend.config import get_settings
from backend.services.asr import SAMPLE_RATE, Audio, WhisperTranscriber, asr_service
from backend.services.word_asr import WordScores
from tests.conftest import ROOT, MakeClient, add_user, login

FIXTURES = Path(__file__).parent / "fixtures" / "asr"
WEBM = (FIXTURES / "phrase.webm").read_bytes()
MP4 = (FIXTURES / "phrase.mp4").read_bytes()
SAID = "Excuse me, is this seat free?"


class FakeTranscriber:
    def __init__(self, answer: list[str] | None = None) -> None:
        self.answer = [SAID] if answer is None else answer
        self.calls: list[Audio] = []

    def transcribe(self, audio: Audio) -> list[str]:
        self.calls.append(audio)
        return self.answer

    def score_word(self, audio: Audio, words: Sequence[str]) -> WordScores | None:
        raise AssertionError("aucun mot annoncé")


@pytest.fixture
def fake() -> Generator[FakeTranscriber]:
    transcriber = FakeTranscriber()
    asr_service.set_transcriber(transcriber)
    asr_service.limiter.reset()
    yield transcriber
    asr_service.set_transcriber(None)
    asr_service.limiter.reset()


@pytest.fixture
async def learner(api: AsyncClient) -> AsyncClient:
    await add_user("apprenant")
    await login(api, "apprenant")
    return api


async def post_audio(client: AsyncClient, data: bytes, content_type: str = "audio/webm") -> Any:
    return await client.post("/api/asr", content=data, headers={"Content-Type": content_type})


async def test_requires_a_session(api: AsyncClient, fake: FakeTranscriber) -> None:
    response = await post_audio(api, WEBM)
    assert response.status_code == 401
    assert fake.calls == []


@pytest.mark.parametrize(
    ("data", "content_type"),
    [(WEBM, "audio/webm;codecs=opus"), (MP4, "audio/mp4")],
    ids=["chrome-webm", "safari-mp4"],
)
async def test_transcribes_browser_recordings(
    learner: AsyncClient, fake: FakeTranscriber, data: bytes, content_type: str
) -> None:
    response = await post_audio(learner, data, content_type)
    assert response.status_code == 200, response.text
    assert response.json() == {"alternatives": [SAID], "word": None}
    # Le modèle reçoit du mono 16 kHz : 3,3 s d'enregistrement
    [audio] = fake.calls
    assert audio.dtype == np.float32
    assert audio.ndim == 1
    assert audio.size / SAMPLE_RATE == pytest.approx(3.29, abs=0.1)


async def test_no_speech_gives_no_alternative(learner: AsyncClient, fake: FakeTranscriber) -> None:
    fake.answer = []
    response = await post_audio(learner, WEBM)
    assert response.status_code == 200
    assert response.json() == {"alternatives": [], "word": None}


async def test_refuses_unknown_type(learner: AsyncClient, fake: FakeTranscriber) -> None:
    response = await post_audio(learner, WEBM, "text/plain")
    assert response.status_code == 415
    assert fake.calls == []


async def test_refuses_unreadable_audio(learner: AsyncClient, fake: FakeTranscriber) -> None:
    response = await post_audio(learner, b"pas de l'audio du tout" * 50)
    assert response.status_code == 422
    assert fake.calls == []


async def test_refuses_empty_body(learner: AsyncClient, fake: FakeTranscriber) -> None:
    response = await post_audio(learner, b"")
    assert response.status_code == 422


async def test_refuses_too_big(
    learner: AsyncClient, fake: FakeTranscriber, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "asr_max_bytes", len(WEBM) - 1)
    response = await post_audio(learner, WEBM)
    assert response.status_code == 413
    assert fake.calls == []


async def test_refuses_too_long(
    learner: AsyncClient, fake: FakeTranscriber, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "asr_max_seconds", 2.0)
    response = await post_audio(learner, WEBM)
    assert response.status_code == 413
    assert response.json()["detail"] == "enregistrement trop long"
    assert fake.calls == []


async def test_rate_limit_per_account(
    learner: AsyncClient,
    make_client: MakeClient,
    fake: FakeTranscriber,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(get_settings(), "asr_per_minute", 2)
    for _ in range(2):
        assert (await post_audio(learner, WEBM)).status_code == 200
    refused = await post_audio(learner, WEBM)
    assert refused.status_code == 429
    assert 1 <= int(refused.headers["Retry-After"]) <= 61
    assert len(fake.calls) == 2
    # Un autre compte a son propre compteur
    await add_user("voisin")
    async with await make_client() as other:
        await login(other, "voisin")
        assert (await post_audio(other, WEBM)).status_code == 200


async def test_busy_server_answers_503(
    learner: AsyncClient, fake: FakeTranscriber, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "asr_max_queue", 0)
    response = await post_audio(learner, WEBM)
    assert response.status_code == 503
    assert response.headers["Retry-After"] == "2"


async def test_disabled(
    learner: AsyncClient, fake: FakeTranscriber, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(get_settings(), "asr_enabled", False)
    assert (await post_audio(learner, WEBM)).status_code == 503


async def test_nothing_written_nor_logged(
    learner: AsyncClient,
    fake: FakeTranscriber,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
) -> None:
    writes: list[str] = []
    real_open = builtins.open

    def spy_open(file: Any, mode: str = "r", *args: Any, **kwargs: Any) -> Any:
        if any(flag in mode for flag in "wax+"):
            writes.append(str(file))
        return real_open(file, mode, *args, **kwargs)

    def no_temp(*_args: Any, **_kwargs: Any) -> Any:
        raise AssertionError("fichier temporaire créé")

    monkeypatch.setattr(builtins, "open", spy_open)
    for name in ("TemporaryFile", "NamedTemporaryFile", "SpooledTemporaryFile", "mkstemp"):
        monkeypatch.setattr(tempfile, name, no_temp)
    caplog.set_level(logging.DEBUG)

    response = await post_audio(learner, WEBM)

    assert response.status_code == 200
    assert writes == []
    assert SAID not in caplog.text
    assert "seat" not in caplog.text


class FakeSegment:
    def __init__(self, text: str) -> None:
        self.text = text


class FakeModel:
    def __init__(self) -> None:
        self.kwargs: dict[str, Any] = {}

    def transcribe(self, audio: Audio, **kwargs: Any) -> tuple[Any, None]:
        self.kwargs = kwargs
        return iter([FakeSegment(" Excuse me,"), FakeSegment(" is this seat free? ")]), None


def test_whisper_hears_without_being_told_the_sentence() -> None:
    transcriber = WhisperTranscriber("base.en", threads=1)
    model = FakeModel()
    transcriber._model = model
    assert transcriber.transcribe(np.zeros(SAMPLE_RATE, np.float32)) == [SAID]
    assert model.kwargs["language"] == "en"
    # La phrase attendue n'est jamais soufflée au modèle
    assert "initial_prompt" not in model.kwargs
    assert "hotwords" not in model.kwargs
    assert "prefix" not in model.kwargs


@pytest.mark.slow
def test_real_model_transcribes_a_kokoro_file() -> None:
    """Vrai modèle, sur un MP3 Kokoro gardé en fixture : `pytest -m slow`."""
    from backend.services.asr import decode_audio

    data = (ROOT / "tests/fixtures/asr/kokoro-map.mp3").read_bytes()
    audio = decode_audio(data, max_seconds=15)
    settings = get_settings()
    [text] = WhisperTranscriber(settings.asr_model, settings.asr_threads).transcribe(audio)
    assert "map of the city" in text.lower()


def _encode(container: str, codec: str, seconds: float, rate: int = 16_000) -> bytes:
    """Encode `seconds` de son en mémoire (pour les cas que les navigateurs n'envoient pas)."""
    import io

    import av

    buffer = io.BytesIO()
    with av.open(buffer, "w", format=container) as out:
        stream = out.add_stream(codec, rate=rate)
        assert isinstance(stream, av.AudioStream)
        samples = np.zeros((1, int(seconds * rate)), np.int16)
        frame = av.AudioFrame.from_ndarray(samples, format="s16", layout="mono")
        frame.sample_rate = rate
        for packet in stream.encode(frame):
            out.mux(packet)
        for packet in stream.encode(None):
            out.mux(packet)
    return buffer.getvalue()


async def test_container_is_imposed_by_the_declared_type(
    learner: AsyncClient, fake: FakeTranscriber
) -> None:
    # Un WebM annoncé comme MP4 n'est pas lu : FFmpeg ne devine pas le format
    response = await post_audio(learner, WEBM, "audio/mp4")
    assert response.status_code == 422
    assert fake.calls == []


def test_refuses_codecs_outside_the_list() -> None:
    from backend.services.asr import AudioFormatError, decode_audio

    with pytest.raises(AudioFormatError, match="mp2"):
        decode_audio(_encode("matroska", "mp2", 1.0), 15, "matroska")


def test_long_audio_stops_decoding_early() -> None:
    from backend.services.asr import AudioTooLongError, decode_audio

    wav = _encode("wav", "pcm_s16le", 20.0)
    assert decode_audio(wav, 25, "wav").size == 20 * SAMPLE_RATE
    with pytest.raises(AudioTooLongError):
        decode_audio(wav, 15, "wav")


async def test_queue_slot_kept_until_the_work_really_ends(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Une requête abandonnée (client parti) garde sa place tant que son travail tourne."""
    import asyncio
    import threading

    from backend.services.asr import AsrBusyError, AsrService, Recognition

    started, release = threading.Event(), threading.Event()

    class Slow:
        def transcribe(self, audio: Audio) -> list[str]:
            started.set()
            release.wait(5)
            return ["done"]

        def score_word(self, audio: Audio, words: Sequence[str]) -> WordScores | None:
            raise AssertionError("aucun mot annoncé")

    service = AsrService(Slow)
    monkeypatch.setattr(get_settings(), "asr_max_queue", 1)
    task = asyncio.create_task(service.recognize(WEBM, "matroska"))
    await asyncio.to_thread(started.wait, 5)
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    # Le travail tourne encore : la place n'est pas rendue
    with pytest.raises(AsrBusyError):
        await service.recognize(WEBM, "matroska")
    release.set()
    for _ in range(50):
        if service._queued == 0:
            break
        await asyncio.sleep(0.02)
    assert service._queued == 0
    assert await service.recognize(WEBM, "matroska") == Recognition(["done"])
