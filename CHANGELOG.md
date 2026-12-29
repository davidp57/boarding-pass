# Journal des versions

Une section par version, la plus récente en tête.
Tenu à la main ; la procédure de release est dans [CLAUDE.md](CLAUDE.md#publier-une-version).

## À venir

- « Je donne ma langue au chat » dans le quiz inversé, le dialogue à trous et la chaîne question-réponse : la réponse s'affiche, et l'exercice continue.
  Au quiz inversé, la question ne rapporte rien et le mot revient dans les révisions du jour.
  Un dialogue à trous terminé ainsi ne rapporte rien et reste à faire.
- « Revoir les mots ratés » à la fin d'un quiz lancé depuis un thème.
- Quiz inversé : « Je l'ai dit » après un silence au micro ne compte plus comme une bonne réponse.
- Une page d'activité rechargée attend la progression gardée sur l'appareil avant de tirer ses mots : elle pouvait proposer des mots nouveaux à la place des révisions.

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
- Séance à mettre en pause et à reprendre, ou à faire sans parler ; une séance en pause ne se remplace pas sans confirmation ; écran allumé pendant l'exercice.
- Recherche et carnet de mots dans le dictionnaire, qui a son onglet, avec le nombre de mots à revoir.
- Audio d'un thème ou du dictionnaire à télécharger pour l'écouter hors ligne ; un audio absent de l'appareil le dit, au lieu de rester muet.
- Hors ligne, le micro enregistre l'apprenant, qui se compare au modèle ; la vérification revient seule avec le réseau.
- Un mot s'apprend dans sa phrase : le mot dit seul ne compte pas comme un échec, et les mots oubliés se voient dans la phrase.
- Une nouvelle version s'annonce sur l'accueil, avec le choix de l'installer tout de suite ou plus tard ; l'app la cherche à chaque retour au premier plan.
- Mon compte : mot de passe, autres appareils, export de la progression, suppression ; écran d'administration.
- Apparence claire ou sombre, texte à la taille choisie sur le téléphone, résultats annoncés aux lecteurs d'écran.
- Ouverture allégée : le contenu de chaque thème est un fichier à part.
- Voix générées à la construction (Kokoro), réécoute, micro à maintenir, reconnaissance vocale du navigateur ou du serveur (Whisper).

### Exploitation

- Procédures de sauvegarde de la base à chaud et de restauration.
- Dépendances Python figées, audits de sécurité dans la CI, Dependabot étendu.
- Lien de mot de passe créé sur le serveur, pour un admin qui a perdu le sien.
- Une image Docker par version, sans reconstruction à la release.
- En-têtes de sécurité (CSP), contrôle de l'origine des requêtes, quota du journal, erreurs de l'app remontées au serveur.
- Parcours testés sous Chromium et WebKit, contrôle d'accessibilité, seuils de couverture.
