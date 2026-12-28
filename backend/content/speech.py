"""Textes anglais à lire à voix haute, et noms des fichiers audio générés pour eux.

Le générateur (`scripts/generate_audio.py`) s'en sert pour savoir quoi synthétiser ;
le schéma s'en sert pour vérifier qu'une correction de prononciation (`speechFixes`)
s'applique bien à un texte du thème. Rien ici ne charge le modèle de voix.
Voir docs/architecture.md, « Fichiers audio ».
"""

from __future__ import annotations

import hashlib
import re
from collections.abc import Iterable, Iterator, Mapping, Sequence
from dataclasses import dataclass, replace
from typing import Any

# Clés du JSON d'un thème qui portent un texte anglais lu à voix haute.
_TEXT_KEYS = frozenset({"en", "long"})
# Clés qui portent une liste de textes anglais.
_TEXT_LIST_KEYS = frozenset({"hints"})

# Dans un texte d'un thème, le nom de la patrouille de l'apprenant (`content/flights.json`).
# Le front le remplace dans son catalogue (`frontend/src/core/callsign.ts`).
CALLSIGN_MARKER = "{callsign}"

_GAP = re.compile(r"\[([^\]]+)\]")
_SPACES = re.compile(r"\s+")


@dataclass(frozen=True)
class Voice:
    """Une voix du générateur pour un accent du profil."""

    accent: str  # réglage du profil : `en-US` ou `en-GB`
    name: str  # voix Kokoro
    lang: str  # langue du phonémiseur


VOICES: tuple[Voice, ...] = (
    Voice("en-US", "af_heart", "en-us"),
    Voice("en-GB", "bf_emma", "en-gb"),
)

# Change quand le modèle, ses réglages ou l'encodage changent : tous les fichiers se refont.
GENERATOR_VERSION = "kokoro-v1.0/mp3-48k/1"


def speech_key(text: str) -> str:
    """Texte tel que l'app le lit : trous `[mot]` ouverts, espaces resserrés.

    Le front calcule la même clé (`services/voice/audio.ts`) pour trouver le fichier.
    """
    return _SPACES.sub(" ", _GAP.sub(r"\1", text)).strip()


def english_texts(node: Any) -> Iterator[str]:
    """Parcourt le JSON d'un thème et rend chaque texte anglais lu à voix haute."""
    if isinstance(node, Mapping):
        for key, value in node.items():
            if key in _TEXT_KEYS and isinstance(value, str):
                yield value
            elif key in _TEXT_LIST_KEYS and isinstance(value, list):
                yield from (item for item in value if isinstance(item, str))
            else:
                yield from english_texts(value)
    elif isinstance(node, list):
        for item in node:
            yield from english_texts(item)


def fix_pattern(match: str) -> re.Pattern[str]:
    """Motif d'une correction : le mot ou l'expression entière, sans tenir compte de la casse."""
    return re.compile(rf"(?<![\w']){re.escape(match)}(?![\w'])", re.IGNORECASE)


def apply_fixes(text: str, fixes: Sequence[tuple[str, str]]) -> str:
    """Texte à donner au modèle : chaque correction `(match, say)` appliquée dans l'ordre."""
    for match, say in fixes:
        text = fix_pattern(match).sub(say, text)
    return text


def theme_fixes(theme: Mapping[str, Any]) -> list[tuple[str, str]]:
    """Corrections de prononciation d'un thème ou du dictionnaire, dans l'ordre du fichier."""
    return [(fix["match"], fix["say"]) for fix in theme.get("speechFixes", [])]


def audio_file_name(spoken: str, voice: Voice) -> str:
    """Nom du fichier : empreinte du texte prononcé, de la voix et du générateur."""
    digest = hashlib.sha256(f"{GENERATOR_VERSION}\n{voice.name}\n{spoken}".encode()).hexdigest()
    return f"{digest[:20]}.mp3"


@dataclass(frozen=True)
class SpeechItem:
    """Un fichier à produire : le texte affiché, ce que dit le modèle, la voix."""

    key: str
    spoken: str
    voice: Voice

    @property
    def file_name(self) -> str:
        return audio_file_name(self.spoken, self.voice)


@dataclass(frozen=True)
class Callsign:
    """Une patrouille : le nom affiché, et ce que la voix lit à sa place."""

    name: str
    say: str


def callsigns(flights: Mapping[str, Any]) -> list[Callsign]:
    """Patrouilles du JSON de `content/flights.json`, dans l'ordre du fichier."""
    return [Callsign(f["name"], f.get("say", f["name"])) for f in flights["flights"]]


def _spellings(text: str, flights: Sequence[Callsign]) -> list[tuple[str, str]]:
    """Le texte affiché et le texte à dire, pour chaque patrouille s'il porte le marqueur."""
    if CALLSIGN_MARKER not in text:
        return [(text, text)]
    if not flights:
        raise ValueError(f"aucune patrouille pour remplacer {CALLSIGN_MARKER} : « {text} »")
    return [
        (text.replace(CALLSIGN_MARKER, f.name), text.replace(CALLSIGN_MARKER, f.say))
        for f in flights
    ]


def speech_items(
    themes: Iterable[Mapping[str, Any]],
    voices: Sequence[Voice] = VOICES,
    flights: Sequence[Callsign] = (),
) -> list[SpeechItem]:
    """Tous les fichiers du catalogue, triés et sans doublon.

    Un texte qui porte `{callsign}` donne un fichier par patrouille ; les corrections du thème
    s'appliquent après le remplacement.
    Un même texte présent dans deux thèmes donne un seul fichier ; si leurs corrections
    diffèrent, celles du premier thème (par ordre d'identifiant) l'emportent.
    """
    spoken_by_key: dict[str, str] = {}
    for theme in sorted(themes, key=lambda t: str(t.get("id", ""))):
        fixes = theme_fixes(theme)
        for text in english_texts(theme):
            for shown, said in _spellings(text, flights):
                key = speech_key(shown)
                if key and key not in spoken_by_key:
                    spoken_by_key[key] = apply_fixes(speech_key(said), fixes)
    return [
        SpeechItem(key, spoken_by_key[key], voice)
        for key in sorted(spoken_by_key)
        for voice in voices
    ]


def vocabulary_items(
    vocabulary: Mapping[str, Any],
    theme_items: Iterable[SpeechItem],
    voices: Sequence[Voice] = VOICES,
) -> list[SpeechItem]:
    """Fichiers du dictionnaire, sans les textes déjà lus par un thème.

    Un mot commun aux deux garde le fichier du thème, donc ses corrections de prononciation.
    Les corrections du dictionnaire ne valent que pour un texte entier, donc pour le mot dit seul :
    c'est là que la voix trébuche, et les phrases qui le portent gardent leur fichier.
    """
    known = {item.key for item in theme_items}
    fixes = dict(theme_fixes(vocabulary))
    return [
        replace(item, spoken=fixes.get(item.key, item.spoken))
        for item in speech_items([{**vocabulary, "speechFixes": []}], voices)
        if item.key not in known
    ]


def audio_index(items: Iterable[SpeechItem]) -> dict[str, Any]:
    """Index servi au front : pour chaque accent, texte affiché → fichier."""
    voices: dict[str, dict[str, str]] = {}
    for item in items:
        voices.setdefault(item.voice.accent, {})[item.key] = item.file_name
    return {
        "version": 1,
        "generator": GENERATOR_VERSION,
        "voices": {accent: dict(sorted(files.items())) for accent, files in sorted(voices.items())},
    }
