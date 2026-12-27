# Journal des versions

Une section par version, la plus récente en tête.
Tenu à la main ; la procédure de release est dans [CLAUDE.md](CLAUDE.md#publier-une-version).

## 0.2.0

Première version étiquetée.
`0.1.0` désigne tout ce qui a tourné avant elle, sans point de retour.

### L'application

- Comptes sur invitation, profils, progression synchronisée d'un appareil à l'autre, fonctionnement hors ligne (PWA).
- Séance de 10 minutes, activités orales, répétition espacée, XP, niveaux, série de jours, missions, badges et récompenses.
- 12 thèmes à trois niveaux (A1, A2, B1), puis le thème « Pilote de chasse » avec le choix de l'indicatif radio.
- Dictionnaire de 1 000 mots hors thème, chacun à dire dans une phrase.
- Activités bonus : phrase la plus rapide, shadowing, mission canapé, chaîne question-réponse, chat de jeu, dialogue de RPG.
- Accueil d'un nouveau compte, de l'essai du micro à la première phrase ; thèmes mis à bord depuis leur page.
- Séance à mettre en pause et à reprendre, ou à faire sans parler ; écran allumé pendant l'exercice.
- Recherche et carnet de mots dans le dictionnaire.
- Audio d'un thème à télécharger pour l'écouter hors ligne.
- Mon compte : mot de passe, autres appareils, export de la progression, suppression ; écran d'administration.
- Apparence claire ou sombre, texte à la taille choisie sur le téléphone, résultats annoncés aux lecteurs d'écran.
- Ouverture allégée : le contenu de chaque thème est un fichier à part.
- Voix générées à la construction (Kokoro), réécoute, micro à maintenir, reconnaissance vocale du navigateur ou du serveur (Whisper).

### Exploitation

- Procédures de sauvegarde de la base à chaud et de restauration.
- Dépendances Python figées, audits de sécurité dans la CI, Dependabot étendu.
- Une image Docker par version, sans reconstruction à la release.
- En-têtes de sécurité (CSP), contrôle de l'origine des requêtes, quota du journal, erreurs de l'app remontées au serveur.
- Parcours testés sous Chromium et WebKit, contrôle d'accessibilité, seuils de couverture.
