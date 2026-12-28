"""Écrit `backend/services/common_passwords.txt`, la liste des mots de passe refusés.

Source : SecLists (Daniel Miessler, licence MIT), le relevé « xato-net » de dix millions de mots
de passe, triés du plus courant au plus rare. On y prend les 10 000 premiers qui ont la longueur
minimale : les plus courts sont déjà refusés, les garder ne servirait à rien.

Le fichier porte des empreintes et non les mots de passe : le relevé contient des insultes et des
noms de personnes, qui n'ont rien à faire dans un dépôt public.

    python scripts/build_common_passwords.py                  # télécharge la source
    python scripts/build_common_passwords.py chemin/liste.txt # part d'une copie locale
"""

import sys
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

from backend.services.passwords import COMMON_FILE, MIN_LENGTH, fingerprint  # noqa: E402

COUNT = 10_000
COMMIT = "9d4bac77227046b9dfb13f9caa4e5f0f96377e09"
SOURCE = (
    f"https://raw.githubusercontent.com/danielmiessler/SecLists/{COMMIT}"
    "/Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt"
)
HEADER = f"""\
# Empreintes des {COUNT} mots de passe les plus courants d'au moins {MIN_LENGTH} caractères.
# Écrit par scripts/build_common_passwords.py : ne pas modifier à la main.
# Une ligne : les 16 premiers caractères du SHA-256 du mot de passe en minuscules.
# Source : SecLists, https://github.com/danielmiessler/SecLists
# (Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt, commit {COMMIT[:8]}).
#
# MIT License. Copyright (c) 2018 Daniel Miessler
#
# Permission is hereby granted, free of charge, to any person obtaining a copy of this software
# and associated documentation files (the "Software"), to deal in the Software without
# restriction, including without limitation the rights to use, copy, modify, merge, publish,
# distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
# Software is furnished to do so, subject to the following conditions:
#
# The above copyright notice and this permission notice shall be included in all copies or
# substantial portions of the Software.
#
# THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING
# BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
# NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
# DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
# OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
"""


def most_common(source: bytes) -> list[str]:
    """Les plus courants, en minuscules et sans doublon."""
    seen: dict[str, None] = {}
    for line in source.decode("utf-8", errors="ignore").splitlines():
        password = line.lower()
        if len(password) >= MIN_LENGTH:
            seen.setdefault(password)
            if len(seen) == COUNT:
                return list(seen)
    raise SystemExit(f"source trop courte : {len(seen)} mots de passe sur {COUNT}")


def main() -> None:
    if len(sys.argv) > 1:
        source = Path(sys.argv[1]).read_bytes()
    else:
        with urllib.request.urlopen(SOURCE) as response:
            source = response.read()
    # Triées : l'ordre du relevé n'apparaît pas, et une nouvelle version donne un diff lisible
    lines = sorted(fingerprint(password) for password in most_common(source))
    COMMON_FILE.write_text(HEADER + "\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"{len(lines)} empreintes dans {COMMON_FILE}")


if __name__ == "__main__":
    main()
