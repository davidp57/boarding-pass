# BIZ-023 — Niveaux dans le jeu

Status: ⬜ ready
Type: feature · P1
Files: `frontend/src/views/`, `frontend/src/core/`, `frontend/src/activities/`

## What to build

- Page d'un thème : onglets Débutant, Intermédiaire, Avancé ; ouverture sur le niveau du profil ; un niveau vide est grisé (« Bientôt »).
- Onglet Thèmes : plus de filtre qui cache des thèmes ; chaque ligne montre les niveaux disponibles.
- Séance de 10 minutes : mots nouveaux, quiz et dialogues tirés du niveau du profil ; les révisions dues restent celles de tous les niveaux.
- Prononciation figurée selon le niveau : affichée en débutant, cachée par défaut en intermédiaire (un geste l'affiche), absente en avancé.
- Progrès : mots par boîte Leitner et tampons, par niveau.

## Acceptance criteria

- [ ] Changer le niveau du profil change le niveau ouvert par défaut et le contenu de la séance.
- [ ] Tests Vitest des écrans et du tirage de la séance par niveau.
