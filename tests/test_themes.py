"""Schéma des thèmes : les vrais thèmes passent, chaque règle a son cas d'échec."""

from __future__ import annotations

import copy
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from backend.content.schema import theme_json_schema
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


def test_four_real_themes() -> None:
    assert len(list(THEMES_DIR.glob("*.json"))) >= 4


@pytest.mark.parametrize("name", ["minimal", "branching", "bonus"])
def test_valid_fixtures(tmp_path: Path, name: str) -> None:
    assert validate_file(_write(tmp_path, _load(name))) == []


def _dialogue(d: Data) -> Data:
    dialogue: Data = d["dialogues"][0]
    return dialogue


def _set(path: list[str | int], value: Any) -> Callable[[Data], None]:
    def mutate(d: Data) -> None:
        target: Any = d
        for key in path[:-1]:
            target = target[key]
        target[path[-1]] = value

    return mutate


def _append_word_copy(d: Data) -> None:
    d["words"].append(copy.deepcopy(d["words"][0]))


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
        "null au lieu d'omettre la clé",
        _set(["dialogues", 0, "roles", 0, "name"], None),
        "dialogues[0].roles[0]",
        "null interdit",
    ),
    ("version inconnue", _set(["schemaVersion"], 2), "schemaVersion", "Input should be 1"),
    ("identifiant mal formé", _set(["words", 0, "id"], "Hello World"), "words[0].id", "pattern"),
    ("id de mot en double", _append_word_copy, "words[2].id", "en double"),
    (
        "id de ligne en double",
        _set(["dialogues", 0, "lines", 1, "id"], "l1"),
        "dialogues[0].lines[1].id",
        "en double",
    ),
    (
        "trou vide",
        _set(["dialogues", 0, "lines", 0, "en"], "Say [ ]!"),
        "dialogues[0].lines[0].en",
        "trou vide",
    ),
    (
        "trou avec espace au bord",
        _set(["dialogues", 0, "lines", 0, "en"], "Say [ hello]!"),
        "dialogues[0].lines[0].en",
        "espace au bord",
    ),
    (
        "trou non fermé",
        _set(["dialogues", 0, "lines", 0, "en"], "Say [hello!"),
        "dialogues[0].lines[0].en",
        "sans fermant",
    ),
    (
        "trou imbriqué",
        _set(["dialogues", 0, "lines", 0, "en"], "Say [he[llo]]!"),
        "dialogues[0].lines[0].en",
        "imbriqué",
    ),
    (
        "trou hors réplique",
        _set(["words", 0, "example", "en"], "[Hello]!"),
        "words[0].example.en",
        "répliques",
    ),
    (
        "rôle non déclaré",
        _set(["dialogues", 0, "lines", 0, "role"], "stranger"),
        "dialogues[0].lines[0].role",
        "absent de roles",
    ),
    ("deux rôles learner", _two_learners, "dialogues[0].roles", "un seul rôle learner"),
    (
        "learner mal nommé",
        _set(["dialogues", 0, "roles", 1, "id"], "me"),
        "dialogues[0].roles[1].id",
        "« you »",
    ),
    (
        "cible de next introuvable",
        _set(["dialogues", 0, "lines", 0, "next"], "nowhere"),
        "dialogues[0].lines[0].next",
        "introuvable",
    ),
    ("choices et next", _choices_and_next, "dialogues[0].lines[0]", "ni next ni end"),
    ("boucle sans fin", _loop, "dialogues[0].lines[0]", "boucle sans fin"),
    ("ligne jamais atteinte", _unreachable, "dialogues[0].lines[1]", "jamais atteinte"),
    (
        "groupe à deux formes",
        _set(["words", 1, "fr"], "{prêt|prête}"),
        "words[1].fr",
        "trois formes",
    ),
    (
        "groupe à forme vide",
        _set(["words", 1, "fr"], "{prêt||prêt·e}"),
        "words[1].fr",
        "trois formes",
    ),
    (
        "accolade non fermée",
        _set(["words", 1, "fr"], "{prêt|prête|prêt·e"),
        "words[1].fr",
        "sans fermante",
    ),
    (
        "accolade non ouverte",
        _set(["words", 1, "fr"], "prêt}"),
        "words[1].fr",
        "sans ouvrante",
    ),
    (
        "groupe imbriqué",
        _set(["words", 1, "fr"], "{a|{b|c|d}|e}"),
        "words[1].fr",
        "imbriqué",
    ),
    (
        "groupe dans l'anglais",
        _set(["challenge", 0, "en"], "Are you {ready|ready|ready}?"),
        "challenge[0].en",
        "texte anglais",
    ),
    (
        "dialogueId introuvable",
        _set(["missions", 1, "dialogueId"], "nowhere"),
        "missions[1].dialogueId",
        "introuvable",
    ),
    (
        "dialogueId sur une mission de mots",
        _set(["missions", 0, "dialogueId"], "greeting"),
        "missions[0].dialogueId",
        "ne vise pas de dialogue",
    ),
    (
        "type de mission inconnu",
        _set(["missions", 0, "type"], "words_written"),
        "missions[0].type",
        "words_said",
    ),
]


