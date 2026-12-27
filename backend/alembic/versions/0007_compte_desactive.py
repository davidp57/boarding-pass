"""Compte désactivé : `users.disabled_at`.

`ALTER TABLE … ADD COLUMN` et `DROP COLUMN`, sans passer par `batch_alter_table` : il pourrait
recréer `users`, et supprimer l'ancienne table effacerait la progression (voir 0006).

Au retour en arrière, l'app d'avant ne connaît pas la désactivation et rouvrirait la connexion aux
comptes désactivés. Leur mot de passe est donc remplacé par une empreinte qui ne correspond à
rien : un admin leur donnera un lien de réinitialisation s'ils doivent revenir.

Revision ID: 0007
Revises: 0006
Create Date: 2026-12-27 22:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0007"
down_revision: str | None = "0006"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# Forme d'une empreinte bcrypt, que `checkpw` sait lire et qu'aucun mot de passe ne donne
LOCKED_HASH = "$2b$12$" + "." * 53


def upgrade() -> None:
    op.add_column("users", sa.Column("disabled_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.execute(
        sa.text("UPDATE users SET password_hash = :hash WHERE disabled_at IS NOT NULL").bindparams(
            hash=LOCKED_HASH
        )
    )
    op.drop_column("users", "disabled_at")
