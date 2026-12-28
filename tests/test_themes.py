"""Schéma des thèmes : les vrais thèmes passent, chaque règle a son cas d'échec."""

from __future__ import annotations

import copy
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from backend.content.schema import given_away, theme_json_schema
from backend.content.validate import main, validate_file, validate_paths

ROOT = Path(__file__).resolve().parent.parent
THEMES_DIR = ROOT / "content" / "themes"
FIXTURES = Path(__file__).resolve().parent / "fixtures" / "themes"
SCHEMA_FILE = ROOT / "content" / "theme.schema.json"

Data = dict[str, Any]


def _load(name: str) -> Data:
    data: Data = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    return data


def _write(tmp_path: Path, data: Data, name: str | None = None) -> Path:
    file = tmp_path / f"{name or data['id']}.json"
    file.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return file


@pytest.mark.parametrize("file", sorted(THEMES_DIR.glob("*.json")), ids=lambda f: f.stem)
def test_real_themes_are_valid(file: Path) -> None:
    assert validate_file(file) == []


@pytest.mark.parametrize("file", sorted(THEMES_DIR.glob("*.json")), ids=lambda f: f.stem)
def test_real_themes_have_a_tagline(file: Path) -> None:
    assert json.loads(file.read_text(encoding="utf-8")).get("tagline")


def test_tagline_is_optional(tmp_path: Path) -> None:
    data = _load("minimal")
    data.pop("tagline", None)
    assert validate_file(_write(tmp_path, data)) == []


@pytest.mark.parametrize("tagline", ["", "x" * 81, "Parler à {callsign}"])
def test_tagline_is_short_and_plain(tmp_path: Path, tagline: str) -> None:
    data = _load("minimal") | {"tagline": tagline}
    errors = validate_file(_write(tmp_path, data))
    assert any("tagline" in str(error) for error in errors)


def test_four_real_themes() -> None:
    assert len(list(THEMES_DIR.glob("*.json"))) >= 4


@pytest.mark.parametrize("name", ["minimal", "branching", "bonus"])
def test_valid_fixtures(tmp_path: Path, name: str) -> None:
    assert validate_file(_write(tmp_path, _load(name))) == []


def _level(d: Data) -> Data:
    """Bloc débutant du thème : les fixtures n'ont que ce niveau."""
    level: Data = d["levels"]["beginner"]
    return level


def _dialogue(d: Data) -> Data:
    dialogue: Data = _level(d)["dialogues"][0]
    return dialogue


def _set(path: list[str | int], value: Any) -> Callable[[Data], None]:
    def mutate(d: Data) -> None:
        target: Any = d
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value

    return mutate


def _word(en: str, fr: str, **changes: Any) -> Data:
    example = {"en": "Hello!", "fr": "Bonjour !"}
    return {
        "id": "w",
        "kind": "word",
        "en": en,
        "fr": fr,
        "pron": "x",
        "example": example,
        **changes,
    }


def _append_word_copy(d: Data) -> None:
    _level(d)["words"].append(copy.deepcopy(_level(d)["words"][0]))


def _two_learners(d: Data) -> None:
    _dialogue(d)["roles"][0] = {"id": "friend", "learner": True}


def _loop(d: Data) -> None:
    # Les deux lignes se renvoient l'une à l'autre : aucune fin possible.
    lines = _dialogue(d)["lines"]
    lines[0]["next"] = "l2"
    lines[1]["next"] = "l1"


def _unreachable(d: Data) -> None:
    lines = _dialogue(d)["lines"]
    lines[0]["end"] = True


def _choices_and_next(d: Data) -> None:
    line = _dialogue(d)["lines"][0]
    line["next"] = "l2"
    line["choices"] = [
        {"en": "Yes.", "fr": "Oui.", "next": "l2"},
        {"en": "No.", "fr": "Non.", "next": "l2"},
    ]


def _useless_fix(d: Data) -> None:
    d["speechFixes"] = [{"match": "spaceship", "say": "spayce ship"}]


