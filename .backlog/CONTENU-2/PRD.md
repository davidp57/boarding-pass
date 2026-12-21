# Lot CONTENU-2 — Douze thèmes à trois niveaux

Status: ⬜ ready
Branch: une branche par groupe de thèmes → develop

## Problem Statement

Le catalogue compte quatre thèmes, tous de niveau débutant.
Pour progresser et rester motivée, une apprenante a besoin des niveaux suivants et de thèmes plus variés, dont certains franchement ludiques.

## Solution

Décisions de David (2026-12-21) : compléter les quatre thèmes actuels, ajouter quatre thèmes du quotidien et quatre thèmes ludiques, chacun à trois niveaux (voir le lot NIVEAUX pour la définition A1 / A2 / B1).

- **BIZ-025** — Intermédiaire et avancé pour Voyage, Sport, Diablo 4 et K-dramas.
- **BIZ-026** — Restaurant et café.
- **BIZ-027** — Se déplacer en ville.
- **BIZ-028** — Courses et santé.
- **BIZ-029** — Faire connaissance.
- **BIZ-030** — Soirée jeux de société.
- **BIZ-031** — Premier rendez-vous.
- **BIZ-032** — Enquête criminelle.
- **BIZ-033** — Survie zombie.

Volume indicatif par niveau : débutant comme aujourd'hui (environ 20 mots et phrases, 2 dialogues) ; intermédiaire et avancé avec moins de mots isolés, plus de phrases, 2 à 3 dialogues dont une scène à choix, 6 questions de défi à deux, 3 missions.
Les contenus bonus (chaînes, chats, quêtes, missions canapé, argot) suivent le thème : quête à plusieurs fins pour Enquête, Premier rendez-vous et Survie ; mission canapé pour Jeux de société ; phrases courtes pour la phrase la plus rapide dans Survie.

Trois sessions en parallèle, sur des fichiers séparés :

1. BIZ-025 (les quatre thèmes actuels) ;
2. BIZ-026 à BIZ-029 (quotidien) ;
3. BIZ-030 à BIZ-033 (ludiques).

## Testing Decisions

Le validateur de thèmes en CI.
Chaque session relit son contenu avant la PR : anglais naturel et du bon niveau, français soigné sans calque (skill `francais-soigne`), traductions accordées au genre (`{m|f|n}`), prononciations figurées lisibles.
L'audio Kokoro se vérifie par sa durée et son format, jamais en le jouant.

## Out of Scope

Le niveau B2 et au-delà.

## Further Notes

Dépôt public : aucun prénom réel ni donnée personnelle, l'apprenant s'appelle `you`, aucun personnage, décor ou réplique repris d'une œuvre existante.
Premier rendez-vous : ton léger, jamais vulgaire.
