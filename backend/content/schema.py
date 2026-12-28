"""Schéma d'un thème : source unique du format de `content/themes/*.json`.

Le JSON Schema exporté de ce modèle sert à générer les types TypeScript du front
(`scripts/export_theme_schema.py`).
Les règles de contenu qui dépassent les types (identifiants uniques, rôles, embranchements,
références) sont vérifiées par `Theme` lui-même, après la validation des champs.
"""

from __future__ import annotations

import re
import unicodedata
from collections import deque
from typing import Annotated, Any, Literal, Protocol

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator
from pydantic.alias_generators import to_camel
from pydantic.json_schema import GenerateJsonSchema, JsonSchemaValue
from pydantic_core import PydanticCustomError, core_schema

from backend.content.speech import CALLSIGN_MARKER, english_texts, fix_pattern, speech_key

SCHEMA_VERSION = 2

# Niveaux d'un thème, du plus facile au plus difficile (échelle européenne : A1, A2, B1).
LevelId = Literal["beginner", "intermediate", "advanced"]
LEVELS: tuple[LevelId, ...] = ("beginner", "intermediate", "advanced")
# Niveaux où chaque mot porte sa prononciation approchée : affichée en débutant, affichable
# d'un geste en intermédiaire. L'avancé n'en affiche pas, elle y est facultative.
PRON_REQUIRED_LEVELS: frozenset[str] = frozenset({"beginner", "intermediate"})

# Rôle de l'apprenant dans un dialogue : son prénom vient du profil, jamais du contenu.
LEARNER_ROLE_ID = "you"

# Types de mission : chacun compte des événements du journal du même nom.
MissionType = Literal[
    "words_said",
    "quiz_completed",
    "dialogue_completed",
    "scene_played",
    "challenge_completed",
]
# Types de mission qui peuvent viser un dialogue précis par `dialogueId`.
DIALOGUE_MISSION_TYPES: frozenset[str] = frozenset({"dialogue_completed", "scene_played"})

# Nombre de répliques de la roue de dialogue d'une quête (BIZ-016).
QUEST_CHOICES = 3
# Nombre de phrases d'une carte de mission canapé (BIZ-013).
COUCH_CARD_SIZE = 5
# Délai maximal avant un message de chat, en millisecondes.
MAX_CHAT_DELAY_MS = 10_000

# Mots français (sans accent ici) qui s'écrivent comme en anglais, ou presque : une traduction peut
# les employer. Tout autre mot anglais repris dans sa traduction donnerait la réponse de la question
# « Comment dit-on en anglais ? ». N'y ajouter qu'un mot qu'emploie un francophone qui ne connaît
# pas le thème : ni jargon de jeu ni terme radio, qui se définissent.
FRENCH_WORDS = frozenset(
    {"alibi", "barricade", "barricader", "bluff", "bluffer", "boss", "bus", "changer", "dessert"}
    | {"detective", "episode", "hangar", "hotel", "menu", "minutes", "muscle", "passer", "poison"}
    | {"position", "potion", "radio", "reservation", "score", "second", "secret", "souvenir"}
    | {"station", "stock", "stop", "suspect", "syndrome", "table", "taxi", "teleporter"}
    | {"ticket", "train", "zombie", "zone"}
)
# Petits mots anglais qui ne donnent rien, même quand le français a le même (« me », « on »)
_SMALL_WORDS = frozenset({"a", "as", "at", "in", "me", "no", "on", "or", "to"})


# ── Contrôles de syntaxe des textes ──────────────────────────────────────────


