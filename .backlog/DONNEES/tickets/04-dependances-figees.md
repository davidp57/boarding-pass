# CHR-003 — Dépendances figées, Dependabot étendu, audits dans la CI

Status: ✅ done
Type: maintenance · P2
Files: `pyproject.toml`, fichier de verrouillage Python, `Dockerfile`, `.github/dependabot.yml`, `.github/workflows/ci.yml`, `CLAUDE.md`, `README.md`

## Pourquoi

`pyproject.toml` donne des versions minimales (`fastapi>=0.115`, `sqlalchemy[asyncio]>=2.0`).
L'image Docker installe donc ce qui est le plus récent le jour de sa construction.
Deux images construites à une semaine d'écart n'embarquent pas le même code, et une version défectueuse entre sans revue.
Dependabot ne suit que les actions GitHub.
Relevé le 2026-12-27 : `pip-audit` ne trouve rien ; `npm audit` trouve 7 alertes modérées, toutes dans des outils de développement (`glob`, `minimatch`), aucune dans ce qui part chez l'apprenant.

## What to build

- **Verrouillage Python** : un fichier de verrouillage avec empreintes, commité.
  `uv lock` ou `pip-compile --generate-hashes`, au choix de la session ; le dire dans `CLAUDE.md`.
- **Image Docker** : l'étape `runtime` installe depuis ce fichier.
  L'étape `audio` fige déjà ses versions : ne pas y toucher.
- **Dependabot** : ajouter `pip`, `npm` (dossier `frontend/`) et `docker`, vers `develop`, une fois par semaine, mises à jour mineures regroupées.
- **CI** : un job `pip-audit` sur le fichier de verrouillage, et `npm audit --omit=dev`.
  Une alerte sur une dépendance de production fait échouer le job.
- Les commandes de `CLAUDE.md` et du `README.md` suivent.

## Réalisé (2026-12-27)

- Verrouillage par `uv lock` (`uv.lock`), qui vaut pour toutes les plateformes ; l'image et la CI installent l'export avec ses empreintes.
- Dependabot suit l'écosystème `uv`, et non `pip` : c'est lui qui sait mettre à jour `uv.lock`.
- Dependabot lit sa configuration sur `main` : elle ne prend effet qu'après la première fusion de `develop` dans `main`.

## Acceptance criteria

- [x] Deux constructions de l'image à partir du même commit installent les mêmes versions Python.
- [x] La CI échoue si le fichier de verrouillage ne correspond plus à `pyproject.toml`.
- [x] Les jobs d'audit tournent, et sont verts sur le commit du lot.
- [x] `dependabot.yml` couvre les quatre écosystèmes.
- [x] Doc à jour : `CLAUDE.md`, `README.md`.

## Hors champ

- Les 7 alertes des outils de développement : Dependabot les proposera ; ne pas forcer `npm audit fix --force`.
- Les images de base par empreinte et l'analyse de l'image : lot COMPTE (TEC-021).
