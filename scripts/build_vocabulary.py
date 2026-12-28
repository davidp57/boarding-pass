"""Classe les mots du dictionnaire hors thème (`content/vocabulary.json`).

Usage, depuis la racine du dépôt :

    .venv\\Scripts\\python scripts/build_vocabulary.py add tranche.json  # ajoute des mots
    .venv\\Scripts\\python scripts/build_vocabulary.py check             # recalcule et compare
    .venv\\Scripts\\python scripts/build_vocabulary.py classify          # recalcule et réécrit
    .venv\\Scripts\\python scripts/build_vocabulary.py stats             # répartition des mots
    .venv\\Scripts\\python scripts/build_vocabulary.py themes            # homophones des thèmes

Une tranche est une liste JSON de mots rédigés à la main :

    [{ "en": "thorough", "fr": "minutieux", "phonetic": "theu-rô", "register": "standard",
       "example": { "en": "She did a thorough check.", "fr": "Elle a tout vérifié." } }]

Quand la phrase emploie le mot sous une autre forme (« lip » dans « My lips are dry. »), le mot
porte en plus cette forme : `"form": "lips"`.

`add` déduit l'identifiant, la source, la rareté, la prononciation et les homophones, puis ajoute
les mots à la fin du fichier. Il refuse un mot déjà présent, et ne touche jamais aux mots existants.
`classify` ne réécrit que les champs calculés : ni les textes, ni les identifiants, que le
journal d'événements référence.

- Rareté : cinq paliers égaux d'après le rang de la NGSL (mots `standard` seulement).
- Prononciation : pièges des francophones, cherchés dans les phonèmes du CMU Pronouncing
  Dictionary et dans l'orthographe. `scripts/vocabulary_phonemes.json` donne les phonèmes des
  mots absents de ce dictionnaire, ou dont la première prononciation n'est pas la bonne.
- Homophones de la forme employée dans la phrase : mêmes phonèmes, accent tonique mis à part.
  `scripts/vocabulary_spellings.json` y ajoute ses autres écritures (« let me » pour « lemme »).

`themes` écrit les homophones des mots de `content/themes/*.json`, calculés de la même façon ;
le reste de ces fichiers ne change pas, mise en page comprise.

Les données sources se téléchargent au premier lancement dans
`~/.cache/boarding-pass/vocabulary`, jamais dans le dépôt.
Voir docs/architecture.md, « Dictionnaire hors thème ».
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import re
import sys
import urllib.request
from collections import Counter, defaultdict
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
VOCABULARY_FILE = ROOT / "content" / "vocabulary.json"
THEMES_DIR = ROOT / "content" / "themes"
PHONEMES_FILE = ROOT / "scripts" / "vocabulary_phonemes.json"
SPELLINGS_FILE = ROOT / "scripts" / "vocabulary_spellings.json"
CACHE_DIR = Path.home() / ".cache" / "boarding-pass" / "vocabulary"

NGSL_FILE = "NGSL_12_stats.csv"
CMUDICT_FILE = "cmudict.dict"
_CMUDICT_COMMIT = "74790861f652b15e4ac49015a90074ad62a27690"
# Nom, adresse et empreinte SHA-256 : une source modifiée changerait le classement sans bruit
SOURCE_FILES = {
    NGSL_FILE: (
        f"https://www.newgeneralservicelist.com/s/{NGSL_FILE}",
        "2098bab8955a120a9766c6282a51d7d578c6cb0a7d946600d2ffb73ba25a0b44",
    ),
    CMUDICT_FILE: (
        f"https://raw.githubusercontent.com/cmusphinx/cmudict/{_CMUDICT_COMMIT}/{CMUDICT_FILE}",
        "81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22",
    ),
}

SCHEMA_VERSION = 1
SOURCES = [
    {
        "id": "ngsl",
        "name": "New General Service List 1.2 (Browne, Culligan, Phillips)",
        "license": "CC BY-SA 4.0",
        "url": "https://www.newgeneralservicelist.com/new-general-service-list",
    },
    {
        "id": "wiktionary",
        "name": "Wiktionary",
        "license": "CC BY-SA 4.0",
        "url": "https://en.wiktionary.org/",
    },
    {
        "id": "cmudict",
        "name": "CMU Pronouncing Dictionary (Carnegie Mellon University)",
        "license": "BSD-2-Clause",
        "url": "https://github.com/cmusphinx/cmudict",
    },
]
REGISTERS = ("standard", "informal", "uk", "us")
RARITY_TIERS = 5

# Poids de chaque piège : ce qu'il ajoute à la difficulté d'un mot. L'ordre est celui du fichier.
PITFALL_WEIGHTS = {
    "th": 0.5,
    "silent-letters": 0.5,
    "stress": 0.4,
    "ed": 0.4,
    "h": 0.3,
    "vowel-length": 0.25,
    "r": 0.25,
}

type Word = dict[str, Any]
type Phonemes = Mapping[str, Sequence[str]]


# ── Rareté ───────────────────────────────────────────────────────────────────


def rarity_tier(rank: int, total: int) -> int:
    """Palier de 1 (courant) à 5 (rare) : cinq tranches égales de la liste de fréquence."""
    if not 1 <= rank <= total:
        raise ValueError(f"rang {rank} hors de 1 à {total}")
    return (rank * RARITY_TIERS + total - 1) // total


# ── Prononciation ────────────────────────────────────────────────────────────

_SHORT_LONG = frozenset({"IH", "IY", "UH", "UW"})
# Une consonne écrite dont aucun de ces sons ne s'entend est muette (« doubt », « walk », « sign »)
_LETTER_SOUNDS = {
    "b": {"B"},
    "d": {"D", "JH", "T"},
    "k": {"K"},
    "l": {"L"},
    "p": {"P", "F"},
    "s": {"S", "Z", "SH", "ZH"},
    "t": {"T", "CH", "SH", "TH", "DH", "D", "ZH"},
}
# Graphie et son attendu : la lettre est muette si le son manque
_SILENT_PATTERNS: tuple[tuple[re.Pattern[str], str], ...] = (
    (re.compile(r"^(wr|who)|^answer|sword"), "W"),
    (re.compile(r"^ps|pboard"), "P"),
    (re.compile(r"st(le|en)|ften"), "T"),
    (re.compile(r"scle"), "K"),
    (re.compile(r"(?<![csptgw])h"), "HH"),
    (re.compile(r"(?<!r)gu[eiy]|bui"), "W"),
)
# Mots-outils que le CMU accentue, mais qui sont faibles dans une expression (« leg it »)
_WEAK_WORDS = frozenset({"be", "he", "is", "it", "me", "she", "to", "we", "you"})
_LETTERS_ONLY = re.compile(r"[a-z\s'’.,!?-]+")


def _bare(phonemes: Sequence[str]) -> list[str]:
    return [p.rstrip("012") for p in phonemes]


def _has_silent_letter(word: str, phonemes: Sequence[str]) -> bool:
    sounds_in_order = _bare(phonemes)
    sounds = set(sounds_in_order)
    if any(letter in word and not (wanted & sounds) for letter, wanted in _LETTER_SOUNDS.items()):
        return True
    if any(pattern.search(word) and sound not in sounds for pattern, sound in _SILENT_PATTERNS):
        return True
    # « knackered » a un K plus loin, « bomb » un B au début : seule la place du son compte
    if word.startswith("kn") and sounds_in_order[0] != "K":
        return True
    if word.endswith(("mb", "mn")) and sounds_in_order[-1] == "M":
        return True
    # « gh » s'entend dans « ghost » (G) et « laugh » (F), pas dans « night ». Le F de « fight »
    # est celui du f : on ne regarde qu'après la première voyelle
    if "gh" in word:
        first_vowel = next(i for i, p in enumerate(phonemes) if p[-1].isdigit())
        if not word.startswith("gh") and not {"G", "F"} & set(sounds_in_order[first_vowel:]):
            return True
    # Le g seul, dans « sign », est muet dès qu'aucun de ses sons ne s'entend
    elif "g" in word and not sounds & {"G", "JH", "NG", "ZH"}:
        return True
    # Voyelle écrite qui ne s'entend pas (« business », « vegetable ») ; le e final ne compte pas
    spelled = re.sub(r"(?<=[^aeiouy])e[sd]?$", "", word.replace("qu", "q"))
    # Le e de « table » compte pour une syllabe, pas celui de « grilled »
    if re.search(r"[^aeiouyl]l$", spelled) and word.endswith(("le", "les", "led")):
        spelled += "e"
    # « everyone » : le y et le o sont deux voyelles
    groups = re.findall(r"[aeiouy]+", spelled.removeprefix("y").replace("yo", "y o"))
    return len(groups) > _syllables(phonemes)


def _syllables(phonemes: Sequence[str]) -> int:
    return sum(p[-1].isdigit() for p in phonemes)


def _stress_is_early(phonemes: Sequence[str]) -> bool:
    """Trois syllabes ou plus, sans l'accent sur la dernière, où le français le mettrait."""
    vowels = [p for p in phonemes if p[-1].isdigit()]
    return len(vowels) >= 3 and not vowels[-1].endswith("1")


