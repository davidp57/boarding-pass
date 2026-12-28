"""Règle des nouveaux mots de passe : longueur, liste des plus courants, identifiant.

Elle ne vaut qu'au moment de choisir un mot de passe. La connexion ne la connaît pas : un compte
existant garde le sien, même court.
"""

import hashlib
from functools import lru_cache
from pathlib import Path

from pydantic_core import PydanticCustomError

MIN_LENGTH = 10
# bcrypt ne lit que 72 octets : au-delà, on refuse plutôt que de tronquer en silence
MAX_BYTES = 72

# Écrit par `scripts/build_common_passwords.py` : des empreintes, pas les mots de passe
COMMON_FILE = Path(__file__).parent / "common_passwords.txt"
FINGERPRINT_LENGTH = 16

USERNAME_REFUSED = "password_is_username"
USERNAME_REFUSED_MESSAGE = "mot de passe égal à l'identifiant"


def fingerprint(password: str) -> str:
    """Début du SHA-256 du mot de passe en minuscules."""
    return hashlib.sha256(password.lower().encode()).hexdigest()[:FINGERPRINT_LENGTH]


@lru_cache
def _common() -> frozenset[str]:
    lines = COMMON_FILE.read_text(encoding="utf-8").splitlines()
    return frozenset(line for line in lines if line and not line.startswith("#"))


def check_new_password(password: str) -> str:
    """Refuse un mot de passe trop court, trop long ou trop courant.

    Le premier argument de l'erreur est le code que lit le front (`views/auth/authErrors.ts`).
    """
    if len(password) < MIN_LENGTH:
        raise PydanticCustomError(
            "password_too_short",
            "mot de passe de moins de {min_length} caractères",
            {"min_length": MIN_LENGTH},
        )
    if len(password.encode()) > MAX_BYTES:
        raise PydanticCustomError("password_too_long", "mot de passe trop long (72 octets au plus)")
    if fingerprint(password) in _common():
        raise PydanticCustomError("password_too_common", "mot de passe trop courant")
    return password


def is_username(password: str, username: str) -> bool:
    return password.strip().lower() == username.lower()
