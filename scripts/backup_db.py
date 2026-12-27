"""Sauvegarde de la base SQLite, à chaud, avec rotation.

    python scripts/backup_db.py                 # copie dans data/backups, puis rotation
    python scripts/backup_db.py --no-rotate     # avant une mise à jour ou une restauration

La copie passe par l'API de sauvegarde de SQLite : elle est cohérente même si le serveur écrit
pendant ce temps (mode WAL), ce qu'une copie du fichier seul ne garantit pas. Elle est vérifiée
(`PRAGMA integrity_check`), compressée et horodatée en UTC. En cas d'échec, le code de sortie
n'est pas nul et aucune sauvegarde n'est supprimée.

Seulement la bibliothèque standard : le script tourne tel quel dans l'image.
"""

import argparse
import gzip
import os
import re
import shutil
import sqlite3
import sys
import tempfile
from contextlib import closing
from datetime import UTC, datetime
from pathlib import Path

PREFIX = "boarding-pass-"
SUFFIX = ".db.gz"
STAMP = "%Y%m%dT%H%M%SZ"
NAME = re.compile(rf"{PREFIX}(\d{{8}}T\d{{6}}Z){re.escape(SUFFIX)}")
URL_PREFIX = "sqlite+aiosqlite:///"


def database_path() -> Path:
    """Le fichier désigné par `DATABASE_URL`, sinon celui par défaut de l'application."""
    url = os.environ.get("DATABASE_URL", f"{URL_PREFIX}data/boarding-pass.db")
    if not url.startswith(URL_PREFIX):
        raise ValueError(f"DATABASE_URL ne désigne pas un fichier SQLite ({URL_PREFIX}…)")
    return Path(url.removeprefix(URL_PREFIX))


def check(database: Path) -> None:
    """Lève une erreur si la base n'est pas intègre."""
    with closing(sqlite3.connect(database)) as connection:
        result = connection.execute("PRAGMA integrity_check").fetchall()
    if result != [("ok",)]:
        raise RuntimeError(f"integrity_check : {result}")


def backup(database: Path, destination: Path, now: datetime) -> Path:
    """Écrit une sauvegarde compressée de `database` dans `destination` et rend son chemin."""
    if not database.is_file():
        raise FileNotFoundError(f"base introuvable : {database}")
    destination.mkdir(parents=True, exist_ok=True)
    # Les sauvegardes contiennent les empreintes des mots de passe
    destination.chmod(0o700)
    target = destination / f"{PREFIX}{now.astimezone(UTC).strftime(STAMP)}{SUFFIX}"

    with tempfile.TemporaryDirectory(dir=destination) as scratch:
        copy = Path(scratch) / "copy.db"
        # `mode=rw` : ne jamais créer une base vide à la place d'une base absente
        source_uri = f"{database.resolve().as_uri()}?mode=rw"
        with (
            closing(sqlite3.connect(source_uri, uri=True, timeout=30)) as source,
            closing(sqlite3.connect(copy)) as result,
        ):
            source.backup(result)
            # Un seul fichier à déplacer : pas de -wal à côté de la copie
            result.execute("PRAGMA journal_mode=DELETE")
        check(copy)

        packed = Path(scratch) / "copy.db.gz"
        with copy.open("rb") as raw, gzip.open(packed, "wb") as compressed:
            shutil.copyfileobj(raw, compressed)
        packed.chmod(0o600)
        # Renommage d'un seul coup : une sauvegarde interrompue ne porte jamais le bon nom
        packed.replace(target)
    return target


def rotate(destination: Path, keep_daily: int, keep_weekly: int) -> list[Path]:
    """Garde la dernière sauvegarde des `keep_daily` derniers jours et des `keep_weekly`
    dernières semaines (ISO) qui en ont une ; supprime les autres et les rend.

    Seuls les fichiers nommés par ce script sont concernés.
    """
    stamped: list[tuple[datetime, Path]] = []
    for path in destination.iterdir():
        if match := NAME.fullmatch(path.name):
            stamped.append((datetime.strptime(match[1], STAMP), path))
    stamped.sort(reverse=True)

    days: dict[object, Path] = {}
    weeks: dict[object, Path] = {}
    for moment, path in stamped:
        days.setdefault(moment.date(), path)
        weeks.setdefault(moment.isocalendar()[:2], path)
    kept = set(list(days.values())[:keep_daily]) | set(list(weeks.values())[:keep_weekly])

    removed = [path for _, path in stamped if path not in kept]
    for path in removed:
        path.unlink()
    return removed


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Sauvegarde la base SQLite et fait la rotation.")
    parser.add_argument("--database", type=Path, help="fichier de la base (sinon DATABASE_URL)")
    parser.add_argument("--out", type=Path, help="dossier des sauvegardes (sinon <base>/backups)")
    parser.add_argument("--keep-daily", type=int, default=7)
    parser.add_argument("--keep-weekly", type=int, default=4)
    parser.add_argument("--no-rotate", action="store_true", help="ne supprimer aucune sauvegarde")
    args = parser.parse_args(argv)
    if args.keep_daily < 1 or args.keep_weekly < 0:
        parser.error("il faut garder au moins une sauvegarde quotidienne")

    try:
        database = args.database or database_path()
        destination = args.out or database.parent / "backups"
        written = backup(database, destination, datetime.now(UTC))
        print(f"Sauvegarde : {written} ({written.stat().st_size} octets)")
        if not args.no_rotate:
            for path in rotate(destination, args.keep_daily, args.keep_weekly):
                print(f"Supprimée par la rotation : {path.name}")
    except (OSError, RuntimeError, ValueError, sqlite3.Error) as error:
        print(f"ÉCHEC de la sauvegarde : {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
