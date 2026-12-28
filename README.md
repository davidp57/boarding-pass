# Boarding Pass ✈️

Une webapp pour apprendre à **parler** anglais, pensée pour des francophones débutants.

Les apps classiques font beaucoup lire et écrire.
Boarding Pass fait parler : chaque activité se termine par une production orale, vérifiée par la reconnaissance vocale du navigateur.
Les séances durent 10 minutes au plus, sur téléphone, avec une ambiance de jeu vidéo plutôt que de salle de classe.

## Principes

- Audio partout : chaque mot et chaque phrase se lit à voix haute, en vitesse normale ou lente.
- Trois niveaux par thème, débutant (A1), intermédiaire (A2) et avancé (B1) ; l'app propose de monter quand un niveau est maîtrisé.
- Une prononciation approchée pour francophones sous chaque mot (« breakfast » → « brèk-feust »), cachée par défaut en intermédiaire et absente en avancé.
- Vérification au micro, avec un repli « Je l'ai dit » quand le micro manque.
- Répétition espacée (Leitner) pour le vocabulaire.
- Un dictionnaire hors thème : des mots tirés au hasard, par rareté ou en langage familier UK et US, chacun à dire dans une phrase ; une recherche, et un carnet pour garder des mots de côté.
- XP, niveaux, série de jours, missions, badges en tampons de passeport, récompenses réelles.
- Plusieurs comptes, chacun avec ses thèmes, son niveau et ses réglages.
- Une séance se met en pause et se reprend le jour même ; elle peut aussi se faire sans micro.
- Fonctionne hors ligne, avec les voix des thèmes et du dictionnaire téléchargées d'avance ; la progression se synchronise au retour du réseau.
- Le contenu vit dans des fichiers de thème JSON : ajouter un thème ne demande pas de toucher au code.

## Stack

- Backend : Python 3.13, FastAPI, SQLAlchemy async, SQLite, Alembic.
- Frontend : Vue 3, TypeScript, Vite, Pinia, vue-router, PWA.
- Déploiement : une image Docker publiée sur GHCR, derrière un reverse proxy HTTPS.

Les choix et leurs raisons sont dans [docs/architecture.md](docs/architecture.md).

## Navigateurs, voix et micro

La voix des phrases anglaises vient de fichiers audio générés à l'avance par un modèle libre, Kokoro, pour l'accent américain et l'accent britannique ([détails](docs/architecture.md#fichiers-audio)).
Sans fichier, l'app prend la voix du navigateur ; hors ligne, elle dit que l'audio n'est pas sur l'appareil et où le télécharger.
La reconnaissance vocale est celle du navigateur quand elle est fiable ; sinon, l'app envoie la phrase enregistrée à son propre serveur, qui la transcrit avec Whisper, un modèle libre qui tourne en local ([détails](docs/architecture.md#reconnaissance-sur-le-serveur)).

