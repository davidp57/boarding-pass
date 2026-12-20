# Lot CONTENU — Thèmes Sport, Diablo 4 et K-dramas

Status: ⬜ ready
Branch: feature/contenu → develop

## Problem Statement

Le catalogue ne compte qu'un thème.
Les apprenantes progressent plus quand le contenu parle de ce qu'elles aiment : le sport, le jeu vidéo en coop, les séries coréennes.

## Solution

- **BIZ-008** — Thème Sport individuel : musculation, boxe, danse, gymnastique.
- **BIZ-009** — Thème Diablo 4 : jouer en coop.
- **BIZ-010** — Thème K-dramas : phrases du quotidien, émotions, relations.

Chaque thème suit le format de TEC-003 et le niveau débutant : phrases courtes, vocabulaire fréquent, prononciation approchée en accent américain.
Chaque thème compte environ 18 mots et phrases, au moins un dialogue, 6 questions de défi à deux et 3 missions.

## Testing Decisions

La validation de TEC-003 en CI suffit ; une relecture humaine vérifie le naturel de l'anglais et la lisibilité des prononciations.

## Out of Scope

Les dialogues à embranchements et les scénarios de chat de jeu, qui arrivent avec le lot BONUS.

## Further Notes

Le lot peut démarrer dès que TEC-003 est mergé, en parallèle du lot JEU.
Les noms propres de jeux et de séries servent de thème ; aucun contenu protégé n'est reproduit (pas de répliques tirées des œuvres).
