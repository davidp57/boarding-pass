# BIZ-059 — Une nouvelle version s'annonce sur l'accueil

Status: ✅ done
Type: feat · P2
Files: `frontend/src/services/pwa/register.ts`, `frontend/src/components/shell/UpdateSheet.vue`, `frontend/src/views/HomeView.vue`, `docs/architecture.md`

## Pourquoi

Une nouvelle version n'est annoncée que dans « Mon compte et l'app », où personne ne va la chercher.

## What to build

- Quand une nouvelle version attend, une feuille du bas s'ouvre sur l'accueil : « Une nouvelle version est prête. La mise à jour prend quelques secondes, ta progression est gardée. »
- Deux boutons : « Mettre à jour » et « Plus tard ».
- « Plus tard », le voile ou Échap la ferment jusqu'à la prochaine ouverture de l'app.
  Le bouton de « Mon compte et l'app » reste.
- Jamais ailleurs que sur l'accueil, ni par-dessus une autre feuille : une version arrivée pendant un exercice s'annonce au retour.
- L'app cherche une nouvelle version à chaque retour au premier plan, avec un délai minimum entre deux recherches.
  Hors ligne, l'échec est silencieux.
- L'installation automatique après 30 minutes d'absence ne change pas.

## Acceptance criteria

- [x] Une action pas encore envoyée et une séance en pause survivent à la mise à jour.
- [x] « Mettre à jour » montre qu'il travaille, et rend l'écran si le rechargement ne vient pas.
- [x] Un parcours de bout en bout joue un vrai changement de version du service worker, sous Chromium et WebKit.
- [x] La feuille est vérifiée à 375 x 812, en clair, en sombre et avec un texte à 200 %.

## Fait

- Délai entre deux recherches : 5 minutes. Attente du rechargement : 8 secondes.
- **Bouton sans effet au premier lancement, corrigé.**
  Une page ouverte avant l'installation du service worker n'est pas tenue par lui : l'événement qui déclenche le rechargement n'arrive jamais.
  L'app recharge maintenant elle-même dans ce cas.
- **Fin de séance** : « Retour à l'accueil » installe aussi la version en attente.
  Si le rechargement ne vient pas, le bouton mène maintenant à l'accueil au lieu de rester sans effet.

## Reste à faire

- [ ] Essai sur iPhone, app installée sur l'écran d'accueil : l'annonce au retour au premier plan, puis « Mettre à jour ».
