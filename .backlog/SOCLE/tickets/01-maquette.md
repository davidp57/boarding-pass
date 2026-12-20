# BIZ-001 — Maquette cliquable des écrans clés

Status: 🧑 waiting-human — maquette publiée, en attente des retours du mainteneur et de l'apprenante
Type: design · P1
Files: `design/`

## What to build

Une maquette HTML statique, mobile d'abord, en clair et en sombre, de ces écrans :

1. Accueil : carte d'embarquement avec niveau, barre d'XP, série, missions du jour, bouton « Lancer une séance de 10 minutes ».
2. Carte d'un mot : anglais, prononciation approchée, français, boutons « Écouter », « Lentement », « À toi ».
3. Scène jouée : réplique de l'autre personnage, réplique attendue, état du micro (écoute, réussi, à refaire), repli « Je l'ai dit ».
4. Bilan de séance : XP gagnée qui se remplit, tampon de passeport qui s'abat, série.
5. Choix des thèmes : les thèmes en destinations sur une carte ou un tableau des départs.

Direction : ambiance voyage et carte d'embarquement, couleurs vives et chaleureuses, rendu de jeu vidéo, jamais scolaire ni infantilisant.
Cibles tactiles de 44 px au moins, contrastes WCAG AA, `prefers-reduced-motion` respecté.

La maquette est publiée en lien privé, ouvrable sur un téléphone, pour la montrer à l'apprenante avant de coder.
Les couleurs, typographies et espacements retenus deviennent les design tokens de TEC-004.

## Acceptance criteria

- [x] Les 5 écrans sont navigables sur un téléphone, en clair et en sombre.
- [x] Les animations clés (barre d'XP, tampon, retournement de carte) sont montrées, et coupées sous `prefers-reduced-motion`.
- [ ] Le mainteneur et l'apprenante ont validé la direction (statut 🧑 tant que ce n'est pas fait).
- [x] Les tokens retenus sont listés dans `design/tokens.md`.
