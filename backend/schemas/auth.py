"""Schémas des comptes, invitations et réinitialisations."""

from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, Field, StringConstraints

from backend.models.user import UserRole
from backend.schemas.base import ApiModel
from backend.services.passwords import check_new_password

Username = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[A-Za-z0-9._-]{3,32}$"),
]
NewPassword = Annotated[str, AfterValidator(check_new_password)]
# Mot de passe déjà en place : aucune règle, un compte existant garde le sien
CurrentPassword = Annotated[str, Field(max_length=256)]
# Un jeton de `secrets.token_urlsafe(32)` fait 43 caractères
Token = Annotated[str, Field(min_length=20, max_length=128)]


class LoginRequest(ApiModel):
    # Pas de motif ici : un identifiant mal formé échoue comme un mauvais mot de passe
    username: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True)] = Field(
        max_length=64
    )
    password: CurrentPassword


class RegisterRequest(ApiModel):
    token: Token
    username: Username
    password: NewPassword


class ResetRequest(ApiModel):
    token: Token
    password: NewPassword


class PasswordChange(ApiModel):
    current_password: CurrentPassword
    new_password: NewPassword


class AccountDeletion(ApiModel):
    password: CurrentPassword


class AccountStatus(ApiModel):
    exists: bool


class UserRead(ApiModel):
    id: int
    public_id: str
    username: str
    role: UserRole
    created_at: datetime


class AdminUserRead(UserRead):
    """Compte vu par l'admin."""

    disabled_at: datetime | None
    # Arrivée du dernier événement du journal ; nul : le compte n'a encore rien envoyé
    last_activity_at: datetime | None


class InvitationRead(ApiModel):
    """Invitation en cours. Son jeton n'est jamais relu : la base n'en garde que l'empreinte."""

    id: int
    role: UserRole
    created_at: datetime
    expires_at: datetime


class InvitationCreate(ApiModel):
    role: UserRole = UserRole.LEARNER


class OneTimeLink(ApiModel):
    """Jeton en clair, montré une seule fois à l'admin, qui le transmet à la personne."""

    token: str
    expires_at: datetime
