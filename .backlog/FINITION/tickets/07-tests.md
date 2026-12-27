# TEC-025 — Tests : WebKit, accessibilité automatique, parcours hors ligne, seuil de couverture

Status: ⬜ ready
Type: maintenance · P2
Files: `frontend/playwright.config.ts`, `frontend/e2e/`, `frontend/package.json`, `frontend/vite.config.ts`, `pyproject.toml`, `.github/workflows/ci.yml`, `CLAUDE.md`

## Pourquoi

Relevé le 2026-12-27.

- Playwright n'a qu'un projet, un Pixel 7 émulé sous Chromium.
  L'app vise d'abord l'iPhone, et ses défauts passés (micro, audio) étaient propres à Safari.
- Les trois parcours (invitation, scène, séance) bloquent le service worker : rien ne teste le hors-ligne ni la file d'envoi de bout en bout.
- Aucun contrôle automatique d'accessibilité.
- Aucun seuil de couverture, ni côté backend ni côté front.

## What to build

- **WebKit** : un deuxième projet Playwright, iPhone émulé sous WebKit, dans la CI.
  WebKit émulé n'est pas Safari sur iOS : il attrape les écarts du moteur, pas ceux du micro.
  Les essais sur un vrai iPhone restent nécessaires.
- **Accessibilité** : `@axe-core/playwright` sur les écrans principaux (connexion, accueil, page d'un thème, séance, réglages), en clair et en sombre.
  Une violation « sérieuse » ou « critique » fait échouer le test.
- **Hors ligne** : un parcours avec le service worker actif.
  Ouvrir l'app, couper le réseau, jouer une activité, rétablir le réseau, vérifier que les événements sont arrivés au serveur.
- **Couverture** : mesurer l'état actuel, puis poser un seuil juste en dessous, côté backend (`--cov-fail-under`) et côté front (`vitest --coverage`).
  Écrire les deux chiffres ici.
- Les parcours restent muets : sons de l'app coupés, `speechSynthesis.speak` remplacé par un double.

## Acceptance criteria

- [ ] Les parcours passent sous Chromium et sous WebKit, en local et dans la CI.
- [ ] Le contrôle d'accessibilité tourne dans la CI ; les violations trouvées sont corrigées, ou listées ici avec leur raison.
- [ ] Le parcours hors ligne passe trois fois de suite sans échec.
- [ ] Les seuils de couverture sont en place, avec les chiffres mesurés.
- [ ] Doc à jour : `CLAUDE.md` (commandes).
