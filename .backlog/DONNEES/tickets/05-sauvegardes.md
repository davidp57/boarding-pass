# CHR-004 — Sauvegarde de la base et essai de restauration

Status: ✅ done
Type: maintenance · P1
Files: `README.md`, `docs/architecture.md`, `.github/workflows/ci.yml`

## Pourquoi

Toute la progression des apprenants tient dans `data/boarding-pass.db`.
La base est en mode WAL : une copie du fichier seul peut être incohérente.

## Décision (2026-12-27) : ni script, ni rotation, ni planification dans le dépôt

Une sauvegarde nocturne de l'hôte couvre déjà la base, et sa dernière exécution a réussi.
Un second mécanisme dans le dépôt ferait doublon.

## Confirmé le 2026-12-28

- Les copies partent hors du serveur, dans un dépôt que le serveur ne peut pas effacer.
- Elles sont gardées 7 jours, 4 semaines et 6 mois ; un échec envoie une alerte.
- La copie de la nuit a été restaurée à part : base intègre, 3 comptes, 3 profils, 311 événements.

## What to build

- La procédure de restauration dans le `README.md`, à partir d'une copie de la base.
- La commande de copie par l'API de SQLite, pour les autres hébergeurs.

## Acceptance criteria

- [x] Une restauration complète est jouée une fois, sur une base de travail : le serveur démarre dessus, un compte se connecte, son journal est là.
  Jouée le 2026-12-27 sous Windows, serveur réel : copie à chaud, écritures ensuite, serveur tué avec ses `-wal` et `-shm`, restauration ; le journal est celui du moment de la copie.
  La CI rejoue les commandes du `README.md` sur l'image (sans compte ni journal).
- [x] Doc à jour : `README.md` (sauvegarder, restaurer), `docs/architecture.md`.

## Hors champ

- La surveillance du disque et de la disponibilité : lot COMPTE (TEC-022).
