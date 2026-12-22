"""Classement des mots du dictionnaire : rareté, pièges de prononciation, ajout de tranches."""

from __future__ import annotations

import hashlib
import importlib.util
import json
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

ROOT = Path(__file__).resolve().parent.parent


def _load_script() -> ModuleType:
    path = ROOT / "scripts" / "build_vocabulary.py"
    spec = importlib.util.spec_from_file_location("build_vocabulary", path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


script = _load_script()

# Quelques entrées du CMU Pronouncing Dictionary (voir content/vocabulary.json, sources)
KNOWN = {
    word: phonemes.split()
    for word, phonemes in {
        "table": "T EY1 B AH0 L",
        "thorough": "TH ER1 OW0",
        "doubt": "D AW1 T",
        "sign": "S AY1 N",
        "foreign": "F AO1 R AH0 N",
        "strange": "S T R EY1 N JH",
        "laugh": "L AE1 F",
        "night": "N AY1 T",
        "ghost": "G OW1 S T",
        "fight": "F AY1 T",
        "argue": "AA1 R G Y UW0",
        "grilled": "G R IH1 L D",
        "everyone": "EH1 V R IY0 W AH2 N",
        "beyond": "B IH0 AA1 N D",
        "leg": "L EH1 G",
        "business": "B IH1 Z N AH0 S",
        "people": "P IY1 P AH0 L",
        "hour": "AW1 ER0",
        "house": "HH AW1 S",
        "photo": "F OW1 T OW2",
        "castle": "K AE1 S AH0 L",
        "photograph": "F OW1 T AH0 G R AE2 F",
        "understand": "AH2 N D ER0 S T AE1 N D",
        "tire": "T AY1 ER0",
        "tired": "T AY1 ER0 D",
        "need": "N IY1 D",
        "want": "W AA1 N T",
        "wanted": "W AA1 N T AH0 D",
        "chuffed": "CH AH1 F T",
        "knackered": "N AE1 K ER0 D",
        "bomb": "B AA1 M",
        "autumn": "AO1 T AH0 M",
        "play": "P L EY1",
        "holiday": "HH AA1 L AH0 D EY2",
        "young": "Y AH1 NG",
        "hundred": "HH AH1 N D R AH0 D",
        "ship": "SH IH1 P",
        "it": "IH1 T",
        "give": "G IH1 V",
        "up": "AH1 P",
    }.items()
}
RANKS = {word: rank for rank, word in enumerate(KNOWN, start=1)}


def entry(en: str, register: str = "standard") -> dict[str, Any]:
    return {
        "en": en,
        "fr": "traduction",
        "phonetic": "PRON",
        "register": register,
        "example": {"en": "An example.", "fr": "Un exemple."},
    }


def complete(word: dict[str, Any]) -> dict[str, Any]:
    result: dict[str, Any] = script.classify(word, RANKS, KNOWN, {}, script.sound_index(KNOWN), {})
    return result


@pytest.mark.parametrize(
    ("rank", "tier"),
    [(1, 1), (561, 1), (562, 2), (1123, 2), (1124, 3), (2154, 4), (2248, 5), (2809, 5)],
)
def test_rarity_tiers_are_five_equal_slices(rank: int, tier: int) -> None:
    assert script.rarity_tier(rank, 2809) == tier


@pytest.mark.parametrize("rank", [0, 2810])
def test_rarity_refuses_a_rank_outside_the_list(rank: int) -> None:
    with pytest.raises(ValueError, match="hors de"):
        script.rarity_tier(rank, 2809)


@pytest.mark.parametrize(
    ("word", "expected"),
    [
        ("table", []),
        ("strange", ["r"]),
        ("laugh", []),
        ("ghost", []),
        ("fight", ["silent-letters"]),
        ("argue", ["r"]),
        ("grilled", ["ed", "vowel-length", "r"]),
        ("everyone", ["silent-letters", "stress", "r"]),
        ("beyond", []),
        ("people", ["vowel-length"]),
        ("ship", ["vowel-length"]),
        ("photo", []),
        ("house", ["h"]),
        ("hour", ["silent-letters"]),
        ("doubt", ["silent-letters"]),
        ("sign", ["silent-letters"]),
        ("foreign", ["silent-letters", "r"]),
        ("night", ["silent-letters"]),
        ("castle", ["silent-letters"]),
        ("business", ["silent-letters", "vowel-length"]),
        ("thorough", ["th", "silent-letters", "r"]),
        ("photograph", ["stress", "r"]),
        ("understand", []),
        ("tired", ["ed"]),
        ("wanted", ["ed"]),
        ("chuffed", ["ed"]),
        ("knackered", ["silent-letters", "ed"]),
        ("bomb", ["silent-letters"]),
        ("autumn", ["silent-letters"]),
        ("play", []),
        ("holiday", ["stress", "h"]),
        ("young", []),
        ("need", ["vowel-length"]),
        ("hundred", ["h", "r"]),
    ],
)
def test_pitfalls(word: str, expected: list[str]) -> None:
    assert script.pronunciation(word, KNOWN, {})["pitfalls"] == expected


def test_score_grows_with_each_pitfall_and_stays_below_one() -> None:
    def score(word: str) -> float:
        result: float = script.pronunciation(word, KNOWN, {})["score"]
        return result

    assert score("table") == 0
    assert score("table") < score("house") < score("doubt") < score("thorough") < 1


def test_an_expression_gathers_the_pitfalls_of_its_words() -> None:
    result = script.pronunciation("Doubt house!", KNOWN, {})
    assert result["pitfalls"] == ["silent-letters", "h"]


def test_a_weak_word_of_an_expression_is_not_a_vowel_pitfall() -> None:
    assert script.pronunciation("leg it", KNOWN, {})["pitfalls"] == []
    assert script.pronunciation("it", KNOWN, {})["pitfalls"] == ["vowel-length"]


@pytest.mark.parametrize("text", ["24/7", "table 2", "café"])
def test_a_digit_or_an_accent_is_refused(text: str) -> None:
    with pytest.raises(ValueError, match="en lettres"):
        script.pronunciation(text, KNOWN, {})


def test_an_override_wins_over_the_dictionary() -> None:
    result = script.pronunciation("table", KNOWN, {"table": ["HH", "AH1"]})
    assert "h" in result["pitfalls"]


def test_an_unknown_word_is_refused() -> None:
    with pytest.raises(KeyError, match="phonèmes inconnus"):
        script.pronunciation("zzz", KNOWN, {})


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("thorough", "dico-thorough"),
        ("give it up", "dico-give-it-up"),
        ("Bob's your uncle", "dico-bobs-your-uncle"),
        ("y’all", "dico-yall"),
        ("well-off", "dico-well-off"),
    ],
)
def test_word_id(text: str, expected: str) -> None:
    assert script.word_id(text) == expected


