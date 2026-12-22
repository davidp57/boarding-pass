"""Schéma du profil : réglages de l'apprenant, en dernier qui écrit gagne."""

from datetime import datetime
from typing import Annotated, Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AfterValidator, AwareDatetime, Field, StringConstraints

from backend.schemas.base import ApiModel


def _known_timezone(name: str) -> str:
    try:
        ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        raise ValueError(f"fuseau horaire inconnu : {name}") from None
    return name


def _unique(themes: list[str]) -> list[str]:
    if len(set(themes)) != len(themes):
        raise ValueError("thème actif en double")
    return themes


def _unique_dismissed(keys: list[str]) -> list[str]:
    if len(set(keys)) != len(keys):
        raise ValueError("proposition refusée en double")
    return keys


def _unique_ids(rewards: list["Reward"]) -> list["Reward"]:
    if len({r.id for r in rewards}) != len(rewards):
        raise ValueError("id de récompense en double")
    return rewards


ThemeId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")]
# Patrouille de `content/flights.json`. Pas comparée à la liste : une patrouille retirée ne doit pas
# faire refuser tout le profil, et l'app joue alors l'indicatif par défaut.
FlightId = Annotated[str, StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{0,63}$")]
Level = Literal["beginner", "intermediate", "advanced"]
# Proposition de monter refusée : `<thème>:<niveau maîtrisé>`
DismissedLevelUp = Annotated[
    str,
    StringConstraints(pattern=r"^[a-z0-9][a-z0-9-]{0,63}:(beginner|intermediate|advanced)$"),
]


class Reward(ApiModel):
    """Récompense réelle, débloquée quand l'XP atteint le seuil."""

    # Créé par le client ; l'événement `reward_claimed` s'y réfère, même si le libellé change
    id: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]
    label: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
    xp: int = Field(ge=1, le=1_000_000)


class ProfileData(ApiModel):
    display_name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=40)] = ""
    timezone: Annotated[str, AfterValidator(_known_timezone)] = "Europe/Paris"
    level: Level = "beginner"
    # Thèmes montés au-dessus du niveau du profil (proposition de monter, BIZ-024)
    theme_levels: Annotated[dict[ThemeId, Level], Field(max_length=100)] = {}
    dismissed_level_ups: Annotated[
        list[DismissedLevelUp], Field(max_length=300), AfterValidator(_unique_dismissed)
    ] = []
    active_themes: Annotated[list[ThemeId], Field(max_length=100), AfterValidator(_unique)] = []
    voice: Literal["en-US", "en-GB"] = "en-US"
    slow_speech: bool = False
    # Accorde les titres et les traductions des thèmes ; `genre` en JSON, comme dans
    # docs/architecture.md et la logique de jeu du front
    gender: Literal["f", "m", "neutre"] = Field(default="neutre", alias="genre")
    sounds_enabled: bool = True
    # Exigence de prononciation ; `auto` suit le niveau (voir docs/architecture.md)
    pronunciation: Literal["auto", "lenient", "normal", "strict"] = "auto"
    # Indicatif radio ; `null` tant que l'apprenant n'a pas choisi
    callsign: FlightId | None = None
    rewards: Annotated[list[Reward], Field(max_length=50), AfterValidator(_unique_ids)] = []


class ProfileUpdate(ProfileData):
    """Profil complet, avec l'heure à laquelle l'appareil l'a modifié."""

    updated_at: AwareDatetime


class ProfileRead(ProfileData):
    updated_at: datetime
