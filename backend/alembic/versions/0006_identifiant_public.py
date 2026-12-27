"""Identifiant public des comptes, et numéros de compte jamais réutilisés.

La table `users` est recréée : SQLite n'ajoute ni `AUTOINCREMENT` ni colonne unique à une table
existante. Quatre tables la citent (`profiles`, `events`, `reset_links` en `ON DELETE CASCADE`,
`invitations` en `SET NULL`) : supprimer l'ancienne avec les clés étrangères actives effacerait
toute la progression. La migration les coupe donc, vérifie qu'elles le sont, et fait tout le
remplacement dans une seule transaction : interrompue, elle laisse la base d'avant.

Revision ID: 0006
Revises: 0005
Create Date: 2026-12-27 12:00:00
"""

from collections.abc import Iterator, Sequence
from contextlib import contextmanager
from uuid import uuid4

import sqlalchemy as sa
from alembic import op

revision: str = "0006"
down_revision: str | None = "0005"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_COLUMNS = "id, username, password_hash, role, session_version, created_at"


def _columns() -> list[sa.Column[object] | sa.Constraint]:
    return [
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("username", sa.String(length=32), nullable=False),
        sa.Column("password_hash", sa.String(length=128), nullable=False),
        sa.Column(
            "role",
            sa.Enum(
                "admin",
                "learner",
                name="user_role",
                native_enum=False,
                create_constraint=True,
                length=16,
            ),
            nullable=False,
        ),
        sa.Column("session_version", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("username"),
    ]


@contextmanager
def _replacing_users() -> Iterator[sa.Connection]:
    """Une transaction, sans clés étrangères ; à la sortie, `users_new` a remplacé `users`."""
    connection = op.get_bind()
    # Sans effet dans une transaction : avant le BEGIN, et relu pour en être sûr
    connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
    if connection.exec_driver_sql("PRAGMA foreign_keys").scalar() != 0:
        raise RuntimeError("clés étrangères actives : recréer `users` effacerait la progression")
    # Le pilote sqlite3 n'ouvre pas de transaction pour un CREATE TABLE : on l'ouvre nous-mêmes.
    # IMMEDIATE : personne n'écrit pendant la copie. Alembic valide à la fin de la migration.
    connection.exec_driver_sql("BEGIN IMMEDIATE")
    yield connection
    connection.exec_driver_sql("DROP TABLE users")
    connection.exec_driver_sql("ALTER TABLE users_new RENAME TO users")


def upgrade() -> None:
    with _replacing_users() as connection:
        op.create_table(
            "users_new",
            *_columns(),
            sa.Column("public_id", sa.String(length=36), nullable=False),
            sa.UniqueConstraint("public_id"),
            sqlite_autoincrement=True,
        )
        # Copie par SQL, colonne à colonne : les dates gardent exactement leur écriture
        for (user_id,) in connection.exec_driver_sql("SELECT id FROM users ORDER BY id").all():
            connection.exec_driver_sql(
                f"INSERT INTO users_new ({_COLUMNS}, public_id) "
                f"SELECT {_COLUMNS}, ? FROM users WHERE id = ?",
                (str(uuid4()), user_id),
            )


def downgrade() -> None:
    with _replacing_users() as connection:
        op.create_table("users_new", *_columns())
        connection.exec_driver_sql(
            f"INSERT INTO users_new ({_COLUMNS}) SELECT {_COLUMNS} FROM users"
        )
