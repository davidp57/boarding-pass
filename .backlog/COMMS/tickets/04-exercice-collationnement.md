# BIZ-039 — Exercice « Collationnement »

Status: 🚫 wontfix — lot clos, voir le [PRD](../PRD.md)
Type: feature · P2
Files: `content/`, `frontend/src/views/`, `frontend/src/activities/`

## What to build

Les quatorze modèles de messages, et l'exercice : série de 8 instructions, écoute, « Répétez », texte affichable, collationnement en push-to-talk, résultat par élément, bilan avec les éléments les plus ratés.
L'exercice est en français, sur une page à part (`/radio`), sans lien depuis l'accueil.

## Acceptance criteria

- [ ] Chaque terme et chaque élément à collationner est sourcé ici (documents VEAF, manuel de la DGAC, SERA, ATP 1-02.1, JP 3-09.3).
- [ ] Le résultat nomme l'élément faux ou absent, et montre la valeur entendue et la valeur attendue.
- [ ] L'exercice affiche qu'il s'agit d'un entraînement pour la simulation.
- [ ] Les modules radio n'importent rien des comptes, des thèmes ni de la séance (vérifié par un test ou une règle de lint).
- [ ] Vérifié au format mobile, en clair et en sombre, sans aucun son.
- [ ] Doc mise à jour (`docs/architecture.md`, `docs/design-system.md`).
