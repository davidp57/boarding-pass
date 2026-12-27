# CHR-004 — Sauvegarde nocturne de la base, hors du serveur, avec un essai de restauration

Status: 🧑 waiting-human — script et restauration faits ; restent l'envoi hors du serveur et la planification
Type: maintenance · P1
Files: `scripts/backup_db.py`, `docker-compose.yml`, `README.md`, `docs/architecture.md`, `.env.example`

## Pourquoi

Toute la progression des apprenants tient dans `data/boarding-pass.db`.
Le dépôt ne prévoit aucune sauvegarde automatique ; l'état du serveur de production reste à confirmer.
La base est en mode WAL : une copie du fichier seul peut être incohérente.
Aujourd'hui, la seule sauvegarde est une commande à lancer à la main avant une migration.

## Avancement

Fait :

- `scripts/backup_db.py`, dans l'image, avec sa rotation et ses tests.
- La procédure de restauration dans le `README.md`.
  Jouée le 2026-12-27 sur une base de travail, serveur réel sous Windows : après perte puis restauration, le compte se connecte et son journal est identique.
  La CI rejoue les commandes du `README.md` sur l'image (sans compte ni journal).

Reste :

- **Confirmer ce que la sauvegarde nocturne du serveur (restic) couvre.**
  Si elle copie `data/` tel quel, la copie de la base en cours d'écriture n'est pas sûre : elle doit emporter `data/backups/`.
- **La planification** : lancer le script chaque nuit, avant restic.
- **L'envoi hors du serveur**, si restic ne s'en charge pas déjà.
- **L'alerte** : le code de sortie non nul est là, rien ne le surveille encore.

## À décider par David

- **La destination hors du serveur** : un stockage objet, un autre serveur par SSH, ou un poste de la maison.
  Le ticket ne peut pas avancer sans elle.

## What to build

- **Un script** `scripts/backup_db.py`, lancé dans le conteneur : il sauvegarde par l'API de SQLite (`connection.backup`), vérifie le résultat (`PRAGMA integrity_check`), le compresse et l'horodate.
  Il vit dans l'image : `python` y est déjà, pas le binaire `sqlite3`.
- **La planification** sur le serveur : une fois par nuit, par le planificateur de l'hôte (`docker exec`), ou par un conteneur à part.
  Choisir le plus simple à surveiller.
- **L'envoi hors du serveur**, vers la destination choisie, et la rotation : 7 sauvegardes quotidiennes, 4 hebdomadaires.
- **La procédure de restauration**, écrite dans le `README.md`, étape par étape.
- **Une alerte** quand la sauvegarde de la nuit manque ou échoue : au minimum, un code de sortie non nul visible dans le journal du planificateur.

Litestream, qui réplique la base en continu, est une autre voie.
Elle demande un stockage objet : la retenir seulement si David en choisit un.

## Acceptance criteria

- [x] Un test lance le script sur une base en mode WAL avec des écritures en cours : la copie s'ouvre et passe `integrity_check`.
- [x] Une restauration complète est jouée une fois, sur une base de travail : le serveur démarre dessus, un compte se connecte, son journal est là.
- [x] La rotation supprime bien la huitième sauvegarde quotidienne.
- [x] Doc à jour : `README.md` (sauvegarder, restaurer), `docs/architecture.md`.

## Hors champ

- La surveillance du disque et de la disponibilité : lot COMPTE (TEC-022).
