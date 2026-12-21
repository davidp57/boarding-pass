"""Télécharge le modèle Whisper de la reconnaissance vocale, après avoir vérifié sa licence.

Lancé à la construction de l'image Docker : en production, le modèle est déjà là et le serveur
ne télécharge rien. Usage :

    python scripts/fetch_asr_model.py base.en /app/models/whisper

Les modèles viennent des conversions CTranslate2 de Systran sur Hugging Face, sous licence MIT
(les poids d'origine d'OpenAI sont sous licence MIT eux aussi). Le script refuse un modèle dont
la fiche ne déclare pas une licence de la liste `ALLOWED_LICENSES`, et garde la fiche à côté
des poids.
"""

import argparse
import sys
from pathlib import Path

from huggingface_hub import HfApi, snapshot_download

# Conversions de Systran, à une révision figée : une image reconstruite garde le même modèle
REPOS = {
    "tiny.en": ("Systran/faster-whisper-tiny.en", "main"),
    "base.en": ("Systran/faster-whisper-base.en", "3d3d5dee26484f91867d81cb899cfcf72b96be6c"),
    "small.en": ("Systran/faster-whisper-small.en", "main"),
}
ALLOWED_LICENSES = {"mit", "apache-2.0"}
FILES = ["config.json", "model.bin", "tokenizer.json", "vocabulary.*", "README.md"]


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("model", choices=sorted(REPOS))
    parser.add_argument("output", type=Path)
    args = parser.parse_args()

    repo, revision = REPOS[args.model]
    info = HfApi().model_info(repo, revision=revision)
    license_id = info.card_data.get("license") if info.card_data else None
    if license_id not in ALLOWED_LICENSES:
        print(f"{repo} : licence « {license_id} » non acceptée", file=sys.stderr)
        return 1
    snapshot_download(repo, revision=revision, local_dir=args.output, allow_patterns=FILES)
    (args.output / "SOURCE.txt").write_text(
        f"{repo}@{info.sha}\nlicence : {license_id}\n", encoding="utf-8"
    )
    print(f"{repo}@{info.sha} ({license_id}) -> {args.output}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
