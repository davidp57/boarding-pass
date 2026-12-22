"""Reconnaissance vocale sur le serveur : faster-whisper, sur CPU, en anglais.

Voir docs/architecture.md, « Reconnaissance sur le serveur ».
L'audio reste en mémoire du début à la fin : il est décodé depuis un tampon, jamais écrit sur
disque, et ni lui ni le texte reconnu ne passent dans le journal.
Le modèle n'est chargé qu'au premier appel, une seule fois par processus ; les transcriptions
passent une à une, pour que la mémoire reste bornée quel que soit le nombre de requêtes.
"""

import asyncio
import io
import itertools
import threading
import time
from collections import deque
from collections.abc import Callable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from typing import Any, Protocol

import av
import numpy as np
import numpy.typing as npt
from av.audio.resampler import AudioResampler

from backend.config import get_settings
from backend.services.word_asr import (
    WordScores,
    WordVerdict,
    judge_word,
    neighbors_of,
    plain,
)

# Whisper travaille sur du mono à 16 kHz, en flottants
SAMPLE_RATE = 16_000

# Silence ajouté avant et après un mot isolé : collé au bord, il se transcrit moins bien
WORD_PADDING_SECONDS = 0.5
# Transcriptions libres comparées au mot attendu
WORD_HYPOTHESES = 5
# Mots notés à la fois
WORD_BATCH = 4

Audio = npt.NDArray[np.float32]


class AudioFormatError(Exception):
    """Le fichier n'est pas un audio lisible."""


class AudioTooLongError(Exception):
    """L'audio dépasse la durée maximale."""


class AsrBusyError(Exception):
    """Trop de requêtes attendent déjà leur tour."""


class Transcriber(Protocol):
    def transcribe(self, audio: Audio) -> list[str]:
        """Renvoie les alternatives reconnues, la plus probable d'abord ; vide sans parole."""
        ...

    def score_word(self, audio: Audio, words: Sequence[str]) -> WordScores | None:
        """Transcription libre d'un mot isolé, et vraisemblance de `words` ; None sans parole."""
        ...


@dataclass(frozen=True)
class Recognition:
    # Alternatives reconnues, la plus probable d'abord ; vide sans parole
    alternatives: list[str]
    # Jugement du mot attendu, si un mot du dictionnaire était annoncé et que quelqu'un a parlé
    word: WordVerdict | None = None


# Type MIME reçu -> démultiplexeur FFmpeg imposé : FFmpeg ne devine jamais le format lui-même.
# Chrome enregistre en WebM/Opus, Firefox en Ogg/Opus, Safari en MP4/AAC ; MP3 et WAV servent
# aux essais.
CONTAINERS = {
    "audio/webm": "matroska",
    "audio/ogg": "ogg",
    "audio/mp4": "mp4",
    "audio/x-m4a": "mp4",
    "audio/mpeg": "mp3",
    "audio/wav": "wav",
    "audio/x-wav": "wav",
    "audio/wave": "wav",
}
# Codecs acceptés dans ces conteneurs (plus les PCM du WAV)
CODECS = frozenset({"opus", "vorbis", "aac", "mp3", "mp3float"})


def decode_audio(data: bytes, max_seconds: float, container_format: str | None = None) -> Audio:
    """Décode `data` en mono 16 kHz, depuis la mémoire, dans le conteneur `container_format`.

    Le décodage avance trame par trame et s'arrête dès que la durée dépasse `max_seconds` :
    un fichier trop long n'est jamais décodé en entier.
    """
    limit = int(max_seconds * SAMPLE_RATE)
    pieces: list[Audio] = []
    total = 0
    try:
        with av.open(io.BytesIO(data), mode="r", format=container_format) as container:
            if not container.streams.audio:
                raise AudioFormatError("pas de piste audio")
            stream = container.streams.audio[0]
            codec = stream.codec_context.name
            if codec not in CODECS and not codec.startswith("pcm_"):
                raise AudioFormatError(f"codec {codec} refusé")
            resampler = AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE)
            for frame in itertools.chain(container.decode(stream), [None]):
                for out in resampler.resample(frame):
                    piece = out.to_ndarray().reshape(-1).astype(np.float32, copy=False)
                    pieces.append(piece)
                    total += piece.size
                    if total > limit:
                        raise AudioTooLongError
    except (AudioFormatError, AudioTooLongError):
        raise
    except (av.FFmpegError, ValueError, IndexError) as error:
        raise AudioFormatError(type(error).__name__) from error
    if total == 0:
        raise AudioFormatError("audio vide")
    return np.concatenate(pieces)


