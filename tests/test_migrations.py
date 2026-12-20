"""Les migrations Alembic concordent avec les modèles, et se défont proprement."""

from pathlib import Path

from tests.conftest import run_alembic


def test_migrations_concordent_avec_les_modeles(tmp_path: Path) -> None:
    url = f"sqlite+aiosqlite:///{(tmp_path / 'check.db').as_posix()}"
    for args in (("upgrade", "head"), ("check",), ("downgrade", "base"), ("upgrade", "head")):
        result = run_alembic(*args, database_url=url)
        assert result.returncode == 0, f"alembic {' '.join(args)}\n{result.stdout}{result.stderr}"