def _quest(d: Data) -> Data:
    quest: Data = d["dialogues"][0]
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
    for message in d["chats"][0]["messages"]:
        del message["reply"]


def _second_slang_gg(d: Data) -> None:
    d["slang"].append({**d["slang"][0], "id": "gg-bis"})


# (cas, mutation du thème bonus, chemin attendu, extrait du message)
BONUS_CASES: list[tuple[str, Callable[[Data], None], str, str]] = [
    ("roue de deux répliques", _two_choices, "dialogues[0].lines[0].choices", "3 répliques"),
    ("quête sans roue", _quest_without_wheel, "dialogues[0].lines", "roue de choix"),
    ("fin de quête sans nom", _ending_missing, "dialogues[0].lines[2].ending", "porte son nom"),
    ("ending hors quête", _ending_on_scene, "dialogues[0].lines[1].ending", "qu'aux quêtes"),
    (
        "ending sur une ligne qui continue",
        _ending_not_terminal,
        "dialogues[0].lines[1].ending",
        "qui termine",
    ),
    ("kind inconnu", _set(["dialogues", 0, "kind"], "battle"), "dialogues[0].kind", "scene"),
    (
        "mot-clé non normalisé",
        _set(["chains", 0, "steps", 0, "reply", "keywords", 0, 0], "Hotel!"),
        "chains[0].steps[0].reply.keywords[0][0]",
        "pattern",
    ),
    (
        "groupe de mots-clés vide",
        _set(["chains", 0, "steps", 0, "reply", "keywords", 0], []),
        "chains[0].steps[0].reply.keywords[0]",
        "at least 1",
    ),
    (
        "réponse sans mot-clé",
        _set(["chains", 0, "steps", 0, "reply", "keywords"], []),
        "chains[0].steps[0].reply.keywords",
        "at least 1",
    ),
    (
        "chaîne sans question",
        _set(["chains", 0, "steps"], []),
        "chains[0].steps",
        "at least 1",
    ),
    (
        "id d'étape en double",
        _set(["chains", 0, "steps", 1, "id"], "where"),
        "chains[0].steps[1].id",
        "en double",
    ),
    (
        "joueur inconnu",
        _set(["chats", 0, "messages", 1, "player"], "ghost"),
        "chats[0].messages[1].player",
        "absent de players",
    ),
    (
        "joueur nommé you",
        _set(["chats", 0, "players", 0, "id"], "you"),
        "chats[0].players[0].id",
        "apprenant",
    ),
    ("chat sans réponse", _chat_without_reply, "chats[0].messages", "au moins une réponse"),
    (
        "délai trop long",
        _set(["chats", 0, "messages", 1, "delayMs"], 60_000),
        "chats[0].messages[1].delayMs",
        "less than or equal",
    ),
    (
        "pseudo trop long",
        _set(["chats", 0, "players", 0, "name"], "x" * 21),
        "chats[0].players[0].name",
        "at most 20",
    ),
    ("forme courte en double", _second_slang_gg, "slang[1].short", "en double"),
    (
        "forme courte avec espace",
        _set(["slang", 0, "short"], "g g"),
        "slang[0].short",
        "pattern",
    ),
    (
        "phrase canapé inconnue",
        _set(["couchMission", "phrases", 4], "sword"),
        "couchMission.phrases[4]",
        "absent de words",
    ),
    (
        "phrase canapé en double",
        _set(["couchMission", "phrases", 4], "hello"),
        "couchMission.phrases[4]",
        "en double",
    ),
    (
        "carte canapé trop courte",
        _set(["couchMission", "phrases"], ["hello", "taxi"]),
        "couchMission.phrases",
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
    """Un thème sans activité bonus reste valide en version 1 : pas de montée de version."""
    data = _load("minimal")
    for key in ("chains", "chats", "slang", "couchMission"):
        assert key not in data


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
    data["words"][1]["fr"] = "{prêt|prête}"
    _write(tmp_path, data)
    assert main([str(tmp_path)]) == 1
    assert "minimal.json: words[1].fr: " in capsys.readouterr().err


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
