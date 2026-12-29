"""Schémas du journal d'événements."""

import json
from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    FiniteFloat,
    StrictBool,
    StrictStr,
    ValidationError,
)
from pydantic.alias_generators import to_camel

from backend.schemas.base import ApiModel


class Payload(BaseModel):
    """Contenu d'un événement : seul un champ connu du mauvais type le fait refuser.

    Le client retire de son journal un événement refusé : une app plus récente que le serveur,
    qui ajoute ou retire un champ, ne doit pas perdre d'action. Un champ absent prend donc une
    valeur par défaut, qui ne sert qu'au contrôle : le contenu est stocké tel qu'il est reçu.
    """

    model_config = ConfigDict(alias_generator=to_camel, extra="ignore")


# Un nombre JSON, jamais un booléen ni un texte ; JavaScript ne distingue pas entier et décimal
Number = Annotated[FiniteFloat, Field(strict=True)]


class ThemePayload(Payload):
    theme_id: StrictStr = ""


class WordPayload(ThemePayload):
    word_id: StrictStr = ""
    ok: StrictBool = False
    self_assessed: StrictBool = False


class QuizAnsweredPayload(ThemePayload):
    quiz_id: StrictStr = ""
    question_id: StrictStr = ""
    ok: StrictBool = False
    given_up: StrictBool = False


class QuizCompletedPayload(ThemePayload):
    quiz_id: StrictStr = ""
    correct: Number = 0
    total: Number = 0


class DialoguePayload(ThemePayload):
    dialogue_id: StrictStr = ""


class RewardClaimedPayload(Payload):
    reward_id: StrictStr = ""


class SprintSaidPayload(ThemePayload):
    word_id: StrictStr = ""
    ms: Number = 0
    sentence: StrictBool = False


class CouchCompletedPayload(ThemePayload):
    heard: list[StrictStr] = []


class ChainCompletedPayload(ThemePayload):
    chain_id: StrictStr = ""
    self_assessed: StrictBool = False


class ChatCompletedPayload(ThemePayload):
    chat_id: StrictStr = ""
    self_assessed: StrictBool = False


class QuestCompletedPayload(DialoguePayload):
    ending_id: StrictStr = ""


class NotebookPayload(ThemePayload):
    word_id: StrictStr = ""


# Types d'événements et leur contenu (docs/architecture.md, section Journal d'événements).
# Types et champs suivent `PayloadByType` de frontend/src/core/events.ts ; un test les compare.
PAYLOADS: dict[str, type[Payload]] = {
    "word_said": WordPayload,
    "word_reviewed": WordPayload,
    "quiz_answered": QuizAnsweredPayload,
    "quiz_completed": QuizCompletedPayload,
    "dialogue_completed": DialoguePayload,
    "scene_played": DialoguePayload,
    "challenge_completed": ThemePayload,
    "session_completed": Payload,
    "reward_claimed": RewardClaimedPayload,
    # Activités bonus (lot BONUS)
    "sprint_said": SprintSaidPayload,
    "sprint_completed": ThemePayload,
    "shadowing_completed": WordPayload,
    "couch_completed": CouchCompletedPayload,
    "chain_completed": ChainCompletedPayload,
    "chat_completed": ChatCompletedPayload,
    "quest_completed": QuestCompletedPayload,
    # Carnet du dictionnaire
    "notebook_added": NotebookPayload,
    "notebook_removed": NotebookPayload,
}
# Plus grosse charge légitime relevée le 2026-12-27 : 308 octets, une carte canapé qui
# citerait les 26 mots du thème le plus long (la vraie carte en tire 5)
MAX_PAYLOAD_BYTES = 1024
MAX_BATCH = 500
MAX_PAGE = 500


def _uuid(value: str) -> str:
    try:
        UUID(value)
    except ValueError:
        raise ValueError("id doit être un UUID") from None
    return value


def _aware_iso(ts: str) -> str:
    try:
        parsed = datetime.fromisoformat(ts)
    except ValueError:
        raise ValueError("ts doit être une date ISO 8601") from None
    if parsed.tzinfo is None:
        raise ValueError("ts doit porter son décalage horaire")
    return ts


def payload_error(type_: str, payload: dict[str, Any]) -> str | None:
    """Raison du refus d'un événement (type ou contenu), ou `None` s'il est acceptable."""
    model = PAYLOADS.get(type_)
    if model is None:
        return "type inconnu"
    if len(json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode()) > (
        MAX_PAYLOAD_BYTES
    ):
        return "payload trop gros"
    try:
        model.model_validate(payload)
    except ValidationError as error:
        fields = sorted({str(e["loc"][0]) for e in error.errors(include_input=False)})
        return f"payload invalide : {', '.join(fields)}"
    return None


class EventIn(ApiModel):
    # Gardé tel quel (pas normalisé) : le client retrouve ses ids dans `accepted`
    id: Annotated[str, Field(max_length=36), AfterValidator(_uuid)]
    # Gardé tel quel : le jour de l'événement se calcule côté client, dans son fuseau
    ts: Annotated[str, Field(max_length=40), AfterValidator(_aware_iso)]
    # Type et taille du payload se vérifient événement par événement (voir `rejected`)
    type: str = Field(max_length=64)
    payload: dict[str, Any]


class EventsBatch(ApiModel):
    events: list[EventIn] = Field(max_length=MAX_BATCH)


class RejectedEvent(ApiModel):
    id: str
    reason: str


class EventsAccepted(ApiModel):
    # Événements présents sur le serveur, reçus maintenant ou avant : le client peut les oublier
    accepted: list[str]
    # Événements refusés (type inconnu, payload trop gros ou invalide) :
    # les renvoyer ne changera rien
    rejected: list[RejectedEvent]


class EventOut(ApiModel):
    seq: int
    id: str
    ts: str
    type: str
    payload: dict[str, Any]


class EventsPage(ApiModel):
    events: list[EventOut]
    # Curseur à renvoyer dans `after` pour la page suivante
    next_after: int
    has_more: bool
