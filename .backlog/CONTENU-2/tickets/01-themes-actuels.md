# BIZ-025 — Intermédiaire et avancé des quatre thèmes actuels

Status: ✅ done
Type: content · P2
Files: `content/themes/travel-airport-hotel.json`, `sport-solo.json`, `diablo4-coop.json`, `kdramas.json`, `content/audio-index.json`, tests du catalogue (`frontend/src/content/__tests__/themes.spec.ts`, `frontend/src/core/__tests__/levels.spec.ts`, `frontend/src/views/__tests__/leveledCatalog.ts`)

## What to build

Ajouter les niveaux intermédiaire (A2) et avancé (B1) à Voyage, Sport, Diablo 4 et K-dramas, en suite naturelle du débutant.
Volume et règles : voir le PRD du lot.

## Contenu livré

Chaque niveau compte 14 mots et expressions, deux scènes, une quête à trois fins ou plus, 6 questions de défi à deux et 3 missions.
Les identifiants du débutant ne changent pas ; les nouveaux sont uniques dans le thème.

| Thème | Intermédiaire (A2) | Avancé (B1) |
|---|---|---|
| Voyage | bagages perdus, guichet de la gare, quête « Correspondance ratée », chaîne « Réserver par téléphone » | chambre décevante, raconter son voyage, quête « Tout est complet », mission canapé |
| Sport | premier sparring, après le cours de danse, quête « Le défi de la salle », mission canapé | retour à la boxe, salle ou cours collectifs, quête « Le jour de la course », mission canapé |
| Diablo 4 | débrief du donjon, échange en ville, quête « Le moulin hanté », chat « Le boss mondial », jargon (`lfg`, `omg`, `ty`, `rez`), mission canapé | nouveau patch, partie de légende, quête « Le coffre maudit », chat « Recrutement de clan », jargon (`lol`, `atm`, `rn`, `tbh`), mission canapé |
| K-dramas | aveux sur le toit, soirée K-drama, quête « Adieux à l'aéroport », mission canapé | après le dernier épisode, réconciliation, quête « Le dîner avec sa mère », mission canapé |

L'intermédiaire porte une prononciation figurée (accent US) sur chaque mot ; l'avancé n'en a pas.

Les tests du catalogue supposaient que les vrais thèmes n'avaient que le niveau débutant.
Le catalogue de test réduit désormais Voyage à son débutant et à un intermédiaire de test, et les tests sur le vrai contenu vérifient les trois niveaux.

## Acceptance criteria

- [x] Le fichier passe le validateur de thèmes (schéma v2).
- [x] Relecture faite : anglais naturel et du bon niveau, français soigné, genre accordé.
- [x] Audio généré et vérifié par durée et format.
