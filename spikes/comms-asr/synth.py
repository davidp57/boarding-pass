"""Lit le corpus avec les voix Piper, propre et en version radio. Écrit des fichiers, ne joue rien.

    python synth.py               génère ce qui manque
    python synth.py --phonemes    montre ce que la voix dira, sans rien générer

Les voix françaises lisent un mot anglais à la française (« bombs away » → « bon za-ouais »).
`SAY` le réécrit comme un francophone le dirait à peu près. Personne ne l'a vérifié à l'oreille :
c'est une des raisons pour lesquelles ces voix servent à mettre au point, pas à décider.
"""

import argparse
import re
import zlib

import numpy as np
from audio import RATE, radio, resample, write_wav
from common import data_dir, load
from fetch import model_path

SAY = {
    # Indicatifs et lieux
    "Archer": "Artcheur", "Hawg": "Hog", "Uzi": "Ouzi", "Blue": "Blou", "Enfield": "Ennfild",
    "Springfield": "Sprinngfild", "Viper": "Vaïpeur", "Dodge": "Dodje", "Magic": "Madjik",
    "Comet": "Comette", "Texaco": "Texaco", "Axeman": "Axmane", "Colt": "Colte",
    "Batumi": "Batoumi", "Kobuleti": "Koboulèti", "Gudauta": "Goudaouta", "Incirlik": "Inndjirlik",
    "Ramat David": "Ramatte David",
    # Sigles
    "QNH": "ku ène hache", "ILS": "i èle èsse", "RTB": "ère té bé", "TACAN": "Takanne",
    "F seize": "èf seize", "S A": "èsse a", "X-ray": "ixe ré",
    # Termes anglais
    "check-in": "tchèk ine", "bullseye": "boulzaille", "bulls": "boulze", "angels": "éndjeulze",
    "declare": "diclère", "flank": "flannk", "engaging": "enn guédjinng",
    "east group": "iste groupe",
    "fox": "foxe", "pump": "pammpe", "south": "saousse", "leader": "lideur",
    "trailer": "tréïleur", "cold": "colde", "bogey dope": "bogui dope", "bogey": "bogui",
    "judy": "djoudi", "single": "sinngueule", "hostile": "hostaïle", "maddog": "maddogue",
    "splash": "splache", "bandits": "banedites", "request": "rikouèste", "picture": "piktcheur",
    "commit": "commite", "vector": "vècteur", "tanker": "tannkeur", "bingo": "binngo",
    "spike": "spaïke", "Magnum": "Mague nomme", "winchester": "ouinntchèsteur", "new": "niou",
    "slow": "slo", "hot": "hotte", "faded": "féïdide", "committing": "comitinng", "in": "ine",
    "thunder": "seundeur", "bombs away": "bomms aouè", "egressing": "igressinng", "out": "aoute",
    "rifle": "raïfeule", "lasing": "léïzinng", "Hard floor": "Harde flor", "ceiling": "silinng",
    "sector red": "sècteur rède", "nine line": "naïne laïne", "Tango": "Tanngo", "Golf": "Golfe",
    "tally": "tali", "visual": "vijoual", "cleared": "clirde", "Abort": "Aborte",
}  # fmt: skip
_PATTERN = re.compile(
    r"(?<![\w-])(" + "|".join(map(re.escape, sorted(SAY, key=len, reverse=True))) + r")(?![\w-])",
    re.IGNORECASE,
)
_LOOKUP = {k.lower(): v for k, v in SAY.items()}


def spoken(text: str) -> str:
    return _PATTERN.sub(lambda m: _LOOKUP[m[1].lower()], text)


def main() -> None:
    from piper_tts import PiperVoice, SynthesisConfig

    parser = argparse.ArgumentParser()
    parser.add_argument("--phonemes", action="store_true")
    show = parser.parse_args().phonemes
    out = data_dir() / "voix"
    for name, spec in load("models.json")["voices"].items():
        voice = PiperVoice.load(next(model_path(name).glob("*.onnx")))
        speaker = spec["speaker"] and voice.config.speaker_id_map[spec["speaker"]]
        for phrase in load("corpus.json"):
            text = spoken(phrase["text"])
            if show:
                print(phrase["id"], "".join(sum(voice.phonemize(text), [])))
                continue
            clean = out / f"synth-{name}" / f"{phrase['id']}.wav"
            degraded = out / f"synth-{name}-radio" / f"{phrase['id']}.wav"
            if clean.exists() and degraded.exists():
                continue
            chunks = list(voice.synthesize(text, SynthesisConfig(speaker_id=speaker)))
            audio = np.concatenate([c.audio_float_array for c in chunks])
            audio = resample(audio, voice.config.sample_rate, RATE)
            silence = np.zeros(RATE // 3, np.float32)
            audio = np.concatenate([silence, audio, silence])
            write_wav(clean, audio)
            write_wav(degraded, radio(audio, seed=zlib.crc32(phrase["id"].encode())))
        if show:
            break
    if not show:
        # Sans aucune parole : ce que le modèle invente à partir de rien
        noise = np.random.default_rng(0).standard_normal(4 * RATE).astype(np.float32) * 0.05
        write_wav(out / "muet" / "silence.wav", np.zeros(4 * RATE, np.float32))
        write_wav(out / "muet" / "souffle.wav", noise)
        write_wav(out / "muet" / "souffle-radio.wav", radio(noise, seed=0))


if __name__ == "__main__":
    main()