# (cas, mutation du thème minimal, chemin attendu, extrait du message)
CASES: list[tuple[str, Callable[[Data], None], str, str]] = [
    ("clé inconnue", _set(["colour"], "red"), "colour", "Extra inputs"),
    (
        "correction de prononciation qui ne sert à rien",
        _useless_fix,
        "speechFixes[0].match",
        "ne figure dans aucun texte",
    ),
    (
        "marqueur inconnu dans un texte anglais",
        _set(["levels", "beginner", "words", 0, "example", "en"], "Roger, {callsing} one."),
        "levels.beginner.words[0].example.en",
        "autre que {callsign}",
    ),
    (
        "marqueur inconnu dans un texte français",
        _set(["levels", "beginner", "words", 0, "example", "fr"], "Reçu, {callsing} 1."),
        "levels.beginner.words[0].example.fr",
        "exactement trois formes",
    ),
    (
        "marqueur inconnu dans un nom de personnage",
        _set(["levels", "beginner", "dialogues", 0, "roles", 0, "name"], "{callsing} two"),
        "levels.beginner.dialogues[0].roles[0].name",
        "autre que {callsign}",
    ),
    (
        "indicatif dans le titre du thème",
        _set(["title"], "La patrouille {callsign}"),
        "title",
        "pas de {callsign} ici",
    ),
    (
        "indicatif dans une mission",
        _set(["levels", "beginner", "missions", 0, "label"], "Vole avec {callsign}"),
        "levels.beginner.missions[0].label",
        "pas de {callsign} ici",
    ),
    (
        "null au lieu d'omettre la clé",
        _set(["levels", "beginner", "dialogues", 0, "roles", 0, "name"], None),
        "levels.beginner.dialogues[0].roles[0]",
        "null interdit",
    ),
    ("version inconnue", _set(["schemaVersion"], 1), "schemaVersion", "Input should be 2"),
    (
        "identifiant mal formé",
        _set(["levels", "beginner", "words", 0, "id"], "Hello World"),
        "levels.beginner.words[0].id",
        "pattern",
    ),
    (
        "mot absent de sa phrase",
        _set(["levels", "beginner", "words", 0, "en"], "hi"),
        "levels.beginner.words[0].form",
        "apparaît 0 fois",
    ),
    (
        "forme absente de la phrase",
        _set(["levels", "beginner", "words", 0], _word("greet", "saluer", form="greeted")),
        "levels.beginner.words[0].form",
        "pas une seule",
    ),
    (
        "traduction qui donne la réponse",
        _set(["levels", "beginner", "words", 0, "fr"], "hello, bonjour"),
        "levels.beginner.words[0].fr",
        "« hello » donne la réponse",
    ),
    ("id de mot en double", _append_word_copy, "levels.beginner.words[2].id", "en double"),
    (
        "id de ligne en double",
        _set(["levels", "beginner", "dialogues", 0, "lines", 1, "id"], "l1"),
        "levels.beginner.dialogues[0].lines[1].id",
        "en double",
    ),
    (
        "trou vide",
        _set(["levels", "beginner", "dialogues", 0, "lines", 0, "en"], "Say [ ]!"),
        "levels.beginner.dialogues[0].lines[0].en",
        "trou vide",
    ),
    (
        "trou avec espace au bord",
        _set(["levels", "beginner", "dialogues", 0, "lines", 0, "en"], "Say [ hello]!"),
        "levels.beginner.dialogues[0].lines[0].en",
        "espace au bord",
    ),
    (
        "trou non fermé",
        _set(["levels", "beginner", "dialogues", 0, "lines", 0, "en"], "Say [hello!"),
        "levels.beginner.dialogues[0].lines[0].en",
        "sans fermant",
    ),
    (
        "trou imbriqué",
        _set(["levels", "beginner", "dialogues", 0, "lines", 0, "en"], "Say [he[llo]]!"),
        "levels.beginner.dialogues[0].lines[0].en",
        "imbriqué",
    ),
    (
        "trou hors réplique",
        _set(["levels", "beginner", "words", 0, "example", "en"], "[Hello]!"),
        "levels.beginner.words[0].example.en",
        "répliques",
    ),
    (
        "rôle non déclaré",
        _set(["levels", "beginner", "dialogues", 0, "lines", 0, "role"], "stranger"),
        "levels.beginner.dialogues[0].lines[0].role",
        "absent de roles",
    ),
    (
        "deux rôles learner",
        _two_learners,
        "levels.beginner.dialogues[0].roles",
        "un seul rôle learner",
    ),
    (
        "learner mal nommé",
        _set(["levels", "beginner", "dialogues", 0, "roles", 1, "id"], "me"),
        "levels.beginner.dialogues[0].roles[1].id",
        "« you »",
    ),
    (
        "cible de next introuvable",
        _set(["levels", "beginner", "dialogues", 0, "lines", 0, "next"], "nowhere"),
        "levels.beginner.dialogues[0].lines[0].next",
        "introuvable",
    ),
    (
        "choices et next",
        _choices_and_next,
        "levels.beginner.dialogues[0].lines[0]",
        "ni next ni end",
    ),
    ("boucle sans fin", _loop, "levels.beginner.dialogues[0].lines[0]", "boucle sans fin"),
    (
        "ligne jamais atteinte",
        _unreachable,
        "levels.beginner.dialogues[0].lines[1]",
        "jamais atteinte",
    ),
    (
        "groupe à deux formes",
        _set(["levels", "beginner", "words", 1, "fr"], "{prêt|prête}"),
        "levels.beginner.words[1].fr",
        "trois formes",
    ),
    (
        "groupe à forme vide",
        _set(["levels", "beginner", "words", 1, "fr"], "{prêt||prêt·e}"),
        "levels.beginner.words[1].fr",
        "trois formes",
    ),
    (
        "accolade non fermée",
        _set(["levels", "beginner", "words", 1, "fr"], "{prêt|prête|prêt·e"),
        "levels.beginner.words[1].fr",
        "sans fermante",
    ),
    (
        "accolade non ouverte",
        _set(["levels", "beginner", "words", 1, "fr"], "prêt}"),
        "levels.beginner.words[1].fr",
        "sans ouvrante",
    ),
    (
        "groupe imbriqué",
        _set(["levels", "beginner", "words", 1, "fr"], "{a|{b|c|d}|e}"),
        "levels.beginner.words[1].fr",
        "imbriqué",
    ),
    (
        "groupe dans l'anglais",
        _set(["levels", "beginner", "challenge", 0, "en"], "Are you {ready|ready|ready}?"),
        "levels.beginner.challenge[0].en",
        "texte anglais",
    ),
    (
        "dialogueId introuvable",
        _set(["levels", "beginner", "missions", 1, "dialogueId"], "nowhere"),
        "levels.beginner.missions[1].dialogueId",
        "introuvable",
    ),
    (
        "dialogueId sur une mission de mots",
        _set(["levels", "beginner", "missions", 0, "dialogueId"], "greeting"),
        "levels.beginner.missions[0].dialogueId",
        "ne vise pas de dialogue",
    ),
    (
        "type de mission inconnu",
        _set(["levels", "beginner", "missions", 0, "type"], "words_written"),
        "levels.beginner.missions[0].type",
        "words_said",
    ),
]