| Navigateur | Lecture à voix haute | Reconnaissance vocale |
|---|---|---|
| Chrome Android (cible principale) | Oui | Celle du navigateur, avec du réseau |
| Chrome ordinateur, Edge | Oui | Celle du navigateur, avec du réseau |
| Safari iOS, et tout navigateur sur iPhone | Oui | Le serveur : celle du navigateur n'écoute qu'une fois par page ([détails](docs/architecture.md#limites-connues-des-navigateurs)) |
| Firefox | Oui | Le serveur |

- **La reconnaissance de Chrome envoie l'audio aux serveurs de Google**, qui renvoient le texte reconnu ; [celle d'Edge passe par Microsoft](https://learn.microsoft.com/en-us/deployedge/microsoft-edge-browser-policies/speechrecognitionenabled).
  Elle ne marche donc pas hors ligne, et la voix de l'apprenant quitte l'appareil le temps de l'écoute.
  Celle de Safari est [la reconnaissance de Siri](https://webkit.org/blog/11648/new-webkit-features-in-safari-14-1/), qui peut envoyer la voix à Apple ; l'app ne s'en sert que si on l'impose.
- **Le serveur de Boarding Pass**, lui, transcrit la phrase en mémoire puis l'oublie : rien n'est écrit sur disque ni journalisé, et aucun tiers ne l'entend.
  Lui aussi demande du réseau.
- Le réglage « Reconnaissance de la voix » (automatique, navigateur, serveur) impose l'une ou l'autre sur cet appareil ; l'app dit dessous où part la voix.
- Sans reconnaissance, sans réseau, ou si le micro est refusé, chaque activité reste faisable : le bouton « Je l'ai dit » apparaît, et l'apprenant valide lui-même sa phrase.
  Hors ligne, le micro l'enregistre pour qu'il se compare au modèle ; la vérification revient seule avec le réseau.
  Il apparaît aussi après deux essais ratés sur la même phrase.
- Les voix des navigateurs, en secours, varient d'un appareil à l'autre.
  L'app prend la voix de l'accent choisi dans les réglages (américain ou britannique), sinon n'importe quelle voix anglaise.
- La page `/diag-micro`, ouverte à tout compte connecté depuis les réglages (« Voix et micro »), lance des essais d'écoute et montre ce que le navigateur renvoie ; son journal se copie d'un bouton.
  Elle compare aussi les réglages du micro : la même phrase, enregistrée avec et sans traitement du son, à réécouter.
- Les navigateurs mobiles n'autorisent la voix et le micro qu'après un geste de l'utilisateur : tout part d'un bouton touché.
- Le micro se maintient pour parler : on garde le doigt dessus pendant la phrase, on relâche pour l'envoyer ; deux appuis courts marchent aussi ([détails](docs/architecture.md#maintenir-pour-parler)).
  Le bouton dit « Parle ! » (et passe au bleu lagon) dès que le micro capte ; avant, « Une seconde… ».
  Avec la reconnaissance du serveur, le micro reste ouvert pendant l'exercice, pour capter dès l'appui ; il se coupe en quittant l'activité ou quand l'app passe en arrière-plan ([détails](docs/architecture.md#micro-gardé-ouvert)).
- Le réglage « Exigence de prononciation » (auto, souple, normale, stricte) dit à quel point un mot écorché passe encore ; en auto, il suit le niveau : souple pour un débutant ([détails](docs/architecture.md#vérification-vocale)).
  Une phrase validée avec des mots écorchés affiche « Validé ! J'ai entendu : … », ces mots en couleur.

## État

Projet en construction : le squelette (backend, frontend, image Docker, CI) est en place, les fonctionnalités arrivent lot par lot.
Le backlog est dans [.backlog/](.backlog/README.md), l'ordre des lots dans [docs/roadmap.md](docs/roadmap.md).
Les consignes pour contribuer sont dans [CLAUDE.md](CLAUDE.md).

## Lancer en local

Prérequis : Python 3.13, [uv](https://docs.astral.sh/uv/), Node 22.

```bash
# Backend (terminal 1)
uv sync --locked --extra dev           # crée .venv aux versions de uv.lock ; sous Windows : .venv\Scripts
cp .env.example .env                   # puis DEBUG=true, ADMIN_USERNAME et ADMIN_PASSWORD
.venv/bin/alembic upgrade head
.venv/bin/uvicorn backend.main:app --reload

# Frontend (terminal 2)
cd frontend
npm ci
npm run dev
```

Ouvrir <http://localhost:5173> : Vite relaie `/api` vers le backend sur le port 8000.
En local, `DEBUG=true` dispense de `JWT_SECRET_KEY` (clé éphémère : les sessions tombent à chaque redémarrage).
Le premier compte admin se crée au démarrage depuis `ADMIN_USERNAME` et `ADMIN_PASSWORD`, tant que la base n'a aucun compte.
L'API est décrite dans [docs/api.md](docs/api.md).
Le design system et la coquille du front sont décrits dans [docs/design-system.md](docs/design-system.md).

Tests de bout en bout (Playwright) : `npm run test:e2e` dans `frontend/`.
Il construit le front, démarre le backend sur une base SQLite jetable, puis joue les parcours sur un Android émulé (Chromium) et un iPhone émulé (WebKit) : invitation et accueil, scène, séance, thèmes hors ligne et après une mise à jour du serveur, carnet, onglet du dictionnaire, compte et réglages, audio et jeu hors ligne, micro sans réseau, accessibilité.
WebKit émulé n'est pas Safari sur iOS : il voit les écarts du moteur, pas ceux du micro ni de l'audio d'un vrai téléphone.
`E2E_PORT` change les ports des serveurs (8123 et 8124 par défaut), quand un autre test tourne déjà sur la machine.
Un parcours échoue aussi quand le navigateur refuse une ressource au nom de la CSP.
La première fois : `npx playwright install chromium webkit`.

### Fichiers audio

Les fichiers audio ne sont pas dans le dépôt : l'image Docker les génère à sa construction ([détails](docs/architecture.md#fichiers-audio)).
Après un changement de texte anglais dans un thème ou dans le dictionnaire, réécrire l'index et le commiter avec le texte (un test le vérifie) :

```powershell
.venv\Scripts\python scripts/generate_audio.py --index-only
```

Pour entendre les voix en local (`npm run dev`), générer les fichiers dans `frontend/public/audio/`, ignoré par git :

```powershell
uv sync --locked --extra dev --extra voice     # une fois : Kokoro (ONNX) et l'encodeur MP3
.venv\Scripts\python scripts/generate_audio.py # seuls les textes nouveaux ou modifiés se génèrent
```

Sans ces fichiers, l'app lit les phrases avec la synthèse du navigateur.
Le premier lancement télécharge le modèle (environ 340 Mo) dans `~/.cache/boarding-pass/kokoro`.
Un mot mal prononcé se corrige par `speechFixes` dans le thème, sans changer le texte affiché.

## Déployer avec Docker

L'image est publiée sur GHCR, `ghcr.io/davidp57/boarding-pass`, sous ces étiquettes :

| Étiquette | Désigne |
|---|---|
| `0.2.0` | Une version, qui ne change plus ([journal des versions](CHANGELOG.md)) |
| `latest` | La plus haute version publiée |
| `develop` | La dernière fusion dans `develop`, pour essayer |
| `sha-…` | L'image d'un commit précis |

Le `docker-compose.yml` du dépôt désigne une version fixe.

1. Sur le serveur, créer un dossier avec `docker-compose.yml` et un fichier `.env` copié de [`.env.example`](.env.example).
2. Renseigner `JWT_SECRET_KEY` (`python -c "import secrets; print(secrets.token_hex(32))"`) : sans elle, le serveur refuse de démarrer.
3. Renseigner `ADMIN_USERNAME` et `ADMIN_PASSWORD` : le premier admin est créé au premier démarrage.
   Le serveur refuse de démarrer si ce mot de passe est trop court ou trop courant.
   Une fois connecté, les retirer du `.env` ; ils ne servent plus tant qu'un compte existe.
4. Lancer `docker compose up -d`. Les données (SQLite) vivent dans `./data`.

Les autres comptes se créent sur invitation : l'admin génère un lien à usage unique et le transmet.
Un mot de passe oublié se règle de la même façon, par un « lien de mot de passe » : la progression ne bouge pas.
L'écran « Comptes » de l'admin montre aussi les invitations en cours et la dernière activité de chaque compte ; il permet de désactiver un compte, en gardant ses données, ou de le supprimer.
Chacun peut changer son mot de passe, déconnecter ses autres appareils et supprimer son compte dans les réglages.
Un compte supprimé ne revient que par la [restauration](#restaurer) d'une sauvegarde de la base.
Un nouveau mot de passe fait 10 caractères au moins, et les plus courants sont refusés ; ceux déjà en place marchent toujours.

### Admin sans mot de passe

Un admin qui a perdu son mot de passe demande un lien à un autre admin.
S'il est le seul, il crée ce lien lui-même, sur le serveur, dans le dossier du `docker-compose.yml` :

```bash
docker compose exec -u boarding boarding-pass \
  python -m backend.reset_link mon-identifiant --site https://boarding.example.org
```

- La commande affiche le lien une seule fois, et ne l'écrit dans aucun journal.
- Le lien suit les règles de l'écran « Comptes » : il sert une fois, pendant 24 heures (`RESET_LINK_HOURS`), et remplace le précédent.
  Un compte désactivé est refusé.
- `SITE_URL`, dans `.env`, évite d'écrire `--site`.
  Sans l'un ni l'autre, la commande donne la fin du lien, à mettre derrière l'adresse du site.
- Garder `-u boarding` : la commande refuse de tourner en root, qui laisserait des fichiers que le serveur ne pourrait plus écrire.

Le conteneur n'ouvre aucun port sur l'extérieur : un reverse proxy fournit le HTTPS, indispensable au micro et au service worker.
Si Caddy tourne aussi dans Docker, mettre les deux conteneurs sur un même réseau et écrire dans le `Caddyfile` :

```caddyfile
boarding.example.org {
    encode zstd gzip
    reverse_proxy boarding-pass:8000
}
```

Le proxy doit transmettre l'en-tête `Host` tel que le navigateur l'a envoyé ; Caddy le fait sans réglage.
Le serveur le compare à l'origine de chaque envoi, et refuse (403) ce qui vient d'un autre site.
Si tous les envois répondent 403, le journal du conteneur montre les deux valeurs (« Envoi refusé : origine …, hôte … »).

Si Caddy tourne directement sur l'hôte, publier le port en local seulement (`ports: ["127.0.0.1:8000:8000"]` dans le compose) et viser `reverse_proxy 127.0.0.1:8000`.
Pour tester l'image sans proxy, ajouter `ports: ["8000:8000"]` et mettre `COOKIE_SECURE=false` dans `.env`.

### Adresse des visiteurs

La limite d'essais de connexion se compte par adresse.
Le serveur ne connaît que celle du reverse proxy ; il lit celle du visiteur dans `X-Forwarded-For`, à condition de faire confiance au proxy.
`FORWARDED_ALLOW_IPS`, dans `.env`, désigne ce proxy : des adresses ou des réseaux, séparés par des virgules.

| Installation | Valeur |
|---|---|
| Caddy dans Docker, sur un réseau partagé avec cette app | Le sous-réseau de ce réseau, ou mieux, l'adresse fixe de Caddy s'il en a une |
| Caddy sur l'hôte, port publié sur `127.0.0.1` | La passerelle du réseau Docker de l'app |
| Pas de proxy (essai en local) | Rien |

Le sous-réseau et la passerelle se lisent ainsi (remplacer `proxy` par le nom du réseau, donné par `docker network ls`) :

```bash
docker network inspect proxy --format '{{range .IPAM.Config}}{{println .Subnet .Gateway}}{{end}}'
```

Un réseau créé par `docker compose` peut changer d'adresses après un `docker compose down` : relire la valeur, ou fixer son sous-réseau (`ipam`) dans le compose.
Avec un sous-réseau, les autres conteneurs du même réseau sont crus eux aussi : un réseau réservé à Caddy et à cette app l'évite.
Ne jamais mettre `*` : tout conteneur voisin pourrait se donner l'adresse qu'il veut.

Sans ce réglage, l'app marche, mais tous les visiteurs comptent pour un : vingt mots de passe faux en un quart d'heure, et plus personne ne peut se connecter.
Le journal le dit au démarrage, puis à la première requête du proxy (« Reverse proxy … absent de FORWARDED_ALLOW_IPS »).

Pour vérifier, ouvrir l'app depuis un téléphone en 4G, puis lire les dernières lignes du journal :

```bash
docker compose logs --tail 50 boarding-pass | grep -v 127.0.0.1
```

Après `INFO:`, chaque ligne montre l'adresse du téléphone, et non celle de Caddy (souvent en `172.`).

### Brider le conteneur

Le `docker-compose.yml` du dépôt retire au conteneur tout ce dont il ne se sert pas :

- `read_only` et `tmpfs` : il n'écrit que dans `./data` et dans `/tmp`, en mémoire ;
- `cap_drop`, `cap_add` : root ne garde que de quoi donner `./data` à l'utilisateur `boarding`, puis prendre son identité ;
- `no-new-privileges` et `pids_limit` : ni élévation de droits, ni prolifération de processus ;
- `logging` : le journal du conteneur tient dans 50 Mo.

L'image marche aussi sans ces options : un fichier compose écrit à la main peut les reprendre plus tard.
Les quatre capacités de `cap_add` vont avec `cap_drop: [ALL]` : sans elles, le conteneur ne démarre pas.

### Mémoire et santé

**Mémoire** : la reconnaissance vocale charge un modèle Whisper (`base.en`) au premier appel.
Mesuré en CI : 71 Mo au repos, jusqu'à 330 Mo pendant dix transcriptions de suite.
Prévoir une limite de 512 Mo (`mem_limit: 512m` dans le compose) ; à 384 Mo, la marge est trop faible.
Une image construite avec `--build-arg ASR_MODEL=small.en` reconnaît mieux, mais met près de 2 s par phrase et demande environ 170 Mo de plus (estimé d'après la mesure sur PC, pas mesuré dans l'image) : prévoir alors 768 Mo.

Le conteneur applique les migrations Alembic à chaque démarrage.
Son état de santé se lit sur `GET /api/health`, avec la version et le commit de l'image (`{"status": "ok", "version": "0.2.0", "commit": "…"}`).
La route relit la base à chaque appel : si le fichier est absent ou illisible, elle répond 503 et Docker marque le conteneur `unhealthy`.
Une base verrouillée un instant ne compte pas comme une panne.
Le workflow passe ce commit à la construction (`--build-arg GIT_SHA=…`) ; une image construite à la main sans lui affiche `dev`.
Les Réglages montrent la version et le commit en bas de « Mon compte et l'app » (« Version 0.2.0 (a1b2c3d) »), et le journal de `/diag-micro` commence par eux : on sait ainsi quelle image tourne sur un téléphone.

### Surveiller

- **De l'extérieur** : un service de surveillance (Uptime Kuma, Healthchecks, UptimeRobot…) appelle `https://boarding.example.org/api/health` toutes les quelques minutes et alerte sur tout code autre que 200.
  Il voit ainsi le conteneur, la base, le reverse proxy et le certificat.
  Docker, lui, ne redémarre pas un conteneur `unhealthy` : l'état est une information.
- **Le disque** : surveiller la place libre de la partition qui porte `./data` et les sauvegardes.
  Un disque plein empêche d'enregistrer la progression alors que la santé, qui ne fait que lire, reste bonne.
- **Les erreurs de l'app** chez les apprenants s'écrivent dans le journal du conteneur, avec le numéro du compte, l'écran et la version :

  ```bash
  docker compose logs --since 24h boarding-pass | grep "Erreur du front"
  ```

  Elles ne contiennent ni voix, ni texte reconnu, ni contenu d'un champ.

## Mettre à jour, revenir en arrière

Les commandes se lancent depuis le dossier du `docker-compose.yml`.

Pour mettre à jour :

1. [Sauvegarder](#sauvegarder) la base.
2. Dans `docker-compose.yml`, changer le numéro sur la ligne `image:`.
3. Lancer `docker compose up -d`.

En venant d'une image d'avant la `0.2.0`, ajouter `FORWARDED_ALLOW_IPS` au `.env` avant l'étape 3 ([adresse des visiteurs](#adresse-des-visiteurs)) ; l'ancienne version l'ignore.

Pour revenir à la version précédente :

1. Remettre l'ancien numéro sur la ligne `image:`.
2. Lancer `docker compose up -d`.

Si la version quittée a ajouté une migration de la base (dossier `backend/alembic/versions/`), l'ancienne image ne démarre pas sur la base migrée : [restaurer](#restaurer) la sauvegarde de l'étape 1 avant le `docker compose up -d`.
Ce qui a été fait depuis cette sauvegarde reste sur les appareils déjà synchronisés, mais n'est plus sur le serveur.

Avant `0.2.0`, aucune version n'est étiquetée : le point de retour est l'étiquette `sha-…` de l'image en place, à noter avant la mise à jour (le commit s'affiche sur `/api/health`).

## Sauvegarder et restaurer

Toute la progression tient dans `data/boarding-pass.db`.
La base est en mode WAL : copier ce seul fichier pendant que le serveur tourne peut donner une base incomplète.
Les copies contiennent les empreintes des mots de passe : elles sont aussi sensibles que la base.

### Sauvegarder

Le dépôt ne planifie aucune sauvegarde : c'est à l'hébergeur de le faire, et d'envoyer les copies hors du serveur.
La copie passe par l'API de sauvegarde de SQLite, cohérente même pendant que le serveur écrit.
Depuis le dossier du `docker-compose.yml`, serveur en marche :

```bash
docker compose exec -u boarding boarding-pass python -c "
import sqlite3, sys
source = sqlite3.connect('file:data/boarding-pass.db?mode=rw', uri=True)
copy = sqlite3.connect(sys.argv[1])
source.backup(copy)
copy.execute('PRAGMA journal_mode=DELETE')
result = copy.execute('PRAGMA integrity_check').fetchone()[0]
print(result)
sys.exit(result != 'ok')
" data/sauvegarde-$(date +%F-%H%M).db
```

La commande affiche `ok` quand la copie est intègre, et sort avec un code non nul sinon.
Dans une tâche planifiée, sans terminal, ajouter `-T` après `exec`.

### Restaurer

Il faut une copie de la base en un seul fichier (la décompresser au besoin).

1. Arrêter le serveur : `docker compose stop`.
2. Mettre de côté la base actuelle, avec ses fichiers `-wal` et `-shm` :

   ```bash
   sudo sh -c 'd=data/avant-restauration-$(date +%F-%H%M%S) && mkdir "$d" && mv data/boarding-pass.db* "$d"/'
   ```

   Un `-wal` laissé à côté de la copie serait rejoué sur elle et pourrait l'abîmer.

3. Mettre la copie à sa place (remplacer le chemin) :

   ```bash
   sudo cp chemin/vers/la-copie.db data/boarding-pass.db
   ```

4. Redémarrer : `docker compose up -d`.
   Au démarrage, le conteneur redonne les fichiers de `data/` à son utilisateur (quel que soit leur propriétaire après la copie), puis applique les migrations.
5. Se connecter et vérifier que la progression est là, puis supprimer le dossier `data/avant-restauration-…`.

## Licence

[MIT](LICENSE), sauf le dictionnaire.

Le dictionnaire (`content/vocabulary.json` et son index audio) est sous [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).
Ses mots viennent de deux listes sous cette même licence :

- la [New General Service List](https://www.newgeneralservicelist.com/new-general-service-list) 1.2, de Browne, Culligan et Phillips ;
- [Wiktionary](https://en.wiktionary.org/), pour les mots familiers.

Les scores de prononciation sont calculés avec le [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict), de Carnegie Mellon University (licence BSD à 2 clauses).

La liste des mots de passe refusés (`backend/services/common_passwords.txt`) vient de [SecLists](https://github.com/danielmiessler/SecLists), de Daniel Miessler (licence MIT) : les 10 000 plus courants d'au moins 10 caractères, sous forme d'empreintes.
`python scripts/build_common_passwords.py` la refait.
