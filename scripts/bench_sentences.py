"""Banc de mesure des phrases à dire, avec leur mot obligatoire : dictionnaire et thèmes.

Usage, depuis la racine du dépôt, avec l'extra `voice` :

    .venv\\Scripts\\python scripts/bench_sentences.py voices   # synthèse, en cache
    .venv\\Scripts\\python scripts/bench_sentences.py listen   # Whisper, en cache
    .venv\\Scripts\\python scripts/bench_sentences.py report   # les deux taux

Avec `--deck themes`, les trois actions portent sur les mots des thèmes : phrases justes seulement,
et la part refusée thème par thème, à l'exigence automatique de chaque niveau et en normale.
Les dernières lignes ne comptent que ce qu'un exercice peut tirer (shadowing, phrase la plus rapide,
mission canapé).
`--alone` fait dire le mot ou l'expression seule, comme ces exercices avant BIZ-044.

Pour le dictionnaire, deux taux : la phrase juste refusée, et la phrase acceptée alors que le mot
appris a été remplacé par un mot voisin, ou oublié. Le jugement est celui de l'app, `matchUtterance`
(`frontend/src/core/match.ts`), lancé par Node.
Les mots se partagent en deux parts, `tune` (réglages) et `test` (à ne pas regarder pour régler).
Les voix sont synthétiques : elles ne prédisent pas ce que donnera un vrai francophone au micro.

Rien n'est joué : l'audio va du synthétiseur au modèle, en fichiers dans
`~/.cache/boarding-pass/bench-sentences`, jamais dans le dépôt.
Il faut les phonèmes que `build_vocabulary.py check` télécharge.
Voir docs/architecture.md, « Mot obligatoire ».
"""

from __future__ import annotations

import argparse
import hashlib
import json
import random
import re
import subprocess
import sys
import tempfile
from collections import Counter, defaultdict
from collections.abc import Callable, Iterator, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]

from build_vocabulary import CACHE_DIR, CMUDICT_FILE, THEMES_DIR, VOCABULARY_FILE  # noqa: E402
from generate_audio import AUDIO_DIR, MODEL_DIR, load_flights  # noqa: E402

from backend.content.speech import (  # noqa: E402
    CALLSIGN_MARKER,
    VOICES,
    Voice,
    audio_file_name,
    speech_key,
)
from backend.services.asr import (  # noqa: E402
    SAMPLE_RATE,
    Audio,
    WhisperTranscriber,
    decode_audio,
)

CACHE = Path.home() / ".cache" / "boarding-pass" / "bench-sentences"
PARTS = ("tune", "test")
# Une voix française qui lit les phonèmes anglais : un accent, de synthèse lui aussi
ACCENT_VOICE = Voice("fr-FR", "ff_siwis", "en-us")
CONDITIONS = ("clean", "degraded", "accent")
# Phrases fausses par part et par voix ; toutes les phrases justes de la part servent
COUNTS = {"trap": 150, "near": 50, "missing": 30}
WRONG = {"trap": "piège", "near": "voisin", "missing": "oublié"}
STRICTNESS = ("souple", "normale", "stricte")  # ordre de `THRESHOLDS`, dans match.ts
# Exigence automatique de chaque niveau (`BY_LEVEL`, dans match.ts), par son rang ci-dessus
LEVEL_STRICTNESS = {"beginner": 0, "intermediate": 1, "advanced": 2}


# ── Mots voisins par le son ──────────────────────────────────────────────────

type Sounds = tuple[str, ...]

VOWELS = frozenset(
    {"AA", "AE", "AH", "AO", "AW", "AY", "EH", "ER", "EY", "IH", "IY", "OW", "OY", "UH", "UW"}
)
# Sons qu'un francophone prend l'un pour l'autre, dans les deux sens
CONFUSED = (
    ("IY", "IH"),
    ("UW", "UH"),
    ("AE", "EH"),
    ("AE", "AH"),
    ("AA", "AH"),
    ("AO", "OW"),
    ("EH", "EY"),
    ("TH", "S"),
    ("TH", "T"),
    ("TH", "F"),
    ("DH", "Z"),
    ("DH", "D"),
    ("DH", "V"),
    ("NG", "N"),
    ("CH", "SH"),
    ("JH", "ZH"),
)
# Consonnes finales qui perdent ou prennent la voix (« bad » et « bat »)
CONFUSED_AT_END = (("Z", "S"), ("D", "T"), ("V", "F"), ("G", "K"), ("B", "P"))
_WORD = re.compile(r"[a-z]{2,}")