def _is_ed_form(word: str, phonemes: Sequence[str], known: Phonemes) -> bool:
    """« tired », « wanted » : un -ed ajouté à un mot, pas « need » ni « hundred »."""
    if len(word) < 5 or not word.endswith("ed") or word.endswith("eed"):
        return False
    # Le e ne s'entend pas (« chuffed ») : c'est toujours la terminaison -ed
    if phonemes[-2].rstrip("012") not in {"AH", "EH", "IH"}:
        return True
    stems = [word[:-2], word[:-1]]
    if word[-3] == word[-4]:
        stems.append(word[:-3])
    if word.endswith("ied"):
        stems.append(word[:-3] + "y")
    return any(stem in known for stem in stems)


def pitfalls(word: str, phonemes: Sequence[str], known: Phonemes) -> set[str]:
    """Pièges d'un mot seul, écrit en minuscules, pour un francophone."""
    found: set[str] = set()
    bare = _bare(phonemes)
    if {"TH", "DH"} & set(bare):
        found.add("th")
    if "HH" in bare:
        found.add("h")
    if any(p.endswith("1") and p[:-1] in _SHORT_LONG for p in phonemes):
        found.add("vowel-length")
    if "R" in bare or "ER1" in phonemes:
        found.add("r")
    if _has_silent_letter(word, phonemes):
        found.add("silent-letters")
    if _stress_is_early(phonemes):
        found.add("stress")
    if _is_ed_form(word, phonemes, known):
        found.add("ed")
    return found


