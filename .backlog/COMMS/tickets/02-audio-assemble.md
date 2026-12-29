# TEC-016 — Audio assemblé et filtre radio

Status: 🚫 wontfix — lot clos, voir le [PRD](../PRD.md)
Type: feature · P2
Files: `scripts/generate_audio.py`, `Dockerfile`, `frontend/src/services/voice/`

## What to build

Générer les morceaux de messages à la construction de l'image, avec des voix françaises de Piper, un morceau par valeur d'élément, les enchaîner sans blanc audible dans le navigateur, et leur appliquer un filtre radio qui se coupe.
Prévoir l'intonation : un chiffre en fin de message ne sonne pas comme un chiffre au milieu.

Reprendre les règles de prononciation déjà réglées par David dans VEAF-SRS-Gateway, selon ce que la licence permet (voir le PRD).

## Acceptance criteria

- [ ] Au moins deux voix, pour distinguer les rôles ; licence de chaque voix vérifiée et citée.
- [ ] Les termes anglais se disent à la manière des pilotes, pas à la française mot à mot.
- [ ] Tout message tirable a tous ses morceaux : un test parcourt les modèles et l'index audio.
- [ ] Le nombre de morceaux et leur poids sont mesurés et notés ici.
- [ ] Repli sur la synthèse du navigateur si un morceau manque.
- [ ] Lecture vérifiée sur WebKit, sans aucun son joué pendant les vérifications.
- [ ] Une page d'écoute permet à David de juger dix messages assemblés, avec et sans filtre.
