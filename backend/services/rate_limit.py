"""Limitation des échecs de connexion, en mémoire (un seul processus uvicorn).

Deux compteurs sur une fenêtre glissante : par couple (adresse IP, identifiant), pour
freiner qui devine le mot de passe d'un compte, et par adresse IP, pour freiner qui
essaie beaucoup de comptes. Chaque essai est compté dès son arrivée ; une connexion
réussie efface le compteur du couple et rend son essai à l'adresse IP.
"""

import time
from collections import deque
from dataclasses import dataclass, field

from backend.config import get_settings


@dataclass
class _Window:
    hits: deque[float] = field(default_factory=deque)


class LoginLimiter:
    def __init__(self) -> None:
        self._by_pair: dict[tuple[str, str], _Window] = {}
        self._by_ip: dict[str, _Window] = {}

    def _prune(self, window: _Window, now: float, span: float) -> None:
        while window.hits and window.hits[0] <= now - span:
            window.hits.popleft()

    def acquire(self, ip: str, username: str) -> int:
        """Réserve un essai et renvoie 0, ou renvoie les secondes à attendre (rien réservé).

        Vérifier et compter se font d'un bloc, sans `await` : des requêtes simultanées ne
        passent pas toutes avant que le premier échec soit compté.
        """
        settings = get_settings()
        span = settings.login_window_minutes * 60
        now = time.monotonic()
        # Lecture seule avant le contrôle : un essai refusé ne crée aucune entrée
        pair = self._by_pair.get((ip, username))
        by_ip = self._by_ip.get(ip)
        wait = 0.0
        for window, limit in (
            (pair, settings.login_max_failures_per_user),
            (by_ip, settings.login_max_failures_per_ip),
        ):
            if window is None:
                continue
            self._prune(window, now, span)
            if len(window.hits) >= limit:
                # On attend que le plus ancien essai retenu sorte de la fenêtre
                oldest_kept = window.hits[len(window.hits) - limit]
                wait = max(wait, oldest_kept + span - now)
        if wait > 0:
            return int(wait) + 1
        self._by_pair.setdefault((ip, username), _Window()).hits.append(now)
        self._by_ip.setdefault(ip, _Window()).hits.append(now)
        self._collect(now)
        return 0

    def release_success(self, ip: str, username: str) -> None:
        """Connexion réussie : efface le compteur du couple et rend l'essai à l'adresse IP."""
        self._by_pair.pop((ip, username), None)
        by_ip = self._by_ip.get(ip)
        if by_ip and by_ip.hits:
            by_ip.hits.pop()

    def _collect(self, now: float) -> None:
        """Oublie les fenêtres vides, pour que la mémoire ne grossisse pas indéfiniment."""
        span = get_settings().login_window_minutes * 60
        for store in (self._by_pair, self._by_ip):
            for key in [k for k, w in store.items() if not w.hits or w.hits[-1] <= now - span]:
                del store[key]  # type: ignore[arg-type]

    def reset(self) -> None:
        self._by_pair.clear()
        self._by_ip.clear()


login_limiter = LoginLimiter()
