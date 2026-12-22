"""Jugement d'un mot isolé (exercice « Dictionnaire »), par comparaison avec ses voisins.

Voir docs/architecture.md, « Mot isolé ».
Sur un mot seul, Whisper invente volontiers une phrase (« Touch it. » pour « touch »).
On lui demande donc en plus la vraisemblance du mot attendu et celle de mots proches par le son.
Le mot attendu n'est jamais donné comme indice à la transcription libre, qui garde un droit de
veto : si elle a entendu un autre mot bien plus vraisemblable, la réponse est « autre chose ».
"""

import json
import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

NEIGHBORS_FILE = Path(__file__).resolve().parent.parent / "content" / "word_neighbors.json"

# Avance maximale, en log-vraisemblance, de ce que la transcription libre a entendu sur le mot
# attendu : au-delà, c'est autre chose qui a été dit. Réglé avec `scripts/bench_words.py`.
FREE_WORD_LEAD = 4.0
FREE_PHRASE_LEAD = 5.0
# En deçà, un mot entendu librement compte comme un voisin de plus, avec ce handicap : il n'est
# qu'une supposition, là où un voisin sonne vraiment comme le mot attendu
FREE_WORD_HANDICAP = 2.0
# Marge rendue au plus : celle d'un mot sans aucun voisin connu, que seul le veto peut refuser
MAX_MARGIN = 10.0


@dataclass(frozen=True)
class Neighbors:
    """Mots comparés au mot attendu : ses homophones, qui comptent pour lui, et ses voisins."""

    same: tuple[str, ...] = ()
    others: tuple[str, ...] = ()


@dataclass(frozen=True)
class WordScores:
    """Ce que le modèle a relevé sur une prise."""

    # Transcriptions libres, la plus probable d'abord : le mot attendu n'y a joué aucun rôle
    heard: tuple[str, ...]
    # Log-vraisemblance de chaque mot comparé et de chaque transcription libre (forme `plain`)
    scores: Mapping[str, float]


@dataclass(frozen=True)
class WordVerdict:
    # Avance du mot attendu sur son meilleur rival, en log-vraisemblance (négative : le rival
    # va mieux) ; None quand autre chose a été dit
    margin: float | None
    # Le mot le plus vraisemblable, ou la transcription libre quand autre chose a été dit
    heard: str


def plain(text: str) -> str:
    """Minuscules, sans ponctuation : la forme sous laquelle les mots se comparent."""
    return " ".join(re.sub(r"[^\w' ]", " ", text.replace("\u2019", "'")).lower().split())


@lru_cache
def _all_neighbors() -> dict[str, Neighbors]:
    data = json.loads(NEIGHBORS_FILE.read_text(encoding="utf-8"))
    return {
        word: Neighbors(tuple(entry["same"]), tuple(entry["others"]))
        for word, entry in data.items()
    }


def neighbors_of(word: str) -> Neighbors | None:
    """Voisins d'un mot du dictionnaire ; None pour un mot inconnu, qui ne se juge pas ainsi."""
    return _all_neighbors().get(plain(word))


def _best(scores: Mapping[str, float], words: Iterable[str]) -> tuple[float, str]:
    return max(((scores[w], w) for w in words if w in scores), default=(float("-inf"), ""))


def judge_word(word: str, neighbors: Neighbors, result: WordScores) -> WordVerdict:
    """Compare le mot attendu à ses voisins, puis à ce que le modèle a entendu librement."""
    scores = result.scores
    target = plain(word)
    mine = {target, *neighbors.same}
    score, _ = _best(scores, mine)
    rival, rival_word = _best(scores, neighbors.others)
    # Un voisin entendu librement compte déjà dans la marge, qui le nomme
    known = mine.union(neighbors.others)
    # « Touch it. » pour « touch » : la suite que Whisper invente n'est pas autre chose
    known.update(f"{w} it" for w in mine)
    free = [h for h in map(plain, result.heard) if h and h not in known]
    free_word, free_name = _best(scores, (h for h in free if " " not in h))
    free_phrase, _ = _best(scores, (h for h in free if " " in h))
    if score < max(free_word - FREE_WORD_LEAD, free_phrase - FREE_PHRASE_LEAD):
        return WordVerdict(None, result.heard[0] if result.heard else "")
    rival, rival_word = max((rival, rival_word), (free_word - FREE_WORD_HANDICAP, free_name))
    margin = min(score - rival, MAX_MARGIN)
    if margin < 0:
        return WordVerdict(margin, rival_word)
    return WordVerdict(margin, target)
