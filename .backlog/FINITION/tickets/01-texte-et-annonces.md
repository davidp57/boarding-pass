# BIZ-052 — Texte qui suit le réglage du téléphone, résultats annoncés

Status: ✅ done
Type: feature · P2
Files: `frontend/src/design/tokens.css`, `frontend/src/design/base.css`, `frontend/src/**/*.vue`, `frontend/src/activities/`, `design/tokens.md`, `docs/design-system.md`

## Pourquoi

Relevé le 2026-12-27.

- 233 déclarations `font-size` sont en pixels, aucune en `rem`.
  Un apprenant qui a choisi un texte plus grand sur son téléphone garde donc la taille d'origine.
- Dans le quiz d'écoute, le résultat d'une réponse (juste ou fausse) n'est pas dans une zone annoncée (`role="status"`).
  Un lecteur d'écran ne dit rien après le choix.
- La revue n'a pas essayé l'app avec VoiceOver ni avec TalkBack.

## What to build

- **Échelle de texte** : des variables de taille dans `tokens.css`, qui suivent le réglage du téléphone, et chaque `font-size` en pixels remplacé par une variable.
  À 16 px de base, le rendu ne change pas.
- **À 200 %** : aucun écran ne coupe un texte ni ne cache un bouton ; les blocs à hauteur fixe passent en hauteur minimale.
- **Annonces** : le résultat d'une réponse est annoncé dans chaque activité (mots, quiz, dialogue à trous, scène, bonus).
  Commencer par relever lesquelles le font déjà.
- **Mouvement réduit** : vérifier que `prefers-reduced-motion` coupe aussi les confettis et le tableau à volets.

## Acceptance criteria

- [x] Plus aucune déclaration `font-size` en pixels dans `frontend/src` (un contrôle de lint ou un test le garde).
- [x] À taille normale, les écrans sont identiques, comparés sur captures avant et après.
- [x] À 200 %, au format mobile (375 × 667) : accueil, séance, page d'un thème et réglages restent utilisables.
- [x] Un test par activité vérifie la zone annoncée.
- [x] Doc à jour : `docs/design-system.md`, `design/tokens.md`.

## À vérifier sur un vrai téléphone

Aucun de ces points n'a pu être vérifié sans téléphone.
Noter ici ce qui bloque.

**Taille de texte, sur iPhone**

1. Au réglage par défaut, ouvre l'accueil : rien ne doit avoir changé de taille.
2. Ouvre Réglages > Accessibilité > Affichage et taille du texte > Police plus grande, et monte le curseur aux trois quarts.
3. Rouvre l'app dans Safari, puis depuis l'écran d'accueil : le texte doit être plus grand dans les deux cas.
4. Joue un mot : la phrase se lit, et le micro s'atteint en défilant.
5. Touche le champ de recherche du Dictionnaire : la page ne doit pas zoomer.

**Taille de texte, sur Android**

1. Vérifie la version de Chrome : il faut la 146 ou plus.
2. Ouvre Paramètres > Affichage > Taille de la police, et monte le curseur au maximum.
3. Refais les étapes 3 et 4 de l'iPhone.

**Lecteur d'écran** (VoiceOver sur iPhone, puis TalkBack sur Android)

1. Dans un quiz d'écoute, choisis une mauvaise réponse : tu dois entendre une seule fois « Faux », puis la bonne réponse.
2. Dans l'activité Mots, dis un mot : tu dois entendre « Parle ! », puis le résultat, une seule fois.
3. Vérifie que « Parle ! » n'est pas repris par le micro dans « J'ai entendu ».
4. Fais une séance entière, sans regarder l'écran si tu peux.