def _quest(d: Data) -> Data:
    quest: Data = _level(d)["dialogues"][0]
    return quest


def _two_choices(d: Data) -> None:
    _quest(d)["lines"][0]["choices"].pop()


def _quest_without_wheel(d: Data) -> None:
    lines = _quest(d)["lines"]
    del lines[0]["choices"]
    lines[0]["next"] = "open"
    del lines[2]


def _ending_missing(d: Data) -> None:
    del _quest(d)["lines"][2]["ending"]


def _ending_on_scene(d: Data) -> None:
    _quest(d)["kind"] = "scene"


def _ending_not_terminal(d: Data) -> None:
    del _quest(d)["lines"][1]["end"]


def _chat_without_reply(d: Data) -> None:
    for message in _level(d)["chats"][0]["messages"]:
        del message["reply"]


def _second_slang_gg(d: Data) -> None:
    _level(d)["slang"].append({**_level(d)["slang"][0], "id": "gg-bis"})


# (cas, mutation du thème bonus, chemin attendu, extrait du message)
BONUS_CASES: list[tuple[str, Callable[[Data], None], str, str]] = [
    (
        "roue de deux répliques",
        _two_choices,
        "levels.beginner.dialogues[0].lines[0].choices",
        "3 répliques",
    ),
    (
        "quête sans roue",
        _quest_without_wheel,
        "levels.beginner.dialogues[0].lines",
        "roue de choix",
    ),
    (
        "fin de quête sans nom",
        _ending_missing,
        "levels.beginner.dialogues[0].lines[2].ending",
        "porte son nom",
    ),
    (
        "ending hors quête",
        _ending_on_scene,
        "levels.beginner.dialogues[0].lines[1].ending",
        "qu'aux quêtes",
    ),
    (
        "ending sur une ligne qui continue",
        _ending_not_terminal,
        "levels.beginner.dialogues[0].lines[1].ending",
        "qui termine",
    ),
    (
        "kind inconnu",
        _set(["levels", "beginner", "dialogues", 0, "kind"], "battle"),
        "levels.beginner.dialogues[0].kind",
        "scene",
    ),
    (
        "mot-clé non normalisé",
        _set(["levels", "beginner", "chains", 0, "steps", 0, "reply", "keywords", 0, 0], "Hotel!"),
        "levels.beginner.chains[0].steps[0].reply.keywords[0][0]",
        "pattern",
    ),
    (
        "groupe de mots-clés vide",
        _set(["levels", "beginner", "chains", 0, "steps", 0, "reply", "keywords", 0], []),
        "levels.beginner.chains[0].steps[0].reply.keywords[0]",
        "at least 1",
    ),
    (
        "réponse sans mot-clé",
        _set(["levels", "beginner", "chains", 0, "steps", 0, "reply", "keywords"], []),
        "levels.beginner.chains[0].steps[0].reply.keywords",
        "at least 1",
    ),
    (
        "chaîne sans question",
        _set(["levels", "beginner", "chains", 0, "steps"], []),
        "levels.beginner.chains[0].steps",
        "at least 1",
    ),
    (
        "id d'étape en double",
        _set(["levels", "beginner", "chains", 0, "steps", 1, "id"], "where"),
        "levels.beginner.chains[0].steps[1].id",
        "en double",
    ),
    (
        "joueur inconnu",
        _set(["levels", "beginner", "chats", 0, "messages", 1, "player"], "ghost"),
        "levels.beginner.chats[0].messages[1].player",
        "absent de players",
    ),
    (
        "joueur nommé you",
        _set(["levels", "beginner", "chats", 0, "players", 0, "id"], "you"),
        "levels.beginner.chats[0].players[0].id",
        "apprenant",
    ),
    (
        "chat sans réponse",
        _chat_without_reply,
        "levels.beginner.chats[0].messages",
        "au moins une réponse",
    ),
    (
        "délai trop long",
        _set(["levels", "beginner", "chats", 0, "messages", 1, "delayMs"], 60_000),
        "levels.beginner.chats[0].messages[1].delayMs",
        "less than or equal",
    ),
    (
        "pseudo trop long",
        _set(["levels", "beginner", "chats", 0, "players", 0, "name"], "x" * 21),
        "levels.beginner.chats[0].players[0].name",
        "at most 20",
    ),
    ("forme courte en double", _second_slang_gg, "levels.beginner.slang[1].short", "en double"),
    (
        "forme courte avec espace",
        _set(["levels", "beginner", "slang", 0, "short"], "g g"),
        "levels.beginner.slang[0].short",
        "pattern",
    ),
    (
        "phrase canapé inconnue",
        _set(["levels", "beginner", "couchMission", "phrases", 4], "sword"),
        "levels.beginner.couchMission.phrases[4]",
        "absent de words",
    ),
    (
        "phrase canapé en double",
        _set(["levels", "beginner", "couchMission", "phrases", 4], "hello"),
        "levels.beginner.couchMission.phrases[4]",
        "en double",
    ),
    (
        "carte canapé trop courte",
        _set(["levels", "beginner", "couchMission", "phrases"], ["hello", "taxi"]),
        "levels.beginner.couchMission.phrases",
        "at least 5",
    ),
]


