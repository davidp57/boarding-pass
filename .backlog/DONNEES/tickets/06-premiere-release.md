# CHR-005 — Première release, et une image Docker par version

Status: 🧑 waiting-human — tout est prêt ; la fusion dans `main`, l'étiquette `v0.2.0` et le serveur restent à David
Type: maintenance · P1
Files: `.github/workflows/docker.yml`, `pyproject.toml`, `frontend/package.json`, `docker-compose.yml`, `CHANGELOG.md`, `README.md`, `CLAUDE.md`

## Pourquoi

Relevé le 2026-12-27 : `main` est au commit initial, `develop` a 372 commits d'avance.
L'image `latest`, que le `docker-compose.yml` du dépôt désigne, ne suit donc rien.
La production tire l'image `develop` : chaque fusion y part au prochain `docker compose pull`, sans numéro de version ni point de retour.
La version vaut `0.1.0` depuis le premier commit.

## Décision (2026-12-27) : la release ne reconstruit pas l'image

Elle remplace le premier point de « What to build ».
L'étiquette `v*` donne son numéro, et `latest`, à l'image `sha-…` déjà construite et testée sur `develop` (`docker buildx imagetools create`).

- La version publiée est exactement celle qui a été testée.
- Reconstruire referait tout l'audio : les caches GitHub Actions sont ceux de `develop`, qu'une étiquette et `main` ne lisent pas.
- L'étiquette se pose sur le commit de `develop` fusionné (`origin/main^2`) : le commit de fusion de `main` n'a pas d'image.
- `docker.yml` ne se déclenche plus sur `main`, et le test de fumée de `ci.yml` non plus.
- `docker.yml` pousse l'image sans attendre les tests : la release exige donc une CI verte sur le commit étiqueté.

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

- [x] Une étiquette d'essai sur une branche de travail produit une image au bon nom (vérifié puis supprimée).
  Essai du 2026-12-27, étiquettes `essai-v*` et image `boarding-pass-essai` : numéro et `latest` posés, relance sans effet, refus sur numéro discordant, image absente et numéro déjà pris, `latest` immobile pour une version plus ancienne.
- [x] `/api/health` et les Réglages affichent `0.2.0`.
- [x] `CHANGELOG.md` existe, et `CLAUDE.md` décrit la release.
- [x] Revenir à la version précédente sur le serveur tient en une ligne modifiée et une commande, écrites dans le `README.md`.
