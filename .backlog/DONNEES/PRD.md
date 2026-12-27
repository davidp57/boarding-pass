# Lot DONNEES — Protéger la progression et la chaîne de livraison

Status: 🧑 waiting-human — restent la destination des sauvegardes (CHR-004) et la publication de 0.2.0 (CHR-005)
Branch: une branche → develop

## Problem Statement

La revue du 2026-12-27 (branche `develop`, commit `73b18cf`) n'a trouvé aucune faille grave.
Elle a trouvé six points qui peuvent faire perdre des données, ou les mélanger.

- Toute la progression tient dans un fichier SQLite, et le dépôt ne prévoit aucune sauvegarde automatique.
- `main` est restée au commit initial : la production tire l'image `develop`, sans numéro de version ni point de retour.
- Le journal d'événements n'a aucun quota : un compte a envoyé 1 500 événements de 4 Ko, soit 6 Mo, en 0,2 s.
- La base locale du navigateur est nommée d'après le numéro du compte : un compte neuf a affiché la progression d'un autre serveur, au même numéro.
- Les dépendances Python ne sont pas figées, et Dependabot ne suit que les actions GitHub.
- Les tests backend lisent le `.env` du poste : avec `ASR_ENABLED=false`, 12 tests échouent.

## Solution

Six tickets, du plus simple au plus engageant.

1. **CHR-002** : les tests ignorent le `.env` du poste.
2. **TEC-018** : le journal a un rythme et un total limités par compte, et un contenu contrôlé par type.
3. **TEC-019** : chaque compte reçoit un identifiant aléatoire, qui nomme la base locale.
4. **CHR-003** : dépendances Python figées, Dependabot étendu, audits dans la CI.
5. **CHR-004** : restauration documentée et essayée ; la sauvegarde nocturne est celle de l'hôte.
6. **CHR-005** : première release, et une image Docker par version.

## Décisions par défaut

Chaque décision s'applique telle quelle, sauf avis contraire de David.

- **Un événement n'est jamais refusé pour sa date.**
  Le client retire de son journal local un événement refusé par le serveur : une horloge déréglée ferait perdre une séance.
- **Un champ inconnu dans un événement est toléré.**
  Même raison : une app plus récente que le serveur ne doit pas perdre ses événements.
- **La première version s'appelle `0.2.0`.**
  `0.1.0` désigne tout ce qui a tourné jusqu'ici.

## À décider par David

- **Les copies de la base** (CHR-004) : confirmer leur destination et leur durée de conservation.

## Hors champ

- Le changement de mot de passe, la suppression de compte et les en-têtes de sécurité : lot COMPTE.
- Le découpage du bundle et la mesure de `computeState` : lot FINITION.