def _assert_problem(file: Path, path: str, excerpt: str) -> None:
    problems = validate_file(file)
    prefix = f"{file}: {path}: "
    matching = [p for p in problems if p.startswith(prefix)]
    assert matching, f"aucun problème sur {path} : {problems}"
    assert any(excerpt in p for p in matching), matching


@pytest.mark.parametrize(
    ("mutate", "path", "excerpt"),
    [case[1:] for case in BONUS_CASES],
    ids=[case[0] for case in BONUS_CASES],
)
def test_invalid_bonus_content_names_file_and_field(
    tmp_path: Path, mutate: Callable[[Data], None], path: str, excerpt: str
) -> None:
    data = _load("bonus")
    mutate(data)
    _assert_problem(_write(tmp_path, data), path, excerpt)


def test_bonus_fields_are_optional() -> None:
    """Un niveau sans activité bonus les omet."""
    data = _load("minimal")
    for key in ("chains", "chats", "slang", "couchMission"):
        assert key not in _level(data)


@pytest.mark.parametrize(
    ("mutate", "path", "excerpt"),
    [case[1:] for case in CASES],
    ids=[case[0] for case in CASES],
)
def test_invalid_theme_names_file_and_field(
    tmp_path: Path, mutate: Callable[[Data], None], path: str, excerpt: str
) -> None:
    data = _load("minimal")
    mutate(data)
    file = _write(tmp_path, data)

    problems = validate_file(file)

    prefix = f"{file}: {path}: "
    matching = [p for p in problems if p.startswith(prefix)]
    assert matching, f"aucun problème sur {path} : {problems}"
    assert any(excerpt in p for p in matching), matching


