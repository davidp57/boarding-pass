"""Schéma du dictionnaire : le vrai fichier passe, chaque règle a son cas d'échec."""

from __future__ import annotations

import copy
import json
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest

from backend.content.schema import occurrences
from backend.content.validate import main, validate_file, validate_paths, validate_vocabulary
from backend.content.vocabulary import DICTIONARY_ID, vocabulary_json_schema

ROOT = Path(__file__).resolve().parent.parent
VOCABULARY_FILE = ROOT / "content" / "vocabulary.json"
SCHEMA_FILE = ROOT / "content" / "vocabulary.schema.json"
THEME_FIXTURE = Path(__file__).resolve().parent / "fixtures" / "themes" / "minimal.json"

Data = dict[str, Any]

# Dictionnaire de test, à lui : le vrai fichier grandit sans toucher à ces cas
STANDARD: Data = {
    "id": "dico-thorough",
    "en": "thorough",
    "fr": "minutieux",
    "phonetic": "THEU-rôou",
    "example": {"en": "A thorough check.", "fr": "Une vérification minutieuse."},
    "source": "ngsl",
    "register": "standard",
    "rank": 2154,
    "rarity": 4,
    "pronunciation": {"score": 0.8, "pitfalls": ["th", "silent-letters"]},
}
BRITISH: Data = {
    **STANDARD,
    "id": "dico-quid",
    "en": "quid",
    "fr": "livre sterling",
    "example": {"en": "It costs ten quid.", "fr": "Ça coûte dix livres."},
    "register": "uk",
    "rank": None,
    "rarity": None,
}


def _minimal() -> Data:
    source = {"id": "ngsl", "name": "NGSL", "license": "CC BY-SA 4.0", "url": "https://example.org"}
    return copy.deepcopy({"schemaVersion": 1, "sources": [source], "words": [STANDARD, BRITISH]})


def _write(tmp_path: Path, data: Data) -> Path:
    file = tmp_path / "vocabulary.json"
    file.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return file


def _word(index: int, **changes: Any) -> Callable[[Data], None]:
    def mutate(d: Data) -> None:
        d["words"][index].update(changes)

    return mutate


def _without(key: str) -> Callable[[Data], None]:
    def mutate(d: Data) -> None:
        del d["words"][0][key]

    return mutate


def _duplicate_source(d: Data) -> None:
    d["sources"].append(d["sources"][0])


def _score(value: object) -> Callable[[Data], None]:
    return _word(0, pronunciation={"score": value, "pitfalls": []})


# (cas, mutation, chemin attendu, extrait du message)
CASES: list[tuple[str, Callable[[Data], None], str, str]] = [
    ("identifiant en double", _word(1, id="dico-thorough"), "words[1].id", "en double (words[0])"),
    ("identifiant sans préfixe", _word(0, id="thorough"), "words[0].id", "pattern"),
    ("identifiant en majuscules", _word(0, id="dico-Thorough"), "words[0].id", "pattern"),
    ("palier trop haut", _word(0, rarity=6), "words[0].rarity", "less than or equal to 5"),
    ("palier nul", _word(0, rarity=0), "words[0].rarity", "greater than or equal to 1"),
    ("palier en chaîne", _word(0, rarity="1"), "words[0].rarity", "valid integer"),
    ("rang en booléen", _word(0, rank=True), "words[0].rank", "valid integer"),
    ("score en chaîne", _score("0.7"), "words[0].pronunciation.score", "valid number"),
    ("rang nul", _word(0, rank=0), "words[0].rank", "greater than or equal to 1"),
    ("mot standard sans palier", _word(0, rarity=None), "words[0].rarity", "obligatoire"),
    ("mot standard sans rang", _word(0, rank=None), "words[0].rank", "obligatoire"),
    ("mot familier avec palier", _word(1, rarity=2), "words[1].rarity", "vaut null"),
    ("mot familier avec rang", _word(1, rank=12), "words[1].rank", "vaut null"),
    ("registre inconnu", _word(1, register="slang"), "words[1].register", "Input should be"),
    ("source absente", _word(0, source="oxford"), "words[0].source", "absente de sources"),
    ("source en double", _duplicate_source, "sources[1].id", "en double"),
    ("score au-dessus de 1", _score(1.2), "words[0].pronunciation.score", "less than or equal"),
    ("score négatif", _score(-0.1), "words[0].pronunciation.score", "greater than or equal"),
    ("clé inconnue", _word(0, pron="x"), "words[0].pron", "Extra inputs"),
    ("mot absent de sa phrase", _word(0, en="lip"), "words[0].form", "apparaît 0 fois"),
    ("forme absente de la phrase", _word(0, en="lip", form="lips"), "words[0].form", "pas une"),
    ("forme inutile", _word(0, form="check"), "words[0].form", "inutile"),
    (
        "homophone mal écrit",
        _word(0, homophones=["Tho rough"]),
        "words[0].homophones[0]",
        "pattern",
    ),
    ("accord mal formé", _word(0, fr="{prêt|prête}"), "words[0].fr", "trois formes"),
    ("trou dans un mot", _word(0, en="[thorough]"), "words[0].en", "trous"),
    (
        "correction d'un mot absent",
        lambda d: d.update(speechFixes=[{"match": "Quid", "say": "“quid”"}]),
        "speechFixes[0].match",
        "pas un mot du dictionnaire",
    ),
    (
        "mot corrigé deux fois",
        lambda d: d.update(speechFixes=[{"match": "quid", "say": "“quid”"}] * 2),
        "speechFixes[1].match",
        "déjà corrigé",
    ),
    ("aucun mot", lambda d: d["words"].clear(), "words", "at least 1"),
    ("version inconnue", lambda d: d.update(schemaVersion=2), "schemaVersion", "Input should be"),
    *[
        (f"champ manquant : {key}", _without(key), f"words[0].{key}", "Field required")
        for key in STANDARD
    ],
]


