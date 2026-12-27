"""Durcissement HTTP : en-têtes de sécurité, contrôle de l'origine, adresse du client, journaux.

Les raisons de chaque choix sont dans docs/architecture.md, « Durcissement du serveur ».
"""

import logging
import re
from urllib.parse import urlsplit

from fastapi import Request
from uvicorn.logging import DefaultFormatter

from backend.config import Settings

logger = logging.getLogger(__name__)

# --- En-têtes --------------------------------------------------------------------------

# `blob:` sert à la réécoute (`<audio>` sur l'enregistrement) et aux confettis (canvas-confetti
# lance son worker depuis une URL `blob:`). Les styles posés par Vue passent par le CSSOM, que
# `style-src` ne bloque pas : pas besoin de `'unsafe-inline'`.
CONTENT_SECURITY_POLICY = "; ".join(
    (
        "default-src 'self'",
        "script-src 'self'",
        "style-src 'self'",
        "img-src 'self'",
        "font-src 'self'",
        "connect-src 'self'",
        "media-src 'self' blob:",
        "worker-src 'self' blob:",
        "manifest-src 'self'",
        "object-src 'none'",
        "frame-src 'none'",
        "base-uri 'none'",
        "form-action 'self'",
        "frame-ancestors 'none'",
    )
)

# Ne figure pas ici ce dont l'app se sert et que le navigateur réserve déjà au site : lecture
# audio, écran gardé allumé, partage, presse-papiers.
PERMISSIONS_POLICY = ", ".join(
    (
        "microphone=(self)",
        # Écran gardé allumé pendant une séance (`services/pwa/wakeLock.ts`)
        "screen-wake-lock=(self)",
        "accelerometer=()",
        "bluetooth=()",
        "camera=()",
        "display-capture=()",
        "geolocation=()",
        "gyroscope=()",
        "hid=()",
        "magnetometer=()",
        "midi=()",
        "payment=()",
        "serial=()",
        "usb=()",
    )
)

# Sans `includeSubDomains` : les autres sites du domaine ne regardent pas cette app
STRICT_TRANSPORT_SECURITY = "max-age=31536000"

# Pages de documentation de FastAPI : script en ligne et fichiers d'un CDN, hors de la CSP.
# Elles n'existent qu'avec SWAGGER_ENABLED ou DEBUG.
DOCS_PATHS = frozenset({"/api/docs", "/api/redoc"})


def security_headers(path: str, settings: Settings) -> dict[str, str]:
    headers = {
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": PERMISSIONS_POLICY,
    }
    if path not in DOCS_PATHS or not (settings.swagger_enabled or settings.debug):
        headers["Content-Security-Policy"] = CONTENT_SECURITY_POLICY
    if settings.cookie_secure:
        headers["Strict-Transport-Security"] = STRICT_TRANSPORT_SECURITY
    return headers


# --- Origine ---------------------------------------------------------------------------

# En mode debug, seul le poste de développement peut appeler l'API depuis une autre origine
LOCAL_ORIGIN = r"https?://(localhost|127\.0\.0\.1)(:\d+)?"

_UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
_DEFAULT_PORTS = {"http": 80, "https": 443}


def _host_and_port(netloc: str, scheme: str) -> tuple[str, int | None] | None:
    """Hôte en minuscules et port, celui du schéma quand il est omis ; None si mal formé."""
    try:
        parts = urlsplit(f"//{netloc}")
        if not parts.hostname:
            return None
        return parts.hostname, parts.port or _DEFAULT_PORTS.get(scheme)
    except ValueError:
        return None


def is_foreign_origin(request: Request, settings: Settings) -> bool:
    """Vrai pour une requête qui modifie, envoyée par une page d'un autre site.

    L'hôte de référence est l'en-tête `Host`, que Caddy transmet tel que le navigateur l'a
    envoyé. Le schéma n'est pas comparé : l'app ne connaît celui du navigateur que si
    `FORWARDED_ALLOW_IPS` est bien réglé, et un oubli y bloquerait tout le monde.
    """
    origin = request.headers.get("origin")
    if request.method not in _UNSAFE_METHODS or origin is None:
        return False
    allowed = settings.cors_allowed_origins
    if "*" in allowed or origin in allowed:
        return False
    if settings.debug and re.fullmatch(LOCAL_ORIGIN, origin):
        return False
    scheme, separator, netloc = origin.partition("://")
    # `Origin: null` (cadre isolé, fichier local) n'a pas d'hôte : refusé
    if not separator:
        return True
    source = _host_and_port(netloc, scheme)
    return source is None or source != _host_and_port(request.headers.get("host", ""), scheme)