@pytest.mark.parametrize(
    ("en", "fr", "expected"),
    [
        ("group", "group : des avions proches", ["group"]),
        ("nice loot!", "joli loot !", ["loot"]),
        # Un verbe francisé donne la réponse autant que le mot
        ("to nerf", "nerfer, affaiblir", ["nerfer"]),
        ("to kite", "kiter un monstre", ["kiter"]),
        # Mots français, accent ou non, et petits mots
        ("bus", "bus", []),
        ("hotel", "hôtel", []),
        ("could you tell me…?", "pourriez-vous me dire… ?", []),
        ("let's warm up", "on s'échauffe", []),
        ("group", "des avions proches les uns des autres", []),
    ],
)
def test_translation_does_not_give_the_answer(en: str, fr: str, expected: list[str]) -> None:
    assert given_away(en, fr) == expected


def test_a_repeated_word_can_take_a_longer_form(tmp_path: Path) -> None:
    data = _load("minimal")
    example = {"en": "Two niner niner one.", "fr": "2991."}
    word = _word("niner", "neuf, à la radio", example=example, form="niner niner")
    _level(data)["words"][0] = word
    assert validate_file(_write(tmp_path, data)) == []


def test_callsign_marker_is_allowed_in_texts_and_names(tmp_path: Path) -> None:
    data = _load("minimal")
    word = _level(data)["words"][0]
    word["example"] = {
        "en": f"{word['en']}, {{callsign}} one.",
        "fr": "{Prêt|Prête|{callsign} 1}, {callsign} 1.",
    }
    word.pop("form", None)
    _dialogue(data)["roles"][0]["name"] = "{callsign} two"
    assert validate_file(_write(tmp_path, data)) == []


def test_id_must_match_file_name(tmp_path: Path) -> None:
    file = _write(tmp_path, _load("minimal"), name="other")
    assert validate_file(file) == [
        f"{file}: id: « minimal » ne correspond pas au nom du fichier « other »"
    ]


def test_unreadable_json(tmp_path: Path) -> None:
    file = tmp_path / "broken.json"
    file.write_text("{", encoding="utf-8")
    [problem] = validate_file(file)
    assert problem.startswith(f"{file}: JSON illisible")