def _check_agreement_groups(text: str) -> str:
    """Vérifie les groupes d'accord `{masculin|féminin|neutre}` d'un texte français.

    `{callsign}` n'en est pas un : il peut même se trouver dans une des formes.
    """
    start: int | None = None
    source, text = text, text.replace(CALLSIGN_MARKER, "Ninja")
    for i, char in enumerate(text):
        if char == "{":
            if start is not None:
                raise PydanticCustomError(
                    "agreement_group", "groupe d'accord imbriqué : « {text} »", {"text": text}
                )
            start = i
        elif char == "}":
            if start is None:
                raise PydanticCustomError(
                    "agreement_group",
                    "accolade fermante sans ouvrante : « {text} »",
                    {"text": text},
                )
            forms = text[start + 1 : i].split("|")
            if len(forms) != 3 or any(not form.strip() for form in forms):
                raise PydanticCustomError(
                    "agreement_group",
                    "un groupe d'accord porte exactement trois formes non vides "
                    "{masculin|féminin|neutre} : « {group} »",
                    {"group": text[start : i + 1]},
                )
            start = None
    if start is not None:
        raise PydanticCustomError(
            "agreement_group", "accolade ouvrante sans fermante : « {text} »", {"text": text}
        )
    return source


def _check_no_agreement_group(text: str) -> str:
    """Texte sans accord : la seule accolade permise est celle de `{callsign}`."""
    rest = text.replace(CALLSIGN_MARKER, "")
    if "{" in rest or "}" in rest:
        raise PydanticCustomError(
            "agreement_group",
            "pas de groupe d'accord dans un texte anglais, ni de marqueur autre que {marker} : "
            "« {text} »",
            {"text": text, "marker": CALLSIGN_MARKER},
        )
    return text


def _check_no_callsign(text: str) -> str:
    """Texte que le front lit sans remplacer l'indicatif."""
    if CALLSIGN_MARKER in text:
        raise PydanticCustomError(
            "callsign",
            "pas de {marker} ici : « {text} »",
            {"marker": CALLSIGN_MARKER, "text": text},
        )
    return text


def _check_plain(text: str) -> str:
    """Texte que le front affiche tel quel : ni accord ni indicatif."""
    if "{" in text or "}" in text:
        raise PydanticCustomError("plain_text", "pas d'accolade ici : « {text} »", {"text": text})
    return text


def _check_english(text: str) -> str:
    """Texte anglais sans trou : mots, exemples, défi."""
    _check_no_agreement_group(text)
    if "[" in text or "]" in text:
        raise PydanticCustomError(
            "gap",
            "les trous [mot] ne vont que dans les répliques d'un dialogue : « {text} »",
            {"text": text},
        )
    return text


def _check_gaps(text: str) -> str:
    """Texte anglais d'une réplique : les trous `[mot]` doivent être bien formés."""
    _check_no_agreement_group(text)
    start: int | None = None
    for i, char in enumerate(text):
        if char == "[":
            if start is not None:
                raise PydanticCustomError("gap", "trou imbriqué : « {text} »", {"text": text})
            start = i
        elif char == "]":
            if start is None:
                raise PydanticCustomError(
                    "gap", "crochet fermant sans ouvrant : « {text} »", {"text": text}
                )
            gap = text[start + 1 : i]
            if not gap.strip():
                raise PydanticCustomError(
                    "gap", "trou vide : « {gap} »", {"gap": text[start : i + 1]}
                )
            if gap != gap.strip():
                raise PydanticCustomError(
                    "gap",
                    "un trou contient un texte sans espace au bord : « {gap} »",
                    {"gap": text[start : i + 1]},
                )
            start = None
    if start is not None:
        raise PydanticCustomError(
            "gap", "crochet ouvrant sans fermant : « {text} »", {"text": text}
        )
    return text


