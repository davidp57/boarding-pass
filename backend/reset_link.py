"""Lien de mot de passe pour un compte, à lancer dans le conteneur (CHR-006).

    docker compose exec -u boarding boarding-pass python -m backend.reset_link IDENTIFIANT

C'est le secours d'un admin qui a perdu son mot de passe : l'écran « Comptes » demande d'être
connecté. Le lien suit les mêmes règles que celui de cet écran (`issue_reset_link`).
Il s'affiche une fois, sur la sortie de la commande, et ne passe par aucun journal.
"""

import argparse
import asyncio
import os
import sqlite3
import sys
from datetime import UTC

from sqlalchemy import select

from backend.config import get_settings
from backend.database import check_database, get_session
from backend.models.user import User
from backend.schemas.auth import OneTimeLink
from backend.services.accounts import DisabledAccountError, issue_reset_link

# Page du front (`frontend/src/router/index.ts`)
RESET_PATH = "/reinitialisation/"


class CommandError(Exception):
    """Erreur à montrer telle quelle à la personne qui a lancé la commande."""


def clean_site(site: str) -> str:
    """Adresse du site sans `/` final ; vide si elle n'est pas donnée."""
    site = site.strip().rstrip("/")
    if site and not site.startswith(("https://", "http://")):
        raise CommandError(f"Adresse du site invalide : « {site} ». Elle commence par https://")
    return site


async def create_link(username: str) -> OneTimeLink:
    """Crée le lien du compte `username` ; `CommandError` s'il est inconnu ou désactivé."""
    async with get_session() as db:
        user = await db.scalar(select(User).where(User.username == username.strip().lower()))
        if user is None:
            raise CommandError(f"Aucun compte « {username} ».")
        try:
            return await issue_reset_link(db, user)
        except DisabledAccountError:
            raise CommandError(
                f"Le compte « {username} » est désactivé : un admin peut le réactiver."
            ) from None


def message(link: OneTimeLink, site: str) -> str:
    until = link.expires_at.astimezone(UTC).strftime("%d/%m/%Y à %H:%M UTC")
    lines = [
        "Ouvre ce lien pour choisir un nouveau mot de passe :",
        "",
        f"  {site}{RESET_PATH}{link.token}",
        "",
        f"Il sert une fois, jusqu'au {until}, et remplace le précédent.",
    ]
    if not site:
        lines.append("Mets l'adresse de ton site devant (ou donne-la avec --site, ou SITE_URL).")
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="python -m backend.reset_link",
        description="Crée un lien pour changer le mot de passe d'un compte.",
    )
    parser.add_argument("username", metavar="identifiant")
    parser.add_argument("--site", help="adresse du site, https://… (par défaut : SITE_URL)")
    args = parser.parse_args(argv)
    try:
        # Root laisserait des fichiers SQLite que le serveur, lui, ne pourrait plus écrire
        if getattr(os, "geteuid", lambda: 1)() == 0:
            raise CommandError("À lancer sans root : docker compose exec -u boarding …")
        site = clean_site(get_settings().site_url if args.site is None else args.site)
        # Avant toute écriture : SQLite créerait une base vide au mauvais endroit
        try:
            check_database()
        except sqlite3.Error:
            raise CommandError(
                "Base introuvable ou illisible (DATABASE_URL). Lance la commande dans le conteneur."
            ) from None
        link = asyncio.run(create_link(args.username))
    except CommandError as error:
        print(error, file=sys.stderr)
        return 1
    print(message(link, site))
    return 0


if __name__ == "__main__":
    sys.exit(main())
