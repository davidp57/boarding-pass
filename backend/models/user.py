"""Comptes, invitations et liens de réinitialisation."""

from datetime import datetime
from enum import StrEnum
from uuid import uuid4

from sqlalchemy import Enum, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from backend.database import Base, UTCDateTime, utcnow


class UserRole(StrEnum):
    ADMIN = "admin"
    LEARNER = "learner"


_role_type = Enum(
    UserRole,
    name="user_role",
    native_enum=False,
    create_constraint=True,
    values_callable=lambda roles: [r.value for r in roles],
    length=16,
)


class User(Base):
    __tablename__ = "users"
    # AUTOINCREMENT : le numéro d'un compte supprimé ne revient jamais à un autre
    __table_args__ = ({"sqlite_autoincrement": True},)

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)
    # Nomme la base locale du compte sur les appareils : le numéro, lui, se retrouve d'un
    # serveur à l'autre
    public_id: Mapped[str] = mapped_column(String(36), unique=True, default=lambda: str(uuid4()))
    # Toujours en minuscules : l'unicité ne dépend pas de la casse
    username: Mapped[str] = mapped_column(String(32), unique=True)
    password_hash: Mapped[str] = mapped_column(String(128))
    role: Mapped[UserRole] = mapped_column(_role_type)
    # Incrémenté pour fermer les sessions ouvertes : celles émises avant deviennent invalides
    session_version: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    # Compte désactivé par un admin : ni connexion ni session, ses données restent
    disabled_at: Mapped[datetime | None] = mapped_column(UTCDateTime)


class Invitation(Base):
    """Lien d'inscription à usage unique. Seule l'empreinte SHA-256 du jeton est stockée."""

    __tablename__ = "invitations"

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    role: Mapped[UserRole] = mapped_column(_role_type)
    created_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
    used_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )


class ResetLink(Base):
    """Lien de réinitialisation du mot de passe, à usage unique, créé par un admin."""

    __tablename__ = "reset_links"

    id: Mapped[int] = mapped_column(primary_key=True)
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime, default=utcnow)
    expires_at: Mapped[datetime] = mapped_column(UTCDateTime)
    used_at: Mapped[datetime | None] = mapped_column(UTCDateTime)
