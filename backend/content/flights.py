"""Patrouilles de la VEAF : source unique du format de `content/flights.json`.

L'apprenant y choisit son indicatif radio ; dans les thèmes, le marqueur `{callsign}` prend le nom
de sa patrouille. La liste est recopiée du site de la VEAF, sans lien automatique.
Voir docs/architecture.md, « Indicatif radio ».
"""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel
from pydantic.json_schema import GenerateJsonSchema, JsonSchemaValue
from pydantic_core import PydanticCustomError, core_schema

from backend.content.schema import Homophones, Identifier, Issue

# Un seul mot : le comparateur le cherche tel quel dans la phrase
FlightWord = Annotated[str, Field(pattern=r"^[A-Z][a-z]+$")]
# Une orthographe anglaise pour la voix : lettres, espaces et tirets
SpokenName = Annotated[str, Field(pattern=r"^[A-Za-z]+([ -][A-Za-z]+)*$")]


class _Model(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, extra="forbid", frozen=True)


class Flight(_Model):
    id: Identifier = Field(description="Gardé dans le profil : ne change plus une fois publié.")
    name: FlightWord = Field(description="Nom affiché, et dit à la radio.")
    say: SpokenName | None = Field(
        default=None,
        description="Graphie que la voix prononce bien, quand elle lit mal `name`.",
    )
    homophones: Homophones | None = Field(
        default=None, description="Ce que la reconnaissance écrit quand on dit bien `name`."
    )


class Flights(_Model):
    schema_version: Literal[1]
    default: Identifier = Field(description="Patrouille d'un profil qui n'a pas choisi.")
    flights: list[Flight] = Field(min_length=1)

    @model_validator(mode="after")
    def _check_rules(self) -> Flights:
        issues = flight_issues(self)
        if issues:
            raise PydanticCustomError(
                "content_rules",
                "{summary}",
                {"summary": "\n".join(f"{path} : {msg}" for path, msg in issues), "issues": issues},
            )
        return self


def flight_issues(content: Flights) -> list[Issue]:
    """Règles qui dépassent les types ; chaque problème porte le chemin du champ."""
    issues: list[Issue] = []
    ids: set[str] = set()
    # Nom ou graphie → patrouille : la même écriture ne peut pas désigner deux indicatifs
    written: dict[str, str] = {}
    for i, flight in enumerate(content.flights):
        path = f"flights[{i}]"
        if flight.id in ids:
            issues.append((f"{path}.id", f"identifiant « {flight.id} » en double"))
        ids.add(flight.id)
        spellings = [("name", flight.name.lower())]
        spellings += [(f"homophones[{j}]", s) for j, s in enumerate(flight.homophones or [])]
        for field, spelling in spellings:
            if spelling in written:
                issues.append(
                    (f"{path}.{field}", f"« {spelling} » désigne déjà « {written[spelling]} »")
                )
            written.setdefault(spelling, flight.name)
    if content.default not in ids:
        issues.append(("default", f"patrouille « {content.default} » absente de flights"))
    return issues


class _FlightsJsonSchema(GenerateJsonSchema):
    """Sans titre par champ ni `null` pour un champ facultatif, comme pour les thèmes."""

    def field_title_should_be_set(self, schema: Any) -> bool:
        return False

    def nullable_schema(self, schema: core_schema.NullableSchema) -> JsonSchemaValue:
        return self.generate_inner(schema["schema"])

    def default_schema(self, schema: core_schema.WithDefaultSchema) -> JsonSchemaValue:
        json_schema = super().default_schema(schema)
        if json_schema.get("default") is None:
            json_schema.pop("default", None)
        return json_schema


def flights_json_schema() -> dict[str, Any]:
    """JSON Schema des patrouilles, tel que l'exporte `scripts/export_theme_schema.py`."""
    return Flights.model_json_schema(by_alias=True, schema_generator=_FlightsJsonSchema)
