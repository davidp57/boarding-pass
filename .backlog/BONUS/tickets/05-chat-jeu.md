# BIZ-015 — Chat de jeu

Status: ✅ done
Type: feature · P2

## What to build

Une fenêtre façon chat de groupe en jeu vidéo.
Des coéquipiers fictifs envoient des messages, lus à voix haute : « Need heal! », « Boss incoming, ready? », « gg wp ».
L'apprenante répond au micro ; sa phrase reconnue s'affiche comme son message dans le chat.
Rythme rapide, réponses attendues souples (mots-clés).
Elle apprend aussi le jargon à l'oral (gg, brb, afk), avec sa forme longue.
Les scénarios sont décrits dans le fichier de thème (Diablo 4 en premier).

## Acceptance criteria

- [x] Un scénario de chat se joue de bout en bout avec le micro, puis avec « Je l'ai dit ».

## Avancement

Fondations faites (branche des fondations BONUS) :
- Schéma : `chats` (coéquipiers à pseudo fictif, messages avec délai, réponses attendues) et `slang` (gg, wp, brb, afk, cya avec forme longue).
- Contenu : « Le chat du groupe » dans Diablo 4 (9 messages, 7 réponses).
- `core/bonus/chat.ts` : ordre et délais des messages, attente de la réponse, réponse affichée comme message de l'apprenant ; le jargon est accepté dit en entier ou épelé.
  Un test joue le scénario de bout en bout au micro (réponses modèles), puis avec « Je l'ai dit ».
- Événement `chat_completed`, +20 XP par chat et par jour.

Reste : la fenêtre de chat, la lecture à voix haute et les minuteries.

Écran fait (`frontend/src/activities/bonus/GameChat.vue`, route `/play/<thème>/chat?chat=<id>`) : fenêtre de chat qui défile en elle-même, « … écrit » pendant le délai, messages lus à voix haute, jargon souligné avec sa forme longue, réponse reconnue affichée comme message de l'apprenant.
Tests : scénario joué au micro, puis avec « Je l'ai dit ».
Non vérifié : vrai micro et vraie voix sur téléphone.
