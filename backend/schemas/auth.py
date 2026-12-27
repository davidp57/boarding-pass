"""Schémas des comptes, invitations et réinitialisations."""

from datetime import datetime
from typing import Annotated

from pydantic import AfterValidator, Field, StringConstraints

from backend.models.user import UserRole
from backend.schemas.base import ApiModel


def _bcrypt_limit(password: str) -> str:
    # bcrypt ne lit que 72 octets : au-delà, on refuse plutôt que de tronquer en silence
    if len(password.encode()) > 72:
        raise ValueError("mot de passe trop long (72 octets au plus)")
    return password


Username = Annotated[
    str,
    StringConstraints(strip_whitespace=True, to_lower=True, pattern=r"^[A-Za-z0-9._-]{3,32}$"),
]
NewPassword = Annotated[str, Field(min_length=8), AfterValidator(_bcrypt_limit)]
# Un jeton de `secrets.token_urlsafe(32)` fait 43 caractères
Token = Annotated[str, Field(min_length=20, max_length=128)]


class LoginRequest(ApiModel):
    # Pas de motif ici : un identifiant mal formé échoue comme un mauvais mot de passe
    username: Annotated[str, StringConstraints(strip_whitespace=True, to_lower=True)] = Field(
        max_length=64
    )
    password: str = Field(max_length=256)


class RegisterRequest(ApiModel):
    token: Token
    username: Username
    password: NewPassword


class ResetRequest(ApiModel):
    token: Token
    password: NewPassword


class UserRead(ApiModel):
    id: int
    public_id: str
    username: str
    role: UserRole
    created_at: datetime


class InvitationCreate(ApiModel):
    role: UserRole = UserRole.LEARNER


class OneTimeLink(ApiModel):
    """Jeton en clair, montré une seule fois à l'admin, qui le transmet à la personne."""

    token: str
    expires_at: datetime
