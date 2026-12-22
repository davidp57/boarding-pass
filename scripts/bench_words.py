"""Banc de mesure de la reconnaissance d'un mot isolé (exercice « Dictionnaire »).

Usage, depuis la racine du dépôt, avec l'extra `voice` :

    .venv\\Scripts\\python scripts/bench_words.py voices --part tune      # synthèse, en cache
    .venv\\Scripts\\python scripts/bench_words.py listen --part tune      # Whisper, en cache
    .venv\\Scripts\\python scripts/bench_words.py report --part tune      # les deux taux

Deux taux : le mot juste refusé, et le mot faux accepté (un autre mot est dit à la place).
Le jugement est celui de l'app : le comparateur de `frontend/src/core/match.ts`, lancé par Node.
Les mots se partagent en deux parts, `tune` (réglages) et `test` (jamais regardée pour régler).
Les voix sont synthétiques : elles ne remplacent pas un vrai francophone au micro.

Rien n'est joué : l'audio va du synthétiseur au modèle, en fichiers dans
`~/.cache/boarding-pass/bench-words`, jamais dans le dépôt.
Voir docs/architecture.md, « Mot isolé ».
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
from collections import Counter
from collections.abc import Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(ROOT), str(ROOT / "scripts")]

from build_vocabulary import VOCABULARY_FILE  # noqa: E402
from generate_audio import MODEL_DIR  # noqa: E402
from word_neighbors import Lexicon, load_lexicon, vocabulary_words  # noqa: E402

from backend.content.speech import Voice  # noqa: E402
from backend.services.asr import SAMPLE_RATE, Audio, WhisperTranscriber  # noqa: E402
from backend.services.word_asr import WordScores, judge_word, neighbors_of  # noqa: E402

CACHE = Path.home() / ".cache" / "boarding-pass" / "bench-words"
PARTS = ("tune", "test")
# Voix modèles de l'app, puis une voix française qui lit les phonèmes anglais : un accent
MODEL_VOICES = (Voice("en-US", "af_heart", "en-us"), Voice("en-GB", "bf_emma", "en-gb"))
ACCENT_VOICE = Voice("fr-FR", "ff_siwis", "en-us")
CONDITIONS = ("clean", "degraded", "accent")
# Essais par part et par voix : mots justes, pièges d'un francophone, autres voisins, sans rapport
COUNTS = {"right": 100, "trap": 70, "near": 30, "far": 20, "phrase": 15, "noise": 5}
NOISE = "~"  # essai sans voix : le bruit de la pièce seul
# Colonnes du rapport : ce qui est dit à la place du mot
WRONG = {
    "trap": "piège",
    "near": "voisin",
    "far": "autre mot",
    "phrase": "expression",
    "noise": "bruit",
}
STRICTNESS = ("souple", "normale", "stricte")  # ordre de `THRESHOLDS`, dans match.ts


@dataclass(frozen=True)
class Item:
    """Un essai : `said` est dit, `expected` est affiché."""

    kind: str
    expected: str
    said: str


def part_of(word: str) -> str:
    """Part d'un mot, tirée de son empreinte : stable quand le dictionnaire grandit."""
    return PARTS[hashlib.sha256(word.encode()).digest()[0] % 2]


def corpus(part: str, lexicon: Lexicon) -> list[Item]:
    words = [w for w in vocabulary_words() if part_of(w) == part and lexicon.knows(w)]
    rng = random.Random(f"bench-words/{part}")
    traps = [Item("trap", w, x) for w in words for x in lexicon.traps(w)]
    near = [Item("near", w, x) for w in words for x in lexicon.near(w)]
    others = rng.sample(words, 2 * COUNTS["far"])
    return [
        *(Item("right", w, w) for w in rng.sample(words, COUNTS["right"])),
        *rng.sample(traps, COUNTS["trap"]),
        *rng.sample(near, COUNTS["near"]),
        *(Item("far", a, b) for a, b in zip(others[::2], others[1::2], strict=True)),
        *(Item("phrase", w, p) for w, p in zip(others, phrases(rng), strict=False)),
        *(Item("noise", w, NOISE) for w in others[-COUNTS["noise"] :]),
    ]


def phrases(rng: random.Random) -> list[str]:
    """Expressions du dictionnaire, dites à la place d'un mot sans rapport."""
    words = json.loads(VOCABULARY_FILE.read_text(encoding="utf-8"))["words"]
    return rng.sample([w["en"] for w in words if " " in w["en"]], COUNTS["phrase"])


def voices(condition: str) -> Sequence[Voice]:
    return (ACCENT_VOICE,) if condition == "accent" else MODEL_VOICES


