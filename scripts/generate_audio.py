"""Génère les fichiers audio des textes anglais (thèmes, dictionnaire), avec Kokoro, en local.

Usage, depuis la racine du dépôt :

    .venv\\Scripts\\pip install -e ".[voice]"
    .venv\\Scripts\\python scripts/generate_audio.py            # génère ce qui manque
    .venv\\Scripts\\python scripts/generate_audio.py --dry-run  # dit ce qu'il ferait
    .venv\\Scripts\\python scripts/generate_audio.py --index-only  # réécrit l'index, sans modèle

Un fichier par texte et par accent (et par patrouille de `content/flights.json`, quand le texte
porte `{callsign}`), dans `frontend/public/audio/` (ignoré par git), nommé par
l'empreinte du texte prononcé, de la voix et du générateur : seuls les textes nouveaux ou
modifiés se génèrent, et les fichiers qui ne servent plus sont supprimés.
`content/audio-index.json` relie chaque texte affiché à son fichier : le front l'embarque, il est
commité. Les textes propres au dictionnaire (`content/vocabulary.json`) ont leur index à côté,
`content/audio-index-vocabulary.json` : le front ne le charge qu'avec le dictionnaire.
L'image Docker génère les fichiers à sa construction (étape `audio` du Dockerfile).

Le modèle (Kokoro-82M, licence Apache 2.0) se télécharge au premier lancement dans
`~/.cache/boarding-pass/kokoro` (environ 340 Mo), jamais dans le dépôt.
Voir docs/architecture.md, « Fichiers audio ».
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
from collections.abc import Callable, Iterable
from itertools import chain
from pathlib import Path
from typing import TYPE_CHECKING, Any, Protocol

from backend.content.speech import (
    VOICES,
    SpeechItem,
    Voice,
    audio_index,
    callsigns,
    speech_items,
    vocabulary_items,
)

ROOT = Path(__file__).resolve().parent.parent
THEMES_DIR = ROOT / "content" / "themes"
VOCABULARY_FILE = ROOT / "content" / "vocabulary.json"
FLIGHTS_FILE = ROOT / "content" / "flights.json"
AUDIO_DIR = ROOT / "frontend" / "public" / "audio"
# L'index entre dans le bundle du front (import dynamique) : précaché, donc lisible hors ligne
INDEX_FILE = ROOT / "content" / "audio-index.json"

MODEL_DIR = Path.home() / ".cache" / "boarding-pass" / "kokoro"
_RELEASE = "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0"
# Nom, adresse et empreinte SHA-256 : les mêmes que les `ADD --checksum` du Dockerfile
MODEL_FILES = {
    "kokoro-v1.0.onnx": (
        f"{_RELEASE}/kokoro-v1.0.onnx",
        "7d5df8ecf7d4b1878015a32686053fd0eebe2bc377234608764cc0ef3636a6c5",
    ),
    "voices-v1.0.bin": (
        f"{_RELEASE}/voices-v1.0.bin",
        "bca610b8308e8d99f32e6fe4197e7ec01679264efed0cac9140fe9c29f1fbf7d",
    ),
}

# MP3 mono : le seul format que tous les Safari iOS lisent sans condition.
SAMPLE_RATE = 24_000  # fréquence de sortie de Kokoro
BITRATE_KBPS = 48
# Silence gardé autour de la voix : le début d'un fichier coupé net sonne mal.
PAD_SECONDS = 0.08

if TYPE_CHECKING:
    import numpy as np
    from numpy.typing import NDArray

    # Alias explicite : sans numpy (CI sans l'extra voice), NDArray vaut Any et reste un type
    type Samples = NDArray[np.float32]


class Synthesizer(Protocol):
    def __call__(self, text: str, voice: Voice) -> tuple[Samples, int]: ...


Encoder = Callable[["Samples", int], bytes]


def load_themes(themes_dir: Path = THEMES_DIR) -> list[dict[str, Any]]:
    themes: list[dict[str, Any]] = []
    for path in sorted(themes_dir.glob("*.json")):
        themes.append(json.loads(path.read_text(encoding="utf-8")))
    return themes


def load_vocabulary(vocabulary_file: Path = VOCABULARY_FILE) -> dict[str, Any]:
    vocabulary: dict[str, Any] = json.loads(vocabulary_file.read_text(encoding="utf-8"))
    return vocabulary


def load_flights(flights_file: Path = FLIGHTS_FILE) -> dict[str, Any]:
    flights: dict[str, Any] = json.loads(flights_file.read_text(encoding="utf-8"))
    return flights


def vocabulary_index_file(index_file: Path) -> Path:
    """Index du dictionnaire, à côté de celui des thèmes : `<index>-vocabulary.json`."""
    return index_file.with_name(f"{index_file.stem}-vocabulary{index_file.suffix}")


def catalog(
    themes: list[dict[str, Any]],
    vocabulary: dict[str, Any],
    flights: dict[str, Any],
    index_file: Path,
) -> dict[Path, list[SpeechItem]]:
    """Fichiers à produire, rangés par index : ceux des thèmes, puis ceux du dictionnaire."""
    items = speech_items(themes, VOICES, callsigns(flights))
    return {
        index_file: items,
        vocabulary_index_file(index_file): vocabulary_items(vocabulary, items, VOICES),
    }


def plan(items: Iterable[SpeechItem], audio_dir: Path) -> tuple[list[SpeechItem], list[Path]]:
    """Fichiers à générer (absents) et fichiers à supprimer (plus aucun texte ne les emploie)."""
    items = list(items)
    wanted = {item.file_name for item in items}
    missing: list[SpeechItem] = []
    seen: set[str] = set()
    for item in items:
        if item.file_name in seen:
            continue
        seen.add(item.file_name)
        if not (audio_dir / item.file_name).is_file():
            missing.append(item)
    orphans = sorted(p for p in audio_dir.glob("*.mp3") if p.name not in wanted)
    return missing, orphans


def generate(
    indexes: dict[Path, list[SpeechItem]],
    audio_dir: Path,
    synthesize: Synthesizer,
    encode: Encoder,
    *,
    log: Callable[[str], None] = print,
) -> tuple[int, int]:
    """Génère ce qui manque, supprime les orphelins, réécrit les index ; rend (créés, supprimés)."""
    audio_dir.mkdir(parents=True, exist_ok=True)
    missing, orphans = plan(chain.from_iterable(indexes.values()), audio_dir)
    for n, item in enumerate(missing, start=1):
        samples, rate = synthesize(item.spoken, item.voice)
        data = encode(samples, rate)
        # Écrit à côté puis renomme : un arrêt en cours de route ne laisse pas de fichier tronqué
        tmp = audio_dir / f"{item.file_name}.tmp"
        tmp.write_bytes(data)
        tmp.replace(audio_dir / item.file_name)
        log(f"[{n}/{len(missing)}] {item.voice.accent} {item.key}")
    for orphan in orphans:
        orphan.unlink()
        log(f"supprimé : {orphan.name}")
    write_indexes(indexes)
    return len(missing), len(orphans)


def index_text(items: Iterable[SpeechItem]) -> str:
    """Contenu d'un index (`content/audio-index.json` et son voisin) pour ces textes."""
    return json.dumps(audio_index(list(items)), ensure_ascii=False, indent=1) + "\n"


