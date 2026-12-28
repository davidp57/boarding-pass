# Boarding Pass : consignes du dépôt

Webapp d'apprentissage de l'anglais oral pour francophones débutants.
Les décisions et leurs raisons sont dans [docs/architecture.md](docs/architecture.md) : le lire avant de toucher à la structure.
Le backlog est dans `.backlog/` ([convention](docs/agents/issue-tracker.md)).

## Organisation

```
backend/       FastAPI, SQLAlchemy async, Alembic (config.py, database.py, main.py)
frontend/      Vue 3 + Vite + TypeScript (src/core = logique pure, src/services = voix, API)
content/themes JSON, un fichier par thème
content/vocabulary.json   dictionnaire hors thème
design/        maquette cliquable
tests/         tests du backend (pytest)
```

## Commandes

Backend, depuis la racine, Python 3.13 et [uv](https://docs.astral.sh/uv/) :

```powershell
uv sync --locked --extra dev   # .venv aux versions de uv.lock (ajouter --extra voice pour l'audio)
uv lock                        # après un changement de dépendance ou de version ; uv.lock est commité
uv lock --upgrade-package nom  # monter une dépendance
.venv\Scripts\uvicorn backend.main:app --reload   # API sur :8000
.venv\Scripts\pytest -q
.venv\Scripts\pytest -q --cov   # avec la couverture ; échoue sous le seuil de pyproject.toml
.venv\Scripts\pytest -q -m slow   # tests lents : vrai modèle Whisper, téléchargé au premier lancement
.venv\Scripts\ruff check backend tests; .venv\Scripts\ruff format backend tests
.venv\Scripts\mypy backend tests
.venv\Scripts\alembic revision --autogenerate -m "message"   # nouvelle migration
.venv\Scripts\python scripts/build_vocabulary.py check   # classement du dictionnaire (add tranche.json : ajoute des mots ; themes : homophones des mots des thèmes)
.venv\Scripts\python scripts/bench_sentences.py report   # banc des phrases à dire : voices, listen, puis report ; --deck themes pour les thèmes, avec --alone pour le mot sans sa phrase (extra [voice])
.venv\Scripts\python scripts/generate_audio.py --index-only   # index audio, après un changement de texte (commité)
.venv\Scripts\python scripts/generate_audio.py   # fichiers audio en local, non commités (extra [voice])
```

Frontend, depuis `frontend/` :

```powershell
npm ci
npm run dev           # Vite sur :5173, /api est relayé vers :8000
npm run test:unit
npm run test:coverage                     # tests unitaires avec la couverture ; seuils dans vitest.config.ts
npx playwright install chromium webkit    # une fois, pour les parcours de bout en bout
npm run test:e2e                          # construit le front, puis joue les parcours sous Chromium et WebKit
npm run test:e2e -- --project=webkit offline   # un moteur, les parcours dont le nom contient « offline »
npm run lint          # oxlint + eslint (corrige)
npm run format        # prettier
npm run type-check
npm run build         # finit par `npm run size` : fichier d'entrée sous 300 Ko
node scripts/bench-state.mjs   # coût de computeState, processeur bridé
```

Les parcours démarrent un serveur et une base neuve par moteur, sur les ports 8123 et 8124 ; `E2E_PORT` les déplace quand une autre session s'en sert.
Un parcours importe `test` de `e2e/fixtures.ts`, qui coupe tout son dans la page.
Le contrôle d'accessibilité (`e2e/a11y.spec.ts`) échoue sur une violation sérieuse ou critique : elle se corrige dans l'app, pas en désactivant la règle.
Sous Windows, le WebKit de Playwright n'a ni micro ni enregistreur, et écrit lentement dans IndexedDB.

Image Docker : `docker compose up --build`, puis `http://localhost:8000` (ajouter `ports: ["8000:8000"]` en local, le compose n'en publie pas).

## Conventions

- Code et identifiants en anglais, commentaires et doc en français.
- Backend : ruff (100 colonnes), mypy strict, tests pytest en `asyncio_mode = auto`.
  Les tables ne se créent que par migration Alembic, jamais dans le code.
- Frontend : prettier (sans point-virgule, guillemets simples), composants maison (ni PrimeVue ni autre bibliothèque de composants).
  La logique de jeu vit dans `src/core/`, pure et testée ; les composants n'y mettent aucune règle.
- Commits atomiques en Conventional Commits (`feat`, `fix`, `chore`, `docs`, `test`).
- Une branche et une PR par lot, vers `develop` ; `main` reçoit `develop` aux releases.
- Fins de ligne LF (voir `.gitattributes`).
- Un changement de comportement ou d'interface met à jour la doc (`README.md`, `docs/`) dans le même commit.
- Les vérifications dans un navigateur se font **sans aucun son** : sons de l'app désactivés dans le profil de test, `speechSynthesis.speak` remplacé par un double muet.
  Le mainteneur travaille à côté et entend tout ce que joue la machine.

## Publier une version

Une release ne construit rien : elle donne un numéro, et `latest`, à l'image que `develop` a déjà construite, d'un commit dont la CI est verte (`.github/workflows/release.yml`).

1. **Préparer**, dans une PR vers `develop` : le numéro dans `pyproject.toml` et `frontend/package.json` (`npm version X.Y.Z --no-git-tag-version`), `uv lock`, la ligne `image:` de `docker-compose.yml`, les exemples du `README.md`, et la section de `CHANGELOG.md`.
2. **Fusionner `develop` dans `main`** par une PR, avec un commit de fusion (ni squash ni rebase), une fois les workflows « CI » et « Docker — build et push » verts sur `develop`.
3. **Étiqueter le commit de `develop` qui vient d'être fusionné**, pas le commit de fusion : lui seul a son image `sha-…`.

   ```powershell
   git fetch origin
   git tag vX.Y.Z origin/main^2
   git push origin vX.Y.Z
   ```

4. **Attendre** le workflow « Release », puis changer le numéro sur le serveur ([README](README.md#mettre-à-jour-revenir-en-arrière)).

Le workflow échoue avec un message si la CI du commit n'est pas verte, si l'image manque, si le commit n'est pas dans `main`, ou si le numéro ne correspond pas aux fichiers.
Une étiquette refusée se supprime (`git push --delete origin vX.Y.Z`, puis `git tag -d vX.Y.Z`) : tant qu'elle reste, elle compte pour décider qui prend `latest`.

Une mise à jour de sécurité de Dependabot vise `main` : changer sa base pour `develop`.
Fusionnée dans `main`, elle n'aurait ni test de fumée ni image.

## Règles du dépôt public

- Aucun secret commité : clés et jetons passent par des variables d'environnement, et `.env.example` en documente les noms.
- Aucun prénom réel ni donnée personnelle dans le contenu, les tests, la doc ou les exemples.
  Dans un dialogue, l'apprenant s'appelle `you`.
- Les récompenses réelles sont des données de profil, jamais du contenu du dépôt.
- Les fichiers `data/`, `*.db` et `.env` ne sont jamais commités.

## Wiki des projets

Règles du wiki, version 2026-12-28c.
Le mainteneur suit tous ses projets dans un wiki, dépôt privé `davidp57/wiki-projets`, cloné à côté du clone principal de ce dépôt.
Les règles complètes sont dans son `CLAUDE.md`, section « Règles de gestion imposées aux sessions de projet ».
**Ce dépôt est public : ne rien y recopier du wiki, ni dans un fichier, ni dans un commit, une PR ou une issue.**

- **Trouver ses pages** : dans le wiki, `grep -rl "davidp57/boarding-pass" wiki/projets`, puis garder celles qui le déclarent dans leur en-tête `depots:` (il peut y en avoir plusieurs).
  S'il n'y en a aucune, le dire dès le début et proposer d'en créer une depuis `wiki/projets/_modele/index.md`, `depots:` renseigné ; ne la créer qu'avec l'accord du mainteneur.
- **Au début** : `git pull` sur le wiki ; si ses règles sont plus récentes que la version notée ici, le dire et proposer la mise à jour.
  Lire les pages du projet ; une doc ou une page de `wiki/sujets/` seulement si son `resume:` touche au travail du jour.
  Rappeler ce qui, dans « À faire », est en retard, bloqué ou lié à la demande.
- **À la fin**, seulement si une décision a été prise, si quelque chose de réutilisable a été appris ou si « À faire » a changé : mettre à jour la page, une doc ou une règle de `sujets/`, ajouter une ligne à `log.md`, `git pull --rebase`, pousser sur `main`. Sinon, ne rien écrire.
- **Ici** : lots, tickets et leurs essais dans `.backlog/`, leur ordre dans `docs/roadmap.md`, décisions techniques dans `docs/architecture.md`, installation et exploitation dans le `README.md`.
- **Dans le wiki** : ce que le mainteneur doit faire lui-même (essayer, écouter, relire, décider, donner un accès), les décisions sur le projet, et ce qui touche à son serveur. Ce qui est déjà suivi ici y tient en une ligne de renvoi.
- **Forme** : `type:` et `resume:` (une phrase) sur toute page ; page d'entrée d'environ 100 lignes, détail dans `docs/` ; « À faire » sans numéro ni date ; « État » sans version, nombre de tickets ni date de release ; `index.md` à la racine est généré, ne pas le modifier.
  Avant de committer le retrait d'une ligne de « À faire », dire pourquoi (fait, ticket, obsolète), et créer le ticket manquant si l'idée est à garder.
- **Fond** : le code, le README et les tickets font référence, le wiki n'en recopie rien ; aucun secret, pas de journal de session brut.
  Une règle DCS non évidente porte un statut (`etabli`, `suppose`, `contredit`), sa vérification, la version de DCS et la date.