NonEmpty = Annotated[str, Field(min_length=1)]
FrenchText = Annotated[str, Field(min_length=1), AfterValidator(_check_agreement_groups)]
EnglishText = Annotated[str, Field(min_length=1), AfterValidator(_check_english)]
# Textes lus hors du catalogue du front (titre du thème, missions) ou par le générateur audio.
FixedFrench = Annotated[FrenchText, AfterValidator(_check_no_callsign)]
FixedEnglish = Annotated[EnglishText, AfterValidator(_check_no_callsign)]
# Accroche d'un thème, sur une ligne ou deux du tableau des départs.
Tagline = Annotated[str, Field(min_length=1, max_length=80), AfterValidator(_check_plain)]
# Nom d'un personnage : « {callsign} two » pour l'ailier.
CharacterName = Annotated[str, Field(min_length=1), AfterValidator(_check_no_agreement_group)]
GappedEnglishText = Annotated[str, Field(min_length=1), AfterValidator(_check_gaps)]
Identifier = Annotated[str, Field(pattern=r"^[a-z0-9]+(-[a-z0-9]+)*$")]
# Forme d'un mot dans sa phrase d'exemple, et ce qui sonne comme elle : thèmes et dictionnaire.
WordForm = Annotated[
    str,
    Field(
        min_length=1,
        description=(
            "Forme du mot dans `example.en`, quand elle diffère de `en` : `lips` pour `lip`."
        ),
    ),
]
Homophones = Annotated[
    list[Annotated[str, Field(pattern=r"^[a-z0-9']+( [a-z0-9']+)*$")]],
    Field(
        min_length=1,
        description="Homophones et autres écritures de la forme employée dans l'exemple.",
    ),
]
# Mot-clé d'une réponse libre, écrit sous sa forme normalisée : minuscules, sans ponctuation,
# contractions dépliées (`let us go`), nombres en lettres.
Keyword = Annotated[str, Field(pattern=r"^[a-z]+( [a-z]+)*$")]
# Variantes d'un même mot-clé : une seule suffit (`["taxi", "cab"]`).
KeywordGroup = Annotated[list[Keyword], Field(min_length=1)]


# ── Modèle ───────────────────────────────────────────────────────────────────


class _Model(BaseModel):
    """Base commune : clés en camelCase dans le JSON, aucune clé inconnue."""

    model_config = ConfigDict(alias_generator=to_camel, extra="forbid", frozen=True)

    @model_validator(mode="before")
    @classmethod
    def _reject_null(cls, data: Any) -> Any:
        # Un champ facultatif s'omet : `null` n'existe pas dans le format (ni dans les types TS).
        if isinstance(data, dict):
            nulls = sorted(str(key) for key, value in data.items() if value is None)
            if nulls:
                raise PydanticCustomError(
                    "null_value",
                    "null interdit, omettre la clé : {keys}",
                    {"keys": ", ".join(nulls)},
                )
        return data


class Example(_Model):
    en: EnglishText
    fr: FrenchText


class Word(_Model):
    id: Identifier
    kind: Literal["word", "phrase"] = Field(
        description="`word` pour un mot seul, `phrase` pour une expression de plusieurs mots."
    )
    en: EnglishText
    fr: FrenchText
    pron: NonEmpty | None = Field(
        default=None,
        description=(
            "Prononciation approchée, écrite pour l'accent américain ;"
            " obligatoire en débutant et en intermédiaire."
        ),
    )
    example: Example
    form: WordForm | None = None
    homophones: Homophones | None = None


class Role(_Model):
    id: Identifier
    name: CharacterName | None = Field(
        default=None, description="Nom affiché ; absent pour l'apprenant (prénom du profil)."
    )
    learner: bool = False


class Choice(_Model):
    """Réplique que l'apprenant choisit et dit, puis saut vers la ligne `next`."""

    en: GappedEnglishText
    fr: FrenchText
    next: Identifier = Field(description="Identifiant de la ligne qui suit ce choix.")


class Line(_Model):
    id: Identifier
    role: Identifier
    en: GappedEnglishText = Field(description="Texte anglais ; un trou se marque `[mot]`.")
    fr: FrenchText
    choices: list[Choice] | None = Field(
        default=None,
        min_length=2,
        description="Embranchement : après cette ligne, l'apprenant choisit une réplique.",
    )
    next: Identifier | None = Field(
        default=None, description="Saut vers cette ligne au lieu de la suivante du tableau."
    )
    end: bool = Field(default=False, description="Le dialogue se termine après cette ligne.")
    ending: FrenchText | None = Field(
        default=None,
        description="Quête : nom de la fin atteinte, sur chaque ligne qui termine la quête.",
    )