def test_real_vocabulary_is_valid() -> None:
    assert validate_vocabulary(VOCABULARY_FILE) == []


@pytest.mark.parametrize(
    ("form", "text", "expected"),
    [
        ("lips", "My lips are dry.", 1),
        ("fancy", "Fancy a cuppa?", 1),
        ("lip", "My lips are dry.", 0),
        ("all", "Are y'all hungry?", 0),
        ("brainer", "That's a no-brainer!", 0),
        ("the", "The cat is on the table.", 2),
    ],
)
def test_occurrences_are_whole_words(form: str, text: str, expected: int) -> None:
    assert occurrences(form, text) == expected


def test_inflected_form_is_valid(tmp_path: Path) -> None:
    data = _minimal()
    example = {"en": "My lips are dry.", "fr": "J'ai les lèvres sèches."}
    data["words"][0].update(en="lip", form="lips", example=example, homophones=["lipps"])
    assert validate_vocabulary(_write(tmp_path, data)) == []


def test_minimal_vocabulary_is_valid(tmp_path: Path) -> None:
    assert validate_vocabulary(_write(tmp_path, _minimal())) == []


@pytest.mark.parametrize(
    ("mutate", "path", "excerpt"), [c[1:] for c in CASES], ids=[c[0] for c in CASES]
)
def test_invalid_vocabulary_names_the_field(
    tmp_path: Path, mutate: Callable[[Data], None], path: str, excerpt: str
) -> None:
    data = _minimal()
    mutate(data)
    file = _write(tmp_path, data)
    problems = validate_vocabulary(file)
    assert any(p.startswith(f"{file}: {path}: ") and excerpt in p for p in problems), problems


def test_word_id_already_used_by_a_theme(tmp_path: Path) -> None:
    theme = json.loads(THEME_FIXTURE.read_text(encoding="utf-8"))
    theme["levels"]["beginner"]["words"][0]["id"] = "dico-quid"
    (tmp_path / "themes").mkdir()
    (tmp_path / "themes" / "minimal.json").write_text(json.dumps(theme), encoding="utf-8")
    file = _write(tmp_path, _minimal())
    assert validate_vocabulary(file) == [
        f"{file}: words[1].id: identifiant « dico-quid » déjà pris par le thème « {theme['id']} »"
    ]


def test_no_theme_can_take_the_dictionary_id(tmp_path: Path) -> None:
    theme = json.loads(THEME_FIXTURE.read_text(encoding="utf-8"))
    theme["id"] = DICTIONARY_ID
    file = tmp_path / f"{DICTIONARY_ID}.json"
    file.write_text(json.dumps(theme), encoding="utf-8")
    assert any("réservé" in problem for problem in validate_file(file))


def test_cli_reads_vocabulary_json_as_the_dictionary(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    data = _minimal()
    assert main([str(_write(tmp_path, data))]) == 0
    data["words"][0]["rarity"] = 9
    assert main([str(_write(tmp_path, data))]) == 1
    assert "words[0].rarity" in capsys.readouterr().err


def test_missing_file_is_a_problem(tmp_path: Path) -> None:
    assert "JSON illisible" in validate_paths([tmp_path / "vocabulary.json"])[0]


def test_json_schema_is_up_to_date() -> None:
    committed = json.loads(SCHEMA_FILE.read_text(encoding="utf-8"))
    assert committed == vocabulary_json_schema(), "relancer : python scripts/export_theme_schema.py"
