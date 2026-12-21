# Lot NIVEAUX — Trois niveaux dans chaque thème

Status: ⬜ ready
Branch: feature/niveaux → develop

## Problem Statement

Les quatre thèmes ne proposent que le niveau débutant.
Une apprenante qui les a finis n'a plus rien pour progresser, et le niveau du profil ne sert qu'à filtrer.

## Solution

Décisions de David (2026-12-21) :

- Un thème contient ses trois niveaux : débutant, intermédiaire, avancé. Un fichier par thème, pas un fichier par niveau.
- Les niveaux suivent l'échelle européenne (CECRL) :
  - **débutant = A1** : mots isolés, phrases courtes au présent, politesse ; prononciation figurée affichée ;
  - **intermédiaire = A2** : phrases de 8 à 12 mots, passé et futur, questions ouvertes, dialogues plus longs ; prononciation figurée cachée par défaut, affichable d'un geste ;
  - **avancé = B1** : expressions idiomatiques, phrasal verbs, donner son avis, raconter, vitesse naturelle ; pas de prononciation figurée.
- La page d'un thème ouvre sur le niveau du profil, avec des onglets pour passer à un autre niveau à tout moment.
- La séance de 10 minutes pioche dans le niveau du profil.
- Quand un niveau d'un thème est maîtrisé, l'app propose de monter d'un niveau, sans l'imposer.

Tickets :

- **TEC-012** — Schéma des thèmes v2 : niveaux dans un thème, migration des quatre thèmes.
- **TEC-013** — Audio généré à la construction de l'image, hors du dépôt.
- **BIZ-023** — Niveaux dans le jeu : page d'un thème, séance, progrès.
- **BIZ-024** — Proposer de monter de niveau.

## Testing Decisions

Le validateur de thèmes et les tests du `core/` couvrent le schéma et le calcul de l'état.
La migration garde tout le contenu et toute la progression : un journal d'événements existant donne le même état avant et après.

## Out of Scope

L'écriture des niveaux intermédiaire et avancé et des nouveaux thèmes : lot CONTENU-2.

## Further Notes

Le lot CONTENU-2 démarre après le merge de ce lot.