def test_classify_a_standard_word() -> None:
    word = complete(entry("table"))
    assert (word["id"], word["source"], word["rank"], word["rarity"]) == (
        "dico-table",
        "ngsl",
        1,
        1,
    )


def test_an_informal_word_has_no_rank() -> None:
    word = complete(entry("give it up", "informal"))
    assert (word["source"], word["rank"], word["rarity"]) == ("wiktionary", None, None)


def test_classify_refuses_a_standard_word_outside_the_list() -> None:
    with pytest.raises(KeyError, match="absent de la NGSL"):
        complete(entry("give it up"))


def test_classify_refuses_an_unknown_register() -> None:
    with pytest.raises(ValueError, match="registre"):
        complete(entry("table", "slang"))


def test_classify_again_keeps_the_identifier_and_the_texts() -> None:
    word = {**complete(entry("table")), "id": "dico-table-old", "rank": 999}
    again = complete(word)
    assert again == {**word, "rank": 1}


SOUNDS = {
    "sea": ["S", "IY1"],
    "see": ["S", "IY1"],
    "c.": ["S", "IY1"],
    "she": ["SH", "IY1"],
    "desert": ["D", "EH1", "Z", "ER0", "T"],
    "dessert": ["D", "IH0", "Z", "ER1", "T"],
    "import": ["IH1", "M", "P", "AO0", "R", "T"],
    "importe": ["IH0", "M", "P", "AO1", "R", "T"],
}


@pytest.mark.parametrize(
    ("form", "expected"),
    [
        ("sea", ["see"]),
        ("Sea", ["see"]),
        ("she", []),
        ("desert", []),
        # L'accent tonique ne sépare pas deux mots : la reconnaissance ne l'écrit pas
        ("import", ["importe"]),
        ("inconnu", []),
        ("the sea", []),
    ],
)
def test_homophones(form: str, expected: list[str]) -> None:
    assert script.homophones(form, SOUNDS, {}, script.sound_index(SOUNDS)) == expected


def test_classify_follows_the_form_said_in_the_example() -> None:
    word = {**entry("table"), "form": "seas"}
    known = {**KNOWN, "seas": ["S", "IY1", "Z"], "seize": ["S", "IY1", "Z"]}
    index = script.sound_index(known)
    done = script.classify(word, RANKS, known, {}, index, {"seas": ["ceas"]})
    assert (done["form"], done["homophones"]) == ("seas", ["seize", "ceas"])
    assert not {"form", "homophones"} & complete(entry("table")).keys()


def test_a_new_slice_leaves_existing_words_untouched() -> None:
    # Le mot existant porte un classement périmé : l'ajout ne le recalcule pas
    old = {**complete(entry("table")), "id": "dico-table-old", "rank": 999}
    before = {**script.empty_vocabulary(), "words": [old]}
    snapshot = json.dumps(before)
    after = script.add_words(before, [entry("doubt"), entry("house")], complete)
    assert after["words"][0] == old
    assert [w["id"] for w in after["words"]] == ["dico-table-old", "dico-doubt", "dico-house"]
    assert json.dumps(before) == snapshot


