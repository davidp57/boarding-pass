# BIZ-040 — Choisir son indicatif parmi les patrouilles VEAF

Status: ⬜ ready
Type: feature · P2
Files: `content/`, `backend/content/`, `scripts/generate_audio.py`, `frontend/src/core/`, `frontend/src/views/`

## Pourquoi

Demande de David (2026-12-22) : l'apprenant choisit son indicatif dans la liste des patrouilles de la VEAF, au lieu d'être toujours « Ninja one one ».
Cela règle aussi une ambiguïté : Whisper écrit souvent « Ninja 11 » pour « one one » comme pour « eleven », alors qu'un numéro à un chiffre (« Archer one ») est toujours bien lu (mesure du 2026-12-22, 10 essais sur 10).

## What to build

- **La liste** des patrouilles, dans un fichier de contenu : nom affiché, et sa graphie pour la voix si besoin.
  Le site de la VEAF la gère dans son admin (`veaf_flight`), mais dans sa base : elle est recopiée ici, sans lien automatique.
  Relevé du 2026-12-22, dans l'ordre du site : Archer, Arctic, Astro, Nickel, Nitro, Ninja, Pinder, Bengal, Blade, Gordon.
- **Le choix** se fait à la première ouverture du thème « Pilote de chasse », et se change dans les Réglages.
  Il est gardé dans le profil, pas dans le thème : l'app radio (lot COMMS) s'en servira aussi.
- **Dans le thème**, un marqueur `{callsign}` remplace « Ninja » ; l'apprenant est le numéro un de sa patrouille (« Archer one »), son ailier le numéro deux (« Archer two »).
  Quand il parle pour toute la patrouille, il dit « Archer flight ».
- **L'audio** : un fichier par texte, par patrouille et par voix.
  107 textes portent l'indicatif, soit 214 fichiers, 3 Mo et environ 3 minutes de construction par patrouille ; pour les dix, environ 2 100 fichiers et 30 Mo.
- **La reconnaissance** n'accepte que l'indicatif choisi : dire celui d'une autre patrouille est une erreur.

## Acceptance criteria

- [ ] Les identifiants du thème ne changent pas : le journal existant reste valide.
- [ ] Un profil sans choix a un indicatif par défaut, et rien ne casse si une patrouille est retirée de la liste.
- [ ] Le validateur refuse un marqueur inconnu ; l'index audio couvre toutes les patrouilles.
- [ ] Reconnaissance Whisper mesurée pour chaque nom de patrouille ; les noms mal reconnus sont listés ici.
- [ ] Vérifié au format mobile, en clair et en sombre, sans aucun son.
- [ ] Doc mise à jour (`docs/architecture.md`).
