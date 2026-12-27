"""Sauvegarde de la base : copie cohérente pendant des écritures, rotation, échecs."""

from __future__ import annotations

import gzip
import importlib.util
import sqlite3
import threading
from contextlib import closing
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import ModuleType

import pytest

ROOT = Path(__file__).resolve().parent.parent


def _load_script() -> ModuleType:
    spec = importlib.util.spec_from_file_location("backup_db", ROOT / "scripts" / "backup_db.py")
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


script = _load_script()

# Chaque transaction de l'écrivain ajoute deux lignes : une copie prise au milieu d'une
# transaction en aurait un nombre impair
ROW = "x" * 2000


def _wal_database(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(path, timeout=30, check_same_thread=False)
    connection.execute("PRAGMA journal_mode=WAL")
    # Sans point de contrôle, les lignes restent dans le -wal : copier le seul .db les perdrait
    connection.execute("PRAGMA wal_autocheckpoint=0")
    connection.execute("CREATE TABLE events (body TEXT)")
    connection.executemany("INSERT INTO events VALUES (?)", [(ROW,)] * 2000)
    connection.commit()
    return connection


def _restore(archive: Path, target: Path) -> Path:
    target.write_bytes(gzip.decompress(archive.read_bytes()))
    return target


def _count(database: Path) -> int:
    with closing(sqlite3.connect(database)) as connection:
        assert connection.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        return int(connection.execute("SELECT count(*) FROM events").fetchone()[0])


def test_backup_during_writes_is_consistent(tmp_path: Path) -> None:
    database = tmp_path / "live.db"
    writer = _wal_database(database)
    stop = threading.Event()
    written = threading.Event()

    def write() -> None:
        while not stop.is_set():
            with writer:
                writer.execute("INSERT INTO events VALUES (?)", (ROW,))
                writer.execute("INSERT INTO events VALUES (?)", (ROW,))
            written.set()

    thread = threading.Thread(target=write)
    thread.start()
    try:
        assert written.wait(10)
        archives = [
            script.backup(database, tmp_path / "out", datetime(2027, 1, day, tzinfo=UTC))
            for day in (1, 2, 3)
        ]
        assert thread.is_alive()
    finally:
        stop.set()
        thread.join()
        writer.close()

    for number, archive in enumerate(archives):
        count = _count(_restore(archive, tmp_path / f"restored-{number}.db"))
        assert count > 2000 and count % 2 == 0
    # Ni fichier de travail, ni -wal à côté des sauvegardes
    assert sorted((tmp_path / "out").iterdir()) == sorted(archives)


def _touch(folder: Path, moment: datetime) -> Path:
    path = folder / f"boarding-pass-{moment:%Y%m%dT%H%M%SZ}.db.gz"
    path.touch()
    return path


def test_rotation_removes_the_eighth_daily_backup(tmp_path: Path) -> None:
    # Du lundi 4 au lundi 11 janvier 2027 : huit jours, sur deux semaines
    monday = datetime(2027, 1, 4, 3, 0)
    backups = [_touch(tmp_path, monday + timedelta(days=n)) for n in range(8)]
    other = tmp_path / "notes.txt"
    other.touch()

    removed = script.rotate(tmp_path, keep_daily=7, keep_weekly=4)

    assert removed == [backups[0]]
    assert sorted(tmp_path.iterdir()) == sorted([*backups[1:], other])


def test_rotation_keeps_the_last_backup_of_four_weeks(tmp_path: Path) -> None:
    start = datetime(2027, 1, 4, 3, 0)
    for n in range(42):
        _touch(tmp_path, start + timedelta(days=n))

    script.rotate(tmp_path, keep_daily=7, keep_weekly=4)

    kept = sorted(p.name[14:22] for p in tmp_path.iterdir())
    # Les dimanches des trois semaines d'avant, puis les sept derniers jours
    assert kept == ["20270124", "20270131", "20270207"] + [f"202702{d:02}" for d in range(8, 15)]


def test_rotation_keeps_only_the_last_backup_of_a_day(tmp_path: Path) -> None:
    first = _touch(tmp_path, datetime(2027, 1, 4, 3, 0))
    second = _touch(tmp_path, datetime(2027, 1, 4, 18, 0))

    assert script.rotate(tmp_path, keep_daily=7, keep_weekly=4) == [first]
    assert list(tmp_path.iterdir()) == [second]


def test_main_writes_then_rotates_unless_asked_not_to(tmp_path: Path) -> None:
    _wal_database(tmp_path / "live.db").close()
    out = tmp_path / "out"
    out.mkdir()
    old = [_touch(out, datetime(2020, 1, 1, h)) for h in (1, 2)]
    args = ["--database", str(tmp_path / "live.db"), "--out", str(out)]

    assert script.main([*args, "--no-rotate"]) == 0
    assert all(path.exists() for path in old)

    assert script.main(args) == 0
    assert not old[0].exists()


@pytest.mark.parametrize("content", [None, b"ceci n'est pas une base SQLite" * 100])
def test_failure_exits_non_zero_and_deletes_nothing(
    tmp_path: Path, content: bytes | None, capsys: pytest.CaptureFixture[str]
) -> None:
    database = tmp_path / "live.db"
    if content is not None:
        database.write_bytes(content)
    out = tmp_path / "out"
    out.mkdir()
    old = [_touch(out, datetime(2020, 1, 1, h)) for h in (1, 2)]

    assert script.main(["--database", str(database), "--out", str(out)]) == 1

    assert "ÉCHEC" in capsys.readouterr().err
    assert sorted(out.iterdir()) == old
    # Une base absente n'est pas créée
    assert database.exists() == (content is not None)


def test_database_path_follows_database_url(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DATABASE_URL", "sqlite+aiosqlite:///data/other.db")
    assert script.database_path() == Path("data/other.db")
    monkeypatch.setenv("DATABASE_URL", "postgresql://ailleurs")
    with pytest.raises(ValueError):
        script.database_path()