def _both_ways(pairs: tuple[tuple[str, str], ...]) -> dict[str, list[str]]:
    table: dict[str, list[str]] = defaultdict(list)
    for a, b in pairs:
        table[a].append(b)
        table[b].append(a)
    return dict(table)


_ANYWHERE = _both_ways(CONFUSED)
_AT_END = _both_ways(CONFUSED_AT_END)


def trap_sounds(sounds: Sounds) -> Iterator[Sounds]:
    """Suites de sons à un piège de `sounds` : un son pris pour un autre, un `h` perdu ou ajouté."""
    if sounds[0] == "HH":
        yield sounds[1:]
    elif sounds[0] in VOWELS:
        yield ("HH", *sounds)
    for i, sound in enumerate(sounds):
        swaps = list(_ANYWHERE.get(sound, ()))
        if i == len(sounds) - 1:
            swaps += _AT_END.get(sound, ())
        for swap in swaps:
            yield (*sounds[:i], swap, *sounds[i + 1 :])


class Lexicon:
    """Mots courants et leurs prononciations, cherchables par le son."""

    def __init__(
        self, pronunciations: dict[str, list[Sounds]], rank: Mapping[str, int] | None = None
    ) -> None:
        self._sounds = pronunciations
        self._rank = rank or {}
        self._words: dict[Sounds, set[str]] = defaultdict(set)
        self._holes: dict[Sounds, set[str]] = defaultdict(set)
        for word, variants in pronunciations.items():
            for sounds in variants:
                self._words[sounds].add(word)
                for i in range(len(sounds)):
                    self._holes[(*sounds[:i], "", *sounds[i + 1 :])].add(word)

    def knows(self, word: str) -> bool:
        return word in self._sounds

    def _same_sound(self, word: str) -> set[str]:
        return {word} | {other for s in self._sounds.get(word, ()) for other in self._words[s]}

    def traps(self, word: str) -> list[str]:
        """Mots qu'un francophone dit à la place de `word`, sans ses homophones."""
        found = {
            other
            for sounds in self._sounds.get(word, ())
            for wrong in trap_sounds(sounds)
            for other in self._words.get(wrong, ())
        }
        return sorted(found - self._same_sound(word))

    def near(self, word: str) -> list[str]:
        """Autres mots à un son de `word`, hors pièges, les plus courants d'abord (« look »)."""
        found = {
            other
            for sounds in self._sounds.get(word, ())
            for i in range(len(sounds))
            for other in self._holes[(*sounds[:i], "", *sounds[i + 1 :])]
        }
        others = found - self._same_sound(word) - set(self.traps(word))
        return sorted(others, key=lambda other: (self._rank.get(other, sys.maxsize), other))


def read_pronunciations(text: str, keep: Callable[[str], bool]) -> dict[str, list[Sounds]]:
    """Lit le CMU Pronouncing Dictionary, accents toniques retirés."""
    found: dict[str, list[Sounds]] = defaultdict(list)
    for line in text.splitlines():
        fields = line.split("#")[0].split()
        if not fields:
            continue
        word = re.sub(r"\(\d+\)$", "", fields[0])
        if _WORD.fullmatch(word) and keep(word):
            found[word].append(tuple(re.sub(r"\d", "", sound) for sound in fields[1:]))
    return dict(found)


# Mots que le banc ne fait pas dire, même à une machine
VULGAR = frozenset(
    {"anal", "arse", "ass", "cock", "crap", "cum", "cunt", "dick", "fag", "fuck", "ho", "piss"}
    | {"porn", "prick", "rape", "shit", "slut", "tit", "tits", "turd", "twat", "wank", "whore"}
)


def words() -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = json.loads(VOCABULARY_FILE.read_text(encoding="utf-8"))["words"]
    return found


def theme_words() -> dict[str, dict[str, Any]]:
    """Mots de tous les thèmes, par `thème/mot`, avec leur niveau, sous l'indicatif par défaut."""
    found: dict[str, dict[str, Any]] = {}
    flights = load_flights()
    callsign = next(f["name"] for f in flights["flights"] if f["id"] == flights["default"])
    for file in sorted(THEMES_DIR.glob("*.json")):
        text = file.read_text(encoding="utf-8").replace(CALLSIGN_MARKER, callsign)
        theme = json.loads(text)
        for level, content in theme["levels"].items():
            for word in content["words"]:
                found[f"{theme['id']}/{word['id']}"] = {**word, "level": level}
    return found