@pytest.mark.parametrize("new", [["Table"], ["doubt", "doubt"]])
def test_a_duplicate_is_refused(new: list[str]) -> None:
    before = {**script.empty_vocabulary(), "words": [complete(entry("table"))]}
    with pytest.raises(ValueError, match="déjà dans le dictionnaire"):
        script.add_words(before, [entry(en) for en in new], complete)


def test_load_sources(tmp_path: Path) -> None:
    ngsl = tmp_path / "ngsl.csv"
    ngsl.write_text("Lemma,SFI Rank,SFI\nthe,1,87\nTRUE,2,86\n", encoding="utf-8-sig")
    assert script.load_ranks(ngsl) == {"the": 1, "true": 2}
    cmu = tmp_path / "cmu.dict"
    cmu.write_text("live L AY1 V # note\nlive(2) L IH1 V\n", encoding="utf-8")
    assert script.load_phonemes(cmu) == {"live": ["L", "AY1", "V"]}


def test_a_stale_cached_source_is_downloaded_again(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    good = tmp_path / "source"
    good.write_bytes(b"bonne version")
    digest = hashlib.sha256(b"bonne version").hexdigest()
    monkeypatch.setattr(script, "SOURCE_FILES", {"liste": (good.as_uri(), digest)})
    cache = tmp_path / "cache"
    cache.mkdir()
    (cache / "liste").write_bytes(b"tronq")
    script.download_sources(cache)
    assert (cache / "liste").read_bytes() == b"bonne version"


def test_a_source_with_another_digest_is_refused(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    changed = tmp_path / "source"
    changed.write_bytes(b"autre version")
    monkeypatch.setattr(script, "SOURCE_FILES", {"liste": (changed.as_uri(), "0" * 64)})
    with pytest.raises(RuntimeError, match="empreinte inattendue"):
        script.download_sources(tmp_path / "cache")
    assert not (tmp_path / "cache" / "liste").exists()


def test_the_command_adds_then_checks(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    ngsl = "Lemma,SFI Rank\n" + "".join(f"{w},{r}\n" for w, r in RANKS.items())
    (tmp_path / script.NGSL_FILE).write_text(ngsl, encoding="utf-8")
    cmu = "".join(f"{w} {' '.join(p)}\n" for w, p in KNOWN.items())
    (tmp_path / script.CMUDICT_FILE).write_text(cmu, encoding="utf-8")
    monkeypatch.setattr(
        script,
        "SOURCE_FILES",
        {
            name: ("file:///absent", hashlib.sha256((tmp_path / name).read_bytes()).hexdigest())
            for name in (script.NGSL_FILE, script.CMUDICT_FILE)
        },
    )
    slice_file = tmp_path / "slice.json"
    slice_file.write_text(json.dumps([entry("table"), entry("doubt")]), encoding="utf-8")
    target = tmp_path / "vocabulary.json"
    options = ["--file", str(target), "--cache-dir", str(tmp_path)]

    assert script.main(["add", str(slice_file), *options]) == 0
    assert script.main(["check", *options]) == 0

    data = json.loads(target.read_text(encoding="utf-8"))
    data["words"][0]["rarity"] = 5
    target.write_text(json.dumps(data), encoding="utf-8")
    assert script.main(["check", *options]) == 1
    assert script.main(["classify", *options]) == 0
    assert script.main(["check", *options]) == 0


@pytest.mark.parametrize("command", ["check", "classify", "stats"])
def test_only_add_may_create_the_file(command: str, tmp_path: Path) -> None:
    with pytest.raises(SystemExit):
        script.main([command, "--file", str(tmp_path / "absent.json")])
    assert not (tmp_path / "absent.json").exists()


def test_each_spelling_belongs_to_a_word_of_the_content() -> None:
    dictionary = json.loads(script.VOCABULARY_FILE.read_text(encoding="utf-8"))["words"]
    themes = [json.loads(p.read_text(encoding="utf-8")) for p in script.THEMES_DIR.glob("*.json")]
    in_themes = [w for t in themes for level in t["levels"].values() for w in level["words"]]
    words = {(w.get("form") or w["en"]).lower(): w for w in [*in_themes, *dictionary]}
    for form, spellings in script.load_spellings(script.SPELLINGS_FILE).items():
        assert set(spellings) <= set(words[form]["homophones"]), form


def test_theme_homophones_keep_the_layout() -> None:
    text = """{ "levels": { "beginner": { "words": [
        { "id": "see", "kind": "word", "en": "see", "fr": "voir",
          "example": { "en": "I see.", "fr": "Je vois." } },
        {
          "id": "dog",
          "kind": "word",
          "en": "dog",
          "example": { "en": "Two dogs.", "fr": "Deux chiens." },
          "form": "dogs",
          "homophones": ["old"]
        }
] } } }
"""
    found = {"see": ["sea"], "dog": []}
    done = script.with_homophones(text, lambda word: found[word["en"]])
    assert done == text.replace(
        '"Je vois." } }', '"Je vois." },\n          "homophones": ["sea"] }'
    ).replace(',\n          "homophones": ["old"]', "")
    # Relancer ne change plus rien
    assert script.with_homophones(done, lambda word: found[word["en"]]) == done