def write_indexes(indexes: dict[Path, list[SpeechItem]]) -> None:
    for index_file, items in indexes.items():
        index_file.write_text(index_text(items), encoding="utf-8", newline="\n")


# ── Modèle et encodage : chargés seulement pour une vraie génération ──────────


def download_model(model_dir: Path) -> None:
    model_dir.mkdir(parents=True, exist_ok=True)
    for name, (url, sha256) in MODEL_FILES.items():
        target = model_dir / name
        if target.is_file():
            continue
        print(f"Téléchargement de {name}…")
        tmp = target.with_suffix(target.suffix + ".part")
        urllib.request.urlretrieve(url, tmp)  # noqa: S310 (URL fixe, en https)
        # Le modèle fixe la voix : un autre fichier sous le même nom changerait tout l'audio
        digest = hashlib.sha256(tmp.read_bytes()).hexdigest()
        if digest != sha256:
            tmp.unlink()
            raise RuntimeError(f"{name} : empreinte inattendue {digest}")
        tmp.replace(target)


def kokoro_synthesizer(model_dir: Path) -> Synthesizer:
    import numpy as np
    from kokoro_onnx import Kokoro  # dépendance facultative : extra `voice`

    download_model(model_dir)
    kokoro = Kokoro(str(model_dir / "kokoro-v1.0.onnx"), str(model_dir / "voices-v1.0.bin"))

    def synthesize(text: str, voice: Voice) -> tuple[Samples, int]:
        samples, rate = kokoro.create(text, voice=voice.name, lang=voice.lang, speed=1.0)
        pad = np.zeros(int(rate * PAD_SECONDS), dtype=np.float32)
        return np.concatenate([pad, samples.astype(np.float32), pad]), rate

    return synthesize


