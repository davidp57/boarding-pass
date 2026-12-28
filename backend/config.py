"""Configuration de l'application, lue dans les variables d'environnement ou le fichier `.env`."""

import os
from functools import lru_cache
from importlib.metadata import PackageNotFoundError
from importlib.metadata import version as _pkg_version

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

try:
    _APP_VERSION = _pkg_version("boarding-pass")
except PackageNotFoundError:
    _APP_VERSION = "0.0.0"


# Fichier de réglages, relatif au dossier courant. Vide, aucun fichier n'est lu : les tests
# posent cette variable pour ne pas dépendre du `.env` du poste.
ENV_FILE_VARIABLE = "BOARDING_PASS_ENV_FILE"


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=os.environ.get(ENV_FILE_VARIABLE, ".env") or None,
        env_file_encoding="utf-8",
        case_sensitive=False,
        extra="ignore",
    )

    # Application
    app_name: str = "Boarding Pass"
    app_version: str = _APP_VERSION
    # Commit de l'image, fixé à la construction (argument Docker `GIT_SHA`) ; `dev` hors image
    git_sha: str = "dev"
    debug: bool = False
    swagger_enabled: bool = False

    # Base de données
    database_url: str = "sqlite+aiosqlite:///data/boarding-pass.db"

    # Session : JWT signé avec PyJWT, dans un cookie httpOnly. Une clé vide empêche le
    # démarrage, sauf en mode debug (clé éphémère, sessions perdues au redémarrage).
    jwt_secret_key: str = ""
    jwt_algorithm: str = "HS256"
    session_days: int = 90
    # Le cookie est réémis quand il lui reste moins de jours que ce seuil
    session_renew_below_days: int = 60

    # Premier compte admin, créé au démarrage si la base n'a encore aucun utilisateur
    admin_username: str = ""
    admin_password: str = ""

    # Durée de validité des liens à usage unique
    invitation_days: int = 7
    reset_link_hours: int = 24
    # Adresse publique du site (`https://…`), pour écrire en entier le lien que donne
    # `python -m backend.reset_link`. L'app n'en a pas besoin : elle connaît la sienne.
    site_url: str = ""

    # Limitation des échecs de connexion, sur une fenêtre glissante
    login_window_minutes: int = 15
    login_max_failures_per_user: int = 5
    login_max_failures_per_ip: int = 20

    # Mettre à false pour tester en HTTP simple, sans reverse proxy HTTPS
    cookie_secure: bool = True

    # Origines autorisées à appeler l'API depuis un autre site, au format JSON dans l'environnement
    cors_allowed_origins: list[str] = []

    # Reverse proxy cru quand il annonce l'adresse du visiteur (`X-Forwarded-For`) : adresses ou
    # réseaux, séparés par des virgules. uvicorn lit lui-même cette variable d'environnement ;
    # l'app ne s'en sert que pour avertir. Vide, uvicorn ne croit que la machine elle-même.
    forwarded_allow_ips: str = ""

    # Journal d'événements : envois par compte et par minute, puis nombre d'événements gardés
    # par compte (une séance en écrit quelques dizaines : le total couvre plusieurs années)
    events_per_minute: int = Field(default=60, ge=1)
    events_max_per_user: int = Field(default=200_000, ge=1)

    # Erreurs du front écrites au journal, par compte et par minute
    client_errors_per_minute: int = Field(default=10, ge=1)

    # Reconnaissance vocale sur le serveur (faster-whisper). `asr_model` est un nom de modèle
    # (téléchargé au premier appel) ou un dossier ; l'image Docker l'embarque dans un dossier.
    asr_enabled: bool = True
    asr_model: str = "base.en"
    asr_threads: int = 2
    # Limites d'un enregistrement
    asr_max_bytes: int = 1_000_000
    asr_max_seconds: float = 15.0
    # Requêtes par compte et par minute
    asr_per_minute: int = Field(default=20, ge=1)
    # Requêtes acceptées en même temps (une transcrit, les autres attendent) ; au-delà, 503
    asr_max_queue: int = 4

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
