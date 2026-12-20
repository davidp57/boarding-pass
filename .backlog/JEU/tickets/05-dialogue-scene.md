# BIZ-004 — Dialogue à trous et Joue la scène

Status: ✅ done
Type: feature · P1
Files: `frontend/src/activities/GapDialogue.vue`, `frontend/src/activities/PlayScene.vue`, `frontend/src/core/scene.ts`

## What to build

- **Dialogue à trous** : la scène s'affiche avec ses trous et une banque de mots.
  Taper un mot de la banque remplit le premier trou libre ; taper un trou le vide.
  « Vérifier » colore les trous justes et faux.
  Traduction masquée par défaut, affichable ligne par ligne.
  Fin : l'apprenante relit ses répliques à voix haute.
  Un dialogue juste produit `dialogue_completed`.
- **Joue la scène** : l'app lit le rôle de l'autre personnage ; l'apprenante dit sa réplique ; le micro valide (ou « Je l'ai dit ») ; l'app passe à la suite.
  Fin : `scene_played`.
- `scene.ts` : moteur de parcours d'un dialogue, qui gère les `choices` (embranchements) dès maintenant, même si les scènes du MVP sont linéaires.

## Avancement

Le moteur `frontend/src/core/scene.ts` est fait (lot JEU, PR de TEC-006/TEC-007) ; les deux composants sont dans `frontend/src/activities/`, lancés par `/play/:themeId/gaps` et `/play/:themeId/scene`.

## Acceptance criteria

- [x] Remplir puis vider un trou rend le mot à la banque.
- [x] Une scène se joue entièrement sans toucher l'écran entre deux répliques, hors bouton micro.
- [x] Le moteur parcourt un dialogue de test à embranchements (fixture de test).