# ── Synthèse ─────────────────────────────────────────────────────────────────


def voice_file(word: str, voice: Voice) -> Path:
    return CACHE / "voices" / voice.name / f"{re.sub(r'[^a-z]', '_', word.lower())}.npy"


def phonemes_file() -> Path:
    return CACHE / "voices" / "phonemes.json"


def synthesize(items: Sequence[Item]) -> None:
    """Dit les mots, et note les phonèmes lus : deux homophones d'une voix ne s'opposent pas."""
    import onnxruntime
    from kokoro_onnx import Kokoro

    options = onnxruntime.SessionOptions()
    options.intra_op_num_threads = 8
    session = onnxruntime.InferenceSession(
        str(MODEL_DIR / "kokoro-v1.0.onnx"), options, providers=["CPUExecutionProvider"]
    )
    kokoro = Kokoro.from_session(session, str(MODEL_DIR / "voices-v1.0.bin"))
    known: dict[str, str] = {}
    if phonemes_file().is_file():
        known = json.loads(phonemes_file().read_text(encoding="utf-8"))
    for word in {i.said for i in items} | {i.expected for i in items}:
        for lang in ("en-us", "en-gb"):
            known[f"{lang}/{word}"] = kokoro.tokenizer.phonemize(word, lang)
    for word in sorted({i.said for i in items} - {NOISE}):
        for voice in (*MODEL_VOICES, ACCENT_VOICE):
            target = voice_file(word, voice)
            if target.is_file():
                continue
            samples, rate = kokoro.create(word, voice=voice.name, lang=voice.lang, speed=1.0)
            target.parent.mkdir(parents=True, exist_ok=True)
            np.save(target, resample(samples.astype(np.float32), rate))
    phonemes_file().write_text(json.dumps(known, ensure_ascii=False), encoding="utf-8")


def resample(samples: Audio, rate: int) -> Audio:
    import av
    from av.audio.resampler import AudioResampler

    frame = av.AudioFrame.from_ndarray(samples[None], format="flt", layout="mono")
    frame.sample_rate = rate
    resampler = AudioResampler(format="flt", layout="mono", rate=SAMPLE_RATE)
    pieces = [out.to_ndarray().reshape(-1) for f in (frame, None) for out in resampler.resample(f)]
    return np.concatenate(pieces).astype(np.float32)


def take(word: str, voice: Voice, condition: str) -> Audio:
    """La prise telle que le téléphone l'enverrait : un peu de fond avant et après le mot."""
    if word == NOISE:
        voiced: Audio = np.zeros(SAMPLE_RATE, dtype=np.float32)
    else:
        voiced = np.load(voice_file(word, voice))
    voiced = voiced / max(float(np.abs(voiced).max()), 1e-6) * 0.5
    room = np.zeros(int(0.2 * SAMPLE_RATE), dtype=np.float32)
    audio = np.concatenate([room, voiced, room])
    seed = int.from_bytes(hashlib.sha256(f"{word}/{voice.name}".encode()).digest()[:4])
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


def result_file(model: str, part: str, condition: str) -> Path:
    return CACHE / "heard" / f"{model}-{part}-{condition}.json"


def listen(model: str, part: str, condition: str, workers: int) -> None:
    """Relève une fois par prise tout ce que les réglages comparent, avec le code du serveur."""
    items = corpus(part, load_lexicon())
    sounds = json.loads(phonemes_file().read_text(encoding="utf-8"))
    jobs = [
        (item, voice)
        for item in items
        for voice in voices(condition)
        if item.kind in ("right", "phrase", "noise")
        or sounds[f"{voice.lang}/{item.said}"] != sounds[f"{voice.lang}/{item.expected}"]
    ]

    def work(n: int) -> list[dict[str, Any]]:
        transcriber = WhisperTranscriber(model, 2)
        rows = []
        for item, voice in jobs[n::workers]:
            audio = take(item.said, voice, condition)
            neighbors = neighbors_of(item.expected)
            assert neighbors is not None, item.expected
            words = [item.expected, *neighbors.same, *neighbors.others]
            result = transcriber.score_word(audio, words)
            rows.append(
                {
                    **asdict(item),
                    "voice": voice.name,
                    "before": transcriber.transcribe(audio),
                    "heard": result.heard if result else (),
                    "scores": result.scores if result else None,
                }
            )
        return rows

    with ThreadPoolExecutor(workers) as pool:
        rows = [row for rows in pool.map(work, range(workers)) for row in rows]
    target = result_file(model, part, condition)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(json.dumps(rows, ensure_ascii=False, indent=0), encoding="utf-8")
    print(f"{target} : {len(rows)} prises", flush=True)