def tokens(text: str) -> list[str]:
    """Mots d'une expression, comme le CMU Pronouncing Dictionary les écrit."""
    return re.findall(r"[a-z]+(?:'[a-z]+)*", text.lower().replace("’", "'"))


def pronunciation(text: str, known: Phonemes, overrides: Phonemes) -> Word:
    """Score de 0 à 1 et liste des pièges d'un mot ou d'une expression."""
    # Un chiffre ou un accent disparaîtrait sans bruit du calcul
    if not _LETTERS_ONLY.fullmatch(text.lower()):
        raise ValueError(f"« {text} » : à écrire en lettres, sans chiffre ni accent")
    found: set[str] = set()
    words = tokens(text)
    for token in words:
        phonemes = overrides.get(token) or known.get(token)
        if not phonemes:
            raise KeyError(f"« {token} » : phonèmes inconnus, à ajouter à {PHONEMES_FILE.name}")
        weak = len(words) > 1 and token in _WEAK_WORDS
        found |= pitfalls(token, phonemes, known) - ({"vowel-length"} if weak else set())
    ease = 1.0
    for pitfall in found:
        ease *= 1 - PITFALL_WEIGHTS[pitfall]
    return {
        "score": round(1 - ease, 2),
        "pitfalls": [p for p in PITFALL_WEIGHTS if p in found],
    }


# ── Homophones ───────────────────────────────────────────────────────────────

type SoundIndex = Mapping[tuple[str, ...], Sequence[str]]


def sound_index(known: Phonemes) -> dict[tuple[str, ...], list[str]]:
    """Mots du dictionnaire du CMU par suite de sons ; ni sigles ni formes à apostrophe."""
    index: dict[tuple[str, ...], list[str]] = defaultdict(list)
    for word, phonemes in known.items():
        if re.fullmatch(r"[a-z]{2,}", word):
            index[tuple(_bare(phonemes))].append(word)
    return dict(index)


def homophones(form: str, known: Phonemes, overrides: Phonemes, index: SoundIndex) -> list[str]:
    """Mots qui sonnent comme `form` : « see » pour « sea ». Une expression n'en a pas."""
    word = form.lower()
    phonemes = overrides.get(word) or known.get(word)
    if not phonemes:
        return []
    return sorted(set(index.get(tuple(_bare(phonemes)), ())) - {word})