# Phrases d'une séance, dans l'app : `SHADOWING_COUNT` et `SPRINT_SIZE`
DRAWS = {"shadowing": 3, "phrase la plus rapide": 5}
COUCH = "mission canapé"


def drills() -> dict[str, set[str]]:
    """Mots que chaque exercice bonus peut tirer, par `thème/mot`."""
    found: dict[str, set[str]] = {name: set() for name in (*DRAWS, COUCH)}
    for file in sorted(THEMES_DIR.glob("*.json")):
        theme = json.loads(file.read_text(encoding="utf-8"))
        for content in theme["levels"].values():
            phrases = [w["id"] for w in content["words"] if w["kind"] == "phrase"]
            for name, count in DRAWS.items():
                # Les expressions d'abord ; les mots seuls ne sortent que s'il en manque
                every = [w["id"] for w in content["words"]]
                drawn = phrases if len(phrases) >= count else every
                found[name] |= {f"{theme['id']}/{word}" for word in drawn}
            couch = (content.get("couchMission") or {}).get("phrases", ())
            found[COUCH] |= {f"{theme['id']}/{word}" for word in couch}
    return found


def form_of(word: Mapping[str, Any]) -> str:
    """Le mot tel que sa phrase l'emploie."""
    form: str = word.get("form") or word["en"]
    return form


@lru_cache
def load_lexicon() -> Lexicon:
    """Mots courants (Whisper les écrit d'un seul jeton) et formes employées dans les phrases."""
    from faster_whisper.utils import download_model
    from tokenizers import Tokenizer

    tokenizer = Tokenizer.from_file(str(Path(download_model("base.en")) / "tokenizer.json"))
    forms = {form_of(w).lower() for w in words()}
    rank: dict[str, int] = {}

    def common(word: str) -> bool:
        ids = tokenizer.encode(f" {word}", add_special_tokens=False).ids
        # Les jetons ont été appris du plus fréquent au plus rare : leur numéro classe les mots
        if len(ids) == 1:
            rank[word] = ids[0]
        return word not in VULGAR and (word in forms or word in rank)

    text = (CACHE_DIR / CMUDICT_FILE).read_text(encoding="utf-8")
    return Lexicon(read_pronunciations(text, common), rank)


# ── Essais ───────────────────────────────────────────────────────────────────


@dataclass(frozen=True)
class Item:
    """Un essai : `said` est dit, la phrase du mot `word_id` est affichée."""

    kind: str
    word_id: str
    expected: str
    said: str
    # Mot dit à la place du mot appris ; vide quand il est juste, ou oublié
    instead: str = ""


def part_of(word: str) -> str:
    """Part d'un mot, tirée de son empreinte : stable quand le dictionnaire grandit."""
    return PARTS[hashlib.sha256(word.encode()).digest()[0] % 2]


def replaced(word: Mapping[str, Any], instead: str) -> str:
    """La phrase du mot, avec `instead` à sa place (rien : le mot est oublié)."""
    pattern = rf"(?<![\w'’-]){re.escape(form_of(word))}(?![\w'’-])"
    text = re.sub(pattern, instead, word["example"]["en"], count=1, flags=re.IGNORECASE)
    text = re.sub(r"\s+([.,!?])", r"\1", " ".join(text.split()))
    return text[0].upper() + text[1:]


def corpus(part: str) -> list[Item]:
    lexicon = load_lexicon()
    mine = [w for w in words() if part_of(w["en"]) == part]
    rng = random.Random(f"bench-sentences/{part}")

    def items(kind: str, others: Callable[[str], Sequence[str]]) -> list[Item]:
        found = []
        for w in mine:
            fine = {form_of(w).lower(), w["en"].lower(), *w.get("homophones", ())}
            for other in others(form_of(w).lower()):
                if other not in fine:
                    text = w["example"]["en"]
                    found.append(Item(kind, w["id"], text, replaced(w, other), other))
        return rng.sample(found, COUNTS[kind])

    return [
        *(Item("right", w["id"], w["example"]["en"], w["example"]["en"]) for w in mine),
        *items("trap", lexicon.traps),
        # Les plus courants : ceux que la reconnaissance écrit le plus volontiers
        *items("near", lambda word: lexicon.near(word)[:8]),
        *items("missing", lambda _: [""]),
    ]