class Dialogue(_Model):
    id: Identifier
    kind: Literal["scene", "quest"] = Field(
        default="scene",
        description=(
            "`scene` : dialogue à trous ou scène jouée ; `quest` : dialogue de RPG,"
            " roue de trois répliques et fins nommées."
        ),
    )
    title: FrenchText
    setting: FrenchText
    roles: list[Role] = Field(min_length=2)
    lines: list[Line] = Field(min_length=1)


class ChallengeQuestion(_Model):
    en: EnglishText
    fr: FrenchText
    hints: list[EnglishText] = Field(default_factory=list)


class Mission(_Model):
    id: Identifier
    label: FixedFrench
    type: MissionType
    target: int = Field(ge=1)
    dialogue_id: Identifier | None = Field(
        default=None,
        description=(
            "Pour `dialogue_completed` et `scene_played` : le dialogue visé ;"
            " absent, n'importe quel dialogue du thème compte."
        ),
    )


class Sample(_Model):
    """Réponse modèle : aide affichée, et phrase à dire avec « Je l'ai dit »."""

    en: EnglishText
    fr: FrenchText


class ExpectedReply(_Model):
    """Réponse libre de l'apprenant, acceptée par mots-clés plutôt que mot pour mot."""

    keywords: list[KeywordGroup] = Field(
        min_length=1,
        description=(
            "Groupes de mots-clés : la réponse est acceptée si elle contient une variante"
            " de chaque groupe."
        ),
    )
    sample: Sample


class ChainStep(_Model):
    id: Identifier
    speaker: CharacterName = Field(description="Personnage qui pose la question, nom affiché.")
    en: EnglishText = Field(description="Question lue à voix haute.")
    fr: FrenchText
    reply: ExpectedReply


class Chain(_Model):
    """Chaîne question-réponse (BIZ-014) : les questions se suivent dans l'ordre."""

    id: Identifier
    title: FrenchText
    setting: FrenchText
    steps: list[ChainStep] = Field(min_length=1)


class ChatPlayer(_Model):
    id: Identifier
    name: Annotated[str, Field(min_length=1, max_length=20)] = Field(
        description="Pseudo fictif du coéquipier."
    )


class ChatMessage(_Model):
    id: Identifier
    player: Identifier = Field(description="Coéquipier qui envoie le message.")
    en: EnglishText
    fr: FrenchText
    delay_ms: int = Field(
        ge=0,
        le=MAX_CHAT_DELAY_MS,
        description="Attente avant ce message, après le message ou la réponse précédente.",
    )
    # Présente, le chat attend la réponse de l'apprenant après ce message. Sans description
    # de champ : elle ferait générer un second type `ExpectedReply1` côté TypeScript.
    reply: ExpectedReply | None = None


class ChatScenario(_Model):
    """Scénario de chat de jeu (BIZ-015) : les messages arrivent dans l'ordre du tableau."""

    id: Identifier
    title: FrenchText
    setting: FrenchText
    players: list[ChatPlayer] = Field(min_length=1)
    messages: list[ChatMessage] = Field(min_length=1)


class Slang(_Model):
    """Jargon de jeu, avec sa forme longue : `gg` pour `good game`."""

    id: Identifier
    short: Annotated[str, Field(pattern=r"^[a-z]+$")]
    long: EnglishText
    fr: FrenchText
    pron: NonEmpty = Field(description="Prononciation approchée de la forme courte.")


class CouchMission(_Model):
    """Mission canapé (BIZ-013) : la carte tire ses phrases dans `phrases`."""

    activity: FrenchText = Field(description="Activité à deux pendant laquelle placer les phrases.")
    phrases: list[Identifier] = Field(
        min_length=COUCH_CARD_SIZE, description="Identifiants de mots du thème."
    )


