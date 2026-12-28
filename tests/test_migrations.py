"""Les migrations Alembic concordent avec les modèles, et se défont proprement."""

import sqlite3
from collections.abc import Iterator
from contextlib import closing
from pathlib import Path
from uuid import UUID

import bcrypt
import pytest

from tests.conftest import run_alembic

TABLES = ("users", "profiles", "events", "invitations", "reset_links")
_AT = "2026-12-20 18:04:11.123456"


def _url(path: Path) -> str:
    return f"sqlite+aiosqlite:///{path.as_posix()}"


def _migrate(path: Path, *args: str) -> None:
    result = run_alembic(*args, database_url=_url(path))
    assert result.returncode == 0, f"alembic {' '.join(args)}\n{result.stdout}{result.stderr}"


def test_migrations_concordent_avec_les_modeles(tmp_path: Path) -> None:
    path = tmp_path / "check.db"
    for args in (("upgrade", "head"), ("check",), ("downgrade", "base"), ("upgrade", "head")):
        _migrate(path, *args)


def _fill(path: Path) -> None:
    """Trois comptes (le numéro 2 manque), leurs profils, 600 événements et des liens."""
    with closing(sqlite3.connect(path)) as db, db:
        for user_id, name in ((1, "chef"), (3, "apprenant"), (4, "nouveau")):
            role = "admin" if user_id == 1 else "learner"
            db.execute(
                "INSERT INTO users (id, username, password_hash, role, session_version, created_at)"
                " VALUES (?, ?, 'hash', ?, 2, ?)",
                (user_id, name, role, _AT),
            )
            db.execute(
                "INSERT INTO profiles (user_id, display_name, timezone, level, active_themes,"
                " voice, slow_speech, gender, sounds_enabled, rewards, updated_at, pronunciation,"
                " theme_levels, dismissed_level_ups, callsign) VALUES (?, ?, 'Europe/Paris',"
                " 'beginner', '[]', 'en-US', 0, 'neutre', 1, '[]', ?, 'auto', '{}', '[]', NULL)",
                (user_id, name, _AT),
            )
            db.executemany(
                "INSERT INTO events (id, user_id, ts, type, payload, received_at)"
                " VALUES (?, ?, '2026-12-20T18:04:11+01:00', 'word_said', '{}', ?)",
                [(f"{user_id}-{n}", user_id, _AT) for n in range(200)],
            )
        db.execute(
            "INSERT INTO invitations (token_hash, role, created_by, created_at, expires_at,"
            " used_at, used_by) VALUES ('i', 'learner', 1, ?, ?, ?, 3)",
            (_AT, _AT, _AT),
        )
        db.execute(
            "INSERT INTO reset_links (token_hash, user_id, created_at, expires_at)"
            " VALUES ('r', 4, ?, ?)",
            (_AT, _AT),
        )


def _dump(path: Path) -> dict[str, list[tuple[object, ...]]]:
    """Contenu de chaque table ; `users` sans `public_id`, pour comparer avant et après."""
    columns = "id, username, password_hash, role, session_version, created_at"
    with closing(sqlite3.connect(path)) as db:
        return {
            table: db.execute(
                f"SELECT {columns if table == 'users' else '*'} FROM {table} ORDER BY 1"
            ).fetchall()
            for table in TABLES
        }


def _foreign_keys(path: Path) -> set[tuple[str, str, str, str, str]]:
    with closing(sqlite3.connect(path)) as db:
        assert db.execute("PRAGMA foreign_key_check").fetchall() == []
        assert db.execute("PRAGMA integrity_check").fetchall() == [("ok",)]
        return {
            (table, row[3], row[2], row[4], row[6])
            for table in TABLES
            for row in db.execute(f"PRAGMA foreign_key_list({table})")
        }


EXPECTED_KEYS = {
    ("profiles", "user_id", "users", "id", "CASCADE"),
    ("events", "user_id", "users", "id", "CASCADE"),
    ("reset_links", "user_id", "users", "id", "CASCADE"),
    ("invitations", "created_by", "users", "id", "SET NULL"),
    ("invitations", "used_by", "users", "id", "SET NULL"),
}