def same_sounding(
    word: Word,
    known: Phonemes,
    overrides: Phonemes,
    index: SoundIndex,
    spellings: Mapping[str, Sequence[str]],
) -> list[str]:
    """Champ `homophones` d'un mot : homophones et autres écritures de sa forme dans la phrase."""
    form = word.get("form") or word["en"]
    return [*homophones(form, known, overrides, index), *spellings.get(form.lower(), ())]


def with_homophones(text: str, find: Callable[[Word], Sequence[str]]) -> str:
    """Fichier d'un thème, avec les homophones de ses mots ; la mise en page est gardée."""
    for level in json.loads(text)["levels"].values():
        for word in level["words"]:
            start = re.search(rf'\{{\s*"id": "{word["id"]}",\s*"kind"', text)
            if not start:
                raise ValueError(f"« {word['id']} » : mot à écrire avec `id` puis `kind` en tête")
            _, end = json.JSONDecoder().raw_decode(text, start.start())
            entry = re.sub(r',\s*"homophones": \[[^\]]*\]', "", text[start.start() : end])
            if same := find(word):
                body = entry[:-1].rstrip()
                field = json.dumps(same, ensure_ascii=False)
                entry = f'{body},\n          "homophones": {field}{entry[len(body) :]}'
            text = text[: start.start()] + entry + text[end:]
    return text


# ── Fichier de mots ──────────────────────────────────────────────────────────


def word_id(text: str) -> str:
    """Identifiant stable d'un mot : `dico-` et le mot en kebab-case."""
    slug = re.sub(r"[^a-z0-9]+", "-", re.sub(r"['’]", "", text.lower())).strip("-")
    if not slug:
        raise ValueError(f"« {text} » : aucun identifiant possible")
    return f"dico-{slug}"


def classify(
    word: Word,
    ranks: Mapping[str, int],
    known: Phonemes,
    overrides: Phonemes,
    index: SoundIndex,
    spellings: Mapping[str, Sequence[str]],
) -> Word:
    """Mot complété : champs calculés refaits, textes et identifiant inchangés."""
    register = word["register"]
    if register not in REGISTERS:
        raise ValueError(f"« {word['en']} » : registre « {register} » inconnu")
    standard = register == "standard"
    rank = ranks.get(word["en"].lower()) if standard else None
    if standard and rank is None:
        raise KeyError(f"« {word['en']} » : absent de la NGSL")
    same = same_sounding(word, known, overrides, index, spellings)
    return {
        "id": word.get("id") or word_id(word["en"]),
        "en": word["en"],
        "fr": word["fr"],
        "phonetic": word["phonetic"],
        "example": {"en": word["example"]["en"], "fr": word["example"]["fr"]},
        # Absents quand il n'y a rien à dire : la plupart des mots s'emploient tels quels
        **({"form": word["form"]} if word.get("form") else {}),
        **({"homophones": same} if same else {}),
        "source": "ngsl" if standard else "wiktionary",
        "register": register,
        "rank": rank,
        "rarity": rarity_tier(rank, len(ranks)) if rank is not None else None,
        "pronunciation": pronunciation(word["en"], known, overrides),
    }


def add_words(
    vocabulary: Mapping[str, Any], new: Sequence[Word], complete: Callable[[Word], Word]
) -> dict[str, Any]:
    """Vocabulaire suivi des nouveaux mots ; les mots existants restent tels quels."""
    words = list(vocabulary["words"])
    ids = {word["id"] for word in words}
    texts = {word["en"].lower() for word in words}
    for entry in new:
        word = complete({key: value for key, value in entry.items() if key != "id"})
        if word["id"] in ids or word["en"].lower() in texts:
            raise ValueError(f"« {word['en']} » : déjà dans le dictionnaire")
        ids.add(word["id"])
        texts.add(word["en"].lower())
        words.append(word)
    return {**vocabulary, "words": words}


def empty_vocabulary() -> dict[str, Any]:
    return {"schemaVersion": SCHEMA_VERSION, "sources": SOURCES, "words": []}


def dump(vocabulary: Mapping[str, Any]) -> str:
    return json.dumps(vocabulary, ensure_ascii=False, indent=2) + "\n"


# ── Données sources ──────────────────────────────────────────────────────────


def download_sources(cache_dir: Path) -> None:
    cache_dir.mkdir(parents=True, exist_ok=True)
    for name, (url, sha256) in SOURCE_FILES.items():
        target = cache_dir / name
        if target.is_file() and hashlib.sha256(target.read_bytes()).hexdigest() == sha256:
            continue
        print(f"Téléchargement de {name}…")
        request = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})  # noqa: S310
        with urllib.request.urlopen(request, timeout=60) as response:  # noqa: S310
            data = response.read()
        digest = hashlib.sha256(data).hexdigest()
        if digest != sha256:
            raise RuntimeError(f"{name} : empreinte inattendue {digest}")
        target.write_bytes(data)