class SpeechFix(_Model):
    """Correction de prononciation pour le générateur audio ; le texte affiché ne change pas."""

    match: FixedEnglish = Field(
        description="Mot ou expression à corriger, entier, sans tenir compte de la casse."
    )
    say: FixedEnglish = Field(
        description="Ce que la voix doit dire à la place : orthographe phonétique en anglais."
    )


class ThemeLevel(_Model):
    """Contenu d'un niveau d'un thème : mots, dialogues, défi, missions, activités bonus."""

    words: list[Word] = Field(min_length=1)
    dialogues: list[Dialogue]
    challenge: list[ChallengeQuestion]
    missions: list[Mission]
    chains: list[Chain] = Field(default_factory=list)
    chats: list[ChatScenario] = Field(default_factory=list)
    slang: list[Slang] = Field(default_factory=list)
    couch_mission: CouchMission | None = None


class ThemeLevels(_Model):
    """Un bloc par niveau ; un niveau pas encore écrit s'omet."""

    beginner: ThemeLevel | None = None
    intermediate: ThemeLevel | None = None
    advanced: ThemeLevel | None = None


class Theme(_Model):
    schema_version: Literal[2] = Field(description="Version du format ; voir SCHEMA_VERSION.")
    id: Identifier
    title: FixedFrench
    tagline: Tagline | None = Field(
        default=None,
        description="Accroche en français : ce qu'on saura faire, en une phrase courte.",
    )
    emoji: NonEmpty
    tags: list[NonEmpty] = Field(description="Étiquettes libres, pour filtrer le catalogue.")
    levels: ThemeLevels = Field(description="Contenu par niveau ; au moins un niveau.")
    speech_fixes: list[SpeechFix] = Field(
        default_factory=list,
        description=(
            "Corrections de prononciation, lues seulement par le générateur audio"
            " (scripts/generate_audio.py) ; elles valent pour tous les niveaux."
        ),
    )

    def present_levels(self) -> list[tuple[LevelId, ThemeLevel]]:
        """Niveaux écrits, du plus facile au plus difficile."""
        present: list[tuple[LevelId, ThemeLevel]] = []
        for level_id in LEVELS:
            level = getattr(self.levels, level_id)
            if level is not None:
                present.append((level_id, level))
        return present

    @model_validator(mode="after")
    def _check_rules(self) -> Theme:
        issues = theme_issues(self)
        if issues:
            raise PydanticCustomError(
                "content_rules",
                "{summary}",
                {"summary": "\n".join(f"{path} : {msg}" for path, msg in issues), "issues": issues},
            )
        return self


class _ThemeJsonSchema(GenerateJsonSchema):
    """JSON Schema pensé pour la génération des types TypeScript.

    Sans titre par champ (sinon un alias `Id1`, `En2`… par propriété),
    et sans `null` pour les champs facultatifs, qui s'omettent.
    """

    def field_title_should_be_set(self, schema: Any) -> bool:
        return False

    def nullable_schema(self, schema: core_schema.NullableSchema) -> JsonSchemaValue:
        return self.generate_inner(schema["schema"])

    def default_schema(self, schema: core_schema.WithDefaultSchema) -> JsonSchemaValue:
        json_schema = super().default_schema(schema)
        if json_schema.get("default") is None:
            json_schema.pop("default", None)
        return json_schema


def theme_json_schema() -> dict[str, Any]:
    """JSON Schema d'un thème, tel que l'exporte `scripts/export_theme_schema.py`."""
    return Theme.model_json_schema(by_alias=True, schema_generator=_ThemeJsonSchema)


# ── Règles de contenu ────────────────────────────────────────────────────────

Issue = tuple[str, str]


def _duplicates(ids: list[str], path: str, issues: list[Issue]) -> None:
    seen: set[str] = set()
    for i, value in enumerate(ids):
        if value in seen:
            issues.append((f"{path}[{i}].id", f"identifiant « {value} » en double"))
        seen.add(value)