def mp3_encoder(samples: Samples, rate: int) -> bytes:
    import lameenc  # dépendance facultative : extra `voice`
    import numpy as np

    if rate != SAMPLE_RATE:
        raise ValueError(f"fréquence inattendue : {rate} Hz")
    pcm = (np.clip(samples, -1.0, 1.0) * 32767).astype("<i2").tobytes()
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(BITRATE_KBPS)
    encoder.set_in_sample_rate(rate)
    encoder.set_channels(1)
    encoder.set_quality(2)  # 2 = haute qualité, 7 = rapide
    return bytes(encoder.encode(pcm) + encoder.flush())


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--themes", type=Path, default=THEMES_DIR)
    parser.add_argument("--vocabulary", type=Path, default=VOCABULARY_FILE)
    parser.add_argument("--flights", type=Path, default=FLIGHTS_FILE)
    parser.add_argument("--out", type=Path, default=AUDIO_DIR)
    parser.add_argument(
        "--index",
        type=Path,
        default=INDEX_FILE,
        help="index des thèmes ; celui du dictionnaire s'écrit à côté, suffixé « -vocabulary »",
    )
    parser.add_argument("--model-dir", type=Path, default=MODEL_DIR)
    parser.add_argument(
        "--dry-run", action="store_true", help="dit ce qu'il ferait, sans rien écrire"
    )
    parser.add_argument(
        "--index-only",
        action="store_true",
        help="réécrit seulement les index, sans modèle ni fichier audio",
    )
    args = parser.parse_args(argv)

    indexes = catalog(
        load_themes(args.themes),
        load_vocabulary(args.vocabulary),
        load_flights(args.flights),
        args.index,
    )
    items = list(chain.from_iterable(indexes.values()))
    if args.index_only:
        write_indexes(indexes)
        for index_file, listed in indexes.items():
            print(f"{index_file.name} réécrit : {len(listed)} fichiers.")
        return 0
    missing, orphans = plan(items, args.out)
    print(f"{len(items)} fichiers attendus, {len(missing)} à générer, {len(orphans)} à supprimer.")
    if args.dry_run:
        for item in missing:
            print(f"  + {item.voice.accent} {item.key}")
        for orphan in orphans:
            print(f"  - {orphan.name}")
        return 0
    synthesize = kokoro_synthesizer(args.model_dir) if missing else _no_synthesis
    created, removed = generate(indexes, args.out, synthesize, mp3_encoder)
    print(f"Fait : {created} créés, {removed} supprimés, index réécrits.")
    return 0


def _no_synthesis(text: str, voice: Voice) -> tuple[Samples, int]:
    raise AssertionError("aucun fichier à générer")


if __name__ == "__main__":
    sys.exit(main())
