# TEC-023 — Hors ligne et installation : écran allumé, audio, stockage durable

Status: ✅ done
Type: feature · P2
Files: `frontend/src/activities/bonus/wakeLock.ts`, `frontend/src/views/SessionView.vue`, `frontend/src/views/PlayView.vue`, `frontend/vite.config.ts`, `frontend/src/services/pwa/`, `frontend/src/services/sync/`, `frontend/src/views/ThemeView.vue`, `docs/architecture.md`

## Pourquoi

Relevé le 2026-12-27.

- L'écran reste allumé (`wakeLock`) seulement dans la mission canapé.
  Pendant une séance, le téléphone peut se mettre en veille au milieu d'une écoute.
- Les fichiers audio ne sont pas mis en cache d'avance : chacun y entre à sa première écoute.
  Un thème jamais joué est donc muet hors ligne.
- L'app ne demande jamais un stockage durable (`navigator.storage.persist()`).
  Le navigateur peut effacer la base locale quand la place manque, et avec elle les actions pas encore envoyées.

## What to build

- **Écran allumé** pendant une séance et pendant une activité, relâché au bilan et en arrière-plan.
  Déplacer `wakeLock.ts` hors de `bonus/`, et le brancher comme `useMicHold`.
- **Audio hors ligne** : sur la page d'un thème à bord, un bouton « Disponible hors ligne » télécharge l'audio du thème, au niveau de l'apprenant et pour sa voix.
  Il affiche la taille avant, l'avancement pendant, et peut s'annuler.
  Pas de téléchargement automatique : l'audio d'un thème pèse plusieurs Mo.
- **Stockage durable** : demander `storage.persist()` après la première séance terminée, pas à l'ouverture.
  Les réglages affichent la place occupée (`storage.estimate()`).

## Acceptance criteria

- [x] Test : le verrou d'écran est pris au début d'une séance, relâché au bilan et quand la page passe en arrière-plan. (`services/pwa/__tests__/wakeLock.spec.ts`)
- [x] Parcours Playwright : thème téléchargé, réseau coupé, tous les fichiers audio d'une activité du thème répondent depuis le cache. (`e2e/offline.spec.ts`, vrai service worker : les 109 fichiers du thème répondent en 206)
- [x] Un téléchargement annulé ne laisse pas le bouton dans un état faux. (annulé à 40 sur 109 : « Il te manque 69 fichiers »)
- [x] Un navigateur sans `wakeLock` ni `storage.persist` ne lève aucune erreur.
- [x] Doc à jour : `docs/architecture.md` (hors ligne).

## À vérifier sur un vrai téléphone

- iPhone, app installée sur l'écran d'accueil : l'écran reste allumé pendant une séance.
- Mode avion après téléchargement d'un thème : une séance entière passe, avec le son.