class _SpokenWord(Protocol):
    """Mot d'un thème ou du dictionnaire, que l'apprenant dit dans sa phrase d'exemple."""

    @property
    def en(self) -> str: ...
    @property
    def form(self) -> str | None: ...
    @property
    def example(self) -> Example: ...


def occurrences(form: str, text: str) -> int:
    """Nombre de fois où `form` apparaît dans `text`, en mots entiers, sans égard à la casse."""
    pattern = rf"(?<![\w'’-]){re.escape(form)}(?![\w'’-])"
    return len(re.findall(pattern, text, re.IGNORECASE))


def form_issues(word: _SpokenWord) -> list[Issue]:
    """L'apprenant dit la phrase et doit y dire le mot : on doit savoir où il est."""
    text = word.example.en
    if word.form is None:
        count = occurrences(word.en, text)
        if count != 1:
            return [("form", f"« {word.en} » apparaît {count} fois dans « {text} » : forme à dire")]
    elif occurrences(word.en, text) == 1:
        return [("form", f"inutile : « {word.en} » est déjà dans « {text} »")]
    elif (count := occurrences(word.form, text)) != 1:
        return [("form", f"« {word.form} » apparaît {count} fois dans « {text} », pas une seule")]
    return []


def _plain_words(text: str) -> list[str]:
    """Mots d'un texte, en minuscules et sans accent ; pas les lettres seules (« l' », « s' »)."""
    decomposed = unicodedata.normalize("NFD", text.lower())
    return re.findall(r"[a-z]{2,}", "".join(c for c in decomposed if not unicodedata.combining(c)))


def given_away(en: str, fr: str) -> list[str]:
    """Mots de `fr` qui donnent `en` : le mot anglais, ou un verbe francisé (« nerfer »)."""
    answer = set(_plain_words(en)) - _SMALL_WORDS
    borrowed = answer | {word.removesuffix("e") + "er" for word in answer}
    return sorted(set(_plain_words(fr)) & borrowed - FRENCH_WORDS)


def _successors(dialogue: Dialogue, index: dict[str, int], i: int) -> list[int]:
    line = dialogue.lines[i]
    if line.choices:
        return [index[c.next] for c in line.choices if c.next in index]
    if line.next is not None:
        return [index[line.next]] if line.next in index else []
    if line.end or i + 1 == len(dialogue.lines):
        return []
    return [i + 1]


