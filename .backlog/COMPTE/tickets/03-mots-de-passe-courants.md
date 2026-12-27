# TEC-020 — Mots de passe trop courants refusés

Status: ⬜ ready
Type: feature · P2
Files: `backend/schemas/auth.py`, `backend/services/auth.py`, fichier de la liste, `frontend/src/views/auth/`, `tests/test_auth.py`, `README.md`, `.env.example`

## Pourquoi

Vérifié le 2026-12-27 : une inscription avec le mot de passe `12345678` est acceptée.
La seule règle est la longueur, 8 caractères au moins et 72 octets au plus.
La limite d'essais de connexion (5 par compte et par adresse sur 15 minutes) freine une attaque, elle ne l'empêche pas.

## What to build

- **Longueur minimale** : 10 caractères.
- **Liste de refus** : les 10 000 mots de passe les plus courants, dans un fichier du dépôt, chargé une fois.
  Vérifier la licence de la liste retenue, et la citer dans le `README.md` comme les autres sources.
  La comparaison ignore la casse.
- **Refus aussi** d'un mot de passe égal à l'identifiant.
- La règle s'applique à l'inscription, à la réinitialisation, au changement de mot de passe (BIZ-049) et au premier admin (`ADMIN_PASSWORD`).
- **Le front** affiche la règle sous le champ, et le motif du refus en clair (« Ce mot de passe est trop courant »).

## Acceptance criteria

- [ ] `12345678`, `password123` et un mot de passe égal à l'identifiant sont refusés (422), avec un motif lisible.
- [ ] Un mot de passe de 10 caractères hors liste est accepté.
- [ ] Les comptes existants se connectent toujours avec leur mot de passe actuel, même court.
- [ ] Un `ADMIN_PASSWORD` trop courant empêche la création du premier admin, avec un message qui ne recopie pas le mot de passe.
- [ ] Doc à jour : `README.md`, `.env.example`.
