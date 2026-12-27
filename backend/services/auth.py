"""Mots de passe, jetons à usage unique et session signée (PyJWT)."""

import hashlib
import hmac
import logging
import secrets
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from functools import lru_cache
from typing import Any

import bcrypt
import jwt
from starlette.concurrency import run_in_threadpool

from backend.config import get_settings
from backend.database import utcnow
from backend.models.user import User

logger = logging.getLogger(__name__)

SESSION_COOKIE = "bp_session"
# Le préfixe `__Host-` fait refuser par le navigateur un cookie posé par un autre sous-domaine.
# Il exige `Secure` : en HTTP simple (COOKIE_SECURE=false), le cookie garde son nom court.
SECURE_SESSION_COOKIE = f"__Host-{SESSION_COOKIE}"
# Fin de la lecture de l'ancien nom. Les cookies émis sous ce nom vivent 90 jours : à cette date,
# ceux d'avant la mise à jour (janvier 2027 au plus tard) ont expiré.
LEGACY_COOKIE_END = datetime(2027, 4, 30, tzinfo=UTC)
_SESSION_TYPE = "session"


# --- Mots de passe ---------------------------------------------------------------------


def _hash_password_sync(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def _verify_password_sync(password: str, password_hash: str) -> bool:
    encoded = password.encode()
    # bcrypt 5 lève une exception au-delà de 72 octets ; aucun mot de passe stocké n'en fait plus
    if len(encoded) > 72:
        return False
    return bcrypt.checkpw(encoded, password_hash.encode())


async def hash_password(password: str) -> str:
    """Hache en bcrypt, hors de la boucle d'événements (calcul coûteux à dessein)."""
    return await run_in_threadpool(_hash_password_sync, password)


async def verify_password(password: str, password_hash: str) -> bool:
    return await run_in_threadpool(_verify_password_sync, password, password_hash)


@lru_cache
def _dummy_hash() -> str:
    return _hash_password_sync(secrets.token_urlsafe(16))


async def burn_password_check(password: str) -> None:
    """Vérifie contre un hash factice : un identifiant inconnu coûte autant qu'un connu."""
    await verify_password(password, _dummy_hash())


# --- Jetons à usage unique (invitations, réinitialisations) ----------------------------


def new_token() -> tuple[str, str]:
    """Jeton aléatoire de 256 bits et son empreinte SHA-256 (seule l'empreinte est stockée)."""
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def token_matches(token: str, stored_hash: str) -> bool:
    """Compare en temps constant le jeton reçu à l'empreinte stockée."""
    return hmac.compare_digest(hash_token(token), stored_hash)


def is_usable(expires_at: datetime, used_at: datetime | None) -> bool:
    return used_at is None and expires_at > utcnow()


# --- Session ----------------------------------------------------------------------------


def session_cookie_name() -> str:
    return SECURE_SESSION_COOKIE if get_settings().cookie_secure else SESSION_COOKIE


def legacy_cookie_name() -> str | None:
    """Ancien nom du cookie, tant qu'il se lit encore à côté du nouveau."""
    if not get_settings().cookie_secure or utcnow() >= LEGACY_COOKIE_END:
        return None
    return SESSION_COOKIE


@lru_cache
def _ephemeral_secret() -> str:
    logger.warning(
        "JWT_SECRET_KEY vide : clé éphémère (mode debug), les sessions tombent au redémarrage"
    )
    return secrets.token_hex(32)


def jwt_secret() -> str:
    """Clé de signature. Vide hors debug : `check_startup_settings` a déjà refusé le démarrage."""
    settings = get_settings()
    if settings.jwt_secret_key:
        return settings.jwt_secret_key
    if not settings.debug:
        raise RuntimeError("JWT_SECRET_KEY est obligatoire hors mode debug")
    return _ephemeral_secret()


def check_startup_settings() -> None:
    """Refuse de construire l'application sans clé de session, sauf en mode debug."""
    jwt_secret()


@dataclass(frozen=True)
class SessionClaims:
    user_id: int
    version: int
    expires_at: datetime


def create_session_token(user: User) -> str:
    settings = get_settings()
    now = utcnow()
    payload: dict[str, Any] = {
        "sub": str(user.id),
        "ver": user.session_version,
        "typ": _SESSION_TYPE,
        "iat": now,
        "exp": now + timedelta(days=settings.session_days),
    }
    return jwt.encode(payload, jwt_secret(), algorithm=settings.jwt_algorithm)


def decode_session_token(token: str) -> SessionClaims | None:
    """Claims d'un jeton valide ; None s'il est altéré, expiré ou mal formé."""
    settings = get_settings()
    try:
        payload = jwt.decode(
            token,
            jwt_secret(),
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "exp", "iat"]},
        )
    except jwt.PyJWTError:
        return None
    try:
        if payload.get("typ") != _SESSION_TYPE:
            return None
        version = payload["ver"]
        if not isinstance(version, int):
            return None
        return SessionClaims(
            user_id=int(payload["sub"]),
            version=version,
            expires_at=datetime.fromtimestamp(payload["exp"], tz=utcnow().tzinfo),
        )
    except (KeyError, TypeError, ValueError):
        return None
