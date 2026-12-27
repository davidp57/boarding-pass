# CHR-005 — Première release, et une image Docker par version

Status: ⬜ ready
Type: maintenance · P1
Files: `.github/workflows/docker.yml`, `pyproject.toml`, `frontend/package.json`, `docker-compose.yml`, `CHANGELOG.md`, `README.md`, `CLAUDE.md`

## Pourquoi

Relevé le 2026-12-27 : `main` est au commit initial, `develop` a 372 commits d'avance.
L'image `latest`, que le `docker-compose.yml` du dépôt désigne, ne suit donc rien.
La production tire l'image `develop` : chaque fusion y part au prochain `docker compose pull`, sans numéro de version ni point de retour.
La version vaut `0.1.0` depuis le premier commit.

## What to build

- **Le workflow** construit aussi sur une étiquette git `v*`, et pousse l'image sous son numéro (`0.2.0`), en plus de `latest`.
  Les étiquettes `develop` et `sha-…` restent.
- **La version** passe à `0.2.0` dans `pyproject.toml` et `frontend/package.json`.
  Un test, ou une étape de la CI, vérifie que les deux fichiers disent la même chose.
- **Un `CHANGELOG.md`**, tenu à la main, une section par version.
  La première résume les lots livrés depuis le début.
- **La procédure de release**, écrite dans `CLAUDE.md` : fusionner `develop` dans `main`, poser l'étiquette, attendre l'image, changer la version sur le serveur.
- **Le `docker-compose.yml`** du dépôt et le `README.md` montrent une version fixe, et disent comment revenir à la précédente.

La session prépare tout dans la branche du lot.
La fusion dans `main`, l'étiquette et le changement sur le serveur de production restent à David.

## Acceptance criteria

- [ ] Une étiquette d'essai sur une branche de travail produit une image au bon nom (vérifié puis supprimée).
- [ ] `/api/health` et les Réglages affichent `0.2.0`.
- [ ] `CHANGELOG.md` existe, et `CLAUDE.md` décrit la release.
- [ ] Revenir à la version précédente sur le serveur tient en une ligne modifiée et une commande, écrites dans le `README.md`.