# ── Jugement par le comparateur de l'app ─────────────────────────────────────

_JUDGE = """
import { readFileSync } from 'node:fs'
import { matchUtterance, THRESHOLDS } from './match.mjs'
import { matchWord } from './word.mjs'
const takes = JSON.parse(readFileSync(0, 'utf8'))
const thresholds = Object.values(THRESHOLDS)
console.log(JSON.stringify(takes.map(({ expected, alternatives, verdict }) =>
  thresholds.map((t) => (verdict
    ? matchWord(expected, verdict, t)
    : matchUtterance(expected, alternatives, t)).ok))))
"""


def judge(takes: Sequence[dict[str, Any]]) -> list[list[bool]]:
    """Validé ou non par le code de l'app, à chaque exigence de `STRICTNESS`."""
    with tempfile.TemporaryDirectory() as folder:
        frontend = ROOT / "frontend"
        rolldown = frontend / "node_modules" / "rolldown" / "bin" / "cli.mjs"
        for name in ("match", "word"):
            bundle = Path(folder) / f"{name}.mjs"
            subprocess.run(
                ["node", str(rolldown), f"src/core/{name}.ts", "-o", str(bundle)],
                cwd=frontend,
                check=True,
                capture_output=True,
            )
        script = Path(folder) / "judge.mjs"
        script.write_text(_JUDGE, encoding="utf-8")
        done = subprocess.run(
            ["node", str(script)],
            input=json.dumps(takes),
            check=True,
            capture_output=True,
            encoding="utf-8",
        )
    accepted: list[list[bool]] = json.loads(done.stdout)
    return accepted


def as_before(row: dict[str, Any]) -> dict[str, Any]:
    """Ce que l'app jugeait avant : la transcription libre, par le comparateur de phrases."""
    return {"expected": row["expected"], "alternatives": row["before"]}


def with_silence(row: dict[str, Any]) -> dict[str, Any]:
    """Le même comparateur, sur la transcription du mot entouré de silence."""
    return {"expected": row["expected"], "alternatives": row["heard"][:1]}


def as_shipped(row: dict[str, Any]) -> dict[str, Any]:
    """Le jugement du serveur ; sans voix détectée, rien n'est entendu."""
    if row["scores"] is None:
        return {"expected": row["expected"], "alternatives": []}
    neighbors = neighbors_of(row["expected"])
    assert neighbors is not None
    result = WordScores(tuple(row["heard"]), row["scores"])
    return {
        "expected": row["expected"],
        "verdict": asdict(judge_word(row["expected"], neighbors, result)),
    }


def report(model: str, part: str, condition: str) -> None:
    rows = json.loads(result_file(model, part, condition).read_text(encoding="utf-8"))
    counts = Counter(row["kind"] for row in rows)
    print(f"{model}, part {part}, {condition} ({len(rows)} prises), en %")
    wrong_takes = sum(counts[k] for k in WRONG)
    print(f"{'':21}{'juste refusé':>13}{'faux accepté':>13}  dont", end="")
    print("".join(f"{WRONG[k]:>11}" for k in WRONG))
    print(f"{'':21}{'n=' + str(counts['right']):>13}{'n=' + str(wrong_takes):>13}      ", end="")
    print("".join(f"{'n=' + str(counts[k]):>11}" for k in WRONG))
    for name, how in (("avant", as_before), ("silence", with_silence), ("livré", as_shipped)):
        accepted = judge([how(row) for row in rows])
        for n, strictness in enumerate(STRICTNESS):
            ok = Counter(r["kind"] for r, a in zip(rows, accepted, strict=True) if a[n])
            refused = 100 * (1 - ok["right"] / counts["right"])
            passed = 100 * sum(ok[k] for k in WRONG) / wrong_takes
            wrong = "".join(f"{100 * ok[k] / counts[k]:11.0f}" for k in WRONG)
            print(f"{name + ', ' + strictness:21}{refused:13.1f}{passed:13.1f}      {wrong}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("action", choices=("voices", "listen", "report"))
    parser.add_argument("--part", choices=PARTS, default="tune")
    parser.add_argument("--condition", choices=CONDITIONS, default="clean")
    parser.add_argument("--model", default="base.en")
    parser.add_argument("--workers", type=int, default=4, help="deux threads chacun")
    args = parser.parse_args(argv)
    if args.action == "voices":
        synthesize(corpus(args.part, load_lexicon()))
    elif args.action == "listen":
        listen(args.model, args.part, args.condition, args.workers)
    else:
        report(args.model, args.part, args.condition)
    return 0


if __name__ == "__main__":
    sys.exit(main())