class WhisperTranscriber:
    """faster-whisper chargé au premier appel. Aucun texte attendu n'est donné au modèle."""

    def __init__(self, model: str, threads: int) -> None:
        self._model_name = model
        self._threads = threads
        self._model: Any = None
        self._loading = threading.Lock()

    def _get_model(self) -> Any:
        with self._loading:
            if self._model is None:
                from faster_whisper import WhisperModel

                self._model = WhisperModel(
                    self._model_name,
                    device="cpu",
                    compute_type="int8",
                    cpu_threads=self._threads,
                )
            return self._model

    def transcribe(self, audio: Audio) -> list[str]:
        model = self._get_model()
        # Pas d'`initial_prompt` ni de `hotwords` : donner la phrase attendue ferait entendre au
        # modèle ce qu'il devait entendre, pas ce qui a été dit (voir docs/architecture.md).
        segments, _info = model.transcribe(
            audio,
            language="en",
            beam_size=5,
            without_timestamps=True,
            condition_on_previous_text=False,
            # Le silence seul fait inventer à Whisper un « Thank you. » : la détection de voix
            # (Silero, fournie avec faster-whisper) le retire avant.
            vad_filter=True,
        )
        text = " ".join(segment.text.strip() for segment in segments).strip()
        # faster-whisper ne rend que la meilleure hypothèse : une seule alternative
        return [text] if text else []

    def score_word(self, audio: Audio, words: Sequence[str]) -> WordScores | None:
        import ctranslate2
        from faster_whisper.audio import pad_or_trim
        from faster_whisper.tokenizer import Tokenizer
        from faster_whisper.vad import get_speech_timestamps

        model = self._get_model()
        # Même garde que `transcribe` : sans voix, Whisper inventerait un mot
        if not get_speech_timestamps(audio):
            return None
        tokenizer = Tokenizer(model.hf_tokenizer, multilingual=False)
        edge = np.zeros(int(WORD_PADDING_SECONDS * SAMPLE_RATE), dtype=np.float32)
        features = model.feature_extractor(np.concatenate([edge, audio, edge]))
        encoded = model.encode(pad_or_trim(features))
        # D'abord ce que le modèle entend seul : aucun mot attendu ne lui est donné
        [free] = model.model.generate(
            encoded,
            [[*tokenizer.sot_sequence, tokenizer.no_timestamps]],
            beam_size=5,
            num_hypotheses=WORD_HYPOTHESES,
        )
        heard = tuple(tokenizer.decode(ids).strip() for ids in free.sequences_ids)
        if not any(map(plain, heard)):
            # Un bruit passé pour une voix : rien d'entendu, donc rien à juger
            return None
        texts = [t for t in dict.fromkeys([*map(plain, words), *map(plain, heard)]) if t]
        scores: dict[str, float] = {}
        # Le même audio, répété pour chaque mot du lot : le lot reste petit, pour la mémoire
        for start in range(0, len(texts), WORD_BATCH):
            batch = texts[start : start + WORD_BATCH]
            aligned = model.model.align(
                ctranslate2.StorageView.from_array(
                    np.repeat(np.asarray(encoded), len(batch), axis=0)
                ),
                tokenizer.sot_sequence,
                [tokenizer.encode(f" {text[0].upper()}{text[1:]}.") for text in batch],
                features.shape[-1],
            )
            for text, result in zip(batch, aligned, strict=True):
                logs = np.log(np.maximum(result.text_token_probs, 1e-12))
                scores[text] = float(np.sum(logs))
        return WordScores(tuple(h for h in heard if h), scores)


class RateLimiter:
    """Nombre de requêtes par compte, sur une fenêtre glissante d'une minute, en mémoire."""

    def __init__(self) -> None:
        self._hits: dict[int, deque[float]] = {}

    def acquire(self, user_id: int, per_minute: int) -> int:
        """Réserve une requête et renvoie 0, ou renvoie les secondes à attendre."""
        now = time.monotonic()
        hits = self._hits.setdefault(user_id, deque())
        while hits and hits[0] <= now - 60:
            hits.popleft()
        if len(hits) >= per_minute:
            return int(hits[0] + 60 - now) + 1
        hits.append(now)
        for key in [k for k, v in self._hits.items() if not v or v[-1] <= now - 60]:
            del self._hits[key]
        return 0

    def reset(self) -> None:
        self._hits.clear()


class AsrService:
    """Point d'entrée unique : une transcription à la fois, une file d'attente bornée.

    Le travail tourne dans un exécuteur à un seul thread : même si le client coupe la
    connexion, la transcription en cours garde sa place jusqu'à sa vraie fin, et la suivante
    ne démarre qu'après. Une place de la file n'est rendue qu'à la fin du travail.
    """

    def __init__(self, factory: Callable[[], Transcriber]) -> None:
        self._factory = factory
        self._transcriber: Transcriber | None = None
        self._executor = ThreadPoolExecutor(max_workers=1, thread_name_prefix="asr")
        self._count_lock = threading.Lock()
        self._queued = 0
        self.limiter = RateLimiter()

    def set_transcriber(self, transcriber: Transcriber | None) -> None:
        """Remplace le modèle (tests) ; None revient au modèle réel."""
        self._transcriber = transcriber

    def _get(self) -> Transcriber:
        if self._transcriber is None:
            self._transcriber = self._factory()
        return self._transcriber

    def _work(
        self, data: bytes, max_seconds: float, container_format: str | None, word: str | None
    ) -> Recognition:
        audio = decode_audio(data, max_seconds, container_format)
        neighbors = neighbors_of(word) if word else None
        if word is None or neighbors is None:
            return Recognition(self._get().transcribe(audio))
        result = self._get().score_word(audio, [word, *neighbors.same, *neighbors.others])
        if result is None:
            return Recognition([])
        verdict = judge_word(word, neighbors, result)
        return Recognition([verdict.heard] if verdict.heard else [], verdict)

    def _release(self, _future: object) -> None:
        with self._count_lock:
            self._queued -= 1

    async def recognize(
        self, data: bytes, container_format: str | None = None, word: str | None = None
    ) -> Recognition:
        """Transcrit l'enregistrement ; avec `word`, mot du dictionnaire, juge ce mot isolé."""
        settings = get_settings()
        with self._count_lock:
            if self._queued >= settings.asr_max_queue:
                raise AsrBusyError
            self._queued += 1
        future = self._executor.submit(
            self._work, data, settings.asr_max_seconds, container_format, word
        )
        # Rappelé à la fin réelle du travail, ou dès l'annulation d'un travail pas commencé
        future.add_done_callback(self._release)
        return await asyncio.wrap_future(future)


def _whisper() -> Transcriber:
    settings = get_settings()
    return WhisperTranscriber(settings.asr_model, settings.asr_threads)


asr_service = AsrService(_whisper)
