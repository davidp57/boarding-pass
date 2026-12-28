# TEC-026 — « hospital » prononcé « vospital »

Status: ⬜ ready
Type: fix · P2
Files: `content/vocabulary.json`, `scripts/`, `docs/architecture.md`

## Pourquoi

Dans le dictionnaire, la voix de l'app dit « vospital » pour « hospital ».
Le défaut est sur le mot seul (haut-parleur à côté du mot) ; la phrase n'est pas en cause.
La voix en cause (accent) n'est pas connue.

## What to build

- Mesurer le mot seul avec chaque voix de l'app, et corriger les fichiers fautifs par le mécanisme de prononciation déjà en place.
- Passer au même contrôle les autres mots dits seuls qui commencent par un « h » prononcé, dictionnaire et thèmes.
- Ne refaire que les fichiers corrigés : le cache audio de l'image reste valable pour les autres.

## Acceptance criteria

- [ ] Le ticket porte le relevé avant et après, voix par voix.
- [ ] L'index audio est à jour, et le nombre de fichiers à refaire est noté ici.
- [ ] L'écoute par le mainteneur est notée comme reste à faire.
