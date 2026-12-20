# BIZ-016 — Dialogue de RPG

Status: ✅ done
Type: feature · P2

## What to build

Un personnage non joueur parle ; trois répliques possibles s'affichent façon roue de dialogue.
L'apprenante en dit une à voix haute ; le micro reconnaît laquelle et l'histoire bifurque.
S'appuie sur les `choices` du schéma et le moteur `scene.ts` de BIZ-004.
Une première quête courte dans le thème Diablo 4, une autre dans le thème Voyage.

## Acceptance criteria

- [x] Le micro départage les trois répliques ; en cas de doute, il propose les deux plus proches.
- [x] Chaque branche mène à une fin.

## Avancement

Fondations faites (branche des fondations BONUS) :
- Schéma : un dialogue à `kind: quest` porte des roues de trois répliques, et chaque fin porte son nom (`ending`).
- Contenu : « La chambre n'est pas prête » dans Voyage, « La cave du village » dans Diablo 4, cinq fins chacune ; un test parcourt toutes les branches.
- `core/bonus/choice.ts` : départage à la voix, avec les deux plus proches en cas de doute ; un test vérifie que chaque réplique du contenu, dite telle quelle, est choisie sans doute.
- Événement `quest_completed` (avec la fin atteinte) : +25 XP par quête et par jour, +10 XP par fin découverte ; `bonus.questEndings` garde les fins découvertes.

Reste : la roue de dialogue à l'écran, branchée sur `scene.ts` et `pickChoice`.

Écran fait (`frontend/src/activities/bonus/RpgQuest.vue`, route `/play/<thème>/quest?dialogue=<id>`) : boîte de dialogue du personnage, roue de trois répliques départagées au micro, les deux plus proches à toucher en cas de doute, roue à toucher avec « Je l'ai dit », fin nommée affichée avec le compte des fins découvertes.
Non vérifié : vrai micro sur téléphone.