def test_cli_exit_codes(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert main([str(THEMES_DIR)]) == 0

    data = _load("minimal")
    _level(data)["words"][1]["fr"] = "{prêt|prête}"
    _write(tmp_path, data)
    assert main([str(tmp_path)]) == 1
    assert "minimal.json: levels.beginner.words[1].fr: " in capsys.readouterr().err


def test_empty_directory(tmp_path: Path) -> None:
    assert validate_paths([tmp_path]) == [f"aucun thème trouvé dans {tmp_path}"]


def test_json_schema_is_up_to_date() -> None:
    """Le JSON Schema commité, d'où sortent les types TypeScript, suit le modèle."""
    expected = theme_json_schema()
    assert json.loads(SCHEMA_FILE.read_text(encoding="utf-8")) == expected, (
        "Schéma périmé : lancer `python scripts/export_theme_schema.py`"
    )


def test_speech_fix_on_a_word_of_the_theme_is_valid(tmp_path: Path) -> None:
    data = _load("minimal")
    # Mot entier, casse ignorée : « Hello! » de l'exemple compte
    data["speechFixes"] = [{"match": "HELLO", "say": "heh low"}]
    assert validate_file(_write(tmp_path, data)) == []


# ── Niveaux (schéma v2) ──────────────────────────────────────────────────────


def _intermediate_copy(data: Data) -> Data:
    """Bloc intermédiaire tiré du débutant, identifiants renommés pour rester uniques."""
    level = copy.deepcopy(_level(data))
    for key in ("words", "dialogues", "missions"):
        for item in level[key]:
            item["id"] = f"{item['id']}-b"
    for mission in level["missions"]:
        if "dialogueId" in mission:
            mission["dialogueId"] = f"{mission['dialogueId']}-b"
    return level


def test_a_theme_can_carry_several_levels(tmp_path: Path) -> None:
    data = _load("minimal")
    data["levels"]["intermediate"] = _intermediate_copy(data)
    assert validate_file(_write(tmp_path, data)) == []


def test_a_level_can_be_missing_but_not_all(tmp_path: Path) -> None:
    data = _load("minimal")
    data["levels"] = {"advanced": data["levels"]["beginner"]}
    assert validate_file(_write(tmp_path, data)) == []
    data["levels"] = {}
    _assert_problem(_write(tmp_path, data), "levels", "au moins un niveau")


def test_unknown_level_is_refused(tmp_path: Path) -> None:
    data = _load("minimal")
    data["levels"]["expert"] = _intermediate_copy(data)
    _assert_problem(_write(tmp_path, data), "levels.expert", "Extra inputs")


@pytest.mark.parametrize("key", ["words", "dialogues", "missions"])
def test_ids_are_unique_across_levels(tmp_path: Path, key: str) -> None:
    """Le journal cite un mot ou un dialogue par thème et identifiant, sans niveau."""
    data = _load("minimal")
    level = _intermediate_copy(data)
    level[key][0]["id"] = _level(data)[key][0]["id"]
    if key == "dialogues":
        for mission in level["missions"]:
            mission.pop("dialogueId", None)
    data["levels"]["intermediate"] = level
    _assert_problem(
        _write(tmp_path, data),
        f"levels.intermediate.{key}[0].id",
        f"en double (levels.beginner.{key}[0])",
    )


@pytest.mark.parametrize(("level_id", "required"), [("intermediate", True), ("advanced", False)])
def test_pron_is_optional_only_in_advanced(tmp_path: Path, level_id: str, required: bool) -> None:
    data = _load("minimal")
    level = _intermediate_copy(data)
    del level["words"][0]["pron"]
    data["levels"][level_id] = level
    file = _write(tmp_path, data)
    if required:
        _assert_problem(file, f"levels.{level_id}.words[0].pron", "prononciation obligatoire")
    else:
        assert validate_file(file) == []


def test_mission_cannot_target_a_dialogue_of_another_level(tmp_path: Path) -> None:
    data = _load("minimal")
    level = _intermediate_copy(data)
    level["missions"][1]["dialogueId"] = _level(data)["dialogues"][0]["id"]
    data["levels"]["intermediate"] = level
    _assert_problem(
        _write(tmp_path, data), "levels.intermediate.missions[1].dialogueId", "introuvable"
    )