def log_foreign_origin(request: Request) -> None:
    """Un reverse proxy qui réécrit `Host` ferait refuser tous les envois : la ligne le montre."""
    logger.warning(
        "Envoi refusé : origine %s, hôte %s",
        one_line(request.headers.get("origin", "")[:200]),
        one_line(request.headers.get("host", "")[:200]),
    )


# --- Adresse du client -----------------------------------------------------------------

_PROXY_HELP = (
    "tous les visiteurs partagent la même limite d'essais de connexion. "
    "Voir « Adresse des visiteurs » dans le README."
)
# Au-delà, un conteneur qui changerait d'adresse remplirait le journal
_MAX_REPORTED_PROXIES = 5
_reported_proxies: set[str] = set()


def warn_about_settings(settings: Settings) -> None:
    """Au démarrage : les réglages qui affaiblissent le serveur sans rien casser de visible."""
    if settings.debug:
        logger.warning(
            "DEBUG=true : l'API répond aux pages de localhost et sa documentation est ouverte. "
            "À ne jamais laisser en production."
        )
    trusted = settings.forwarded_allow_ips.strip()
    if trusted == "*":
        logger.warning(
            "FORWARDED_ALLOW_IPS=* : n'importe quel conteneur voisin peut se donner l'adresse "
            "qu'il veut et contourner la limite d'essais de connexion."
        )
    elif not trusted and settings.cookie_secure and not settings.debug:
        logger.warning(
            "FORWARDED_ALLOW_IPS est vide : derrière un reverse proxy, %s",
            _PROXY_HELP,
        )


def warn_about_untrusted_proxy(request: Request) -> None:
    """Un proxy annonce l'adresse du visiteur, et uvicorn ne l'a pas cru : le dire, une fois.

    Quand il le croit, uvicorn remplace l'adresse du client par une de celles de
    `X-Forwarded-For`. Si elle n'y est pas, c'est encore celle du proxy.
    """
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded is None or request.client is None:
        return
    peer = request.client.host
    if peer in _reported_proxies or len(_reported_proxies) >= _MAX_REPORTED_PROXIES:
        return
    # Une adresse peut porter un port (`1.2.3.4:5678`, `[::1]:5678`)
    if any(peer in (a, a.rpartition(":")[0].strip("[]"), a.strip("[]")) for a in _split(forwarded)):
        return
    _reported_proxies.add(peer)
    logger.warning(
        "Reverse proxy %s absent de FORWARDED_ALLOW_IPS : %s",
        one_line(peer),
        _PROXY_HELP,
    )


def _split(forwarded: str) -> list[str]:
    return [address.strip() for address in forwarded.split(",")]


def reset_reported_proxies() -> None:
    """Pour les tests."""
    _reported_proxies.clear()


# --- Journaux --------------------------------------------------------------------------

# Pages (`/invitation/…`, `/reinitialisation/…`) et routes de l'API dont l'adresse porte un
# jeton à usage unique : il ouvre un compte à qui le lit.
_TOKEN_PATHS = re.compile(r"(/(?:invitations?|reinitialisation|reset-links?)/)[^/?#\s\"')]+", re.I)


def redact_tokens(text: str) -> str:
    return _TOKEN_PATHS.sub(r"\1***", text)


def one_line(text: str) -> str:
    """Texte venu d'un client, sans rien qui puisse couper ou maquiller une ligne de journal."""
    return "".join(
        c if c.isprintable() else c.encode("unicode_escape", "surrogatepass").decode() for c in text
    )


class RedactTokens(logging.Filter):
    """Masque les jetons dans le journal d'accès d'uvicorn, dont l'adresse est un argument."""

    def filter(self, record: logging.LogRecord) -> bool:
        if isinstance(record.args, tuple):
            record.args = tuple(redact_tokens(a) if isinstance(a, str) else a for a in record.args)
        return True


def setup_logging() -> None:
    """Journaux de l'app au format d'uvicorn, qui ne règle que les siens ; jetons masqués."""
    app_logger = logging.getLogger("backend")
    if not app_logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(DefaultFormatter("%(levelprefix)s %(message)s"))
        app_logger.addHandler(handler)
    access = logging.getLogger("uvicorn.access")
    if not any(isinstance(f, RedactTokens) for f in access.filters):
        access.addFilter(RedactTokens())
