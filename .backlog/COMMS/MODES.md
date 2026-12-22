# Modes d'entraînement radio

Demande de David (2026-12-22) : les modes que l'app dédiée et le contrôleur simulé devront couvrir.
Le prototype n'en prend qu'un échantillon ; son moteur ne doit en exclure aucun.

| Rôle joué par l'app | Mode | Ce que le pilote y travaille |
|---|---|---|
| ATC | Approche | Premier contact, descente, caps, passage sur la tour |
| ATC | Atterrissage en patrouille | Annonces du leader pour la patrouille |
| ATC | Break | Arrivée au break, annonces des étapes |
| ATC | Tour de piste | Intégration, vent arrière, finale, remise de gaz |
| ATC | IFR | Clairance, niveaux, procédure d'arrivée et d'approche |
| ATC | VFR | Demande d'entrée, points de report, sortie de zone |
| AWACS | Contrôle de vol | Check-in, orientation vers une zone, ravitailleur |
| AWACS | Contrôle d'interception | Picture, engagement, annonces de tir, sortie |
| AWACS | Gestion d'un engagement air-sol | Tâche, menaces, coordination des patrouilles, bilan |
| JTAC | 9-line | Check-in, prise en note, collationnement des lignes obligatoires et des restrictions |
| JTAC | Contrôle d'engagement | Corrélation de la cible, annonces en passe, autorisation ou refus de tir |
| JTAC | Contrôle de tir | Guidage de l'arme, code laser, corrections, bilan de frappe |

## Ce que ces modes demandent au moteur

1. **Des échanges dans les deux sens.** Le pilote ne fait pas que collationner : il ouvre la communication, fait un check-in, annonce une position, demande quelque chose.
   Un échange peut donc commencer par lui, avec ses propres éléments obligatoires.
2. **Des messages en plusieurs parties.** Un 9-line se transmet par groupes de lignes, et tout n'est pas à collationner.
3. **Des éléments de types variés.** Nombres, caps et fréquences, mais aussi coordonnées, code laser, type de cible, marquage, position par rapport à un point.
4. **Une procédure à suivre.** Les modes sont des suites d'étapes, avec des écarts possibles : remise de gaz, attente, tir refusé.

## Sources

Deux familles, avec une règle : la vraie vie fait référence, et la pratique VEAF prime quand elle s'en écarte volontairement.
Le contenu signale chaque écart, pour que l'élève sache ce qui est propre à la VEAF.

- **Documents réels.** ATC : SERA et CAP 413, déjà utilisés par le lot PILOTE, qui n'a pas vérifié ce que le CAP 413 dit du vol militaire et du break.
  Tactique : ATP 1-02.1 pour les termes de brevity.
  JTAC : JP 3-09.3 (*Close Air Support*), à trouver dans une édition publique et à vérifier.
  Seuls des documents diffusés publiquement sont utilisés.
- **Documents VEAF.** Fournis par David, dans `data/docs-radio/` à la racine du dépôt principal, dossier ignoré par git.
  Ils servent de référence et ne sont ni copiés ni commités sans l'accord de leur auteur.
  La fiche 9-line du JTAC de CTLD est déjà publique, dans la doc pilote du dépôt CTLD.