def _dialogue_issues(dialogue: Dialogue, path: str) -> list[Issue]:
    issues: list[Issue] = []
    quest = dialogue.kind == "quest"

    _duplicates([r.id for r in dialogue.roles], f"{path}.roles", issues)
    learners = [i for i, r in enumerate(dialogue.roles) if r.learner]
    if len(learners) != 1:
        issues.append((f"{path}.roles", f"il faut un seul rôle learner, il y en a {len(learners)}"))
    for i, role in enumerate(dialogue.roles):
        role_path = f"{path}.roles[{i}]"
        if role.learner and role.id != LEARNER_ROLE_ID:
            issues.append((f"{role_path}.id", f"le rôle learner s'appelle « {LEARNER_ROLE_ID} »"))
        if role.learner and role.name is not None:
            issues.append(
                (f"{role_path}.name", "le rôle learner n'a pas de nom (il vient du profil)")
            )
        if not role.learner and role.name is None:
            issues.append((f"{role_path}.name", "un personnage a un nom"))

    _duplicates([line.id for line in dialogue.lines], f"{path}.lines", issues)
    role_ids = {r.id for r in dialogue.roles}
    index = {line.id: i for i, line in enumerate(dialogue.lines)}
    for i, line in enumerate(dialogue.lines):
        line_path = f"{path}.lines[{i}]"
        if line.role not in role_ids:
            issues.append((f"{line_path}.role", f"rôle « {line.role} » absent de roles"))
        if line.choices and (line.next is not None or line.end):
            issues.append((line_path, "une ligne à choices ne porte ni next ni end"))
        if line.next is not None and line.end:
            issues.append((line_path, "next et end s'excluent"))
        if line.next is not None and line.next not in index:
            issues.append((f"{line_path}.next", f"ligne « {line.next} » introuvable"))
        for j, choice in enumerate(line.choices or []):
            if choice.next not in index:
                issues.append(
                    (f"{line_path}.choices[{j}].next", f"ligne « {choice.next} » introuvable")
                )
        if quest and line.choices and len(line.choices) != QUEST_CHOICES:
            issues.append(
                (
                    f"{line_path}.choices",
                    f"la roue d'une quête porte {QUEST_CHOICES} répliques, pas {len(line.choices)}",
                )
            )
        if line.ending is not None and not quest:
            issues.append((f"{line_path}.ending", "ending ne sert qu'aux quêtes"))
    if quest and not any(line.choices for line in dialogue.lines):
        issues.append((f"{path}.lines", "une quête propose au moins une roue de choix"))
    if issues:
        # Le parcours suppose des références valides.
        return issues

    # Parcours : chaque ligne est atteignable depuis la première et mène à une fin.
    count = len(dialogue.lines)
    successors = [_successors(dialogue, index, i) for i in range(count)]
    reachable = {0}
    queue = deque([0])
    while queue:
        for nxt in successors[queue.popleft()]:
            if nxt not in reachable:
                reachable.add(nxt)
                queue.append(nxt)
    predecessors: list[list[int]] = [[] for _ in range(count)]
    for i, nexts in enumerate(successors):
        for nxt in nexts:
            predecessors[nxt].append(i)
    ends = [i for i in range(count) if not successors[i]]
    reaches_end = set(ends)
    queue = deque(ends)
    while queue:
        for prev in predecessors[queue.popleft()]:
            if prev not in reaches_end:
                reaches_end.add(prev)
                queue.append(prev)
    for i, line in enumerate(dialogue.lines):
        line_path = f"{path}.lines[{i}]"
        if quest and not successors[i] and line.ending is None:
            issues.append((f"{line_path}.ending", "une fin de quête porte son nom dans ending"))
        if successors[i] and line.ending is not None:
            issues.append((f"{line_path}.ending", "ending ne va que sur une ligne qui termine"))
        if i not in reachable:
            issues.append((f"{path}.lines[{i}]", f"ligne « {line.id} » jamais atteinte"))
        elif i not in reaches_end:
            issues.append(
                (f"{path}.lines[{i}]", f"ligne « {line.id} » prise dans une boucle sans fin")
            )
    return issues


def _chat_issues(chat: ChatScenario, path: str) -> list[Issue]:
    issues: list[Issue] = []
    _duplicates([p.id for p in chat.players], f"{path}.players", issues)
    _duplicates([m.id for m in chat.messages], f"{path}.messages", issues)
    players = {p.id for p in chat.players}
    for i, player in enumerate(chat.players):
        if player.id == LEARNER_ROLE_ID:
            issues.append(
                (
                    f"{path}.players[{i}].id",
                    f"« {LEARNER_ROLE_ID} » est l'apprenant, pas un coéquipier",
                )
            )
    for i, message in enumerate(chat.messages):
        if message.player not in players:
            issues.append(
                (f"{path}.messages[{i}].player", f"joueur « {message.player} » absent de players")
            )
    if not any(m.reply for m in chat.messages):
        issues.append((f"{path}.messages", "un chat attend au moins une réponse"))
    return issues


