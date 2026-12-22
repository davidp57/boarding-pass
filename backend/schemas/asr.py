"""Réponse de la reconnaissance vocale."""

from backend.schemas.base import ApiModel


class WordResult(ApiModel):
    # Avance du mot attendu sur son meilleur voisin par le son, en log-vraisemblance : négative
    # quand un voisin va mieux, `null` quand autre chose a été dit
    margin: float | None
    # Ce qui a été entendu : le mot attendu, un voisin, ou la transcription libre
    heard: str


class AsrResult(ApiModel):
    # Alternatives reconnues, la plus probable d'abord ; vide quand rien n'a été entendu.
    # faster-whisper n'en rend qu'une : la liste garde la forme de la reconnaissance du navigateur.
    alternatives: list[str]
    # Jugement du mot isolé annoncé par `word` ; `null` pour une phrase ou un mot inconnu
    word: WordResult | None = None
