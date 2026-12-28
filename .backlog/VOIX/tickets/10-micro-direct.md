# BIZ-022 — Micro direct, sans « À toi », et gardé ouvert d'une étape à l'autre

Status: ✅ done — validé sur iPhone le 2026-12-21
Type: feature · P0
Files: `frontend/src/activities/WordCards.vue`, `frontend/src/components/voice/useMicHold.ts`, `frontend/src/views/PlayView.vue`, `frontend/src/views/SessionView.vue`, `frontend/src/views/ShowcaseView.vue`, `design/index.html`, `docs/architecture.md`, `docs/design-system.md`

## Pourquoi

Essai sur iPhone (reconnaissance par le serveur, maintenir pour parler) : dans Mots, il faut toucher « À toi », puis maintenir le micro qui apparaît.
Chaque mot coûte un appui de plus, et environ une seconde d'attente.
Cause de l'attente : le micro n'apparaissait qu'après « À toi » et disparaissait au mot suivant.
Le dernier micro démonté fermait le flux gardé (TEC-011) : il se rouvrait donc à chaque mot, au lieu d'une fois par exercice.
Le même défaut touchait les autres activités, où le micro disparaît entre deux étapes : réplique de l'autre personnage, activité suivante de la séance, manche suivante.

## What to build

- Mots : plus de bouton « À toi ».
  Sous la carte, « Écouter » et « Lentement », puis le micro, prêt à être maintenu.
  Après une réponse, « Mot suivant » prend la place du micro, comme avant.
- Le micro de Mots reste le même composant d'un mot à l'autre : l'activité le remet au départ (`reset`), sans le recréer.
- `useMicHold(actif)` : une page qui joue des activités retient le flux gardé tant que `actif` est vrai.
  `PlayView` le retient jusqu'au bilan de l'activité, `SessionView` pendant tout le vol.
  Un micro qui disparaît entre deux étapes ne coupe donc plus le flux.
- Le shadowing garde ses passages (« À toi, tout seul » est une consigne de l'exercice) ; le Sprint garde son « Go ! », qui lance le chrono.
- Maquette (`design/index.html`), vitrine et doc à jour.

## Acceptance criteria

- [x] Mots : le micro est là dès la carte, sans étape intermédiaire.
- [x] Mode serveur : cinq mots de suite n'appellent `getUserMedia` qu'une fois.
- [x] Le flux se ferme en quittant l'activité, au bilan, et en arrière-plan (inchangé).
- [x] Un micro qui disparaît entre deux étapes d'une page qui le retient ne coupe pas le flux.
- [x] Doc à jour : architecture (« Micro gardé ouvert », Mots), design system du micro, maquette.

## À vérifier sur iPhone

- Mots : maintenir le micro directement, cinq mots de suite, sans attente au début de chaque mot.
- Scène et séance : le micro capte dès l'appui après une réplique de l'autre personnage, et d'une activité à l'autre.
- Le témoin orange d'iOS reste allumé pendant toute la séance ; il s'éteint au bilan et en quittant la page.
