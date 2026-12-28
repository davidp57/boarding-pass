"""Schéma du dictionnaire : source unique du format de `content/vocabulary.json` (lot DICO).

Un vocabulaire hors thème, classé par rareté et par difficulté de prononciation.
Le JSON Schema exporté de ce modèle sert à générer les types TypeScript du front
(`scripts/export_theme_schema.py`), comme pour les thèmes.
Voir docs/architecture.md, « Dictionnaire ».
"""

from __future__ import annotations

from collections.abc import Mapping
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel
from pydantic.json_schema import GenerateJsonSchema
from pydantic_core import PydanticCustomError

from backend.content.schema import (
    EnglishText,
    Example,
    FrenchText,
    Homophones,
    Identifier,
    Issue,
    NonEmpty,
    SpeechFix,
    WordForm,
    form_issues,
)
from backend.content.speech import CALLSIGN_MARKER

# Identifiant sous lequel le journal range les mots du dictionnaire (`themeId`) : aucun thème
# ne peut le porter. Le front a la même constante (`core/dictionary.ts`).
DICTIONARY_ID = "dictionary"

# Préfixe des identifiants de mots : le journal les cite, ils ne changent plus une fois publiés.
WordId = Annotated[str, Field(pattern=r"^dico-[a-z0-9]+(-[a-z0-9]+)*$")]
# `standard` : mot courant, classé par rang de fréquence ; les autres sont du langage familier.
Register = Literal["standard", "informal", "uk", "us"]


class _Model(BaseModel):
    """Clés en camelCase, aucune clé inconnue ; `null` n'est utile que pour rank et rarity."""

    model_config = ConfigDict(alias_generator=to_camel, extra="forbid", frozen=True)


class Source(_Model):
    """Liste d'où viennent des mots, avec sa licence."""

    id: Identifier
    name: NonEmpty
    license: NonEmpty
    url: Annotated[str, Field(pattern=r"^https?://\S+$")]


class Pronunciation(_Model):
    # Nombres stricts, ici et plus bas : le front lit le JSON tel quel, et `"1"` n'y vaut pas `1`.
    score: float = Field(
        strict=True,
        ge=0,
        le=1,
        description="Difficulté pour un francophone, de 0 (facile) à 1 (difficile).",
    )
    pitfalls: list[Identifier] = Field(description="Pièges du mot : `th`, `silent-letters`…")


class VocabularyWord(_Model):
    id: WordId
    en: EnglishText
    fr: FrenchText
    phonetic: NonEmpty = Field(
        description="Prononciation figurée, écrite pour l'accent américain, comme dans les thèmes."
    )
    example: Example
    form: WordForm | None = None
    homophones: Homophones | None = None
    source: Identifier = Field(description="Identifiant d'une source de `sources`.")
    register_: Register = Field(alias="register")
    rank: Annotated[int, Field(strict=True, ge=1)] | None = Field(
        description="Rang de fréquence ; `null` pour un mot familier."
    )
    rarity: Annotated[int, Field(strict=True, ge=1, le=5)] | None = Field(
        description="Palier de rareté, de 1 (courant) à 5 (rare) ; `null` pour un mot familier."
    )
    pronunciation: Pronunciation


class Vocabulary(_Model):
    schema_version: Literal[1]
    sources: list[Source] = Field(min_length=1)
    speech_fixes: list[SpeechFix] = Field(
        default_factory=list,
        description="Mots que la voix dit mal quand ils sont seuls. `match` est le mot entier, tel "
        "que l'écrit `en` ; ses phrases ne changent pas.",
    )
    words: list[VocabularyWord] = Field(min_length=1)

    @model_validator(mode="after")
    def _check_rules(self) -> Vocabulary:
        issues = vocabulary_issues(self)
        if issues:
            raise PydanticCustomError(
                "content_rules",
                "{summary}",
                {"summary": "\n".join(f"{path} : {msg}" for path, msg in issues), "issues": issues},
            )
        return self


def vocabulary_issues(vocabulary: Vocabulary) -> list[Issue]:
    """Règles qui dépassent les types ; chaque problème porte le chemin du champ."""
    issues: list[Issue] = []
    source_ids: set[str] = set()
    for i, source in enumerate(vocabulary.sources):
        if source.id in source_ids:
            issues.append((f"sources[{i}].id", f"identifiant « {source.id} » en double"))
        source_ids.add(source.id)

    first_seen: dict[str, int] = {}
    for i, word in enumerate(vocabulary.words):
        path = f"words[{i}]"
        if word.id in first_seen:
            issues.append(
                (
                    f"{path}.id",
                    f"identifiant « {word.id} » en double (words[{first_seen[word.id]}])",
                )
            )
        else:
            first_seen[word.id] = i
        if word.source not in source_ids:
            issues.append((f"{path}.source", f"source « {word.source} » absente de sources"))
        issues.extend((f"{path}.{field}", message) for field, message in form_issues(word))
        texts = (word.en, word.fr, word.example.en, word.example.fr)
        if any(CALLSIGN_MARKER in text for text in texts):
            issues.append((path, f"pas de {CALLSIGN_MARKER} dans le dictionnaire"))
        for name, value in (("rank", word.rank), ("rarity", word.rarity)):
            if word.register_ == "standard" and value is None:
                issues.append((f"{path}.{name}", f"{name} obligatoire pour un mot standard"))
            elif word.register_ != "standard" and value is not None:
                issues.append(
                    (f"{path}.{name}", f"{name} vaut null pour un mot {word.register_} (familier)")
                )

    entries = {word.en for word in vocabulary.words}
    fixed: set[str] = set()
    for i, fix in enumerate(vocabulary.speech_fixes):
        path = f"speechFixes[{i}].match"
        if fix.match not in entries:
            issues.append((path, f"« {fix.match} » n'est pas un mot du dictionnaire"))
        if fix.match in fixed:
            issues.append((path, f"« {fix.match} » est déjà corrigé"))
        fixed.add(fix.match)
    return issues


def theme_collisions(vocabulary: Vocabulary, theme_ids: Mapping[str, str]) -> list[Issue]:
    """Mots dont l'identifiant existe déjà dans un thème (`theme_ids` : identifiant → thème)."""
    return [
        (f"words[{i}].id", f"identifiant « {word.id} » déjà pris par le thème « {theme} »")
        for i, word in enumerate(vocabulary.words)
        if (theme := theme_ids.get(word.id)) is not None
    ]


class _VocabularyJsonSchema(GenerateJsonSchema):
    """Sans titre par champ (sinon un alias TypeScript par propriété) ; `null` est gardé."""

    def field_title_should_be_set(self, schema: Any) -> bool:
        return False


def vocabulary_json_schema() -> dict[str, Any]:
    """JSON Schema du dictionnaire, tel que l'exporte `scripts/export_theme_schema.py`."""
    return Vocabulary.model_json_schema(by_alias=True, schema_generator=_VocabularyJsonSchema)
