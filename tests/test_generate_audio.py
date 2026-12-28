"""Générateur audio : textes collectés, noms de fichiers, corrections, orphelins.

Le modèle n'est jamais chargé : une synthèse et un encodeur simulés le remplacent.
"""

from __future__ import annotations

import importlib.util
import json
import sys
from pathlib import Path
from types import ModuleType
from typing import Any

import pytest

from backend.content.speech import (
    GENERATOR_VERSION,
    VOICES,
    Voice,
    apply_fixes,
    audio_file_name,
    callsigns,
    english_texts,
    speech_items,
    speech_key,
    vocabulary_items,
)

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = Path(__file__).resolve().parent / "fixtures" / "themes"


def _script() -> ModuleType:
    spec = importlib.util.spec_from_file_location(
        "generate_audio", ROOT / "scripts" / "generate_audio.py"
    )
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules["generate_audio"] = module
    spec.loader.exec_module(module)
    return module


gen = _script()


def _theme(name: str = "minimal") -> dict[str, Any]:
    data: dict[str, Any] = json.loads((FIXTURES / f"{name}.json").read_text(encoding="utf-8"))
    return data


FLIGHTS = {"flights": [{"name": "Archer"}, {"name": "Gordon", "say": "Gore-don"}]}


class FakeSynth:
    """Synthèse simulée : retient ce qu'on lui a demandé de dire."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, str]] = []

    def __call__(self, text: str, voice: Voice) -> tuple[list[float], int]:
        self.calls.append((text, voice.name))
        return [0.0], 24_000


def fake_encode(samples: Any, rate: int) -> bytes:
    return b"ID3fake"


def _vocabulary(*words: tuple[str, str]) -> dict[str, Any]:
    """Dictionnaire réduit aux champs que lit le générateur : mot et exemple."""
    return {"words": [{"en": en, "example": {"en": example}} for en, example in words]}


def _run(
    themes: list[dict[str, Any]], out: Path, vocabulary: dict[str, Any] | None = None
) -> tuple[FakeSynth, tuple[int, int]]:
    synth = FakeSynth()
    indexes = gen.catalog(themes, vocabulary or _vocabulary(), FLIGHTS, out / "index.json")
    result = gen.generate(indexes, out, synth, fake_encode, log=lambda _: None)
    return synth, result


def test_speech_key_opens_gaps_and_squeezes_spaces() -> None:
    assert speech_key("  I'd like [a  room],  please. ") == "I'd like a room, please."


def test_english_texts_reads_every_spoken_field() -> None:
    theme = {
        "words": [{"en": "hello", "fr": "bonjour", "example": {"en": "Hello!", "fr": "Salut"}}],
        "challenge": [{"en": "Where?", "hints": ["here", "there"]}],
        "slang": [{"short": "gg", "long": "good game"}],
        "chains": [
            {"steps": [{"en": "Hi?", "reply": {"keywords": [["hi"]], "sample": {"en": "Hi."}}}]}
        ],
    }
    assert sorted(english_texts(theme)) == sorted(
        ["hello", "Hello!", "Where?", "here", "there", "good game", "Hi?", "Hi."]
    )


def test_fixes_replace_whole_words_only_ignoring_case() -> None:
    fixes = [("Ms", "Miz")]
    assert apply_fixes("Ms. Smith and ms Jones", fixes) == "Miz. Smith and Miz Jones"
    assert apply_fixes("Msg: Mss", fixes) == "Msg: Mss"


def test_file_name_depends_on_spoken_text_voice_and_generator() -> None:
    us, gb = VOICES
    name = audio_file_name("hello", us)
    assert name.endswith(".mp3")
    assert name == audio_file_name("hello", us)
    assert name != audio_file_name("hello", gb)
    assert name != audio_file_name("hallo", us)


def test_items_cover_both_accents_without_duplicates() -> None:
    theme = _theme()
    twin = _theme()
    twin["id"] = "twin"
    items = speech_items([theme, twin])
    keys = {speech_key(t) for t in english_texts(theme)}
    assert len(items) == 2 * len(keys)
    assert {item.voice.accent for item in items} == {"en-US", "en-GB"}


def test_fix_changes_spoken_text_but_not_key() -> None:
    theme = _theme()
    theme["speechFixes"] = [{"match": "hello", "say": "heh low"}]
    item = next(i for i in speech_items([theme]) if i.key == "Hello!")
    assert item.spoken == "heh low!"
    assert item.file_name == audio_file_name("heh low!", item.voice)


def _with_callsign() -> dict[str, Any]:
    theme = _theme()
    theme["levels"]["beginner"]["words"][0]["example"]["en"] = "Roger, {callsign} [one]."
    return theme


def test_callsign_gives_one_file_per_flight() -> None:
    items = speech_items([_with_callsign()], VOICES, callsigns(FLIGHTS))
    spoken = {i.key: i.spoken for i in items if i.key.startswith("Roger")}
    # Le texte affiché garde le nom ; la voix lit sa graphie
    assert spoken == {
        "Roger, Archer one.": "Roger, Archer one.",
        "Roger, Gordon one.": ("Roger, Gore-don one."),
    }
    assert not [i for i in items if "{" in i.key + i.spoken]


def test_speech_fixes_apply_after_the_callsign() -> None:
    theme = _with_callsign()
    theme["speechFixes"] = [{"match": "Archer one", "say": "Archer wun"}]
    items = speech_items([theme], VOICES, callsigns(FLIGHTS))
    assert next(i for i in items if i.key == "Roger, Archer one.").spoken == "Roger, Archer wun."


def test_callsign_without_flights_is_an_error() -> None:
    with pytest.raises(ValueError, match="aucune patrouille"):
        speech_items([_with_callsign()])


def test_dictionary_skips_a_text_filled_with_a_callsign() -> None:
    items = speech_items([_with_callsign()], VOICES, callsigns(FLIGHTS))
    assert vocabulary_items(_vocabulary(("Hello", "Roger, Archer one.")), items) == [
        i
        for i in speech_items([_vocabulary(("Hello", "Hello"))])
        if i.key == "Hello" and i.key not in {other.key for other in items}
    ]


def test_generate_creates_files_and_index(tmp_path: Path) -> None:
    synth, (created, removed) = _run([_theme()], tmp_path)
    items = speech_items([_theme()])
    assert (created, removed) == (len(items), 0)
    assert {name for _, name in synth.calls} == {"af_heart", "bf_emma"}
    index = json.loads((tmp_path / "index.json").read_text(encoding="utf-8"))
    assert index["generator"] == GENERATOR_VERSION
    assert index["voices"]["en-US"]["Hello!"] == audio_file_name("Hello!", VOICES[0])
    for item in items:
        assert (tmp_path / item.file_name).read_bytes() == b"ID3fake"


def test_second_run_generates_nothing(tmp_path: Path) -> None:
    _run([_theme()], tmp_path)
    synth, result = _run([_theme()], tmp_path)
    assert result == (0, 0)
    assert synth.calls == []


def test_changed_text_regenerates_only_it_and_removes_old_files(tmp_path: Path) -> None:
    _run([_theme()], tmp_path)
    changed = _theme()
    changed["levels"]["beginner"]["words"][0]["example"]["en"] = "Hello there!"
    synth, (created, removed) = _run([changed], tmp_path)
    assert sorted(text for text, _ in synth.calls) == ["Hello there!", "Hello there!"]
    assert (created, removed) == (2, 2)
    assert not (tmp_path / audio_file_name("Hello!", VOICES[0])).exists()


def test_no_temporary_file_left(tmp_path: Path) -> None:
    _run([_theme()], tmp_path)
    assert list(tmp_path.glob("*.tmp")) == []


def test_dry_run_writes_nothing(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    themes = tmp_path / "themes"
    themes.mkdir()
    (themes / "minimal.json").write_text(json.dumps(_theme()), encoding="utf-8")
    out = tmp_path / "audio"
    args = ["--themes", str(themes), "--out", str(out), "--index", str(out / "i.json")]
    assert gen.main([*args, "--dry-run"]) == 0
    assert not out.exists()
    assert "à générer" in capsys.readouterr().out


def test_index_only_writes_index_without_audio(tmp_path: Path) -> None:
    themes = tmp_path / "themes"
    themes.mkdir()
    (themes / "minimal.json").write_text(json.dumps(_theme()), encoding="utf-8")
    out, index = tmp_path / "audio", tmp_path / "index.json"
    args = ["--themes", str(themes), "--out", str(out), "--index", str(index)]
    assert gen.main([*args, "--index-only"]) == 0
    assert not out.exists()
    assert json.loads(index.read_text(encoding="utf-8"))["voices"]["en-US"]["Hello!"]


def test_dictionary_has_its_own_index_and_leaves_theme_files_alone(tmp_path: Path) -> None:
    _run([_theme()], tmp_path)
    before = (tmp_path / "index.json").read_bytes()
    # « Hello! » est déjà lu par le thème : le dictionnaire ne le refait pas
    synth, (created, removed) = _run(
        [_theme()], tmp_path, _vocabulary(("quid", "Ten quid."), ("Hello!", "Ten quid."))
    )
    assert sorted({text for text, _ in synth.calls}) == ["Ten quid.", "quid"]
    assert (created, removed) == (4, 0)
    assert (tmp_path / "index.json").read_bytes() == before
    index = json.loads((tmp_path / "index-vocabulary.json").read_text(encoding="utf-8"))
    assert sorted(index["voices"]["en-GB"]) == ["Ten quid.", "quid"]


def test_dictionary_word_shared_with_a_theme_keeps_its_fix() -> None:
    theme = _theme()
    theme["speechFixes"] = [{"match": "hello", "say": "heh low"}]
    items = speech_items([theme])
    assert vocabulary_items(_vocabulary(("Hello!", "Hello!")), items) == []


def test_dictionary_fix_only_changes_the_word_said_alone() -> None:
    vocabulary = _vocabulary(("quid", "Ten quid."), ("daft", "Quid."))
    plain = vocabulary_items(vocabulary, [])
    fixed = vocabulary_items(
        {**vocabulary, "speechFixes": [{"match": "quid", "say": "“quid”"}]}, []
    )
    assert [item.key for item in fixed] == [item.key for item in plain]
    changed = [item for item, before in zip(fixed, plain, strict=True) if item != before]
    assert [(item.key, item.spoken) for item in changed] == [("quid", "“quid”")] * len(VOICES)


def test_every_dictionary_fix_applies() -> None:
    """Un mot corrigé, mais lu aussi par un thème, garderait le fichier du thème."""
    vocabulary = gen.load_vocabulary()
    indexes = gen.catalog(gen.load_themes(), vocabulary, gen.load_flights(), gen.INDEX_FILE)
    items = indexes[gen.vocabulary_index_file(gen.INDEX_FILE)]
    said = {item.key: item.spoken for item in items}
    for fix in vocabulary["speechFixes"]:
        assert said.get(fix["match"]) == fix["say"]


def test_committed_indexes_follow_the_content() -> None:
    """Les index commités suivent le contenu : sinon `generate_audio.py --index-only`, puis commit.

    L'image Docker génère les fichiers de cet index, et le front l'embarque : un index en retard
    laisserait des textes sans fichier, lus par la synthèse du navigateur.
    """
    for file, items in gen.catalog(
        gen.load_themes(), gen.load_vocabulary(), gen.load_flights(), gen.INDEX_FILE
    ).items():
        assert file.read_text(encoding="utf-8") == gen.index_text(items), file.name