def load_ranks(path: Path) -> dict[str, int]:
    """Rang de chaque mot de la NGSL, 1 pour le plus fréquent."""
    with path.open(encoding="utf-8-sig", newline="") as file:
        return {row["Lemma"].lower(): int(row["SFI Rank"]) for row in csv.DictReader(file)}


def load_phonemes(path: Path) -> dict[str, list[str]]:
    """Première prononciation de chaque mot ; les variantes `mot(2)` sont ignorées."""
    known: dict[str, list[str]] = {}
    for line in path.read_text(encoding="utf-8").splitlines():
        word, *phonemes = line.split("#")[0].split()
        if not word.endswith(")"):
            known[word] = phonemes
    return known


def load_overrides(path: Path) -> dict[str, list[str]]:
    data: dict[str, str] = json.loads(path.read_text(encoding="utf-8"))
    return {word: phonemes.split() for word, phonemes in data.items()}


def load_spellings(path: Path) -> dict[str, list[str]]:
    """Autres graphies d'une forme, à accepter comme elle."""
    data: dict[str, list[str]] = json.loads(path.read_text(encoding="utf-8"))
    return data


# ── Commandes ────────────────────────────────────────────────────────────────


def print_stats(words: Sequence[Word]) -> None:
    print(f"{len(words)} mots")
    print("paliers :", dict(sorted(Counter(w["rarity"] for w in words if w["rarity"]).items())))
    print("registres :", dict(Counter(w["register"] for w in words)))
    print("pièges :", dict(Counter(p for w in words for p in w["pronunciation"]["pitfalls"])))
    hard = sum(w["pronunciation"]["score"] >= 0.5 for w in words)
    print(f"score de prononciation de 0,5 ou plus : {hard}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("command", choices=("add", "check", "classify", "stats", "themes"))
    parser.add_argument("slice", type=Path, nargs="?", help="tranche à ajouter (commande add)")
    parser.add_argument("--file", type=Path, default=VOCABULARY_FILE)
    parser.add_argument("--cache-dir", type=Path, default=CACHE_DIR)
    args = parser.parse_args(argv)
    if (args.command == "add") != (args.slice is not None):
        parser.error("un fichier de tranche va avec la commande add, et seulement avec elle")

    if args.file.is_file():
        vocabulary = json.loads(args.file.read_text(encoding="utf-8"))
    elif args.command == "add":
        vocabulary = empty_vocabulary()
    else:
        parser.error(f"fichier introuvable : {args.file}")
    if args.command == "stats":
        print_stats(vocabulary["words"])
        return 0

    download_sources(args.cache_dir)
    ranks = load_ranks(args.cache_dir / NGSL_FILE)
    known = load_phonemes(args.cache_dir / CMUDICT_FILE)
    overrides = load_overrides(PHONEMES_FILE)
    index = sound_index(known)
    spellings = load_spellings(SPELLINGS_FILE)

    if args.command == "themes":
        for file in sorted(THEMES_DIR.glob("*.json")):
            text = file.read_text(encoding="utf-8")
            updated = with_homophones(
                text, lambda word: same_sounding(word, known, overrides, index, spellings)
            )
            file.write_text(updated, encoding="utf-8", newline="\n")
            print(f"{file.name} : {updated.count('"homophones"')} mots avec homophones")
        return 0

    def complete(word: Word) -> Word:
        return classify(word, ranks, known, overrides, index, spellings)

    if args.command == "add":
        new = json.loads(args.slice.read_text(encoding="utf-8"))
        result = add_words(vocabulary, new, complete)
    else:
        result = {**vocabulary, "words": [complete(word) for word in vocabulary["words"]]}
    if args.command == "check":
        stale = [
            old["id"]
            for old, fresh in zip(vocabulary["words"], result["words"], strict=True)
            if old != fresh
        ]
        for item in stale:
            print(f"{item} : classement périmé")
        print(f"{len(result['words'])} mots vérifiés, {len(stale)} à reclasser.")
        return 1 if stale else 0
    args.file.write_text(dump(result), encoding="utf-8", newline="\n")
    print_stats(result["words"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
