# CHR-006 — Retour d'un admin qui a perdu son mot de passe

Status: ✅ done
Type: chore · P1
Files: `backend/`, `README.md`, `frontend/src/views/auth/LoginView.vue`, `frontend/src/views/settings/`

## Pourquoi

Le seul admin a changé son mot de passe, son gestionnaire ne l'a pas gardé, puis il s'est déconnecté.
L'écran de connexion dit de demander un lien à la personne qui gère l'app : c'était lui.
Il est revenu par un script écrit pour l'occasion.

## What to build

- Une commande à lancer dans le conteneur, qui crée un lien de mot de passe pour un compte nommé et l'affiche une fois.
  Elle partage le code de `POST /admin/users/{id}/reset-link` : un seul lien en cours, même durée, compte désactivé refusé.
- L'adresse du site vient d'un réglage ou d'une option, jamais d'un domaine écrit dans le code.
- Le `README.md` donne la commande, à l'endroit qui parle du mot de passe oublié.
- Après un changement de mot de passe, l'app conseille de vérifier qu'il est bien gardé avant de se déconnecter.

## Acceptance criteria

- [x] Tests : compte trouvé, compte inconnu, compte désactivé, ancien lien remplacé.
- [x] Le jeton n'est écrit dans aucun journal.
- [x] La commande est essayée dans l'image Docker, sur une base d'essai.

## Fait

- Commande `python -m backend.reset_link`, décrite dans le README, « Admin sans mot de passe ».
- L'essai dans l'image est un pas du test de fumée de la CI (`docker-smoke`) : lien créé sur une base d'essai, mot de passe changé, jeton absent des journaux, root et compte inconnu refusés.
