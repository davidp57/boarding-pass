# Issue tracker : dossier local `.backlog/`

Les lots, PRD et tickets vivent en markdown sous `.backlog/`.

## Conventions

- Un lot par dossier : `.backlog/<LOT-ID>/`.
- Le PRD est `.backlog/<LOT-ID>/PRD.md`.
- Les tickets sont `.backlog/<LOT-ID>/tickets/<NN>-<slug>.md`, numérotés à partir de `01` dans l'ordre des dépendances.
- Les identifiants de ticket suivent la taxonomie du projet : `BIZ-NNN` métier, `TEC-NNN` technique, `CHR-NNN` maintenance.
  Le préfixe `<NN>-` du fichier sert seulement à l'ordre dans le lot.
  Un nouveau ticket prend le numéro libre suivant dans la séquence du projet.
- Le statut est une ligne `Status:` en tête de chaque PRD et ticket (voir [triage-labels.md](triage-labels.md)).
- L'index des lots est `.backlog/README.md`, tenu à la main.
- Un lot terminé depuis plus de 3 jours se compacte dans `.backlog/archive/<LOT-ID>.md`.
- L'ordre des lots vit dans `docs/roadmap.md` ; `.backlog/` porte le périmètre et le statut.

## Branches et PR

Une branche et une PR par lot (pas par ticket), vers `develop`.
La branche est nommée sur la ligne `Branch:` du PRD.
`main` reçoit `develop` aux releases ; une étiquette `vX.Y.Z` publie alors l'image (CLAUDE.md, « Publier une version »).
