"""Configuration de l'application, lue dans les variables d'environnement ou le fichier `.env`."""

from functools import lru_cache
from importlib.metadata import PackageNotFoundError
from importlib.metadata import version as _pkg_version

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

try:
    _APP_VERSION = _pkg_version("boarding-pass")
except PackageNotFoundError:
    _APP_VERSION = "0.0.0"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = "Boarding Pass"
    app_version: str = _APP_VERSION
    debug: bool = False
    swagger_enabled: bool = False

    # Base de données
    database_url: str = "sqlite+aiosqlite:///data/boarding-pass.db"

    # Session (cookie httpOnly signé avec PyJWT ; utilisé par le ticket des comptes)
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    session_days: int = 90

    # Mettre à false pour tester en HTTP simple, sans reverse proxy HTTPS
    cookie_secure: bool = True

    # Origines CORS autorisées, séparées par des virgules dans l'environnement
    cors_allowed_origins: list[str] = []

    @field_validator("jwt_secret_key")
    @classmethod
    def validate_jwt_secret(cls, v: str) -> str:
        if v != "" and len(v) < 32:
            raise ValueError("jwt_secret_key doit faire au moins 32 caractères")
        return v


@lru_cache
def get_settings() -> Settings:
    """Retourne les réglages (mis en cache après le premier appel)."""
    return Settings()