_SAY = """
import { readFileSync } from 'node:fs'
import { utterance } from './sentence.mjs'
const words = JSON.parse(readFileSync(0, 'utf8'))
console.log(JSON.stringify(words.map((word) => utterance(word).text)))
"""


def theme_corpus(alone: bool = False) -> list[Item]:
    """Ce que l'app fait dire pour chaque mot des thèmes : sa phrase, ou l'expression seule.

    Avec `alone`, le mot ou l'expression, sans sa phrase.
    """
    mine = theme_words()
    if alone:
        return [Item("right", key, w["en"], w["en"]) for key, w in mine.items()]
    texts = run_app(_SAY, list(mine.values()))
    return [Item("right", key, text, text) for key, text in zip(mine, texts, strict=True)]


def voices(condition: str) -> Sequence[Voice]:
    return (ACCENT_VOICE,) if condition == "accent" else VOICES


# ── Synthèse ─────────────────────────────────────────────────────────────────


def voice_file(text: str, voice: Voice) -> Path:
    digest = hashlib.sha256(text.encode()).hexdigest()[:20]
    return CACHE / "voices" / voice.name / f"{digest}.npy"


def phonemes_file() -> Path:
    return CACHE / "voices" / "phonemes.json"


def app_file(text: str, voice: Voice) -> Path:
    """Fichier audio de l'app pour ce texte, s'il a été généré (`generate_audio.py`)."""
    return AUDIO_DIR / audio_file_name(speech_key(text), voice)


def synthesize(items: Sequence[Item]) -> None:
    """Dit les phrases, et note les phonèmes lus : deux homophones d'une voix ne s'opposent pas."""
    import onnxruntime
    from kokoro_onnx import Kokoro

    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 8
    session = onnxruntime.InferenceSession(
        str(MODEL_DIR / "kokoro-v1.0.onnx"), options, providers=["CPUExecutionProvider"]
    )
    kokoro = Kokoro.from_session(session, str(MODEL_DIR / "voices-v1.0.bin"))
    phonemes_file().parent.mkdir(parents=True, exist_ok=True)
    known: dict[str, str] = {}
    if phonemes_file().is_file():
        known = json.loads(phonemes_file().read_text(encoding="utf-8"))
    for text in {i.said for i in items} | {i.expected for i in items}:
        for lang in ("en-us", "en-gb"):
            key = f"{lang}/{text}"
            known[key] = known.get(key) or kokoro.tokenizer.phonemize(text, lang)
    phonemes_file().write_text(json.dumps(known, ensure_ascii=False), encoding="utf-8")
    for text in sorted({i.said for i in items}):
        for voice in (*VOICES, ACCENT_VOICE):
            target = voice_file(text, voice)
            if target.is_file() or app_file(text, voice).is_file():
                continue
            samples, rate = kokoro.create(text, voice=voice.name, lang=voice.lang, speed=1.0)
            target.parent.mkdir(parents=True, exist_ok=True)
            np.save(target, resample(samples.astype(np.float32), rate))


def resample(samples: Audio, rate: int) -> Audio:
    import av
    from av.audio.resampler import AudioResampler

    frame = av.AudioFrame.from_ndarray(samples[None], format="flt", layout="mono")
    frame.sample_rate = rate
    resampler = AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE)
    pieces = [out.to_ndarray().reshape(-1) for f in (frame, None) for out in resampler.resample(f)]
    return np.concatenate(pieces).astype(np.float32)


def load_voice(text: str, voice: Voice) -> Audio:
    if (file := app_file(text, voice)).is_file():
        return decode_audio(file.read_bytes(), 15, "mp3")
    samples: Audio = np.load(voice_file(text, voice))
    return samples


