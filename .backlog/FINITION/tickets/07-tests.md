# TEC-025 — Tests : WebKit, accessibilité automatique, parcours hors ligne, seuil de couverture

Status: ✅ done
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

- [x] Les parcours passent sous Chromium et sous WebKit, en local et dans la CI.
- [x] Le contrôle d'accessibilité tourne dans la CI ; les violations trouvées sont corrigées, ou listées ici avec leur raison.
- [x] Le parcours hors ligne passe trois fois de suite sans échec.
- [x] Les seuils de couverture sont en place, avec les chiffres mesurés.
- [x] Doc à jour : `CLAUDE.md` (commandes).

## Résultats, mesurés le 2026-12-27

### WebKit

Playwright 1.66, projets `chromium` (Pixel 7) et `webkit` (iPhone 13), un serveur et une base par moteur.

| Parcours sauté sous WebKit | Raison |
|---|---|
| `offline.spec.ts` (audio d'un thème hors ligne) | Playwright n'intercepte les requêtes d'un service worker que sous Chromium : le faux MP3 n'arrive pas. `offline-play.spec.ts` couvre le hors-ligne sur les deux moteurs. |
| `csp.spec.ts` | Micro et caméra factices et permission `screen-wake-lock` propres à Chromium. Les autres parcours contrôlent la CSP sous WebKit, et `csp-refusal.spec.ts` vérifie qu'un refus s'y voit. |
| `invitation.spec.ts`, « micro refusé » | Seulement là où le navigateur ne sait pas capter la voix (WebKit sous Windows) : il n'y a rien à refuser. |

Le WebKit de Playwright sous Windows met environ 16 ms par écriture IndexedDB (1 400 `put` en 22 s, hors de l'app) : `local-db.spec.ts` y dure 1,7 min, et a un délai allongé.
Sur une machine chargée, les parcours longs y dépassent leur délai : le 2026-12-28, `pause.spec.ts` a échoué pendant que la couverture et les tests du backend tournaient à côté, puis a passé seul en 43 s.
Jouer les parcours à part des autres suites, en local sous Windows.

### Accessibilité

Aucune violation sérieuse ou critique, en clair comme en sombre, sur la connexion, l'accueil, la page d'un thème, le programme et le vol d'une séance, les réglages et leurs cinq sous-pages : rien à corriger, aucune exception.
Un sondage ponctuel des autres écrans et des états de jeu (réponses, feuille de pause, bilan) n'en a pas trouvé non plus ; il n'est pas dans la CI.
Reste en « modéré » : les écrans d'activité plein cadre n'ont pas de titre de niveau 1 (`page-has-heading-one`).

### Hors ligne

`offline-play.spec.ts` : trois passages de suite par moteur, 6 sur 6.

Deux écarts du WebKit de Linux, vus dans la CI et pas sous Windows, corrigés dans les parcours :

- sur la réponse JSON de `/api/health`, il ajoute une feuille de style que la CSP refuse : `local-db.spec.ts` sert lui-même sa page vierge ;
- sans fichier audio, le serveur répond `index.html` en 200, et la « lecture » finit aussitôt, sans erreur : `play-scene.spec.ts` attend que la réplique passe dans le fil, au lieu du bouton caché.
  En production les fichiers existent ; un fichier manquant y ferait sauter une réplique sur ce moteur.

### Causes d'échecs intermittents

La base de test ne portait que le numéro de processus, et n'est pas supprimée.
Windows réattribuant ces numéros, un lancement retombait sur les comptes d'un précédent : 409 à l'inscription (`play-scene`).
Le nom porte maintenant l'heure.

La CI retente un parcours échoué sur le même serveur : la plupart ne peuvent pas se réinscrire, et la seconde erreur cache la première.
Lire la première.

### Couverture

| Côté | Mesure | Seuil |
|---|---|---|
| Backend, lignes | 97,56 % | 97 |
| Front, instructions | 90,80 % | 90 |
| Front, branches | 84,49 % | 84 |
| Front, fonctions | 90,24 % | 90 |
| Front, lignes | 92,50 % | 92 |

Les chiffres du front datent du 2026-12-28, après la PR 48 (poids de l'app), qui les a montés de 2 points environ.
Les branches varient de quelques centièmes d'un passage à l'autre.

Le backend affichait 93 % avant `concurrency = ["greenlet", "thread"]` : le code qui suivait un accès à la base comptait comme jamais joué.

### Durée de la CI

Durée totale du workflow « CI », du lancement à la fin.

| Mesure | Durée | Bout en bout |
|---|---|---|
| Avant, sur `develop` (4 lancements, Chromium seul) | 306 à 358 s | un travail, 210 à 299 s |
| Après, lancement du commit `5c31ef7` | 355 s | Chromium 349 s, WebKit 323 s, menés de front |

Les parcours ajoutent moins d'une minute à l'attente : un travail par moteur suffit.
À la suite dans un seul travail, ils l'auraient presque doublée.
