# BIZ-013 — Mission canapé

Status: ✅ done
Type: feature · P2

## What to build

Avant une activité à deux dans la vraie vie (partie de jeu en coop, resto…), l'app tire une carte de 5 phrases du thème à placer pendant l'activité.
L'apprenante les révise une fois à voix haute.
À la fin, le partenaire coche celles qu'il a entendues ; chaque phrase cochée rapporte de l'XP.

## Acceptance criteria

- [x] La carte reste consultable pendant toute l'activité, écran allumé.
- [x] La mission ne compte qu'une fois par jour et par thème.

## Avancement

Fondations faites (branche des fondations BONUS) :
- Schéma : `couchMission` (`activity`, au moins 5 `phrases` du thème), dans Diablo 4 et Voyage.
- `core/bonus/couch.ts` : `drawCouchCard(theme, profileId, day)` tire 5 phrases, la même carte sur tous les appareils.
- Événement `couch_completed` (`heard` : mots cochés par le partenaire) ; +10 XP par phrase, 5 au plus, seule la première mission du jour compte pour un thème.
- `computeState` : `bonus.couchDoneToday` liste les thèmes déjà comptés aujourd'hui.

Reste : l'écran de la carte (écran allumé, par exemple par l'API Wake Lock), la révision à voix haute et le cochage par le partenaire.

Écran fait (`frontend/src/activities/bonus/CouchMission.vue`, route `/play/<thème>/couch`) : carte du jour dite une fois au micro ou par « Je l'ai dit », gardée à l'écran avec l'API Wake Lock pendant l'activité, puis cochée par le partenaire.
Une mission déjà comptée aujourd'hui se rejoue, avec un avertissement.
Non vérifié : le verrou d'écran sur un vrai téléphone.