def take(text: str, voice: Voice, condition: str) -> Audio:
    """La prise telle que le téléphone l'enverrait : un peu de fond avant et après la phrase."""
    voiced = load_voice(text, voice)
    voiced = voiced / max(float(np.abs(voiced).max()), 1e-6) * 0.5
    room = np.zeros(int(0.2 * SAMPLE_RATE), dtype=np.float32)
    audio = np.concatenate([room, voiced, room])
    seed = int.from_bytes(hashlib.sha256(f"{text}/{voice.name}".encode()).digest()[:4])
    noise = np.random.default_rng(seed).standard_normal(audio.size).astype(np.float32)
    if condition != "degraded":
        return audio + noise * 0.0005
    # Bande du téléphone (300 à 3 400 Hz) et bruit à 10 dB sous la voix
    level = max(float(np.sqrt(np.mean(voiced**2))) * 10 ** (-10 / 20), 0.005)
    spectrum = np.fft.rfft(audio + noise * level)
    frequencies = np.fft.rfftfreq(audio.size, 1 / SAMPLE_RATE)
    spectrum[(frequencies < 300) | (frequencies > 3400)] = 0
    return np.fft.irfft(spectrum, audio.size).astype(np.float32)


# ── Écoute par Whisper ───────────────────────────────────────────────────────


def result_file(part: str, condition: str) -> Path:
    return CACHE / "heard" / f"{part}-{condition}.json"


def listen(part: str, items: Sequence[Item], condition: str, workers: int) -> None:
    """Transcrit chaque prise une fois, avec le code et le modèle du serveur."""
    sounds = json.loads(phonemes_file().read_text(encoding="utf-8"))
    jobs = [
        (item, voice)
        for item in items
        for voice in voices(condition)
        if item.kind == "right"
        or sounds[f"{voice.lang}/{item.said}"] != sounds[f"{voice.lang}/{item.expected}"]
    ]

    def work(n: int) -> list[dict[str, Any]]:
        transcriber = WhisperTranscriber("base.en", 2)
        return [
            {
                **asdict(item),
                "voice": voice.name,
                "heard": transcriber.transcribe(take(item.said, voice, condition)),
            }
            for item, voice in jobs[n::workers]
        ]

    with ThreadPoolExecutor(workers) as pool:
        rows = [row for rows in pool.map(work, range(workers)) for row in rows]
    target = result_file(part, condition)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"{target} : {len(rows)} prises", flush=True)


# ── Jugement par le comparateur de l'app ─────────────────────────────────────

_JUDGE = """
import { readFileSync } from 'node:fs'
import { matchUtterance, THRESHOLDS } from './match.mjs'
import { requiredWord, utterance } from './sentence.mjs'
const takes = JSON.parse(readFileSync(0, 'utf8'))
const thresholds = Object.values(THRESHOLDS)
const required = (word) =>
  word.alone ? undefined : word.level ? utterance(word).required : requiredWord(word)
console.log(JSON.stringify(takes.map(({ expected, heard, word }) =>
  thresholds.map((t) => [undefined, required(word)].map(
    (required) => matchUtterance(expected, heard, t, required).ok)))))
"""


def run_app(code: str, payload: object) -> Any:
    """Lance un script Node sur le code de l'app : `payload` en entrée, sa réponse en JSON."""
    with tempfile.TemporaryDirectory() as folder:
        frontend = ROOT / "frontend"
        rolldown = frontend / "node_modules" / "rolldown" / "bin" / "cli.mjs"
        for name in ("match", "sentence"):
            bundle = Path(folder) / f"{name}.mjs"
            subprocess.run(
                ["node", str(rolldown), f"src/core/{name}.ts", "-o", str(bundle)],
                cwd=frontend,
                check=True,
                capture_output=True,
            )
        script = Path(folder) / "script.mjs"
        script.write_text(code, encoding="utf-8")
        done = subprocess.run(
            ["node", str(script)],
            input=json.dumps(payload),
            check=True,
            capture_output=True,
            encoding="utf-8",
        )
    return json.loads(done.stdout)


def judge(takes: Sequence[dict[str, Any]]) -> list[list[list[bool]]]:
    """Validé ou non par le code de l'app : par exigence, puis sans et avec le mot obligatoire."""
    accepted: list[list[list[bool]]] = run_app(_JUDGE, takes)
    return accepted


def themes_part(alone: bool) -> str:
    return "themes-alone" if alone else "themes"


