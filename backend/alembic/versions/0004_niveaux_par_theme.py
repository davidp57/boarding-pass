"""Niveaux montés thème par thème, et propositions de monter refusées.

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-21 15:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "0004"
down_revision: str | None = "0003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    # Les profils existants n'ont monté aucun thème ni refusé aucune proposition
    with op.batch_alter_table("profiles", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column("theme_levels", sa.JSON(), nullable=False, server_default="{}")
        )
        batch_op.add_column(
            sa.Column("dismissed_level_ups", sa.JSON(), nullable=False, server_default="[]")
        )


def downgrade() -> None:
    with op.batch_alter_table("profiles", schema=None) as batch_op:
        batch_op.drop_column("dismissed_level_ups")
        batch_op.drop_column("theme_levels")
