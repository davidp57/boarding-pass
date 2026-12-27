# CHR-002 — Tests backend indépendants du `.env` du poste

Status: ✅ done
Type: maintenance · P2
Files: `tests/conftest.py`, `backend/config.py`

## Pourquoi

Mesuré le 2026-12-27 : avec `ASR_ENABLED=false` dans le `.env` du poste, `pytest -q` donne 12 échecs sur 357, tous dans `tests/test_asr.py` (503 au lieu de 200).
Avec `ASR_ENABLED=true` dans l'environnement, les 357 tests passent.
`conftest.py` force six réglages (`DATABASE_URL`, `JWT_SECRET_KEY`, `DEBUG`, `COOKIE_SECURE`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`).
Les autres viennent du `.env`, que `Settings` lit dans le dossier courant.

## What to build

- Les tests ne lisent aucun fichier `.env`.
  Le plus simple : une variable d'environnement, posée par `conftest.py` avant tout import du backend, fait passer `env_file` à `None`.
- Les réglages que les tests supposent sont posés dans `conftest.py`, pas hérités du poste.

## Acceptance criteria

- [x] Avec un `.env` qui contient `ASR_ENABLED=false`, `DEBUG=true` et `COOKIE_SECURE=false`, `pytest -q` passe.
  Mesure : 360 tests passent, le 2026-12-27.
- [x] Sans `.env`, `pytest -q` passe aussi.
  Mesure : même résultat.
- [x] Le serveur lancé à la main lit toujours son `.env`.
  Mesure : `tests/test_config.py` : un processus lancé dans un dossier qui a un `.env` le lit.
