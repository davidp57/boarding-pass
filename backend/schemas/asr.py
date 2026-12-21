"""Réponse de la reconnaissance vocale."""

from backend.schemas.base import ApiModel


class AsrResult(ApiModel):
    # Alternatives reconnues, la plus probable d'abord ; vide quand rien n'a été entendu.
    # faster-whisper n'en rend qu'une : la liste garde la forme de la reconnaissance du navigateur.
    alternatives: list[str]
