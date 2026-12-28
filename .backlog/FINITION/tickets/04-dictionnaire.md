# BIZ-055 — Dictionnaire : recherche, carnet, avancement

Status: ✅ done
Type: feature · P3
Files: `frontend/src/views/DictionaryView.vue`, `frontend/src/core/dictionary.ts`, `frontend/src/core/events.ts`, `backend/schemas/events.py`, `tests/test_event_types.py`, `docs/architecture.md`

## Pourquoi

Le dictionnaire compte 1 000 mots hors thème, et propose un exercice.
Il n'a pas de champ de recherche : impossible de retrouver un mot entendu ailleurs.
Il ne dit pas combien de mots sont déjà dits, et l'apprenant ne peut pas mettre un mot de côté.

## What to build

- **Recherche** : un champ en tête, qui cherche dans le mot anglais et dans sa traduction, sans tenir compte des accents ni de la casse.
  Le résultat ouvre la carte du mot, avec « Écouter ».
- **Avancement** : « 132 mots dits sur 1 000 », et le détail par tranche de rareté.
- **Carnet** : une étoile sur chaque carte de mot met le mot de côté.
  Le carnet est une liste dans le dictionnaire, et l'exercice peut se jouer sur le carnet seul.
  Le carnet doit suivre l'apprenant d'un appareil à l'autre : deux types d'événement (mot ajouté, mot retiré), plutôt qu'un champ du profil qui s'écraserait entre deux appareils.
- La recherche et le calcul de l'avancement vivent dans `src/core/dictionary.ts`.

## Acceptance criteria

- [x] Tests de `core` : recherche par début de mot, par traduction, sans accents ; avancement d'un journal donné.
      `core/__tests__/dictionary.spec.ts` et `core/state/__tests__/notebook.spec.ts` (120 ordres d'arrivée d'un journal croisé).
- [x] Un mot ajouté sur un appareil est dans le carnet de l'autre après la synchro.
      Vérifié avec le vrai serveur et deux navigateurs, retrait compris : `e2e/notebook.spec.ts`.
- [x] Le test qui compare les types d'événement du front et du serveur passe avec les deux nouveaux types.
- [x] La recherche répond sans attente perceptible sur les 1 000 mots (mesurée, chiffre dans la PR).
      De la frappe à l'affichage, 17 ms en médiane et 27 ms au plus par lettre, sur 55 frappes, dans Chromium sur un PC ; pas mesuré sur un téléphone.
- [x] Vérifié au format mobile (375 × 667), en clair et en sombre.
- [x] Doc à jour : `docs/architecture.md` (types d'événement).
