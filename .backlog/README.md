<!-- markdownlint-disable MD033 -->
# Backlog — Boarding Pass ✈️

Backlog **par lot**.
Les lots actifs sont des dossiers `.backlog/<LOT-ID>/` (`PRD.md` + `tickets/NN-slug.md`).
L'ordre des lots vit dans [`../docs/roadmap.md`](../docs/roadmap.md) ; cet index fait foi pour le périmètre et le statut.
Convention : [`../docs/agents/issue-tracker.md`](../docs/agents/issue-tracker.md).

## Légende

- **Statut** : ⬜ ready · 🔄 in-progress · 🧑 waiting-human · ✅ done · 🚫 wontfix.
- **Préfixe de ticket** : `BIZ-NNN` métier · `TEC-NNN` technique · `CHR-NNN` maintenance.
- **Priorité** : P1 important · P2 utile · P3 confort.

## Lots actifs

| Lot | Statut |
|-----|--------|
| [SOCLE](SOCLE/PRD.md) — maquette, dépôt et CI, comptes sur invitation, profils et journal d'événements, schéma des thèmes, thème Voyage, front PWA (BIZ-001/002, CHR-001, TEC-001→004) | ✅ |
| [JEU](JEU/PRD.md) — services voix, comparateur, calcul de l'état, 6 activités, séance de 10 minutes, écrans et récompenses : fin du MVP (TEC-005→007, BIZ-003→007 ; reste l'essai d'une séance sur Chrome Android) | 🧑 |
| [CONTENU](CONTENU/PRD.md) — thèmes Sport, Diablo 4, K-dramas (BIZ-008→010) | ✅ |
| [BONUS](BONUS/PRD.md) — phrase la plus rapide, shadowing, mission canapé, chaîne question-réponse, chat de jeu, dialogue de RPG (BIZ-011→016) | ✅ |
| [VOIX](VOIX/PRD.md) — voix Kokoro en fichiers, réécoute, Whisper sur le serveur, push-to-talk, tolérance selon le niveau (BIZ-017→022, TEC-008→011) | ✅ |
| [NIVEAUX](NIVEAUX/PRD.md) — trois niveaux (A1, A2, B1) dans chaque thème, schéma v2, audio à la construction de l'image (TEC-012, TEC-013, BIZ-023, BIZ-024) | ✅ |
| [CONTENU-2](CONTENU-2/PRD.md) — 12 thèmes à trois niveaux : les 4 actuels complétés, 4 du quotidien, 4 ludiques (BIZ-025→033) | ✅ |
| [PILOTE](PILOTE/PRD.md) — thème « Pilote de chasse » : radio de base, ATC de la TMA au hangar, mission SEAD avec l'AWACS, chiffres radio, choix de l'indicatif (BIZ-034, BIZ-037, BIZ-040) | ✅ |
| [DICO](DICO/PRD.md) — dictionnaire de 1 000 mots hors thème (800 courants, 200 familiers UK et US), classés par rareté et prononciation, exercice « Dictionnaire » (TEC-014, BIZ-035, BIZ-036), réglages du micro à comparer (BIZ-041), phrase d'exemple à dire au lieu du mot seul (BIZ-042), même exercice dans les thèmes et traductions qui ne donnent plus la réponse (BIZ-043), shadowing et activités bonus (BIZ-044) | ✅ |
| [COMMS](COMMS/PRD.md) — prototype d'entraînement radio en français pour les pilotes de la VEAF : essai de reconnaissance vocale d'abord, messages variables, correction par éléments, exercice « Collationnement » (TEC-015→017, BIZ-038, BIZ-039) ; clos, l'idée continue dans [VEAF-Academy](https://github.com/VEAF/VEAF-Academy) | 🚫 |
| [DONNEES](DONNEES/PRD.md) — protéger la progression : tests sans `.env`, quota du journal, identifiant de compte aléatoire, dépendances figées, sauvegardes, première release (CHR-002→005, TEC-018, TEC-019) | ✅ |
| [ACCUEIL](ACCUEIL/PRD.md) — du lien d'invitation à la première phrase : parcours d'accueil, thèmes à bord depuis leur page, « Continuer » sur la page d'un thème, lien d'invitation vérifié (BIZ-045→048) | ✅ |
| [COMPTE](COMPTE/PRD.md) — mon compte (mot de passe, autres appareils, suppression), écran admin complété, mots de passe courants refusés, en-têtes de sécurité, erreurs du front remontées, mention de la voix (BIZ-049→051, TEC-020→022) | ✅ |
| [FINITION](FINITION/PRD.md) — texte en `rem` et annonces, réglages en sous-pages, séance à reprendre et sans micro, dictionnaire avec recherche, hors ligne, poids du front, tests WebKit et accessibilité (BIZ-052→055, TEC-023→025) | ✅ |
| [RETOURS](RETOURS/PRD.md) — corrections après les essais de la 0.2.0 sur iPhone : toute la phrase, micro hors ligne, séance en pause protégée, « hospital », mot de passe admin perdu, mise à jour annoncée sur l'accueil, audio hors ligne, onglet « Dico » (BIZ-056→061, TEC-026, CHR-006) | ✅ |
| [ABANDON](ABANDON/PRD.md) — « Je donne ma langue au chat » dans le quiz inversé, le dialogue à trous et la chaîne question-réponse, mots ratés à revoir, silence au micro (BIZ-063, BIZ-064, TEC-028) | 🧑 |

## Prochains numéros libres

BIZ-062 · TEC-027 · CHR-007
