# Lot COMPTE — Le compte de l'apprenant, l'écran de l'admin, le durcissement du serveur

Status: ⬜ ready
Branch: une branche → develop

## Problem Statement

La revue du 2026-12-27 n'a trouvé aucune faille grave : mots de passe en bcrypt, jetons à usage unique hachés, sessions révocables, audio jamais écrit sur disque.
Il manque ce qui entoure ce socle.

- L'apprenant ne peut ni changer son mot de passe, ni fermer ses autres sessions, ni supprimer son compte.
  Vérifié : après une déconnexion, le même cookie, copié avant, ouvre encore la session.
- L'admin ne peut ni désactiver ni supprimer un compte, ni voir ou retirer une invitation.
- `12345678` est accepté comme mot de passe.
- Le serveur ne pose ni CSP, ni HSTS, ni Permissions-Policy.
- Une erreur du front chez un apprenant ne laisse aucune trace.
- Avec la reconnaissance de Chrome, la voix part chez Google ; l'app ne le dit pas, seul le README le dit.

## Solution

Six tickets.

1. **BIZ-049** : « Mon compte » dans les réglages (mot de passe, autres appareils, suppression).
2. **BIZ-050** : l'écran « Comptes » de l'admin, complété.
3. **TEC-020** : mots de passe trop courants refusés.
4. **TEC-021** : en-têtes de sécurité, contrôle de l'origine, conteneur bridé.
5. **TEC-022** : erreurs du front remontées, santé qui interroge la base.
6. **BIZ-051** : l'app dit où part la voix.

## Décisions par défaut

- **Supprimer un compte efface tout** : le compte, son profil, son journal, ses liens.
  Pas de corbeille : la sauvegarde nocturne (lot DONNEES) est le seul retour possible, et l'écran le dit.
- **Désactiver un compte garde ses données** et ferme ses sessions ; l'admin peut le réactiver.
- **Le dernier admin ne peut être ni supprimé ni désactivé.**
- **La nouvelle règle de mot de passe ne vaut que pour les nouveaux mots de passe.**
  Personne n'est forcé d'en changer.

## Dépendances

- TEC-019 (lot DONNEES) doit être fusionné avant BIZ-049 et BIZ-050 : sans lui, le numéro d'un compte supprimé peut resservir.

## Hors champ

- La connexion par un tiers (Google, Apple) et la double authentification : pas pour un serveur sur invitation.
- Le rappel quotidien par notification : à cadrer après les quatre lots.
