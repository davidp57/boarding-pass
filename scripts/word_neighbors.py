"""Mots proches d'un mot du dictionnaire, par le son : les pièges d'un francophone.

Usage, depuis la racine du dépôt :

    .venv\\Scripts\\python scripts/word_neighbors.py   # réécrit backend/content/word_neighbors.json

Un piège change un seul son : « ship » pour « sheep », « tank » pour « thank », « air » pour
« hair ». Les phonèmes viennent du CMU Pronouncing Dictionary, que `build_vocabulary.py`
télécharge. Un mot du lexique est un mot courant : Whisper l'écrit d'un seul jeton.
Voir docs/architecture.md, « Mot isolé ».
"""

from __future__ import annotations

import json
import re
import sys
from collections import defaultdict
from collections.abc import Callable, Iterable, Iterator, Mapping
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

from build_vocabulary import CACHE_DIR, CMUDICT_FILE, PHONEMES_FILE, VOCABULARY_FILE  # noqa: E402

NEIGHBORS_FILE = ROOT / "backend" / "content" / "word_neighbors.json"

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

    def homophones(self, word: str) -> list[str]:
        """Mots qui sonnent exactement comme `word` : « see » pour « sea »."""
        return sorted(self._same_sound(word) - {word})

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


def vocabulary_words() -> list[str]:
    """Mots seuls du dictionnaire (les expressions n'ont pas de piège à un son)."""
    words = json.loads(VOCABULARY_FILE.read_text(encoding="utf-8"))["words"]
    return [w["en"].lower() for w in words if _WORD.fullmatch(w["en"].lower())]


def load_lexicon(every_word: bool = False) -> Lexicon:
    """Lexique des mots courants ; `every_word` y ajoute les mots du dictionnaire que le CMU
    Pronouncing Dictionary ignore, avec les phonèmes de `vocabulary_phonemes.json`."""
    from faster_whisper.utils import download_model
    from tokenizers import Tokenizer

    tokenizer = Tokenizer.from_file(str(Path(download_model("base.en")) / "tokenizer.json"))
    vocabulary = set(vocabulary_words())
    rank: dict[str, int] = {}

    def common(word: str) -> bool:
        ids = tokenizer.encode(f" {word}", add_special_tokens=False).ids
        # Les jetons ont été appris du plus fréquent au plus rare : leur numéro classe les mots
        if len(ids) == 1:
            rank[word] = ids[0]
        return word in vocabulary or word in rank

    text = (CACHE_DIR / CMUDICT_FILE).read_text(encoding="utf-8")
    pronunciations = read_pronunciations(text, common)
    if every_word:
        extra = json.loads(PHONEMES_FILE.read_text(encoding="utf-8"))
        for word in vocabulary - pronunciations.keys():
            if word in extra:
                sounds = extra[word].split()
                pronunciations[word] = [tuple(re.sub(r"\d", "", s) for s in sounds)]
    return Lexicon(pronunciations, rank)


# Voisins ordinaires gardés par mot, en plus des pièges : les plus courants
NEAR_LIMIT = 8
# Un voisin s'affiche (« J'ai entendu : … ») : pas de mot vulgaire, comme dans le dictionnaire
VULGAR = frozenset(
    {"anal", "arse", "ass", "cock", "crap", "cum", "cunt", "dick", "fag", "fuck", "ho", "piss"}
    | {"porn", "prick", "rape", "shit", "slut", "tit", "tits", "turd", "twat", "wank", "whore"}
)


def neighbors(lexicon: Lexicon, words: Iterable[str]) -> dict[str, dict[str, list[str]]]:
    """Contenu de `word_neighbors.json` : homophones et voisins de chaque mot connu."""

    def clean(found: list[str]) -> list[str]:
        return [word for word in found if word not in VULGAR]

    return {
        word: {
            "same": lexicon.homophones(word),
            "others": [*clean(lexicon.traps(word)), *clean(lexicon.near(word))[:NEAR_LIMIT]],
        }
        for word in sorted(set(words))
        if lexicon.knows(word)
    }


def main() -> int:
    words = vocabulary_words()
    found = neighbors(load_lexicon(every_word=True), words)
    lines = [f"{json.dumps(w)}: {json.dumps(entry)}" for w, entry in found.items()]
    NEIGHBORS_FILE.write_text("{\n" + ",\n".join(lines) + "\n}\n", encoding="utf-8", newline="\n")
    missing = sorted(set(words) - found.keys())
    print(f"{len(found)} mots écrits, sans phonèmes : {', '.join(missing) or 'aucun'}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
