"""Schéma du dictionnaire : source unique du format de `content/vocabulary.json` (lot DICO).

Un vocabulaire hors thème, classé par rareté et par difficulté de prononciation.
Le JSON Schema exporté de ce modèle sert à générer les types TypeScript du front
(`scripts/export_theme_schema.py`), comme pour les thèmes.
Voir docs/architecture.md, « Dictionnaire ».
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel
from pydantic.json_schema import GenerateJsonSchema
from pydantic_core import PydanticCustomError

from backend.content.schema import EnglishText, Example, FrenchText, Identifier, Issue, NonEmpty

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
    form: NonEmpty | None = Field(
        default=None,
        description=(
            "Forme du mot dans `example.en`, quand elle diffère de `en` : `lips` pour `lip`."
        ),
    )
    homophones: list[Annotated[str, Field(pattern=r"^[a-z0-9']+( [a-z0-9']+)*$")]] | None = Field(
        default=None,
        min_length=1,
        description="Homophones et autres écritures de la forme employée dans l'exemple.",
    )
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


def occurrences(form: str, text: str) -> int:
    """Nombre de fois où `form` apparaît dans `text`, en mots entiers, sans égard à la casse."""
    pattern = rf"(?<![\w'’-]){re.escape(form)}(?![\w'’-])"
    return len(re.findall(pattern, text, re.IGNORECASE))


def _form_issues(word: VocabularyWord) -> list[tuple[str, str]]:
    """L'apprenant dit la phrase et doit y dire le mot : on doit savoir où il est."""
    text = word.example.en
    if word.form is None:
        count = occurrences(word.en, text)
        if count != 1:
            return [("form", f"« {word.en} » apparaît {count} fois dans « {text} » : forme à dire")]
    elif occurrences(word.en, text):
        return [("form", f"inutile : « {word.en} » est déjà dans « {text} »")]
    elif (count := occurrences(word.form, text)) != 1:
        return [("form", f"« {word.form} » apparaît {count} fois dans « {text} », pas une seule")]
    return []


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
        issues.extend((f"{path}.{field}", message) for field, message in _form_issues(word))
        for name, value in (("rank", word.rank), ("rarity", word.rarity)):
            if word.register_ == "standard" and value is None:
                issues.append((f"{path}.{name}", f"{name} obligatoire pour un mot standard"))
            elif word.register_ != "standard" and value is not None:
                issues.append(
                    (f"{path}.{name}", f"{name} vaut null pour un mot {word.register_} (familier)")
                )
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
