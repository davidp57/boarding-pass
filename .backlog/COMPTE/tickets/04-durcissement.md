# TEC-021 — En-têtes de sécurité, contrôle de l'origine, conteneur bridé

Status: ⬜ ready
Type: feature · P2
Files: `backend/main.py`, `backend/api/deps.py`, `backend/config.py`, `entrypoint.sh`, `Dockerfile`, `docker-compose.yml`, `.github/workflows/ci.yml`, `frontend/index.html`, `README.md`, `.env.example`, `tests/test_health.py`

## Pourquoi

Relevé le 2026-12-27 sur un serveur local.

- Les réponses portent `X-Content-Type-Options`, `X-Frame-Options` et `Referrer-Policy`, mais ni CSP, ni HSTS, ni Permissions-Policy.
- `uvicorn` tourne avec `--forwarded-allow-ips='*'` : un autre conteneur du même réseau Docker peut annoncer l'adresse qu'il veut, et contourner la limite d'essais de connexion.
- Le cookie est en `SameSite=Lax` : il part aussi sur une requête venue d'un autre sous-domaine du même domaine.
  Vérifié : un envoi en `text/plain` est refusé (422), ce qui bloque le formulaire simple.
- Avec `DEBUG=true`, l'API répond à n'importe quelle origine, cookies compris (vérifié).
- Le `docker-compose.yml` n'a ni `read_only`, ni `cap_drop`, ni `no-new-privileges` ; les images de base sont désignées par étiquette.

## What to build

- **CSP** : `default-src 'self'`, sans script en ligne, avec ce qu'il faut pour le service worker, les polices embarquées, l'audio et le micro.
  Partir de la liste réelle des ressources chargées, relevée dans le navigateur.
- **Permissions-Policy** : `microphone=(self)`, le reste fermé.
- **HSTS** : posé par l'app quand `COOKIE_SECURE` est vrai, pour ne pas dépendre de la configuration du reverse proxy.
- **Origine** : sur toute requête qui modifie (`POST`, `PUT`, `PATCH`, `DELETE`), refuser (403) quand l'en-tête `Origin` est présent et ne correspond ni à l'hôte de la requête ni à `CORS_ALLOWED_ORIGINS`.
- **Cookie** : le nommer `__Host-bp_session` quand `COOKIE_SECURE` est vrai.
  Lire encore l'ancien nom pendant 90 jours, pour ne déconnecter personne.
- **Adresse du client** : un réglage `FORWARDED_ALLOW_IPS`, sans valeur par défaut ouverte ; le `README.md` dit quoi y mettre selon que Caddy tourne dans Docker ou sur l'hôte.
- **Mode debug** : le CORS ouvert se limite à `localhost` et `127.0.0.1`, et un avertissement s'écrit au démarrage.
- **Conteneur** : `read_only` avec un `tmpfs` pour `/tmp`, `cap_drop: [ALL]` plus ce que `entrypoint.sh` demande pour changer d'utilisateur, `no-new-privileges`, une limite de processus.
- **Image** : images de base désignées par empreinte ; analyse de l'image par Trivy dans la CI, bloquante sur les alertes critiques corrigibles.

## Acceptance criteria

- [ ] Tests : les trois en-têtes sont présents sur l'API et sur `index.html` ; HSTS seulement quand `COOKIE_SECURE` est vrai.
- [ ] Les trois parcours Playwright passent sans aucune violation de CSP dans la console.
- [ ] Une requête `POST` avec un `Origin` étranger répond 403 ; sans `Origin`, ou avec le bon, elle passe.
- [ ] Une session ouverte avec l'ancien nom de cookie reste valable, et reçoit le nouveau nom à son renouvellement.
- [ ] Le job `docker-smoke` de la CI passe avec le conteneur bridé : démarrage, santé, transcription, écriture dans `./data`.
- [ ] Doc à jour : `README.md` (déploiement), `.env.example`.

## À vérifier sur le serveur de production

- Après la mise à jour : la connexion, le micro, le service worker et l'installation sur l'écran d'accueil marchent sur iPhone et sur Android.
- La limite d'essais de connexion compte bien l'adresse du visiteur, pas celle de Caddy.