def _level_issues(level: ThemeLevel, level_id: str, path: str) -> list[Issue]:
    """Règles internes à un niveau ; `path` préfixe chaque chemin (`levels.beginner`)."""
    issues: list[Issue] = []
    if level_id in PRON_REQUIRED_LEVELS:
        for i, word in enumerate(level.words):
            if word.pron is None:
                issues.append(
                    (f"{path}.words[{i}].pron", f"prononciation obligatoire au niveau {level_id}")
                )
    for i, word in enumerate(level.words):
        word_path = f"{path}.words[{i}]"
        issues.extend((f"{word_path}.{field}", message) for field, message in form_issues(word))
        for given in given_away(word.en, word.fr):
            issues.append(
                (
                    f"{word_path}.fr",
                    f"« {given} » donne la réponse « {word.en} » : écrire une définition,"
                    " ou l'ajouter à FRENCH_WORDS si c'est un mot français courant",
                )
            )
    for i, dialogue in enumerate(level.dialogues):
        issues.extend(_dialogue_issues(dialogue, f"{path}.dialogues[{i}]"))

    dialogue_ids = {d.id for d in level.dialogues}
    for i, mission in enumerate(level.missions):
        if mission.dialogue_id is None:
            continue
        mission_path = f"{path}.missions[{i}].dialogueId"
        if mission.type not in DIALOGUE_MISSION_TYPES:
            issues.append((mission_path, f"une mission {mission.type} ne vise pas de dialogue"))
        elif mission.dialogue_id not in dialogue_ids:
            issues.append((mission_path, f"dialogue « {mission.dialogue_id} » introuvable"))

    for i, chain in enumerate(level.chains):
        _duplicates([s.id for s in chain.steps], f"{path}.chains[{i}].steps", issues)
    for i, chat in enumerate(level.chats):
        issues.extend(_chat_issues(chat, f"{path}.chats[{i}]"))
    _duplicates([s.id for s in level.slang], f"{path}.slang", issues)
    seen_short: set[str] = set()
    for i, slang in enumerate(level.slang):
        if slang.short in seen_short:
            issues.append((f"{path}.slang[{i}].short", f"forme courte « {slang.short} » en double"))
        seen_short.add(slang.short)

    if level.couch_mission is not None:
        word_ids = {w.id for w in level.words}
        seen: set[str] = set()
        for i, phrase in enumerate(level.couch_mission.phrases):
            phrase_path = f"{path}.couchMission.phrases[{i}]"
            if phrase in seen:
                issues.append((phrase_path, f"phrase « {phrase} » en double"))
            elif phrase not in word_ids:
                issues.append((phrase_path, f"mot « {phrase} » absent de words"))
            seen.add(phrase)
    return issues


# Listes dont les identifiants sont uniques dans tout le thème, tous niveaux confondus :
# le journal d'événements les cite par thème et identifiant, sans niveau.
_THEME_WIDE_IDS = ("words", "dialogues", "missions", "chains", "chats")


def theme_issues(theme: Theme) -> list[Issue]:
    """Règles qui dépassent les types ; chaque problème porte le chemin du champ."""
    issues: list[Issue] = []
    levels = theme.present_levels()
    if not levels:
        issues.append(("levels", "un thème a au moins un niveau"))

    first_seen: dict[tuple[str, str], str] = {}
    for level_id, level in levels:
        path = f"levels.{level_id}"
        for key in _THEME_WIDE_IDS:
            for i, item in enumerate(getattr(level, key)):
                item_path = f"{path}.{key}[{i}]"
                previous = first_seen.get((key, item.id))
                if previous is not None:
                    issues.append(
                        (f"{item_path}.id", f"identifiant « {item.id} » en double ({previous})")
                    )
                else:
                    first_seen[(key, item.id)] = item_path
        issues.extend(_level_issues(level, level_id, path))

    if theme.speech_fixes:
        texts = [speech_key(t) for t in english_texts(theme.model_dump(by_alias=True))]
        for i, fix in enumerate(theme.speech_fixes):
            pattern = fix_pattern(fix.match)
            if not any(pattern.search(text) for text in texts):
                issues.append(
                    (f"speechFixes[{i}].match", f"« {fix.match} » ne figure dans aucun texte")
                )
    return issues