@pytest.fixture
def filled(tmp_path: Path) -> Iterator[Path]:
    path = tmp_path / "remplie.db"
    _migrate(path, "upgrade", "0005")
    _fill(path)
    yield path


def test_0006_garde_tout_dans_les_deux_sens(filled: Path) -> None:
    before = _dump(filled)
    assert {t: len(rows) for t, rows in before.items()} == {
        "users": 3,
        "profiles": 3,
        "events": 600,
        "invitations": 1,
        "reset_links": 1,
    }

    _migrate(filled, "upgrade", "0006")
    assert _dump(filled) == before
    assert _foreign_keys(filled) == EXPECTED_KEYS
    with closing(sqlite3.connect(filled)) as db:
        public_ids = [row[0] for row in db.execute("SELECT public_id FROM users")]
    assert len(set(public_ids)) == 3
    assert all(UUID(p).version == 4 and str(UUID(p)) == p for p in public_ids)

    _migrate(filled, "downgrade", "0005")
    assert _dump(filled) == before
    assert _foreign_keys(filled) == EXPECTED_KEYS

    _migrate(filled, "upgrade", "head")
    assert _dump(filled) == before


def test_0006_les_cles_etrangeres_agissent_apres(filled: Path) -> None:
    """Les tables citent bien la nouvelle `users`, et un numéro supprimé ne revient pas."""
    _migrate(filled, "upgrade", "0006")
    with closing(sqlite3.connect(filled)) as db, db:
        db.execute("PRAGMA foreign_keys=ON")
        db.execute("DELETE FROM users WHERE id = 4")
        assert db.execute("SELECT count(*) FROM events").fetchone() == (400,)
        assert db.execute("SELECT count(*) FROM reset_links").fetchone() == (0,)
        created = db.execute(
            "INSERT INTO users (username, password_hash, role, session_version, created_at,"
            " public_id) VALUES ('suivant', 'hash', 'learner', 0, ?, 'p')",
            (_AT,),
        )
        assert created.lastrowid == 5


def test_0006_interrompue_laisse_la_base_d_avant(filled: Path) -> None:
    """Échec entre la copie et le remplacement : rien n'a bougé, et la relance passe."""
    before = _dump(filled)
    with closing(sqlite3.connect(filled)) as db, db:
        # Une vue qui cite `users` fait échouer le RENAME final, une fois l'ancienne supprimée
        db.execute("CREATE VIEW gene AS SELECT id FROM users")
    result = run_alembic("upgrade", "0006", database_url=_url(filled))
    assert result.returncode != 0
    assert _dump(filled) == before
    with closing(sqlite3.connect(filled)) as db, db:
        assert db.execute("SELECT version_num FROM alembic_version").fetchone() == ("0005",)
        names = {r[0] for r in db.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}
        assert "users_new" not in names
        db.execute("DROP VIEW gene")
    _migrate(filled, "upgrade", "0006")
    assert _dump(filled) == before


def test_0007_garde_tout_dans_les_deux_sens(filled: Path) -> None:
    before = _dump(filled)
    _migrate(filled, "upgrade", "0007")
    assert _dump(filled) == before
    assert _foreign_keys(filled) == EXPECTED_KEYS
    with closing(sqlite3.connect(filled)) as db, db:
        assert db.execute("SELECT DISTINCT disabled_at FROM users").fetchall() == [(None,)]
        db.execute("UPDATE users SET disabled_at = ? WHERE id = 3", (_AT,))
    _migrate(filled, "downgrade", "0006")
    after = _dump(filled)
    assert _foreign_keys(filled) == EXPECTED_KEYS
    assert {t: rows for t, rows in after.items() if t != "users"} == {
        t: rows for t, rows in before.items() if t != "users"
    }
    # Le compte désactivé ne se rouvre pas sous l'ancienne version : son mot de passe est neutralisé
    hashes = {row[0]: row[2] for row in after["users"]}
    assert hashes[1] == hashes[4] == "hash"
    assert not bcrypt.checkpw(b"hash", str(hashes[3]).encode())
    _migrate(filled, "upgrade", "head")
