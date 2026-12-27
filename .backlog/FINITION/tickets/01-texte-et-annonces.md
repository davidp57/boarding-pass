# BIZ-052 — Texte qui suit le réglage du téléphone, résultats annoncés

Status: ⬜ ready
Type: feature · P2
Files: `frontend/src/design/tokens.css`, `frontend/src/design/base.css`, `frontend/src/**/*.vue`, `frontend/src/activities/`, `design/tokens.css`, `docs/design-system.md`

## Pourquoi

Relevé le 2026-12-27.

- 233 déclarations `font-size` sont en pixels, aucune en `rem`.
  Un apprenant qui a choisi un texte plus grand sur son téléphone garde donc la taille d'origine.
- Dans le quiz d'écoute, le résultat d'une réponse (juste ou fausse) n'est pas dans une zone annoncée (`role="status"`).
  Un lecteur d'écran ne dit rien après le choix.
- La revue n'a pas essayé l'app avec VoiceOver ni avec TalkBack.

## What to build

- **Échelle de texte** : des variables de taille dans `tokens.css`, en `rem`, et chaque `font-size` en pixels remplacé par une variable.
  À 16 px de base, le rendu ne change pas.
- **À 200 %** : aucun écran ne coupe un texte ni ne cache un bouton ; les blocs à hauteur fixe passent en hauteur minimale.
- **Annonces** : le résultat d'une réponse est annoncé dans chaque activité (mots, quiz, dialogue à trous, scène, bonus).
  Commencer par relever lesquelles le font déjà.
- **Mouvement réduit** : vérifier que `prefers-reduced-motion` coupe aussi les confettis et le tableau à volets.

## Acceptance criteria

- [ ] Plus aucune déclaration `font-size` en pixels dans `frontend/src` (un contrôle de lint ou un test le garde).
- [ ] À taille normale, les écrans sont identiques, comparés sur captures avant et après.
- [ ] À 200 %, au format mobile (375 × 667) : accueil, séance, page d'un thème et réglages restent utilisables.
- [ ] Un test par activité vérifie la zone annoncée.
- [ ] Doc à jour : `docs/design-system.md`, `design/tokens.css`.

## À vérifier sur un vrai téléphone

- Une séance entière avec VoiceOver (iPhone), puis avec TalkBack (Android) : noter ici ce qui bloque.
