# Lot SOCLE — L'app tourne, on se connecte, la synchro marche

Status: ⬜ ready
Branch: feature/socle → develop

## Problem Statement

Boarding Pass n'existe pas encore.
Avant les activités, il faut un socle : un rendu validé par l'apprenante, une app déployée en HTTPS, des comptes sur invitation, des profils, un journal d'événements synchronisé et un premier thème complet.

## Solution

- **BIZ-001** — Maquette cliquable des écrans clés, validée avant tout code d'interface.
- **CHR-001** — Squelette du dépôt, outillage, CI, image Docker sur GHCR, `docker-compose.yml`.
- **TEC-001** — Comptes : invitations, connexion, session longue, réinitialisation par l'admin, page admin minimale.
- **TEC-002** — Profils et journal d'événements côté serveur.
- **TEC-003** — Schéma Pydantic des thèmes, types TypeScript générés, validation en CI.
- **BIZ-002** — Thème « Voyage : aéroport et hôtel » complet.
- **TEC-004** — Front : coquille Vue, design system, navigation, connexion, PWA, file d'événements et synchro.

## User Stories

1. En tant qu'admin, je génère un lien d'invitation et je l'envoie à une personne.
2. En tant qu'invitée, j'ouvre le lien, je choisis mon identifiant et mon mot de passe, et j'arrive dans l'app.
3. En tant qu'apprenante, je ne retape pas mon mot de passe pendant 90 jours sur mon téléphone.
4. En tant qu'apprenante, j'installe l'app sur l'écran d'accueil de mon téléphone et je l'ouvre hors ligne.
5. En tant qu'apprenante, je choisis mes thèmes, mon niveau, ma voix et mon genre (pour accorder les titres et les traductions).
6. En tant que mainteneur, j'ajoute un thème en déposant un fichier JSON ; la CI refuse un fichier invalide.
7. En tant que mainteneur, `docker compose up` sert l'app en production derrière mon reverse proxy.

## Implementation Decisions

Voir [docs/architecture.md](../../docs/architecture.md).
Ce lot pose le journal d'événements et son transport ; le calcul de l'état (`computeState`) vient avec le lot JEU.

## Testing Decisions

- Backend : pytest sur l'API (invitation, connexion, refus, expiration, envoi idempotent d'événements, curseur).
- Contenu : un test charge chaque fichier de `content/themes/` avec le modèle Pydantic.
- Front : Vitest sur la file d'événements (envoi, reprise après échec, dédoublonnage).
- Un test Playwright de bout en bout : invitation → inscription → accueil.

## Out of Scope

- Les activités et la gamification (lot JEU).
- Les thèmes autres que Voyage (lot CONTENU).
- Inscription ouverte, e-mails, passkeys.
