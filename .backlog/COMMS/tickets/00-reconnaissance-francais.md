# TEC-017 — Reconnaître le français radio, termes anglais compris

Status: 🚫 wontfix — lot clos, voir le [PRD](../PRD.md)
Type: spike · P1
Files: `scripts/` ou `spikes/`, ce ticket

À faire seul, avant les autres tickets du lot.

## What to build

Mesurer si une reconnaissance vocale locale comprend un pilote de la VEAF, et à quel prix.
Aucun écran, aucun changement de l'app.

**Corpus.** Une cinquantaine de phrases : ATC, AWACS, JTAC, nombres dits des deux façons, termes anglais au milieu du français (« Ninja unité unité, vent arrière piste treize », « Splash trois »).
Deux séries : lues par des voix de synthèse, pour mettre au point, puis enregistrées par David, et si possible deux autres pilotes, pour décider.
Les enregistrements restent hors de git, et sont supprimés après la mesure si la personne le demande.

**Candidats.** Whisper multilingue `base`, `small` et `medium` en int8, et des modèles français dont la licence permet l'usage.
Pour chacun : français imposé ; avec et sans vocabulaire d'aide (`hotwords` de faster-whisper).
Le vocabulaire d'aide ne contient que les termes du glossaire, jamais les valeurs attendues : sinon le modèle « entendrait » la bonne réponse.

## Acceptance criteria

- [ ] Pour chaque candidat : taux d'éléments justes par type (nombre, terme français, terme anglais, indicatif), sur voix de synthèse et sur voix réelles.
- [ ] Pour chaque candidat : durée de transcription et mémoire, mesurées avec 2 threads, et sur le VPS sans gêner la production.
- [ ] Vérifié que le vocabulaire d'aide ne fait pas apparaître des mots qui n'ont pas été dits.
- [ ] Un script permet à David d'enregistrer les phrases une par une, avec un texte affiché.
- [ ] Une recommandation : quel modèle, sur quelle machine, ou l'arrêt du projet.
