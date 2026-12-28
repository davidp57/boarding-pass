# BIZ-014 — Chaîne question-réponse

Status: ✅ done
Type: feature · P3

## What to build

L'app pose une question à voix haute ; l'apprenante répond librement au micro ; une réponse reconnue (mots-clés attendus, pas la phrase exacte) débloque la question suivante.
La chaîne raconte une petite histoire (arrivée à Séoul → taxi → hôtel).
Les chaînes sont décrites dans le fichier de thème.

## Acceptance criteria

- [x] Une réponse libre qui contient les mots-clés est acceptée.

## Avancement

Fondations faites (branche des fondations BONUS) :
- Schéma : `chains` (questions lues, réponse libre par groupes de mots-clés avec variantes, réponse modèle).
- Contenu : chaîne « De l'aéroport à l'hôtel » dans Voyage (immigration, taxi, réception, 8 questions).
- `core/bonus/keywords.ts` et `chain.ts` : réponse libre acceptée par mots-clés, enchaînement, repli « Je l'ai dit ».
- Événement `chain_completed`, +20 XP par chaîne et par jour.

Écran fait (`activities/bonus/QuestionChain.vue`) : question lue, réponse libre au micro, aide par la réponse modèle, « Je l'ai dit ».
