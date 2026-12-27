# BIZ-051 — L'app dit où part la voix

Status: ⬜ ready
Type: feature · P2
Files: `frontend/src/views/SettingsView.vue`, `frontend/src/services/voice/strategy.ts`, `docs/design-system.md`

## Pourquoi

Le `README.md` l'explique : avec la reconnaissance de Chrome, l'audio part aux serveurs de Google, qui renvoient le texte.
Avec la reconnaissance du serveur, la phrase est transcrite en mémoire puis oubliée.
Dans l'app, le réglage « Reconnaissance de la voix » dit seulement : « Ici, ton navigateur écoute ta phrase lui-même. »
L'apprenant ne peut donc pas choisir en connaissance de cause.

## What to build

- Sous le réglage, un texte selon le mode actif.
  Navigateur : « Ta voix est envoyée à Google le temps de l'écoute. »
  Serveur : « Ta voix va sur le serveur de l'app, qui la transcrit puis l'oublie. Rien n'est gardé. »
- Le choix « Serveur » porte la mention « le plus privé ».
- Le même texte, en une ligne, à l'étape « Ton micro » du parcours d'accueil (BIZ-045), si ce ticket est déjà fusionné.
- Le texte nomme Google seulement quand la reconnaissance du navigateur est bien celle de Chrome ou d'Edge ; sinon, il dit « l'éditeur de ton navigateur ».

## Acceptance criteria

- [ ] Les trois modes (automatique, navigateur, serveur) affichent le texte du mode réellement actif sur l'appareil.
- [ ] Vérifié au format mobile (375 × 667), en clair et en sombre.
- [ ] Doc à jour : `docs/design-system.md`.