def report_themes(condition: str, show: bool, alone: bool = False) -> None:
    """Part de textes justes refusés, par thème, puis par exercice bonus."""
    rows = json.loads(result_file(themes_part(alone), condition).read_text(encoding="utf-8"))
    by_id = theme_words()
    accepted = judge([{**row, "word": {**by_id[row["word_id"]], "alone": alone}} for row in rows])
    drawn = drills()
    refused: dict[str, Counter[str]] = defaultdict(Counter)
    for row, a in zip(rows, accepted, strict=True):
        theme = row["word_id"].split("/")[0]
        auto = LEVEL_STRICTNESS[by_id[row["word_id"]]["level"]]
        exercises = [name for name, ids in drawn.items() if row["word_id"] in ids]
        for name in (theme, "tous les thèmes", *exercises):
            refused[name].update(
                {
                    "n": 1,
                    "auto": not a[auto][1],
                    "auto, phrase seule": not a[auto][0],
                    "normale": not a[1][1],
                }
            )
        if show and not a[auto][1]:
            print(f"{row['word_id']:45}{row['voice']:10}{row['said']}  →  {row['heard']}")
    columns = ("auto", "auto, phrase seule", "normale")
    said = "mots et expressions seuls" if alone else "phrases justes"
    print(f"Thèmes, {condition} : {said}, part refusée en %")
    print(f"{'':24}{'n':>6}" + "".join(f"{column:>20}" for column in columns))
    totals = ("tous les thèmes", *drawn)
    for name in (*(n for n in refused if n not in totals), *totals):
        counts = refused[name]
        rates = "".join(f"{100 * counts[column] / counts['n']:20.1f}" for column in columns)
        print(f"{name:24}{counts['n']:6}{rates}")


def report(part: str, condition: str, show: bool) -> None:
    rows = json.loads(result_file(part, condition).read_text(encoding="utf-8"))
    by_id = {w["id"]: w for w in words()}
    accepted = judge([{**row, "word": by_id[row["word_id"]]} for row in rows])
    counts = Counter(row["kind"] for row in rows)
    wrong_takes = sum(counts[k] for k in WRONG)
    print(f"Part {part}, {condition} : refusé / accepté à tort, en %")
    print(f"{'':32}{'juste refusé':>13}{'faux accepté':>13}  dont", end="")
    print("".join(f"{name:>10}" for name in WRONG.values()))
    print(f"{'':32}{'n=' + str(counts['right']):>13}{'n=' + str(wrong_takes):>13}      ", end="")
    print("".join(f"{'n=' + str(counts[k]):>10}" for k in WRONG))
    for n, strictness in enumerate(STRICTNESS):
        for m, name in enumerate(("phrase seule", "mot obligatoire")):
            ok = Counter(r["kind"] for r, a in zip(rows, accepted, strict=True) if a[n][m])
            refused = 100 * (1 - ok["right"] / counts["right"])
            passed = 100 * sum(ok[k] for k in WRONG) / wrong_takes
            wrong = "".join(f"{100 * ok[k] / counts[k]:10.1f}" for k in WRONG)
            print(f"{strictness + ', ' + name:32}{refused:13.1f}{passed:13.1f}      {wrong}")
    if show:
        # Exigence normale : phrases justes refusées, puis phrases fausses acceptées
        for row, a in zip(rows, accepted, strict=True):
            if a[1][1] != (row["kind"] == "right"):
                word = form_of(by_id[row["word_id"]])
                print(f"{row['kind']:8}{word:20}{row['voice']:10}{row['said']}  →  {row['heard']}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("action", choices=("voices", "listen", "report"))
    parser.add_argument("--deck", choices=("dictionary", "themes"), default="dictionary")
    parser.add_argument("--part", choices=PARTS, default="tune")
    parser.add_argument("--condition", choices=CONDITIONS, default="clean")
    parser.add_argument("--workers", type=int, default=4, help="deux threads chacun")
    parser.add_argument("--alone", action="store_true", help="thèmes : le mot sans sa phrase")
    parser.add_argument("--show", action="store_true", help="montre chaque erreur (report)")
    args = parser.parse_args(argv)
    themes = args.deck == "themes"
    if args.alone and not themes:
        parser.error("--alone ne vaut que pour --deck themes")
    if args.action == "voices":
        synthesize(theme_corpus(args.alone) if themes else corpus(args.part))
    elif args.action == "listen" and themes:
        listen(themes_part(args.alone), theme_corpus(args.alone), args.condition, args.workers)
    elif args.action == "listen":
        listen(args.part, corpus(args.part), args.condition, args.workers)
    elif themes:
        report_themes(args.condition, args.show, args.alone)
    else:
        report(args.part, args.condition, args.show)
    return 0


if __name__ == "__main__":
    sys.exit(main())
