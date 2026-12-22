# BIZ-040 — Choisir son indicatif parmi les patrouilles VEAF

Status: ✅ done
Type: feature · P2
Files: `content/`, `backend/content/`, `scripts/generate_audio.py`, `frontend/src/core/`, `frontend/src/views/`

## Pourquoi

Demande de David (2026-12-22) : l'apprenant choisit son indicatif dans la liste des patrouilles de la VEAF, au lieu d'être toujours « Ninja one one ».
Cela règle aussi une ambiguïté : Whisper écrit souvent « Ninja 11 » pour « one one » comme pour « eleven », alors qu'un numéro à un chiffre (« Archer one ») est toujours bien lu (mesure du 2026-12-22, 10 essais sur 10).

## What to build

- **La liste** des patrouilles, dans un fichier de contenu : nom affiché, et sa graphie pour la voix si besoin.
  Le site de la VEAF la gère dans son admin (`veaf_flight`), mais dans sa base : elle est recopiée ici, sans lien automatique.
  Relevé du 2026-12-22, dans l'ordre du site : Archer, Arctic, Astro, Nickel, Nitro, Ninja, Bengal, Blade, Gordon.
  Pinder, la dixième, n'est pas reprise (décision de David, 2026-12-22) : c'est un nom français, que les voix anglaises disent mal.
- **Le choix** se fait à la première ouverture du thème « Pilote de chasse », et se change dans les Réglages.
  Il est gardé dans le profil, pas dans le thème : l'app radio (lot COMMS) s'en servira aussi.
- **Dans le thème**, un marqueur `{callsign}` remplace « Ninja » ; l'apprenant est le numéro un de sa patrouille (« Archer one »), son ailier le numéro deux (« Archer two »).
  Quand il parle pour toute la patrouille, il dit « Archer flight ».
- **L'audio** : un fichier par texte, par patrouille et par voix.
  107 textes portent l'indicatif, soit 214 fichiers, 4,5 Mo et environ 6 min 30 s de construction par patrouille ; pour les neuf, 1 926 fichiers, 40,8 Mo et 58 min 34 s mesurées en CI.
- **La reconnaissance** n'accepte que l'indicatif choisi : dire celui d'une autre patrouille est une erreur.

## Acceptance criteria

- [x] Les identifiants du thème ne changent pas : le journal existant reste valide.
  Un test compare les identifiants du thème sous chaque patrouille ; le diff du thème ne touche aucun `id`.
- [x] Un profil sans choix a un indicatif par défaut, et rien ne casse si une patrouille est retirée de la liste.
- [x] Le validateur refuse un marqueur inconnu ; l'index audio couvre toutes les patrouilles.
- [x] Reconnaissance Whisper mesurée pour chaque nom de patrouille ; les noms mal reconnus sont listés ici.
- [x] Vérifié au format mobile (375 × 667), en clair et en sombre, sans aucun son : le micro reste visible sans défiler.
- [x] Doc mise à jour (`docs/architecture.md`).

## Mesures

Whisper `base.en` sur les 1 926 fichiers de l'app qui portent un indicatif (107 textes, neuf patrouilles, deux voix).
Le tableau complet est dans [architecture.md](../../../docs/architecture.md#indicatif-radio).

- **Noms parfois mal écrits** : Bengal (« Bingo », voix américaine, 92 %), Nitro (« Night true », britannique, 93 %), Astro (« Astra », britannique, 94 %).
  L'app accepte ces écritures : un seul refus chacun, sur 214 prises.
- **Toujours écrits juste, ou presque** : Archer, Blade, Gordon (100 %), Arctic (99 à 100 %, un refus), Ninja et Nickel (98 à 100 %).
- **Mauvais indicatif accepté** : 4 fois sur 15 408 comparaisons.
- **Audio** : 107 textes par patrouille et par voix, soit 1 926 fichiers et 40,8 Mo.
  L'index des thèmes passe de 6 552 à 8 264 fichiers (1 712 de plus).
