# Architecture et décisions

Ce document fixe les décisions prises au cadrage (2026-12-20).
Les tickets s'y réfèrent ; une décision qui change se corrige ici, dans le même commit que le code.

## Vue d'ensemble

```
backend/                 FastAPI : comptes, profils, journal d'événements, reconnaissance vocale
                         (Whisper), sert le front
frontend/                Vue 3 + Vite, PWA
  src/core/              logique pure et testée (calcul de l'état, comparateur, séance)
  src/services/          voix (synthèse, reconnaissance), file d'événements, API
content/themes/*.json    un fichier par thème, validé par le schéma Pydantic
content/vocabulary.json  dictionnaire hors thème, validé de la même façon
design/                  maquette cliquable (lot SOCLE)
```

Une seule image Docker : l'étape Node construit le front, FastAPI sert `dist/` et l'API.
Le reverse proxy du serveur (Caddy) fournit le HTTPS.

## Décisions

| Sujet | Décision | Raison |
|---|---|---|
| Stack | FastAPI, SQLAlchemy async, aiosqlite, Alembic, pydantic-settings ; Vue 3, Pinia, vue-router, Vitest, Playwright | Même stack que les autres projets du mainteneur : un seul outillage à maintenir |
| Composants UI | Composants maison, sans PrimeVue ni bibliothèque de composants | Le rendu doit faire jeu vidéo, pas back-office |
| Animations | `<Transition>` de Vue, CSS, une lib de confettis ; sons courts désactivables | Retour immédiat et joyeux, sans dépendance lourde |
| HTTPS | Obligatoire, fourni par le reverse proxy | Le micro et le service worker ne marchent qu'en contexte sécurisé |
| Comptes | Sur invitation uniquement : l'admin génère un lien à usage unique | Pas de serveur d'e-mail, pas d'inconnus sur le serveur |
| Connexion | Identifiant + mot de passe ; session de 90 jours renouvelée à l'usage (cookie httpOnly, `PyJWT`) | Sur téléphone, on ne retape jamais son mot de passe |
| Mot de passe oublié | L'admin génère un lien de réinitialisation à usage unique | Toujours sans e-mail |
| Nouveau mot de passe | 10 caractères au moins, hors des 10 000 plus courants de cette longueur | La limite d'essais freine une attaque, elle ne l'empêche pas |
| Synchro | Journal d'événements, voir plus bas | Hors ligne sans conflit, plusieurs appareils |
| Thèmes | Fichiers JSON dans le dépôt, découpés à la construction du front en un morceau par thème ([Poids du front](#poids-du-front)) | Un thème invalide n'atteint jamais un téléphone, l'app s'ouvre sans charger ce qui ne sert pas, tout est disponible hors ligne |
| Schéma des thèmes | Modèle Pydantic, source unique ; JSON Schema exporté, puis types TypeScript générés | Pas de double définition Python/TypeScript |
| Thèmes par utilisateur | Chaque profil active des thèmes du catalogue et choisit son niveau | Le catalogue sert à tous |
| Voix | en-US ou en-GB au choix dans les réglages ; reconnaissance en `en-US` | La reconnaissance en-US accepte bien l'accent britannique |
| Reconnaissance vocale | Celle du navigateur sur Chrome ; sur WebKit (iPhone, Safari) et sans reconnaissance du navigateur, Whisper sur notre serveur | Sur iPhone, la reconnaissance du navigateur n'écoute qu'une fois par page ; Whisper tourne en local, aucune voix ne part chez un tiers |
| Lecture à voix haute | Fichiers MP3 générés à l'avance par Kokoro, en local ; synthèse du navigateur en secours | Les voix des navigateurs prononcent certains mots de façon risible ; un modèle d'accent doit sonner juste |
| Prononciation approchée | Écrite pour l'accent américain, une seule version | Doubler les transcriptions doublerait le travail de contenu |
| Interface | Français seulement, écrit dans les composants ; pas de bibliothèque de traduction | Public visé francophone |
| Dépôt | Public, licence MIT | Aucune donnée personnelle dans le dépôt |

## Règles du dépôt public

- Aucun prénom réel ni donnée personnelle dans le contenu, les tests ou la doc.
  Dans un dialogue, le rôle de l'apprenant s'appelle `you` ; le prénom affiché vient du profil.
- Aucun secret commité : clés et jetons passent par des variables d'environnement (`.env.example` documente les noms).
- Les récompenses réelles sont des données de profil, jamais du contenu du dépôt.

## Livraison

### Dépendances

`uv.lock` fige les versions Python et leurs empreintes.
L'image et la CI installent depuis ce fichier, et la construction s'arrête s'il ne suit plus `pyproject.toml`.
`npm ci` fait de même pour le front.
La CI cherche les failles connues des dépendances de production (`pip-audit`, `npm audit --omit=dev`).
L'étape audio du Dockerfile garde ses propres versions : voir « Fichiers audio ».

Les images de base qui comptent en production, `python` pour l'exécution et `uv`, sont désignées par leur empreinte ; Dependabot la monte.
L'étape audio garde une étiquette : une empreinte invaliderait ses couches, et les fichiers audio pourraient se régénérer pendant des heures.
L'étape du front aussi, pour ne rien toucher au-dessus d'elle ; il n'en sort que des fichiers statiques.
La CI analyse l'image avec Trivy, et bloque sur une faille critique qui a un correctif.

### Versions et images

`docker.yml` construit l'image à chaque fusion dans `develop`, sous les étiquettes `develop` et `sha-…`.
Une release ne la reconstruit pas : sur une étiquette git `vX.Y.Z`, `release.yml` donne à l'image `sha-…` du commit étiqueté son numéro, et `latest`.
Elle exige que la CI de ce commit soit verte ; le test de fumée construit sa propre image, à partir du même commit.
La reconstruire referait aussi tout l'audio : GitHub ne laisse lire un cache qu'à la branche qui l'a écrit, à ses PR et, pour la branche par défaut, à tous ([doc](https://docs.github.com/en/actions/reference/workflows-and-actions/dependency-caching)).
Les caches audio sont ceux de `develop` : ni `main` ni une étiquette ne les lit.
Pour la même raison, le test de fumée de l'image ne tourne pas sur `main` ni sur les PR vers `main`.

### Sauvegarde

Le dépôt n'embarque ni script ni planification de sauvegarde : elle revient à l'hébergeur, qui a ses outils.
Le [README](../README.md#sauvegarder-et-restaurer) donne la copie par l'API de SQLite, cohérente pendant les écritures, et la restauration ; la CI les rejoue sur l'image.

## Poids du front

Le fichier d'entrée ne porte que l'app et le sommaire des thèmes.
`frontend/vite/content.ts` découpe le reste à la construction :

| Module | Contenu | Chargé |
|---|---|---|
| `virtual:themes` | Le sommaire de chaque thème | Avec l'app |
| `virtual:audio-app` | L'index audio des phrases de l'interface | Avec l'app |
| `virtual:theme/<id>` | Un thème entier et l'index de ses fichiers audio | À l'ouverture d'un écran qui s'en sert |
| `virtual:audio-vocabulary` | L'index audio du dictionnaire | Avec le dictionnaire |

- **Sommaire** (`src/content/summary.ts`) : identité du thème, indicatif, et pour chaque niveau les identifiants des mots et des dialogues, les missions et le nombre de questions.
  C'est tout ce que lisent `computeState`, l'accueil et le tableau des départs : l'état ne dépend pas des thèmes chargés.
  Un test le vérifie sur un journal de référence, avec aucun thème chargé, un seul, puis tous.
- **Attente** : `useThemeContent` charge les thèmes d'un écran, et `LoadState` affiche « Chargement… », puis « Réessayer » en cas d'échec.
- **Budget** : `npm run size` refuse un fichier d'entrée de plus de 300 Ko avant compression.
  `npm run build` et la CI le lancent.

| Mesuré le 2026-12-27 | Avant | Après |
|---|---|---|
| Fichier d'entrée | 683 Ko (221 Ko compressé) | 225 Ko (80 Ko compressé) |
| Index audio des thèmes, chargé au démarrage | 556 Ko (217 Ko) | réparti dans les thèmes |
| Un thème et son index audio | dans les deux lignes du dessus | 54 à 76 Ko ; 217 Ko pour « Pilote de chasse », avec ses neuf indicatifs |
| Précache du service worker | 2 139 Kio | 2 123 Kio |

### Morceau introuvable

Le nom d'un morceau suit son contenu.
Après une mise à jour du serveur, une app restée ouverte peut donc demander un fichier qui n'existe plus, si le service worker ne l'a pas rangé.

- **Contenu d'un thème** : l'écran le dit et propose « Réessayer ».
  Si le second essai échoue alors que le serveur répond, la page se recharge et prend les nouveaux noms.
- **Écran** (`src/services/pwa/chunks.ts`) : la page s'ouvre à neuf sur l'écran demandé, une fois par minute au plus.
  Si le serveur ne répond pas, l'app reste sur l'écran affiché et un message le dit ; au lancement, un écran propose de réessayer.
- **Journal du serveur** : cette erreur n'y part pas (`isChunkError`), sinon chaque app ouverte pendant une mise à jour en enverrait une.
  Si le même échec revient juste après le rechargement, c'est un défaut de l'app, et il part.
- Un écran quitté pendant l'attente ne recharge rien : l'activité commencée entre-temps continue.

### Coût de `computeState`

`node scripts/bench-state.mjs`, depuis `frontend/`, mesure le calcul dans Chromium.
Il bride le processeur avec `Emulation.setCPUThrottlingRate` : ÷4 et ÷6 sont les réglages des outils de Chrome pour un téléphone de milieu et d'entrée de gamme.
Le journal est synthétique et mélangé, comme le rend IndexedDB, qui le range par identifiant.
Médiane de 15 calculs, sur un poste de bureau (Ryzen 7 7800X3D) qui faisait aussi autre chose : les chiffres bougent de 20 % d'un passage à l'autre.

| Événements | Avant, ÷4 | Après, ÷4 | Avant, ÷6 | Après, ÷6 |
|---|---|---|---|---|
| 1 000 | 22 ms | 4 à 6 ms | 35 ms | 10 à 11 ms |
| 10 000 | 103 ms | 39 à 45 ms | 165 ms | 67 à 77 ms |
| 50 000 | 470 ms | 195 à 244 ms | 735 ms | 364 à 404 ms |

- Quatre causes ont été corrigées : les décalages du fuseau relus à chaque calcul, les mots du thème reparcourus à chaque mot dit, le tri par fonction de comparaison, et `Date.parse`.
- **Pas de point de reprise** : 10 000 événements restent sous les 50 ms fixés pour un téléphone de milieu de gamme.
  Un état gardé dans IndexedDB devrait être refait à chaque événement plus ancien venu d'un autre appareil, à chaque changement de fuseau ou de récompense.
- Le banc ne compte pas la relecture du journal dans IndexedDB, que le store `game` refait à chaque action.
  Un relevé isolé donne 250 à 370 ms pour 10 000 événements : c'est là que se trouve le prochain gain.

## Durcissement du serveur

Le code est dans `backend/services/security.py`.

### Session

Le préfixe `__Host-` du cookie fait refuser par le navigateur un cookie posé par un autre sous-domaine.
Changer le nom du cookie ne déconnecte personne : une session d'avant, sous `bp_session`, est encore lue, et reçoit le nouveau nom à sa première requête.
Son ancien cookie reste sur l'appareil jusqu'à la déconnexion : après un retour à la version précédente du serveur, elle tient encore.
Une session ouverte depuis la mise à jour, elle, n'a que le nouveau cookie : après un retour arrière, il faut se reconnecter.
L'ancienne version ne sait pas effacer le nouveau cookie.
Sur un appareil partagé, si on y change de compte pendant un retour arrière, la mise à jour suivante rouvre le compte d'avant : se déconnecter, puis se reconnecter.
Les nouvelles sessions portent une marque (`host`) qui les fait refuser sous l'ancien nom : un sous-domaine voisin ne peut pas y glisser la sienne.
La dernière session sous l'ancien nom expire 90 jours après la mise à jour ; ce repli peut alors s'enlever du code.

### CSP et autres en-têtes

La liste des ressources vient d'un relevé dans le navigateur, écran par écran.
Tout vient du site, sans script ni style en ligne, avec deux exceptions en `blob:` : la réécoute de l'apprenant (`media-src`) et le worker des confettis (`worker-src`).
Les parcours Playwright échouent au premier refus : une ressource nouvelle demande d'abord sa place dans la liste.
Le service worker garde `index.html` avec ses en-têtes : une CSP corrigée arrive donc sur un téléphone avec la version suivante de l'app, pas avant.
`Permissions-Policy` ferme ce dont l'app ne se sert pas et laisse au site le micro et le verrou d'écran.
HSTS part quand `COOKIE_SECURE` est vrai, sans `includeSubDomains` : les autres sites du domaine ne sont pas concernés.

### Origine des envois

`SameSite=Lax` laisse passer le cookie sur une requête venue d'un autre sous-domaine : le serveur compare donc `Origin` à l'hôte de la requête.
L'hôte vient de l'en-tête `Host`, que Caddy transmet sans le changer.
Le schéma n'entre pas dans la comparaison : le serveur ne connaît celui du navigateur que si `FORWARDED_ALLOW_IPS` est réglé, et un oubli bloquerait tout le monde.

### Journaux

L'adresse des pages et des routes d'invitation et de réinitialisation porte un jeton : le journal d'accès l'écrit `***`.
Une erreur de l'app part au serveur sans adresse, sans texte cité et sans longue suite de caractères ; le serveur échappe les retours à la ligne avant de l'écrire.
Hors ligne, elle est perdue ; il en part cinq au plus par ouverture de l'app.

## Journal d'événements

Chaque action de l'apprenant produit un événement :

```json
{ "id": "uuid v4 créé par le client", "ts": "2026-12-20T18:04:11+01:00",
  "type": "word_said", "payload": { "themeId": "travel-airport-hotel", "wordId": "breakfast", "ok": true } }
```

- Le client range ses événements dans IndexedDB et les envoie dès qu'il a du réseau.
- Le serveur les stocke tels quels ; un `id` déjà reçu est ignoré (envoi idempotent).
- Le client récupère les événements de ses autres appareils depuis un curseur.
- **L'état se recalcule depuis le journal** : XP, niveau, série, boîtes Leitner, missions, badges et récompenses débloquées sortent d'une seule fonction TypeScript pure, `computeState(events, profile, catalog, today)`.
- Le serveur ne calcule rien de ce jeu : il stocke et redistribue.
- Changer une règle d'XP recalcule tout l'historique, de façon déterministe.

Les réglages du profil (voix, vitesse, niveau, thèmes actifs, récompenses, genre) ne passent pas par le journal : ce sont des données de profil, en dernier qui écrit gagne.

Types d'événements, centralisés dans `frontend/src/core/events.ts` ; le serveur accepte la même liste (`backend/schemas/events.py`), et un test vérifie que types et champs restent identiques :

| Type | Payload |
|---|---|
| `word_said` | `themeId`, `wordId`, `ok`, `selfAssessed?` |
| `word_reviewed` | `themeId`, `wordId`, `ok`, `selfAssessed?` |
| `quiz_answered` | `themeId`, `quizId`, `questionId`, `ok`, `givenUp?` |
| `quiz_completed` | `themeId`, `quizId`, `correct`, `total` |
| `dialogue_completed` | `themeId`, `dialogueId` |
| `scene_played` | `themeId`, `dialogueId` |
| `challenge_completed` | `themeId` |
| `session_completed` | aucun champ |
| `reward_claimed` | `rewardId` |
| `sprint_said` | `themeId`, `wordId`, `ms`, `sentence?` (phrase la plus rapide, validée au micro ; `sentence` : la phrase d'exemple a été dite, pas l'expression seule) |
| `sprint_completed` | `themeId` |
| `shadowing_completed` | `themeId`, `wordId`, `ok`, `selfAssessed?` |
| `couch_completed` | `themeId`, `heard` (mots de la carte cochés par le partenaire) |
| `chain_completed` | `themeId`, `chainId`, `selfAssessed?` |
| `chat_completed` | `themeId`, `chatId`, `selfAssessed?` |
| `quest_completed` | `themeId`, `dialogueId`, `endingId` (ligne de fin atteinte) |
| `notebook_added` | `themeId`, `wordId` (mot mis dans le [carnet](#carnet)) |
| `notebook_removed` | `themeId`, `wordId` (mot retiré du carnet) |

Les sept types de `sprint_said` à `quest_completed` viennent des activités bonus (lot BONUS).

`computeState` trie le journal par instant puis par `id`, et ne garde qu'un événement par `id` : l'ordre d'arrivée ne change pas l'état.
Un événement au `ts` illisible ou au type inconnu est ignoré.

Le serveur limite le journal de chaque compte : 60 envois par minute, 200 000 événements, 1 024 octets par contenu (voir [api.md](api.md#journal-dévénements)).
La plus grosse charge légitime relevée fait 308 octets : une mission canapé qui citerait les 26 mots du thème le plus long, alors qu'une vraie carte en tire 5.
Le client efface un événement refusé : le serveur ne refuse donc que ce qui ne servira jamais, soit un type inconnu, un contenu trop gros ou un champ connu du mauvais type.
Une date étrange, un champ inconnu ou un champ absent passent : ils viennent d'une horloge déréglée ou d'une autre version de l'app.

Un nouveau type, quand l'app et le serveur n'ont pas la même version :

- **Serveur à jour, app ancienne** : c'est le cas courant, juste après une mise à jour.
  L'app ne produit pas ce type ; elle range celui qui vient d'un autre appareil sans en tenir compte.
  Une fois à jour, elle le compte sans rien redemander au serveur.
- **App à jour, serveur ancien** : le serveur donne l'app, donc cela n'arrive qu'après un retour arrière du serveur.
  Il refuse le type, et l'app efface l'événement : l'action se voit, puis disparaît à la synchro suivante, et elle est perdue.
  Les événements déjà acceptés avant le retour arrière restent sur le serveur, qui continue de les donner.

### Côté client

La file d'événements vit dans [`frontend/src/services/sync/`](../frontend/src/services/sync/) :

- Chaque compte a sa base IndexedDB (`boarding-pass-account-<publicId>`) : deux personnes sur un même appareil ne mélangent pas leurs journaux.
- Une action est écrite dans le journal local et dans la file d'envoi avant tout appel réseau.
- La synchro part au démarrage, au retour du réseau, au retour au premier plan et toutes les minutes.
- Elle envoie la file par lots de 500, puis récupère depuis le curseur `after` ce que les autres appareils ont envoyé.
- Un événement ne quitte la file qu'une fois accepté par le serveur ; après un échec, la reprise attend 2 s, puis 4 s, 8 s… jusqu'à 5 min.
- Un événement refusé par le serveur sort de la file et du journal local : il ne compterait sur aucun autre appareil.
- Un lot mal formé (422) est renvoyé par moitiés, jusqu'à isoler le fautif : lui seul est écarté, la file ne se bloque pas, et une vingtaine d'envois suffit pour un lot de 500.
- Un 429 suspend les envois pendant `Retry-After` ; un journal plein (507) les suspend 5 min, et le bandeau dit de prévenir la personne qui gère l'app.
  Dans les deux cas, rien ne quitte l'appareil, et les événements des autres appareils arrivent toujours.

Le store `game` relit le journal à chaque changement et recalcule l'état avec `computeState` ([coût mesuré](#coût-de-computestate)).
Pendant l'ouverture du journal, l'état reste `null`, même si le profil est déjà là : un écran ne tire pas ses mots sur un journal vide.
Le profil est gardé dans la même base : l'app s'ouvre hors ligne sur le dernier profil connu, et une modification faite hors ligne part au retour du réseau.
Le dernier compte connecté est gardé dans `localStorage` (identifiant et rôle, rien de secret) pour que l'app s'ouvre en mode avion.

#### Base locale d'un compte

La base porte le `publicId` du compte, un UUID tiré par le serveur, et non son numéro.
Deux serveurs donnent le même numéro à des comptes différents : une base nommée par le numéro montrait à un compte neuf la progression d'un autre.

Un appareil en service avant ce changement a une base `boarding-pass-user-<id>`.
`prepareAccountDb` ([accountDb.ts](../frontend/src/services/sync/accountDb.ts)) la reprend à l'ouverture de la session, avant que les stores ouvrent la leur :

1. Il lit l'ancienne base et fusionne journal, file d'envoi et profil dans la nouvelle, en une transaction.
2. Il relit la nouvelle base et vérifie que tout y est.
3. Il demande un accès exclusif à l'ancienne, vérifie qu'elle ne contient rien de plus que la copie, puis la vide et la supprime.

La reprise n'a pas d'état : tant que l'ancienne base existe, chaque ouverture recommence, et renvoyer un événement déjà accepté est sans effet.
Une coupure à n'importe quelle étape ne perd donc rien.
Si un autre onglet tient encore l'ancienne base, elle n'est pas supprimée, et ce qu'il y écrit est repris au lancement suivant.
Si la copie échoue, l'app s'ouvre sur l'ancienne base et réessaie au lancement suivant.
Le curseur n'est pas repris : l'app relit une fois tout le journal du serveur.

Face à un serveur qui ne donne pas de `publicId`, l'app garde l'ancienne base ; si elle connaît déjà le `publicId` du compte, elle garde la nouvelle.
Si le serveur revient ensuite à jour, il tire un autre `publicId` : l'app reconnaît le compte à son numéro et à sa date de création, et reprend la base de l'ancien `publicId` de la même façon.
Un compte gardé pour le mode avion sans `publicId` est complété au retour du réseau, et la base change au lancement suivant, jamais pendant une activité.

L'ancienne base ne dit pas de quel serveur elle vient.
L'app la compare au dernier compte connu de l'appareil : même numéro mais autre date de création, elle n'est ni reprise ni supprimée.
Si l'appareil n'a plus trace de ce compte (déconnexion avant la mise à jour), le premier compte de ce numéro la reprend : dans le doute, mieux vaut une progression en trop qu'une progression perdue.

#### Changement de session et suppression du compte

Changer de mot de passe, ou déconnecter les autres appareils, ferme toutes les sessions et donne un cookie neuf à cet appareil.
Une synchro partie avec l'ancien cookie reviendrait en 401 et le déconnecterait.
Le client de l'API ([client.ts](../frontend/src/services/api/client.ts)) laisse donc finir les requêtes en cours, envoie celle-ci seule (20 s au plus), et retient les suivantes ; une requête refusée malgré tout repart une fois.
Un autre appareil, lui, est renvoyé à la connexion : ses actions en attente restent dans sa base et partent quand il se reconnecte.

La suppression du compte demande le réseau et le mot de passe.
L'appareil note sa demande dans `localStorage` (`bp.deletion-<publicId>`) avant de l'envoyer ([deletion.ts](../frontend/src/services/sync/deletion.ts)) :

1. Le serveur accepte : l'appareil efface la base du compte et ses clés de `localStorage`, puis la note.
2. Le serveur refuse (mot de passe, dernier admin) : la note s'efface, rien d'autre ne bouge.
3. La réponse se perd : l'appareil demande si le compte existe encore (`GET /auth/accounts/{publicId}`), tout de suite, au retour du réseau et au lancement suivant.
   Il n'efface que sur un « non » explicite.

Un autre onglet qui tient la base bloque son effacement : la note reste, et le lancement suivant finit.
Les bases des autres comptes, et les réglages de l'appareil (reconnaissance, apparence), ne bougent pas.
Un compte supprimé par l'admin, ou depuis un autre appareil, ferme la session ici sans effacer la base locale : un 401 ne dit pas pourquoi la session est fermée, et la base peut porter des actions pas encore envoyées.

#### Mode avion et mises à jour

Le service worker (`vite-plugin-pwa`) précache l'app entière, y compris le morceau de chaque thème, même jamais ouvert.
Une nouvelle version ne prend la main qu'une fois tous ses fichiers rangés : l'app mise à jour s'ouvre donc en entier en mode avion.
Tant qu'elle attend, l'ancienne version garde ses propres morceaux.
Les routes `/api/` ne passent jamais par son cache.
Une nouvelle version ne coupe jamais une scène en cours : elle s'installe au retour après 30 minutes d'absence, au prochain lancement, ou quand l'interface le décide (`applyUpdate`, à un moment calme).
L'app cherche une nouvelle version au lancement, toutes les heures, et à chaque retour au premier plan, avec cinq minutes au moins entre deux recherches ; hors ligne, l'échec est silencieux et le retour suivant réessaie.
Quand une version attend, l'accueil l'annonce dans une feuille du bas (`UpdateSheet`), avec « Mettre à jour » et « Plus tard ».
La feuille ne s'ouvre nulle part ailleurs, ni par-dessus une autre feuille ; fermée, elle ne revient qu'à la prochaine ouverture de l'app.
La mise à jour recharge la page sans rien perdre : les actions et les réglages pas encore envoyés sont dans IndexedDB, la séance en pause dans `localStorage`.
Si le rechargement n'est pas venu au bout de 8 s, l'écran redevient utilisable et conseille de fermer puis de rouvrir l'app.
Les réglages (« Mon compte et l'app ») proposent aussi « Mettre à jour maintenant » quand une version attend, et l'installation sur l'écran d'accueil quand le navigateur la permet.

Au démarrage, un serveur injoignable, indisponible (5xx) ou muet plus de 8 s rouvre la dernière session connue ; une réponse inattendue renvoie vers la connexion plutôt que de laisser l'app bloquée.
Le design system, les boutons voix et les routes de la coquille sont décrits dans [design-system.md](design-system.md).

## Schéma d'un thème

Le modèle Pydantic [`backend/content/schema.py`](../backend/content/schema.py) fait foi ; l'exemple montre la forme complète d'un fichier.
Un fichier porte un thème et ses trois niveaux ; un niveau pas encore écrit s'omet.

```json
{
  "schemaVersion": 2,
  "id": "travel-airport-hotel",
  "title": "Voyage : aéroport et hôtel",
  "tagline": "Prendre l'avion, arriver à l'hôtel, régler un problème",
  "emoji": "🛫",
  "tags": ["voyage"],
  "speechFixes": [ { "match": "check-out", "say": "check out" } ],
  "levels": {
    "beginner": {
      "words": [
        { "id": "breakfast", "kind": "word", "en": "breakfast", "fr": "petit-déjeuner",
          "pron": "brèk-feust",
          "example": { "en": "Is breakfast included?", "fr": "Le petit-déjeuner est compris ?" } }
      ],
      "dialogues": [
        { "id": "seoul-check-in", "title": "Check-in à Séoul", "setting": "Réception d'un hôtel de Séoul",
          "roles": [ { "id": "receptionist", "name": "Receptionist" }, { "id": "you", "learner": true } ],
          "lines": [
            { "id": "l1", "role": "receptionist", "en": "Hello! Do you have a [reservation]?", "fr": "Bonjour ! Avez-vous une réservation ?" }
          ] }
      ],
      "challenge": [ { "en": "Where do you want to travel?", "fr": "Où veux-tu voyager ?", "hints": ["I want to go to..."] } ],
      "missions": [ { "id": "say-5-words", "label": "Dis 5 mots du thème", "type": "words_said", "target": 5 } ]
    },
    "intermediate": {
      "words": [
        { "id": "late-check-out", "kind": "phrase", "en": "late check-out", "fr": "départ tardif",
          "pron": "léïte tchèk-aout",
          "example": { "en": "Could I get a late check-out tomorrow?", "fr": "Je pourrais partir plus tard demain ?" } }
      ],
      "dialogues": [],
      "challenge": [],
      "missions": [ { "id": "travel-a2-words", "label": "Dis 5 mots du niveau", "type": "words_said", "target": 5 } ]
    },
    "advanced": {
      "words": [
        { "id": "run-late", "kind": "phrase", "en": "to run late", "fr": "être en retard",
          "form": "running late",
          "example": { "en": "Sorry, my flight is running late.", "fr": "Désolé, mon vol a du retard." } }
      ],
      "dialogues": [],
      "challenge": [],
      "missions": []
    }
  }
}
```

Un niveau (`levels.beginner`, `levels.intermediate`, `levels.advanced`) porte le contenu jouable : `words` (au moins un), `dialogues`, `challenge` et `missions` (obligatoires, vides permis), et les activités bonus facultatives `chains`, `chats`, `slang`, `couchMission`.
`tagline`, facultatif, est l'accroche du thème : ce qu'on saura faire, en une phrase courte (80 caractères au plus), sans groupe d'accord ni `{callsign}`.
Le tableau des départs l'affiche sous la destination ; sans elle, il montre ce que le titre ajoute après les deux-points, ou rien.
La voix ne la lit jamais.
L'identité du thème (`id`, `title`, `tagline`, `emoji`, `tags`) et les corrections de prononciation du générateur audio (`speechFixes`) restent à la racine : elles valent pour tous les niveaux.

### Niveaux du contenu

Les niveaux suivent l'échelle européenne (CECRL).
Ces descriptions guident l'écriture du contenu ; le validateur ne contrôle que la prononciation.

| Niveau | CECRL | Contenu | Prononciation figurée (`pron`) |
|---|---|---|---|
| `beginner` | A1 | mots isolés, phrases courtes au présent, politesse | obligatoire, affichée |
| `intermediate` | A2 | phrases de 8 à 12 mots, passé et futur, questions ouvertes, dialogues plus longs | obligatoire, cachée par défaut, un geste l'affiche |
| `advanced` | B1 | expressions idiomatiques, phrasal verbs, donner son avis, raconter, vitesse naturelle | facultative, jamais affichée |

### Règles du format

- `schemaVersion` vaut 2 ; il permet de faire évoluer le format sans casser les thèmes existants.
  La version 1 (un niveau par fichier, `level` à la racine) n'est plus lue : les quatre thèmes ont été migrés dans `levels.beginner`, à identifiants inchangés.
- Les clés sont en camelCase ; une clé inconnue est refusée.
  Un champ facultatif s'omet : `null` est refusé.
- Les identifiants (`id` du thème, des mots, dialogues, rôles, lignes, missions) sont en kebab-case minuscule.
  L'`id` du thème est le nom de son fichier.
- Les identifiants de mots, dialogues, missions, chaînes et chats sont uniques **dans tout le thème**, tous niveaux confondus.
  Le journal désigne un mot par `thème/mot` sans niveau : un même `id` à deux niveaux confondrait leur progression.
  Pour décliner un mot à un autre niveau, lui donner un autre `id` (`late-check-out`, pas `breakfast`).
  Les identifiants de rôles, de lignes et d'étapes restent uniques à l'intérieur de leur dialogue, chaîne ou chat.
- Un thème a au moins un niveau ; un niveau inconnu (`expert`) est refusé.
- `tags` est une liste d'étiquettes libres.
- `kind` vaut `word` (un mot seul) ou `phrase` (une expression de plusieurs mots).
- `form` et `homophones`, facultatifs, disent où est le mot dans sa phrase d'exemple et ce qui sonne comme lui.
  Ce sont les champs du dictionnaire, avec les mêmes règles et le même code (voir [Format](#format)).
- La traduction (`fr`) ne contient pas le mot anglais : « le bogey » pour `bogey` donnerait la réponse.
  Le validateur refuse un mot de `en` dans `fr`, ou son verbe francisé (« nerfer » pour `nerf`).
  Il ne regarde ni l'exemple traduit, ni les petits mots (« on », « a »).
  Un mot qui s'écrit pareil dans les deux langues (`bus`, `table`) garde sa traduction : `FRENCH_WORDS`, dans `schema.py`, en tient la liste.
  N'y entre qu'un mot qu'un francophone dirait sans connaître le jeu ou le métier.
  Pour le reste, écrire l'équivalent français, ou une définition qui ne mène qu'à ce mot dans son niveau.
- `{callsign}`, dans un texte anglais, sa traduction ou un nom de personnage, tient la place de l'indicatif choisi (voir [Indicatif radio](#indicatif-radio)).
  Tout autre texte entre accolades est refusé, sauf les groupes d'accord des textes français.
- Une référence reste dans son niveau : une mission cite un dialogue du même niveau, une mission canapé des mots du même niveau.

### Trous

- Un trou se marque `[texte]`, seulement dans le `en` d'une réplique ou d'un choix.
- Le texte du trou est celui de la phrase : pluriel, majuscule en début de phrase, expression entière (`[Where is]`).
  Il ne recopie donc pas forcément un mot du thème : la banque de mots se déduit des trous, pas de `words`.
- Un trou n'est ni vide, ni imbriqué, ni bordé d'espaces.

### Rôles

- Chaque dialogue déclare ses rôles ; chaque réplique cite un rôle déclaré.
- Un seul rôle porte `learner: true` : il s'appelle `you` et n'a pas de `name`, le prénom affiché vient du profil.
- Tout autre rôle a un `name`.

### Enchaînement des répliques

- Par défaut, une ligne mène à la suivante du tableau ; la dernière termine le dialogue.
- `next` saute à la ligne nommée ; `end: true` termine le dialogue après la ligne.
- `choices` (au moins deux) ouvre un embranchement : après la ligne, l'apprenant choisit une réplique et la dit, puis la scène reprend à son `next`.
  Une ligne à `choices` ne porte ni `next` ni `end`.
- Chaque ligne doit être atteignable depuis la première et mener à une fin ; une boucle est permise si elle a une issue.
- Le moteur de scène gère les embranchements dès le lot JEU ; les scènes du MVP restent linéaires, le dialogue de RPG (lot BONUS) s'en sert.
- Une scène à `choices` ne porte aucun trou.
  Le dialogue à trous affiche toutes les lignes à plat, branches comprises, et une scène qui a des trous peut être tirée dans ce mode ; sans trou, elle ne se joue qu'en scène.

### Activités bonus

Ces champs d'un niveau sont facultatifs : un niveau sans activité bonus les omet.

```json
"chains": [ { "id": "seoul-arrival", "title": "De l'aéroport à l'hôtel", "setting": "Arrivée à Séoul",
  "steps": [ { "id": "where-to", "speaker": "Taxi driver", "en": "Where do you want to go?", "fr": "Vous allez où ?",
    "reply": { "keywords": [["hotel"]], "sample": { "en": "To my hotel, please.", "fr": "À mon hôtel, s'il vous plaît." } } } ] } ],
"chats": [ { "id": "dungeon-run", "title": "Le chat du groupe", "setting": "Un donjon à trois",
  "players": [ { "id": "moose", "name": "IronMoose" } ],
  "messages": [ { "id": "gg", "player": "moose", "en": "Boss down! gg wp", "fr": "Le boss est mort ! gg wp", "delayMs": 3000,
    "reply": { "keywords": [["gg", "good game"]], "sample": { "en": "gg! Nice loot!", "fr": "Bien joué ! Joli loot !" } } } ] } ],
"slang": [ { "id": "gg", "short": "gg", "long": "good game", "fr": "bien joué", "pron": "dji-dji" } ],
"couchMission": { "activity": "Une partie en coop, à deux sur le canapé", "phrases": ["wait-for-me", "lets-go", "help", "ready", "follow-me"] }
```

- **Réponse libre** (`reply`) : l'apprenant répond avec ses mots.
  La réponse passe si elle contient une variante de chaque groupe de `keywords`.
  Une variante s'écrit sous sa forme normalisée : minuscules, sans ponctuation, contractions dépliées (`let us go`), nombres en lettres.
  Une variante de plusieurs mots se cherche d'un bloc, en mots entiers.
  `sample` donne une réponse modèle : l'aide affichée, et la phrase à dire avec « Je l'ai dit ».
- **Chaîne** (`chains`) : les questions se suivent dans l'ordre de `steps`.
  `speaker` est le nom affiché du personnage qui pose la question.
- **Chat de jeu** (`chats`) : les messages arrivent dans l'ordre du tableau.
  `delayMs` (10 000 au plus) est l'attente avant le message, comptée depuis le message précédent ou la réponse de l'apprenant.
  Un message à `reply` bloque la suite jusqu'à la réponse ; un chat attend au moins une réponse.
  Chaque message cite un joueur de `players`, au pseudo fictif de 20 caractères au plus ; `you` reste réservé à l'apprenant.
- **Jargon** (`slang`) : forme courte (`gg`, lettres minuscules, unique dans le niveau), forme longue, traduction et prononciation de la forme courte.
  Une variante de mot-clé égale à une forme courte accepte aussi la forme longue et les lettres épelées (`good game`, `g g`).
- **Mission canapé** (`couchMission`) : `activity` décrit l'activité à deux ; `phrases` liste au moins 5 identifiants de mots du niveau, sans doublon.
  La carte en tire 5.
- **Quête** : un dialogue à `"kind": "quest"` (`scene` par défaut).
  Chaque roue de choix y porte exactement trois répliques, et la quête en a au moins une.
  Chaque ligne qui termine la quête porte `ending`, le nom de la fin affiché à l'apprenant ; `ending` ne va que là, et seulement dans une quête.
- Le schéma ne peut pas tout vérifier sans le comparateur de la voix.
  `frontend/src/core/bonus/__tests__/content.spec.ts` rejoue donc le contenu réel : chaque réponse modèle passe ses propres mots-clés, chaque réplique d'une roue dite telle quelle est choisie sans doute, chaque branche de quête mène à une fin nommée.

### Missions

- `type` vaut `words_said`, `quiz_completed`, `dialogue_completed`, `scene_played` ou `challenge_completed` : la mission compte les événements du même nom, jusqu'à `target`.
- `dialogueId` ne sert qu'à `dialogue_completed` et `scene_played`, et doit nommer un dialogue du même niveau.
  Absent, n'importe quel dialogue du thème compte.
- Les missions tirées chaque jour sont celles du niveau joué de chaque thème actif (voir [Niveaux](#niveaux)).
- L'`id` d'une mission est unique dans son thème ; une mission se désigne par son thème et son `id`.
  Préfixer l'`id` par le thème (`travel-quiz`) est permis, pas obligatoire.

- Un texte français qui s'accorde avec l'apprenant porte un groupe `{masculin|féminin|neutre}` : `"Je suis presque {mort|morte|mort·e} !"`, `"{Prêt|Prête|Prêt·e} ?"`.
  Le groupe vaut pour tout texte français du thème : `fr` des mots et des exemples, lignes, questions, missions.
  Les trois formes sont obligatoires, dans cet ordre ; une phrase sans accord n'a pas de groupe.
  Pour le neutre, on préfère une tournure lisible à voix haute (`{Je suis tellement heureux|Je suis tellement heureuse|Je suis aux anges}`) ; à défaut, le point médian.
  Seul l'apprenant est concerné : le rôle `you`, ou le « tu » qui s'adresse à lui ; les autres personnages ne s'accordent pas.
  Le front remplace chaque groupe par la forme du `genre` du profil avec `accorder(texte, genre)`.
  TEC-003 valide la syntaxe : accolades équilibrées, pas de groupe imbriqué, exactement trois formes non vides, aucun groupe dans les textes anglais.

### Validation et types

- `python -m backend.content.validate content/themes/ content/vocabulary.json content/flights.json` valide chaque fichier ; la CI le lance.
  Sans argument, la commande valide les thèmes, le dictionnaire et les patrouilles.
  Chaque problème s'affiche avec le fichier et le chemin du champ : `content/themes/x.json: levels.beginner.dialogues[0].lines[2].role: rôle « coach » absent de roles`.
- `python scripts/export_theme_schema.py` exporte les JSON Schema dans `content/theme.schema.json`, `content/vocabulary.schema.json` et `content/flights.schema.json`, commités.
  Un test échoue tant que ces fichiers ne suivent pas les modèles : le relancer après toute modification du schéma.
- `npm run gen:types` génère `theme.ts`, `vocabulary.ts` et `flights.ts` dans `frontend/src/types/generated/` (non commités) depuis ces JSON Schema, avec `json-schema-to-typescript`.
  Il tourne avant `dev`, `type-check` et `build-only` ; l'étape Node de l'image n'a donc pas besoin de Python.
- `frontend/vite/content.ts` lit `content/themes/*.json` à la construction : un fichier ajouté entre dans le catalogue sans code.
  `frontend/src/content/themes.ts` en fait le catalogue : `themes` et `getSummary(id)` donnent les sommaires, toujours là ; `loadTheme(id)` charge le contenu d'un thème.
  Les fonctions qui suivent ne rendent rien tant que ce contenu n'est pas chargé, et un écran qui les lit se met à jour à son arrivée.
  `getTheme(id, profil)` rend le thème au niveau joué, `getAllLevels(id, profil)` tous ses niveaux mis bout à bout (pour retrouver un mot cité par le journal), `getThemeFile(id, profil)` le fichier entier ; tous sous l'indicatif du profil.
  Les activités reçoivent un `Theme` de `core/levels.ts` : un niveau à plat, avec l'identité du thème et son `level`.

## Indicatif radio

Dans le thème « Pilote de chasse », l'apprenant vole sous l'indicatif de la patrouille VEAF qu'il a choisie.

- **La liste** : `content/flights.json`, neuf patrouilles et celle par défaut (Ninja).
  Le site de la VEAF tient la sienne en base : celle-ci est une copie, sans lien automatique.
  Champs facultatifs : `say`, la graphie que la voix prononce bien ; `homophones`, ce que la reconnaissance écrit quand on dit bien le nom.
  Le validateur refuse deux identifiants égaux, une écriture qui désigne deux patrouilles et un défaut absent de la liste.
- **Les numéros** : l'apprenant est le numéro un (« Archer one »), son ailier le numéro deux (« Archer two »).
  Quand il parle pour toute la patrouille, il dit « Archer flight ».
- **Le contenu** écrit `{callsign}`.
  Le catalogue (`content/catalog.ts`) est le seul endroit qui le remplace : tout ce qu'il rend est déjà rempli, avant l'affichage, la voix et le comparateur.
  `getTheme`, `getAllLevels` et `getThemeFile` demandent l'indicatif : le typage refuse un appel qui l'oublie.
  `themes`, qui sert aux identifiants, aux titres et aux missions, est rempli avec l'indicatif par défaut.
  Un test parcourt tous les textes du thème avec chaque patrouille.
- **Le choix** est dans le profil (`callsign`), nul tant que l'apprenant n'a pas choisi.
  La page du thème le propose à la première ouverture, sans rien bloquer, et « Changer » y rouvre le choix.
  Les Réglages (« Toi ») le proposent aussi, tant qu'un thème qui le dit est à bord.
  Une patrouille retirée de la liste rend l'indicatif par défaut, et la page du thème repropose le choix.
- **En cours de route** : une séance, une activité et un défi gardent l'indicatif de leur départ, même si le profil change depuis un autre appareil.
- **Le comparateur** exige l'indicatif en plus du mot appris (`core/callsign.ts`).
  Il le repère dans la phrase attendue : un nom de patrouille suivi de « one », « two » ou « flight ».
  Le nom entendu passe s'il est exact, s'il est dans `homophones`, ou s'il ressemble au bon nom plus qu'à tout autre.
  Sinon la phrase est refusée, et l'aide dit ce qui a été entendu à la place.
- **L'audio** : un fichier par texte, par patrouille et par accent (voir [Fichiers audio](#fichiers-audio)).
  Un appareil ne garde que les fichiers qu'il a joués : changer d'indicatif n'efface rien, et les nouveaux entrent dans le cache à leur première lecture.

### Mesures

Whisper `base.en` a écouté les 1 926 fichiers de l'app qui portent un indicatif (107 textes, neuf patrouilles, deux voix), en local et sans rien jouer (2026-12-22).
Les voix sont synthétiques : elles ne prédisent pas ce que donnera un vrai francophone au micro.

| Patrouille | Nom écrit tel quel, en-US / en-GB | Nom refusé par l'app | Autres écritures relevées |
|---|---|---|---|
| Archer | 100 % / 100 % | 0 | |
| Arctic | 100 % / 99 % | 1 | « Oct. » |
| Astro | 98 % / 94 % | 1 | « Astra » |
| Nickel | 98 % / 98 % | 0 | « Nickle », « Nikko », « Nicole » |
| Nitro | 100 % / 93 % | 1 | « Night true », « Night through » |
| Ninja | 100 % / 98 % | 0 | « Inja » |
| Bengal | 92 % / 100 % | 1 | « Bingo », « Bangal », « Bang all » |
| Blade | 100 % / 100 % | 0 | |
| Gordon | 100 % / 100 % | 0 | |

- La phrase entière est refusée dans 0,8 % des prises en exigence souple, et 2,6 % en normale.
  Le reste des refus vient des noms de lieux, des nombres et du jargon, pas de l'indicatif.
- Confrontées aux huit autres patrouilles, les prises n'ont fait passer un mauvais nom que 4 fois sur 15 408.
- Whisper écrit souvent mal le « one » qui suit un nom : « Ninja I », « Nickle Wands ».
  Le comparateur le relit, mais seulement juste après l'indicatif attendu.
  Avant cette relecture, 2,1 % des phrases étaient refusées en souple, et 4,3 % en normale.
- **Coût audio** : ces 1 926 fichiers pèsent 40,8 Mo, soit 214 fichiers et 4,5 Mo par patrouille.

## Dictionnaire

Un vocabulaire hors thème, classé par difficulté, dans un seul fichier : `content/vocabulary.json`.
Il alimente l'exercice « Dictionnaire », ouvert par l'onglet « Dico » et hors de la séance de 10 minutes.

### Format

Le modèle Pydantic est dans `backend/content/vocabulary.py`.
`content/vocabulary.schema.json` en est l'export commité ; le front en tire ses types.

- `sources` : les listes d'où viennent les mots, chacune avec son nom, sa licence et son adresse.
  Voir [Sources et licence](#sources-et-licence).
- `words` : un mot porte `id`, `en`, `fr`, `phonetic`, `example`, `source`, `register`, `rank`, `rarity` et `pronunciation`.
- `form`, facultatif : le mot tel que sa phrase l'emploie, quand il change de forme (« lips » pour `lip`, « went pear-shaped » pour `go pear-shaped`).
  Le mot, ou sa `form`, apparaît une seule fois dans `example.en` ; le validateur refuse le reste.
- `homophones`, facultatif : les mots qui sonnent comme cette forme et ses autres écritures, acceptés à sa place (voir [Mot obligatoire](#mot-obligatoire)).
- `id` s'écrit `dico-<mot>`.
  Le journal le référence : un mot publié ne change plus d'identifiant et ne se retire pas.
  Un mot retiré resterait compté « à revoir » sur l'accueil, qui lit le journal seul.
- `register` vaut `standard`, `informal`, `uk` ou `us`.
  Un mot `standard` a un rang de fréquence (`rank`) et un palier de rareté (`rarity`, de 1 à 5).
  Un mot familier n'est dans aucun palier : `rank` et `rarity` y sont écrits, et valent `null`.
- `pronunciation` porte un `score` de 0 (facile) à 1 (difficile) et la liste des pièges (`pitfalls`).
- `fr` et `example.fr` acceptent les accords `{m|f|n}`, comme dans les thèmes.

Le validateur refuse aussi un identifiant en double, une source inconnue et un mot dont l'identifiant existe déjà dans un thème.
Aucun thème ne peut s'appeler `dictionary` : le journal emploie ce nom.
Aucun test ne dépend des mots du fichier ni de leur nombre.

### Sources et licence

`content/vocabulary.json` et son index audio sont sous **CC BY-SA 4.0**, comme les listes dont ils dérivent ; le reste du dépôt est sous MIT.
Licences vérifiées à la source le 2026-12-22 :

| Source | Emploi | Version | Licence |
|---|---|---|---|
| [New General Service List](https://www.newgeneralservicelist.com/new-general-service-list) (Browne, Culligan, Phillips) | choix et rang des 800 mots courants | 1.2, 2 809 mots | CC BY-SA 4.0 |
| [Wiktionary](https://en.wiktionary.org/wiki/Wiktionary:Copyrights) en anglais | choix et étiquette des 200 mots familiers | pages lues le 2026-12-22 | CC BY-SA 4.0 et GFDL |
| [CMU Pronouncing Dictionary](https://github.com/cmusphinx/cmudict) (Carnegie Mellon University) | phonèmes d'où viennent les scores de prononciation | commit `7479086` | BSD à 2 clauses |

Les traductions, les prononciations figurées et les exemples sont écrits pour ce dépôt.
Rien ne vient de Merriam-Webster, d'Oxford ni de Cambridge.

### Contenu et classement

La première tranche compte 1 000 mots : 160 par palier de rareté, et 200 mots familiers (80 `uk`, 52 `us`, 68 `informal`).
Les mots des thèmes débutants et les mots-outils (*the*, *of*) en sont absents, comme les mots vulgaires ou insultants.
La prononciation figurée suit l'accent américain, comme dans les thèmes.
Les mots `uk` gardent le *a* long de *daft* (`dâft`) et le *t* net de *grotty*, que l'accent américain transformerait.
Un mot est `us` ou `uk` quand Wiktionary ou l'usage le rattache à un pays ; sinon il est `informal`.
Le groupe `informal` compte aussi des expressions de la langue parlée que Wiktionary classe seulement « idiomatic » (*spill the beans*, *no way*).

[`scripts/build_vocabulary.py`](../scripts/build_vocabulary.py) calcule le classement.
Il télécharge la NGSL et le dictionnaire du CMU dans `~/.cache/boarding-pass/vocabulary`, et vérifie leur empreinte.

- **Rareté** : la NGSL est coupée en cinq parts égales selon le rang ; le palier 1 va du rang 1 au rang 561.
- **Prononciation** : le script cherche sept pièges pour un francophone.
  Le score vaut 1 − ∏(1 − poids) : chaque piège l'augmente, sans jamais dépasser 1.

| Piège | Poids | Ce que le script cherche |
|---|---|---|
| `th` | 0,5 | les sons de *think* et de *this* |
| `silent-letters` | 0,5 | une lettre écrite et muette (*knife*, *doubt*, *business*) ; le *e* final et le *h* de *wh*, *ch* et *gh* ne comptent pas |
| `stress` | 0,4 | trois syllabes ou plus, sans l'accent sur la dernière |
| `ed` | 0,4 | la terminaison *-ed* |
| `h` | 0,3 | un *h* prononcé |
| `vowel-length` | 0,25 | une voyelle accentuée de *ship*, *sheep*, *foot* ou *food* |
| `r` | 0,25 | un *r* prononcé, ou la voyelle accentuée de *bird* |

- **Homophones** : les mots du dictionnaire du CMU qui ont les mêmes phonèmes que la forme employée, accent tonique mis à part.
  Seule la première prononciation compte : les variantes rapprochent des mots que personne ne confond (« dozen » et « doesn't »).
  `scripts/vocabulary_spellings.json` y ajoute les écritures que la reconnaissance donne à un mot bien dit : « let me » pour « lemme », « moorish » pour « moreish ».
- `scripts/vocabulary_phonemes.json` donne les phonèmes des mots absents du dictionnaire du CMU, surtout britanniques, ou mal servis par sa première prononciation.
- **Ajouter une tranche** : écrire les mots dans un fichier JSON (forme décrite en tête du script), puis lancer `build_vocabulary.py add tranche.json`.
  Les mots existants et leurs identifiants ne changent pas ; un mot déjà présent est refusé.
- `build_vocabulary.py check` recalcule le classement et signale les mots périmés ; `classify` les réécrit.
  La CI ne lance pas `check` : il demande le réseau.

### Tirage

La logique est dans [`frontend/src/core/dictionary.ts`](../frontend/src/core/dictionary.ts), pure et testée ; le hasard vient d'une graine.

- L'apprenant choisit un palier de rareté ou « Familier », qui réunit `informal`, `uk` et `us`.
- Le filtre « Prononciation difficile » garde les mots dont le score atteint `HARD_PRONUNCIATION` = 0,5.
  À ce seuil, un seul piège majeur suffit : un *th* ou une lettre muette.
  Sur la première tranche de 1 000 mots, chaque palier garde environ 30 mots ; à 0,6, il en resterait une douzaine, à peine un tirage.
- Un tirage compte 10 mots (`DRAW_SIZE`) : 5 révisions dues au plus (`DRAW_REVIEWS`), les plus en retard d'abord, et des mots nouveaux au hasard.
  Quand il manque des révisions, des mots nouveaux complètent ; quand il manque des mots nouveaux, d'autres révisions complètent.
  Des mots déjà vus et pas encore dus comblent le reste.
- Un choix de moins de 10 mots se joue en entier.
  Un choix vide ne se lance pas : l'écran invite à en changer.

L'exercice réutilise l'activité Mots (`WordCards`) : le tirage lui arrive comme un paquet de cartes.
L'apprenant y dit la phrase d'exemple, comme dans les thèmes (voir [Dire la phrase](#dire-la-phrase)).
La prononciation figurée y est toujours visible, quel que soit le niveau du profil.

### Journal, révisions et progrès

Un mot du dictionnaire produit les événements des thèmes : `word_said` pour un mot nouveau, `word_reviewed` pour une révision due.
Leur `themeId` vaut `dictionary`.
Dire la phrase au lieu du mot n'y change rien : mêmes identifiants, mêmes types, mêmes révisions.
L'exercice n'a donc pas de type d'événement à lui ; seul le [carnet](#carnet) en a deux.

| Ce qui compte | Ce qui ne bouge pas |
|---|---|
| XP d'un mot dit (3), série, tampons du premier mot, de 10 et de 50 mots | Séance de 10 minutes : `dueReviews` ne porte que sur les thèmes actifs |
| Missions sans thème (« Dis 5 mots ») | Missions liées à un thème |
| Boîtes Leitner, dans le filtre « Dictionnaire » des Progrès | Maîtrise des niveaux et tampon « thème complet » |

La pastille de l'onglet « Dico » et l'écran de choix annoncent les mots à revoir du dictionnaire, puisque la séance ne les propose pas.

### Adresses

Le choix des mots, la recherche et le carnet sont sur `/dictionnaire`, avec la navigation basse.
Un tirage passe sur `/dictionnaire/exercice`, le même écran en plein cadre.
La croix et le retour du navigateur ramènent au choix : le tirage s'arrête, et chaque mot dit est déjà dans le journal.
Cette adresse, ouverte sans tirage en cours, ramène aussi au choix.

L'avancement (« 132 mots dits sur 1 000 ») compte les mots de la liste qui ont une boîte Leitner (`countSaid`).
Chaque palier, et « Familier », donne le sien ; avec le filtre « Prononciation difficile », il porte sur les mots filtrés.

### Recherche

`searchIndex` prépare la liste une fois, et `searchWords` la parcourt à chaque lettre.

- Chaque mot cherché doit être le début d'un mot, dans l'anglais ou dans la traduction : « mist » trouve « mistletoe », « toe » non.
- La casse, les accents et les ligatures ne comptent pas (« oeil » trouve « œil »).
- Une apostrophe, droite ou courbe, et un trait d'union séparent deux mots, ou s'oublient : « heads-up », « heads up » et « headsup » donnent le même résultat.
- Un article ou un « to » en tête ne bloque rien : « la maison » trouve « maison », « to steal » trouve « steal ».
- Toutes les formes accordées d'une traduction se cherchent, quel que soit le genre du profil.
- Ordre : le mot anglais exact, le sens exact, l'anglais qui commence ainsi, le sens qui commence ainsi, puis le reste ; à égalité, l'ordre du fichier.
- L'écran montre 50 résultats au plus, et donne le nombre total.

Mesuré le 2026-12-27 sur les 1 000 mots, dans Chromium sur un PC, de la frappe à l'affichage : 17 ms en médiane et 27 ms au plus par lettre, sur 55 frappes, soit une ou deux images.

### Carnet

L'étoile d'une carte du dictionnaire met le mot de côté, dans l'exercice comme sur la carte ouverte par la recherche.
Les mots des thèmes n'ont pas d'étoile ; `themeId` est dans l'événement pour qu'ils puissent en avoir une sans nouveau type.

- Le carnet passe par le journal, pas par le profil : deux appareils qui ajoutent chacun un mot hors ligne gardent les deux.
- `GameState.notebook` donne les clés `themeId/wordId`, du dernier ajouté au plus ancien.
  Pour un même mot, le dernier événement l'emporte, dans l'ordre du journal (instant, puis `id`) : l'ordre d'arrivée ne compte pas.
  Un appareil dont l'horloge avance peut donc l'emporter à tort, comme pour tout le journal.
- Ranger un mot n'est pas un exercice : ni XP, ni série, ni mission, ni tampon.
- `notebookWords` passe une clé qu'elle ne trouve pas dans le dictionnaire.
- L'exercice se joue sur le carnet seul, avec les mêmes règles de tirage, d'événements et d'XP.
  Le filtre « Prononciation difficile » n'y sert pas.

### Chargement

Le fichier de mots et son index audio sont deux morceaux de l'app, chargés à l'ouverture de l'exercice.
Progrès charge les mots seulement si le journal contient un mot du dictionnaire, et `/ecoute` charge les deux.
Le service worker les précache : l'exercice marche hors ligne.
La pastille compte les mots à revoir d'après le journal seul (`dueInJournal`), sans charger la liste.

Ces mesures datent d'avant le découpage par thème ; les tailles actuelles sont dans [Poids du front](#poids-du-front).

| Bundle de démarrage | Brut | Compressé (gzip) |
|---|---|---|
| Avant l'exercice | 620,4 Ko | 201,9 Ko |
| Avec l'exercice, 20 mots | 621,2 Ko | 202,1 Ko |
| Avec l'exercice, simulation à 1 000 mots | — | 202,1 Ko |

Dans cette simulation, les morceaux à la demande pèsent 75 Ko (mots) et 109 Ko (index audio) une fois compressés.

## Niveaux

Le profil porte un niveau (`level`) ; il peut aussi porter, thème par thème, un niveau monté au-dessus (`themeLevels`).
La logique est dans [`frontend/src/core/levels.ts`](../frontend/src/core/levels.ts) et [`frontend/src/core/mastery.ts`](../frontend/src/core/mastery.ts), pure et testée.

- **Niveau visé** d'un thème (`targetLevel`) : le plus haut du niveau du profil et du niveau monté pour ce thème.
  Monter un thème ne le fait jamais descendre sous le profil ; monter le profil au-dessus d'un thème monté l'emporte.
- **Niveau joué** (`playLevel`) : le niveau visé s'il est écrit ; sinon le plus proche en dessous, à défaut le plus proche au-dessus.
  Un profil intermédiaire joue donc le débutant d'un thème qui n'a pas encore d'intermédiaire.
- **Page d'un thème** : des onglets Débutant, Intermédiaire, Avancé, ouverts sur le niveau joué.
  Un niveau pas encore écrit est grisé, marqué « Bientôt ».
  L'onglet choisi va dans l'adresse (`?level=intermediate`) et suit tous les liens d'activité ; un `?level=` vers un niveau non écrit est ignoré.
- **Onglet Thèmes** : pas de filtre par niveau ; chaque ligne montre ses niveaux (A1, A2, B1), les niveaux non écrits en grisé.
- **Séance de 10 minutes** : mots nouveaux, quiz, dialogue et production finale viennent du niveau joué du thème tiré.
  Les révisions dues portent sur les mots de tous les niveaux.
- **Prononciation figurée** (`pronDisplay`) : affichée en débutant ; cachée en intermédiaire, le bouton « Prononciation » l'affiche ; absente en avancé.
  Le niveau qui compte est celui du contenu joué, pas celui du profil : un mot débutant révisé par un profil avancé garde sa prononciation.
  La fiche de conversation, faite pour être imprimée, la montre jusqu'en intermédiaire.
- **Progrès** : les boîtes Leitner se filtrent par niveau (« Tous » possible), et la section « Niveaux des thèmes » montre, pour chaque niveau commencé et pour le niveau joué de chaque thème actif, les mots en boîte 3 ou plus, les scènes réussies et le tampon « maîtrisé ».

### Proposer de monter

Un niveau d'un thème est **maîtrisé** (`levelMastery`) quand :

- 80 % des mots du niveau (arrondi au-dessus) sont en boîte Leitner 3 ou plus, ou acquis (`MASTERY_WORD_SHARE`, `MASTERY_MIN_BOX`) ;
- toutes les scènes du niveau (dialogues hors quêtes) sont réussies, en trous ou jouées.

Quand le niveau joué d'un thème est maîtrisé et que le niveau suivant est écrit, l'accueil et la page du thème proposent de monter (`levelUpOffer`) :

- « Passer ce thème en … » ajoute le thème à `themeLevels` ;
- « Passer tout mon profil en … » change `level`, proposé seulement quand le niveau maîtrisé est celui du profil ;
- « Pas maintenant » note le refus dans `dismissedLevelUps` sous la clé `<thème>:<niveau maîtrisé>`.

Rien n'est imposé.
Un refus est définitif pour ce niveau ; la proposition revient quand le niveau suivant est maîtrisé, car sa clé change.
`themeLevels` et `dismissedLevelUps` vivent dans le profil serveur (migration `0004`), voir [api.md](api.md).

## Gamification

| Gain | XP | Limite |
|---|---|---|
| Mot dit (micro ou « Je l'ai dit ») | +3 | une fois par mot et par jour |
| 5 mots dits dans la journée | +10 | une fois par jour |
| Bonne réponse au quiz | +5 | une fois par question et par jour |
| Quiz terminé | +10 | une fois par quiz et par jour |
| Dialogue à trous juste | +20 | une fois par dialogue et par jour |
| Scène jouée | +25 | une fois par scène et par jour |
| Défi à deux | +30 | une fois par thème et par jour |
| Série de phrases rapides terminée | +15 | une fois par thème et par jour |
| Record de vitesse battu | +5 | une fois par phrase et par jour |
| Shadowing réussi | +5 | une fois par phrase et par jour |
| Phrase entendue en mission canapé | +10 | 5 phrases, une mission par thème et par jour |
| Chaîne question-réponse terminée | +20 | une fois par chaîne et par jour |
| Chat de jeu terminé | +20 | une fois par chat et par jour |
| Quête terminée | +25 | une fois par quête et par jour |
| Fin de quête découverte | +10 | une fois par fin, pour toujours |

- Chaque gain a une clé `(type, id, jour)` ; une clé déjà comptée rapporte 0 XP.
  L'`id` est `themeId/wordId` pour un mot, `themeId/quizId/questionId` pour une réponse, `themeId/quizId` pour un quiz, `themeId/dialogueId` pour un dialogue ou une scène, `themeId` pour un défi.
- Activités bonus :
  - Un record de vitesse ne compte qu'un temps entre 300 ms et 60 s ; un premier temps établit le record sans rapporter d'XP.
    Une expression dite seule et sa phrase d'exemple ont chacune leur record : une phrase est plus longue, les deux temps ne se comparent pas.
    L'activité est masquée sans reconnaissance vocale : `sprint_said` ne vient que d'une validation au micro.
  - La mission canapé ne compte que son premier `couch_completed` du jour pour un thème.
    Elle compte les mots différents du thème cochés, 5 au plus.
  - `selfAssessed` est noté sur une chaîne ou un chat finis avec « Je l'ai dit », sans changer l'XP.
  - Ces activités ne produisent ni `word_said` ni `scene_played` : elles ne font pas avancer les mots Leitner ni les missions de mots ou de scènes.
    Elles comptent pour la série et pour la mission « Gagne N XP ».
  - `GameState.bonus` donne le record de chaque texte (`sprintRecords`, clé `sprintKey` : `themeId/wordId`, suivi de `/sentence` pour la phrase d'exemple), les fins découvertes de chaque quête (`questEndings`) et les thèmes dont la mission canapé a déjà compté aujourd'hui (`couchDoneToday`).
- Un mot dit juste, au micro ou par « Je l'ai dit », rapporte ses 3 XP par `word_said` comme par `word_reviewed` : une révision réussie est un mot dit, sous la même clé.
  Le bonus des 5 mots compte les mots différents dits juste dans la journée.
- Le jour se calcule dans le fuseau du profil.
  `computeState` reçoit `today` en jour local `AAAA-MM-JJ`, obtenu par `dayOf(new Date(), profil.timezone)`.
- Un niveau tous les 100 XP : Touriste, Voyageur·se, Explorateur·rice, Aventurier·ère, Globe-trotteur·se, Ambassadeur·rice, puis Ambassadeur·rice 2, 3…
  Le titre s'accorde selon le réglage `genre` du profil : `f`, `m` ou `neutre`.
  Ce même réglage accorde les traductions des thèmes (voir [Schéma d'un thème](#schéma-dun-thème)).
- Série : jours consécutifs avec au moins une activité terminée ; un joker par semaine ISO, consommé automatiquement sur un jour manqué.
  `GameState.streak` donne aussi les jours joués (`activeDays`, séries cassées comprises) et les jours sauvés (`jokerDays`) : le calendrier de série les affiche tels quels.
  Tout événement du journal compte comme activité, sauf `reward_claimed`, `notebook_added` et `notebook_removed` : l'activité Mots ne produit que des `word_said`.
  Un jour sauvé par un joker garde la série sans l'allonger.
  Le joker ne sert qu'à une série en cours, pas avant la première activité.
  Aujourd'hui sans activité ne casse pas la série : la journée n'est pas finie.
- Missions du jour : 3 à 5, tirées de façon déterministe (graine = profil + jour) parmi les missions génériques et celles des thèmes actifs.
  Sans aucun thème du catalogue à bord, il n'y a pas de mission.
  Les missions génériques sont dans `frontend/src/core/state/rules.ts`.
  L'avancement ne compte que les événements du jour : mots différents dits juste, en activité Mots ou en révision (`words_said`), mots différents révisés, réussis ou non (`words_reviewed`), quiz, dialogues, scènes ou défis différents terminés, XP du jour (`xp_earned`).
  Une mission de thème ne compte que les événements de son thème, et de son dialogue si elle porte un `dialogueId`.
  Les missions ne rapportent pas d'XP.
- Badges en tampons de passeport : premier mot, 10 mots, 50 mots, thème complet, quiz sans faute, check-in réussi, 3 jours, 7 jours, 30 jours, 500 XP, 1000 XP.
  Chaque tampon s'obtient une fois et garde le jour où il a été obtenu.
  Les mots comptés sont les mots différents dits juste depuis le début.
  « Thème complet » : tous les mots d'un niveau d'un thème dits juste au moins une fois.
  Le tampon existant reste acquis : avant les niveaux, un thème n'avait que son niveau débutant.
  « Check-in réussi » : le dialogue `seoul-check-in` du thème `travel-airport-hotel` réussi en trous ou joué.
- Récompenses réelles : une liste par profil (« soirée resto à 1000 XP »), débloquée au seuil, réclamée par un bouton.
  Elle se débloque le jour où l'XP totale atteint son seuil ; `reward_claimed` note sa réclamation.

## Répétition espacée

Leitner à 5 boîtes ; un mot revient après 0, 1, 3, 7 puis 14 jours.
Une réussite fait monter d'une boîte, un échec renvoie en boîte 1.
Un mot sorti de la boîte 5 réussie est « acquis » et revient tous les 30 jours.

- Un mot entre en boîte 1 la première fois qu'il est dit juste (`word_said`) ; seules les révisions (`word_reviewed`) le font ensuite changer de boîte.
- Exception : un mot dont l'apprenant demande la réponse au quiz inversé (`quiz_answered` avec `givenUp`) va en boîte 1, qu'il ait déjà été dit ou non.
  Jamais dit, il porte `unsaid` : il est à revoir, mais ne compte ni parmi les mots dits, ni pour un tampon, ni pour une mission.
  Dans une séance, il vient en révision, et pas une seconde fois parmi les mots nouveaux.
- Un échec sur un mot acquis le renvoie aussi en boîte 1.
- Une réussite ne fait monter le mot que s'il était dû : réviser deux fois le même jour ne saute pas de boîte.
- L'échéance est le jour de la dernière révision plus le délai de la boîte : un mot en boîte 1 est dû le jour même.
- Les révisions dues ne portent que sur les thèmes actifs, les plus en retard d'abord.
  Celles du [dictionnaire](#dictionnaire) se font dans son exercice.

## Vérification vocale

- `SpeechRecognition` (ou `webkitSpeechRecognition`), langue `en-US`, `maxAlternatives` à 5.
- Normalisation : minuscules, ponctuation retirée, contractions dépliées (`I'd` → `I would`, `what's` → `what is`), nombres en lettres.
- **Proximité d'un mot** (`core/phonetic.ts`) : le meilleur de deux mesures, entre 0 et 1.
  Les lettres : 1 moins la distance de Levenshtein rapportée au mot le plus long (« walkout » pour « workout » : 0,71).
  Le son : la ressemblance des codes Double Metaphone (paquet `double-metaphone`), qui ne gardent que les consonnes.
  Le son ne compte qu'entre mots de même nombre de syllabes (groupes de voyelles, `e` final muet retiré) : sans ça, « police » vaudrait « please ».
  Il est pondéré par la ressemblance des voyelles : « sit » pour « seat » vaut 0,6, pas 1.
  Un `th` garde son seul code principal : « tank » pour « thank » est l'erreur d'accent à signaler (0,8), pas un homophone.
  Un vrai homophone vaut 1 (« jim » pour « gym »).
  Sous 0,5, deux mots sont différents.
- **Score d'une phrase** : les mots attendus et entendus s'alignent dans l'ordre (plus longue sous-séquence commune, étendue aux mots proches).
  Un mot attendu peut répondre à deux mots entendus collés (« lock out » pour « workout »), et deux mots attendus à un seul, si le collage fait mieux que chaque mot seul.
  Le score est la moyenne des proximités des mots attendus ; un mot manquant vaut 0 ; un mot en trop pèse un demi-mot au dénominateur.
  On garde la meilleure alternative.
- **Exigence de prononciation** : le seuil de validation, réglé dans le profil (Réglages, « Exigence de prononciation »).
  Souple 0,6, normale 0,75, stricte 0,9 ; en automatique, débutant → souple, intermédiaire → normale, avancé → stricte.
  Calibré sur des paires réelles (`core/__tests__/match.spec.ts`) :

  | Attendu / entendu | Proximité | Souple | Normale | Stricte |
  |---|---|---|---|---|
  | gym / jim | 1 | oui | oui | oui |
  | thank / tank, three / tree | 0,8 | oui | oui | non |
  | workout / walkout, workout / lock out | 0,71 | oui | non | non |
  | hello / yellow | 0,67 | oui | non | non |
  | hello / hello there | 0,67 | oui | non | non |
  | seat / sit | 0,6 | oui | non | non |
  | please / police, bill / beer | 0 | non | non | non |

  Dans une phrase, un mot écorché pèse peu : « Excuse me, is this sit free? » vaut 0,93 et passe même en stricte.
  Deux mots écorchés et un manquant (« skews me is this sit three ») : 0,67, souple seulement.
- **Validé, mais imparfait** : une phrase acceptée avec des mots écorchés affiche « Validé ! J'ai entendu : *walkout* », les mots écorchés en couleur.
  Un mot attendu qui manque est nommé dans l'aide (« Il manquait « two » », voir [Ce qui manquait](#ce-qui-manquait)).
  Une phrase parfaite affiche « Parfait ! » ; l'XP et la répétition espacée ne font pas la différence (validé = réussi).
- `'s` ne se déplie en `is` qu'après un pronom ou un mot interrogatif (`it's`, `what's`) : ailleurs, c'est un possessif.
  `can't`, `cannot` et `can not` donnent tous `can not`.
- Les nombres s'écrivent en lettres, ordinaux compris (`10th` → `tenth`) ; les tirets séparent les mots (`twenty-one` → `twenty one`).
- **Nombres dits chiffre par chiffre** (`core/radio.ts`) : à la radio, 1013 se dit « one zero one three », mais la reconnaissance écrit « 1013 », lu « one thousand thirteen ».
  Le comparateur essaie donc une seconde lecture de ce qui a été entendu, et garde le meilleur des deux scores.
  - Elle s'applique seulement si la phrase attendue contient au moins deux chiffres épelés de suite (« two six zero ») : ailleurs, « eleven » reste « eleven ».
  - Un nombre entendu prend les mots de l'attendu si ses chiffres sont exactement ceux de l'attendu, dans l'ordre : « 060 » donne « zero six zero », « 118.7 » donne « one one eight decimal seven ».
    Des nombres collés se séparent (« 04540 » pour « zero four five, forty »).
  - « tree », « fife », « niner » et « point » y valent « three », « five », « nine » et « decimal ».
  - **Elle ne valide jamais un mauvais nombre** : si un nombre entendu manque, est en trop ou diffère, elle est écartée tout entière, et la phrase garde son score ordinaire.
    Les ordinaux, « million » ou « dozen » comptent comme des nombres.
    Un nombre et son homophone se valent (« for » et « four », « to » et « two ») ; un mot qui lui ressemble seulement (« night » pour « eight ») écarte la seconde lecture.
  - Elle corrige aussi deux écritures de la reconnaissance, dans toutes les phrases et sous la même condition : « Q&H » vaut QNH, et « 4,000 » est un seul nombre.
  - Limite : « eleven » et « one one » s'écrivent tous deux « 11 » ; les deux passent.
    C'est pourquoi l'indicatif n'a qu'un chiffre (« Ninja one »).
  - Le score ordinaire tolère toujours un nombre faux dans une phrase longue, comme n'importe quel autre mot.
- Sans API, micro refusé ou hors ligne : bouton « Je l'ai dit » (auto-évaluation), qui produit le même événement avec `selfAssessed: true`.
- Les alternatives viennent de la reconnaissance du navigateur ou du serveur (voir « Reconnaissance sur le serveur ») : le comparateur et les juges ne voient pas la différence.
- `listenAndScore(scorer)` (`services/voice/asr.ts`) écoute et confie les alternatives à un juge (`scorer.score`) ; il tient le compteur d'échecs par phrase (`scorer.key`) qui fait apparaître « Je l'ai dit ».
  `listenAndMatch` s'appuie dessus avec le comparateur ; une activité qui juge autrement (mots-clés, roue de choix) passe son propre juge.
- Une seule écoute à la fois, et jamais deux qui se chevauchent : `listen()` interrompt l'écoute encore ouverte et attend qu'elle rende le micro (événement `end`), 1 s au plus, avant d'en démarrer une autre.
  Dans le cas courant, la précédente est déjà finie : l'écoute démarre tout de suite, dans le geste de l'apprenant.
  Les doubles de test reproduisent le défaut d'iOS (une écoute démarrée trop tôt ne reçoit rien).
- La lecture en cours (phrase modèle, « Moi ») s'arrête avant que le micro s'ouvre.
- Après la fin de la parole, le navigateur conclut seul ; `stop()` n'arrive qu'après 1,5 s, pour celui qui traîne.
  Micro relâché avant (voir « Maintenir pour parler ») : `stop()` tout de suite, et le navigateur conclut avec ce qu'il a entendu.
  Sur iOS, avec le réglage « Navigateur » imposé, ce `stop()` peut rendre sourde l'écoute suivante (voir plus bas) : en automatique, iOS passe par le serveur.
- Une phrase refusée affiche ce que l'app a entendu (« J'ai entendu : *walkout* ») : la meilleure alternative, sans jugement, pour que l'apprenant repère ce qui cloche dans son accent.
  Le comparateur la rend mot à mot (`heard`), tels que la reconnaissance les a écrits ; un juge qui ne compare pas de phrase laisse le bouton micro afficher la première alternative.
- Réponse libre (chaîne, chat de jeu) : acceptée par mots-clés, sur la meilleure alternative, avec la même normalisation (`core/bonus/keywords.ts`).
  Un mot-clé écorché passe si sa proximité atteint le seuil de l'exigence et qu'il garde sa première lettre (« there » et « where » n'ont pas le même sens) ; un mot-clé de 4 lettres ou moins doit être exact ou homophone.
- Roue de dialogue (quête) : chaque réplique reçoit le score du comparateur (`core/bonus/choice.ts`).
  La meilleure est choisie si elle atteint le seuil de l'exigence et dépasse la suivante de 20 points.
  Sinon, à partir de 40 %, l'interface propose les deux plus proches ; en dessous, l'apprenant redit sa réplique.
  Une réplique dite sous un autre indicatif que le sien vaut zéro (voir « Indicatif radio »).

## Fichiers audio

Chaque texte anglais des thèmes a un fichier audio par accent, généré à l'avance par un modèle de voix libre qui tourne en local.

- **Modèle** : Kokoro-82M (licence Apache 2.0, poids et voix), par `kokoro-onnx` : pas de PyTorch, un modèle ONNX de 310 Mo et un fichier de voix.
  Voix `af_heart` pour `en-US`, `bf_emma` pour `en-GB` : les mieux notées de chaque accent par l'auteur du modèle.
  Piper serait le repli : plus léger, mais sa voix est plus plate.
- **Textes** : tout champ `en` ou `long`, et les listes `hints`, du JSON d'un thème (`backend/content/speech.py`).
  La clé d'un texte est le texte lu : trous `[mot]` ouverts, espaces resserrés.
  Un même texte dans deux thèmes n'a qu'un fichier.
  Un texte qui porte `{callsign}` a une clé et un fichier par patrouille.
- **Format** : MP3 mono, 24 kHz, 48 kbit/s.
  C'est le seul format que tous les Safari iOS lisent sans condition ; Opus en WebM n'y marche que depuis iOS 17.4 environ.
  Opus serait 30 % plus léger : sur des phrases de deux secondes, l'écart ne pèse rien.
- **Nom** : empreinte SHA-256 du texte prononcé, de la voix et de la version du générateur (`GENERATOR_VERSION`).
  Un texte inchangé garde son fichier ; un texte modifié en reçoit un nouveau, et l'ancien est supprimé.
  Changer `GENERATOR_VERSION` refait tout.
- **Index** : `content/audio-index.json` relie, pour chaque accent, la clé d'un texte à son fichier.
  La construction du front le découpe : la part d'un thème part dans le morceau de ce thème, et celle des quelques phrases de l'interface (`APP_PHRASES`, `core/speech.ts`) dans le fichier d'entrée.
  Le générateur n'en sait rien : il écrit toujours un seul fichier.
- **Dictionnaire** : ses textes ont leur propre index, `content/audio-index-vocabulary.json`, que le front ne charge qu'avec le dictionnaire.
  La construction y ajoute les mots du dictionnaire que seul l'index des thèmes connaît.
  La même commande écrit les deux index, et un texte déjà lu dans un thème garde le fichier du thème.
- **Où** : les fichiers ne sont pas dans le dépôt ; l'étape `audio` du Dockerfile les génère à la construction de l'image (12 248 fichiers et environ 155 Mo : 8 264 pour les thèmes, dont 1 926 avec un indicatif, et 3 984 pour le dictionnaire).
  L'image finale ne reçoit que les MP3, dans `frontend/dist/audio/` : ni Kokoro, ni son modèle, ni `onnxruntime`.
  Le serveur les sert comme le reste du front.
- **Cache de construction** : la génération écrit dans un cache BuildKit (`RUN --mount=type=cache,target=/cache/audio`) qui survit aux constructions.
  Le script ne génère que les fichiers absents ; un texte inchangé garde son fichier.
  Sans changement de texte, la couche entière vient du cache de couches : rien ne se génère.
  En CI, un runner neuf n'a pas ce cache : `actions/cache` le garde sous une clé qui suit les deux index audio, et `buildkit-cache-dance` le remet dans BuildKit avant la construction, puis l'en sort après.
  Les workflows `docker.yml` et `ci.yml` (test de fumée) le font tous les deux.
  GitHub efface un cache inutilisé pendant 7 jours : la construction suivante refait alors tout l'audio.
- **Durées mesurées** (test de fumée de la CI, 702 fichiers) : la construction de l'image prenait 42 s avec les MP3 dans le dépôt.
  À froid, sans aucun cache, elle prend 10 min 10 s, dont 520 s de génération (0,74 s par fichier sur un runner GitHub).
  Une phrase longue coûte plus cher : les 1 926 fichiers avec indicatif (40,8 Mo) ont pris 58 min 34 s en CI, soit 1,82 s par fichier et 86 s par Mo.
  À froid, pour les 12 248 fichiers (environ 155 Mo), compter donc près de 3 h 45 : c'est une estimation au volume, pas une mesure.
  À chaud, sans changement de texte, elle prend 45 s : la couche audio vient du cache, rien ne se génère.
- **Reproductible** : versions de Kokoro, du phonémiseur et de l'encodeur figées dans le Dockerfile, modèle vérifié par son empreinte SHA-256 (`ADD --checksum`, et le script en local).
  Un fichier refait après une perte de cache sonne donc comme celui qu'on a écouté.
- **Générer** : `python scripts/generate_audio.py` (dépendances : `uv sync --locked --extra dev --extra voice`) génère ce qui manque dans `frontend/public/audio/` (ignoré par git), supprime les orphelins et réécrit l'index.
  En local, Vite sert ce dossier : c'est le moyen d'entendre les voix avec `npm run dev`.
  `--dry-run` dit ce qu'il ferait ; `--index-only` réécrit seulement l'index, sans modèle.
  Le modèle se télécharge au premier lancement dans `~/.cache/boarding-pass/kokoro`, hors du dépôt.
- **Changer un texte** : relancer `generate_audio.py --index-only` et commiter l'index avec le thème ou le dictionnaire.
  Un test compare les index commités aux textes, et la construction de l'image refuse un index qui ne suit pas les fichiers générés.
- **Lecture** : `speak()` (`services/voice/tts.ts`) joue le fichier du texte pour l'accent du profil (`services/voice/audio.ts`), sinon la synthèse du navigateur.
  `play()` part dans le geste de l'apprenant, sans attente avant : c'est la contrainte d'iOS.
  Un seul élément `<audio>` sert toutes les lectures ; iOS le débloque au premier geste, puis le laisse jouer les répliques qui s'enchaînent seules.
  La vitesse lente règle `playbackRate` à 0,7, hauteur préservée (`preservesPitch`).
  En ligne, un fichier illisible, ou qui ne démarre pas en 4 s, bascule sur la synthèse du navigateur.
  Hors ligne, un fichier absent de l'appareil donne un message (voir [Hors ligne](#hors-ligne)).
  Une pause imposée par le système (appel, verrouillage d'iOS) termine la lecture : une scène qui enchaîne ses répliques ne reste pas bloquée.
- **Cache** : les fichiers ne sont pas précachés.
  Le service worker range chacun à sa première lecture (`CacheFirst`, cache `audio`) et sert depuis lui les requêtes partielles de Safari.
  Le navigateur lit l'audio par requêtes partielles, que le cache ne garde pas : après la lecture, `speak()` redemande le fichier entier pour l'y ranger.
  Le serveur les envoie avec un cache long (`immutable`) : leur nom change avec leur contenu.
  Pour un fichier absent, le serveur répond 200 avec `index.html` : le cache n'accepte donc que le type `audio/mpeg`.
  Sa limite d'entrées suit le contenu : `vite.config.ts` compte les fichiers des deux index et ajoute 2 000 places pour ceux d'anciens textes.
  Tout l'audio y tient, dictionnaire et deux voix compris : un téléchargement n'en chasse jamais un autre.
- **Écouter** : la page `/ecoute`, réservée à l'admin, liste chaque texte avec son fichier, par accent, pour repérer un mot raté.
  Un test vérifie que chaque texte lu par le front a son fichier dans l'index, pour les deux accents.
- **Corriger une prononciation** : champ facultatif `speechFixes` d'un thème, une liste `{ "match": "…", "say": "…" }`.
  Le générateur remplace `match` (mot ou expression entière, casse ignorée) par `say`, une orthographe que la voix prononce bien, avant de synthétiser.
  Le texte affiché ne change pas, ni la clé du fichier ; le validateur refuse une correction qui ne s'applique à aucun texte du thème.
  Le dictionnaire a le même champ, à la racine de `content/vocabulary.json`, mais il ne vaut que pour le mot dit seul : `match` est le mot entier, tel que l'écrit `en`, et ses phrases gardent leur fichier.
  Un mot dit seul perd parfois son « h » : la voix britannique disait « vospital ».
  Le mettre entre guillemets dans `say` suffit souvent à le rendre.

## Hors ligne

L'app, les thèmes et les index audio sont précachés ; les fichiers audio, non.

- **Audio d'un thème** : sur la page d'un thème à bord, « Disponible hors ligne » télécharge ses voix (`components/themes/OfflineAudio.vue`, `services/voice/offline.ts`).
  Il ne prend que le niveau joué par l'apprenant, sa voix et son indicatif, quel que soit l'onglet affiché.
  Une révision d'un mot d'un autre niveau, jamais écouté sur l'appareil, reste donc sans voix hors ligne, et le message le dit.
- **Audio du dictionnaire** : le même bouton, sur `/dictionnaire`, prend tous les mots et toutes leurs phrases, pour la voix du profil (`components/dictionary/OfflineDictionary.vue`).
  Cela fait 2 000 fichiers par voix, soit environ 16 Mo (16,3 Mo pour 1 992 d'entre eux, mesurés en production le 2026-12-28).
  Une recherche ou le carnet ne coupent pas le téléchargement ; quitter l'écran ou lancer un tirage l'arrête, et il reprend où il en était.
- **Audio absent** : `speak()` cherche le fichier dans le cache en même temps qu'il lance la lecture.
  Sans fichier et sans réseau, il échoue tout de suite, et l'app dit où télécharger l'audio (`components/voice/useAudioNotice.ts`).
  Un bouton le dit à chaque appui ; une lecture lancée par l'app, une fois par activité, qui continue ensuite.
  Le quiz d'écoute écrit alors le mot, sinon la question n'aurait pas de sens.
  La synthèse du navigateur n'est pas essayée : mesuré le 2026-12-28 sous Chromium et WebKit, une synthèse qui se tait sans erreur laissait 6 s de silence, sans message.
  C'est ce qui explique le mieux le silence constaté sur iPhone ; la raison pour laquelle iOS se tait n'est pas établie.
- **Réseau trompeur** : quand le navigateur se croit en ligne et qu'un fichier ne vient pas, l'app interroge le serveur, 2 s au plus.
  Sans réponse, elle se met hors ligne, et les lectures suivantes le savent d'emblée.
- **Deux gestes** : le premier demande au serveur la taille exacte de ce qui manque (`HEAD` sur chaque fichier), le second télécharge.
  Rien ne part tout seul.
  Au-delà de 250 fichiers, donc pour le dictionnaire, 100 fichiers répartis sur la liste donnent une estimation, annoncée par « environ ».
- **Taille** : de 0,6 à 1,5 Mo par thème, pour un niveau et une voix ; 1,1 Mo en moyenne.
  Mesuré le 2026-12-27 sur les 72 combinaisons des 12 thèmes sans indicatif, de 65 à 112 fichiers chacune.
  « Pilote de chasse » est le plus lourd : 0,9 Mo en débutant, 1,6 Mo en intermédiaire, 1,8 Mo en avancé, à peu près pareil pour les deux voix et les neuf indicatifs (fichiers de l'image `develop`).
- **Où** : les fichiers vont dans le cache `audio`, celui que le service worker lit déjà.
  La page les y range elle-même : cela marche aussi à la toute première visite, avant que le service worker ne prenne la main.
- **État** : ce que montre le bouton se relit toujours dans le cache.
  Une annulation ou une coupure garde les fichiers déjà arrivés, et la fois suivante ne prend que le reste.
- **Écran allumé** : `useScreenAwake(actif)` (`services/pwa/wakeLock.ts`) garde l'écran allumé pendant le vol d'une séance, une activité et l'exercice du dictionnaire.
  Il se branche comme `useMicHold`.
  Le verrou se relâche au bilan et en arrière-plan, et il est redemandé au retour si l'exercice continue.
- **Stockage durable** : l'app le demande (`navigator.storage.persist()`) à la fin d'une séance complète, jamais à l'ouverture.
  Sans lui, le navigateur peut effacer la base locale quand la place manque, et avec elle les actions pas encore envoyées.
  Les réglages affichent la place occupée (`navigator.storage.estimate()`), et si elle est protégée.
- Un navigateur sans ces API garde tout le reste : aucune ne lève d'erreur.
- **Micro** : il ne fait plus qu'enregistrer (voir « Micro hors ligne »).
- **Bandeau** (`OfflineIndicator`) : il est dans le flux, au-dessus de l'écran, et pousse le contenu vers le bas.
  Il ne recouvre donc ni la progression ni un bouton, texte agrandi compris ; il défile avec la page.
  Un écran plein cadre prend la place qui reste (`flex: 1`), pas toute la hauteur de l'appareil : sinon le bas de l'exercice sortirait de l'écran.

## Micro hors ligne

Hors ligne, personne ne peut vérifier la voix : ni notre serveur, ni celui du navigateur.
L'app le dit dès le départ, au lieu de laisser parler pour rien.

- **Le micro ne fait qu'enregistrer** : l'apprenant compare « Moi » et le modèle, puis touche « Je l'ai dit », un vrai bouton, présent dès le premier mot.
  Les points et les révisions suivent la règle habituelle de « Je l'ai dit » (`selfAssessed`).
- **Savoir qu'on est hors ligne** (`services/voice/network.ts`) : le navigateur prévient quand le réseau tombe.
  Il se trompe parfois dans l'autre sens, et se dit en ligne sur un réseau qui ne mène nulle part : un envoi au serveur qui échoue vaut donc aussi « hors ligne ».
- **Retour** : tant qu'un micro est affiché, l'app interroge `/api/health` au retour du réseau, puis toutes les 5 s.
  Dès que le serveur répond, la vérification revient, sans recharger ni attendre un essai réussi.
- **Réseau perdu pendant l'analyse** : l'enregistrement reste, et l'écran passe à la comparaison ; la tentative ne compte pas comme un échec.
- **Une tentative garde son mode jusqu'au bout** : le réseau qui revient pendant un enregistrement n'en fait pas une vérification.
- **Reconnaissance en panne, mais en ligne** (`networkError` : serveur en erreur, service de Google injoignable) : le micro reste actif, pour réessayer, et « Je l'ai dit » apparaît.
- **Sans « Je l'ai dit »** (la phrase la plus rapide mesure un temps au micro) : l'activité dit qu'elle demande le réseau, et propose de passer la phrase.

## Se réécouter

- Pendant l'écoute du micro, `MediaRecorder` enregistre aussi la voix (`services/voice/recorder.ts`).
  L'enregistrement reste en mémoire, dans une URL `blob:`, et il est libéré à la tentative suivante, à la phrase suivante ou en quittant l'activité.
  Avec la reconnaissance du navigateur, il ne quitte jamais le téléphone ; avec celle du serveur, ce même enregistrement part être transcrit (section suivante).
- La reconnaissance démarre d'abord, dans le geste (contrainte d'iOS) ; l'enregistrement suit, et le micro est relâché dès la fin de l'écoute.
- Avec la reconnaissance du navigateur, chaque fin de tentative coupe toutes les pistes du micro (`track.stop()`), sur réussite, échec, abandon ou butoir : si l'enregistreur n'émet pas `stop` dans la seconde, ses pistes sont coupées quand même.
  Avec celle du serveur, le flux du micro reste ouvert d'une tentative à l'autre (voir « Micro gardé ouvert ») ; seul l'enregistreur s'arrête.
- Un enregistrement dure 15 s au plus ; au-delà, le micro s'arrête et l'écran passe à la réécoute.
- Sur certains navigateurs mobiles, deux captures du micro en même temps peuvent se gêner.
  Si la reconnaissance signale un micro absent (`audio-capture`) pendant un enregistrement, l'app le note (`recordingConflict`) : le micro ne fait plus qu'enregistrer, et « Je l'ai dit » valide, jusqu'au rechargement.
  Même règle sans reconnaissance du tout (Firefox) : l'apprenant s'enregistre, se compare au modèle, puis touche « Je l'ai dit ».
  Une activité sans « Je l'ai dit » (`allowSaid` faux, la phrase la plus rapide) garde la reconnaissance : l'enregistrement seul n'y aurait aucune issue.

## Maintenir pour parler

Le micro se tient comme celui d'une messagerie vocale : on garde le doigt dessus pendant la phrase, on relâche pour l'envoyer (`MicButton`, voir [design-system.md](design-system.md#micbutton)).
C'est l'apprenant qui dit quand sa phrase est finie.
Sur iPhone, la fin de parole repérée au niveau sonore ne s'est jamais déclenchée (essai du 2026-12-21, iOS 27) : il fallait toucher le micro pour parler, puis encore pour envoyer.

- **Pointer Events** : l'appui capture le pointeur (`setPointerCapture`), et le relâcher arrive au bouton où que soit le doigt.
  `touch-action: none` empêche le défilement pendant l'appui.
- **Pas de sélection sur iPhone** : sur un doigt maintenu, iOS sélectionne le texte le plus proche du point d'appui, même quand le micro lui-même n'est pas sélectionnable (essai du 2026-12-21, iOS 27 : le libellé « Modèle », juste au-dessus, avec loupe et menu « Copier »).
  Le micro annule donc `touchstart`, par un écouteur non passif : iOS ne lance plus son geste.
  Les Pointer Events arrivent toujours ; seul le `click` de compatibilité disparaît, et il était déjà ignoré après un appui au doigt.
  Le menu contextuel est bloqué, et une sélection apparue malgré tout pendant l'appui est vidée.
  Les libellés de boutons et toute la zone du micro sont non sélectionnables (`user-select: none`, `-webkit-touch-callout: none`) ; la carte de l'activité Mots, un bouton qui porte le contenu, reste sélectionnable.
- **Appui court** (moins de 300 ms) : la capture continue après le relâcher, et c'est l'appui suivant qui envoie.
  Ce mode sert à qui ne peut pas maintenir le doigt ; le butoir de 10 s vaut dans les deux modes.
  Un relâcher avant que le micro capte fait de même : au premier usage, le doigt se lève pour autoriser le micro, et la tentative ne doit pas se perdre.
- **Annuler** : le doigt qui glisse à plus de 24 px du bouton fait afficher « Relâche pour annuler » ; le relâcher là abandonne la tentative, sans compter d'échec.
  Un appui interrompu par le système (`pointercancel`) annule aussi.
- **Clavier** : Espace ou Entrée maintenus font la même chose, Échap annule.
  Un `click` seul (lecteur d'écran, contrôle de sélection) bascule : un pour commencer, un pour envoyer.
- **Retour visuel** : le bouton grossit sous le doigt ; l'anneau autour suit le niveau de la voix (`services/voice/level.ts`), et pulse tant qu'aucune mesure n'arrive.
  Safari ne fait avancer un analyseur Web Audio que s'il mène à une sortie : la mesure passe par un gain à 0 relié aux haut-parleurs, qui ne joue rien.
  Avec la reconnaissance du navigateur, la jauge mesure le flux de l'enregistrement de « Moi » ; sans enregistrement, l'anneau pulse.
- **« Parle ! »** : le bouton ne change de couleur (lagon) et l'anneau n'apparaît qu'une fois que le micro capte vraiment : `audiostart` avec la reconnaissance du navigateur, enregistreur démarré avec celle du serveur.
  Avant, le bouton reste éteint, sans anneau, et dit « Une seconde… » : au premier appui, l'ouverture du micro prend jusqu'à une seconde sur iPhone, et ce qui est dit pendant ce temps se perd.
- **Libellés** : « Maintiens pour parler » au repos, « Une seconde… » puis « Parle ! » pendant l'appui (avec « Relâche pour envoyer. » en aide), « J'analyse… » pendant le jugement.

## Reconnaissance sur le serveur

Sur iPhone, la reconnaissance du navigateur n'écoute qu'une fois par page (voir plus bas).
L'app y envoie donc l'enregistrement de la phrase à son propre serveur, qui le transcrit avec Whisper, un modèle libre qui tourne en local.

- **Choix** (`services/voice/strategy.ts`) : en automatique, le serveur sur tout moteur WebKit (Safari, et tous les navigateurs d'iOS et d'iPadOS) et là où le navigateur n'a pas de reconnaissance (Firefox) ; la reconnaissance du navigateur ailleurs (Chrome sur Android et ordinateur, Edge).
  Le réglage « Reconnaissance de la voix » (automatique, navigateur, serveur) impose l'une ou l'autre ; un choix impossible sur ce navigateur cède la place à l'autre.
  Il vit sur l'appareil (`localStorage`), pas dans le profil : le bon choix dépend du navigateur, et un compte sert sur plusieurs appareils.
  L'écran dit où part la voix pour le mode réellement actif (`services/voice/privacy.ts`) : Google pour Chrome, Microsoft pour Edge, peut-être Apple pour WebKit, « l'éditeur de ton navigateur » pour les autres.
- **Écoute** (`services/voice/server-asr.ts`) : au plus un `getUserMedia`, celui de l'enregistreur ; l'enregistrement envoyé est aussi celui de « Moi ».
  Aucun quand le flux gardé est encore ouvert (section suivante).
  La capture dure tant que l'apprenant tient le micro ; le relâcher l'envoie (voir « Maintenir pour parler »), un butoir l'arrête au bout de 10 s.
  Le téléphone ne cherche pas la fin de la parole : la détection au niveau sonore, essayée d'abord, ne se déclenchait pas sur iPhone.
  Le contexte audio de la jauge est relancé dans le geste (iOS laisse muet un contexte créé hors geste).
  L'écran passe de « Je t'écoute… » à « J'analyse… » pendant l'envoi.
- **Repli** : serveur en erreur ou occupé, ou sans réponse en 15 s : « Je l'ai dit » apparaît tout de suite, comme quand le service de Chrome ne répond pas.
  Serveur injoignable : voir « Micro hors ligne ».
  Rien de reconnu (silence) compte comme un échec ordinaire.
- **Route** : `POST /api/asr` (voir [api.md](api.md#reconnaissance-vocale)), réservée aux comptes connectés.
  Le corps est l'audio brut : WebM/Opus (Chrome), MP4/AAC (Safari), Ogg/Opus (Firefox), 1 Mo et 15 s au plus.
  Le conteneur est imposé par le type déclaré, le codec vérifié sur une liste : FFmpeg ne devine jamais le format.
  20 requêtes par minute et par compte.
- **Modèle** : `base.en` de faster-whisper (CTranslate2), sur CPU, en int8, anglais imposé, `beam_size` à 5.
  Le filtre de voix Silero, fourni avec faster-whisper, retire le silence avant transcription : sans lui, Whisper invente un « Thank you. » sur un enregistrement muet.
  Le modèle se charge au premier appel, une fois par processus ; un exécuteur à un seul thread transcrit une requête à la fois, et quatre au plus attendent (au-delà, `503`).
  Une requête abandonnée par le client garde sa place jusqu'à la vraie fin de son travail : la mémoire reste bornée.
- **On ne souffle pas la phrase attendue au modèle** : ni `initial_prompt` ni mots favoris (`hotwords`).
  Whisper corrige volontiers vers ce qu'on lui suggère ; on veut entendre ce que l'apprenant a dit, pas ce qu'il devait dire.
  C'est aussi la condition d'une future analyse de prononciation.
- **Taille du modèle**, mesurée le 2026-12-21 sur une phrase de 2 s (« Excuse me, is this seat free? »), en WebM, avec 2 threads :

  | Modèle | Mémoire du processus | Transcription (PC) |
  |---|---|---|
  | `tiny.en` | 155 Mo | 0,3 s |
  | `base.en` | 190 Mo | 0,4 à 0,6 s |
  | `small.en` | 360 Mo | 1,7 à 1,9 s |

  `small.en` frôle la cible de 2 s par réponse et ne tient pas dans le conteneur actuel ; `tiny.en` se trompe plus sur une voix accentuée, ce qui est le cas de nos apprenants.
  Dans l'image, en CI, sous une limite de 512 Mo : 71 Mo au repos, jusqu'à 330 Mo pendant dix transcriptions de suite ; 1 s pour la première requête (chargement du modèle), 0,6 s ensuite.
  `ASR_MODEL` (au build : `--build-arg ASR_MODEL=small.en`) change de modèle.
- **Image** : `scripts/fetch_asr_model.py` télécharge le modèle à la construction, à une révision figée, et refuse une licence hors liste.
  La conversion de Systran (`Systran/faster-whisper-base.en`) est sous licence MIT, comme les poids d'origine d'OpenAI ; sa fiche est gardée à côté des poids (`/app/models/whisper`).
  En production, `HF_HUB_OFFLINE=1` : le serveur ne télécharge rien.
- **Vie privée** : l'audio est lu en mémoire, décodé depuis un tampon, puis oublié ; il n'est jamais écrit sur disque.
  Ni l'audio ni le texte reconnu ne passent dans les journaux du serveur (seule la ligne d'accès `POST /api/asr` y figure).
  Aucun service tiers n'entend la voix : le modèle tourne dans le conteneur.

## Dire la phrase

Un mot s'apprend dans sa phrase d'exemple, dans les thèmes comme dans le dictionnaire : l'apprenant dit la phrase, et le mot appris doit y être.
Le mot seul s'écoute, mais n'est ni demandé ni noté.
La règle est dans [`frontend/src/core/sentence.ts`](../frontend/src/core/sentence.ts) (`utterance`) ; la carte et le micro sont `SentenceCard` et `SentenceMic`, communs aux activités.
`SentenceText` écrit la phrase avec le mot appris mis en valeur.

| Exercice | Ce que l'apprenant dit au micro |
|---|---|
| Mots, Dictionnaire, quiz (les deux sens), shadowing, phrase la plus rapide, révision de la mission canapé | la phrase d'exemple, mot appris obligatoire |
| Dialogue à trous, scène jouée, quête | la réplique entière du dialogue |
| Chaîne question-réponse, chat de jeu | une réponse libre, jugée par mots-clés |

**Quand le « mot » est déjà une phrase**, il se dit seul.
La règle : `en` compte au moins trois mots écrits (« I'm sorry » n'en a que deux), et c'est, à la ponctuation près, une phrase entière de son exemple.
« I need a potion » se dit donc seul, car son exemple est « Help! I need a potion! ».
La carte ne montre alors pas l'exemple, et il n'y a pas de mot obligatoire : toute la phrase compte, à l'exigence choisie.
Aucun champ ne le dit dans le contenu : la règle suffit.

**Le mot appris dit seul** n'est pas accepté : la phrase entraîne mieux l'oral.
L'app répond « Oui pour « close call » ! Maintenant, dis toute la phrase. ».
L'essai ne compte pas comme un échec : ni pour la révision, ni pour le quiz inversé, ni pour le repli « Je l'ai dit ».
`matchUtterance` le reconnaît (`alone`), et `isMicFailure` porte la règle.
Un article devant le mot (« a close call »), un homophone et la forme apprise (« lip » pour « lips ») valent le mot seul.

### Ce qui manquait

Les règles sont dans [`frontend/src/core/missing.ts`](../frontend/src/core/missing.ts).
Elles valent pour toute phrase comparée mot à mot, refusée ou validée avec des défauts : exemple d'un mot, réplique de dialogue ou de quête.

- **Un ou deux mots qui se suivent** : le message les cite, comme la phrase les écrit (« they'd », jamais « they would »).
- **Davantage, ou des mots séparés** : « Il manquait une partie de la phrase. », et ces mots sont marqués dans la phrase affichée, en couleur et en pointillés (`MarkedText`).
  Le micro donne leurs places à l'activité (`v-model:missing`).
- **Rien de reconnu** : le message demande de réessayer, sans marquer toute la phrase.
- **Lecteur d'écran** : l'annonce du résultat cite les mots marqués, puisque la couleur ne s'entend pas.
- **Quiz inversé** : la phrase est à trouver (`secret`).
  Jusqu'à la bonne réponse, aucun message ne cite un de ses mots, et rien n'est marqué.

## Mot obligatoire

Le comparateur de phrases juge la phrase, avec l'exigence de prononciation choisie.
Seul, il laisserait passer « There is a long *dealing* today. » pour « There is a long *delay* today. » : un mot faux pèse peu dans une phrase.
`matchUtterance` reçoit donc aussi le mot obligatoire (`RequiredWord`, `core/match.ts`), et refuse la phrase s'il n'y est pas, quel que soit son score.

- **Ce qui vaut le mot** : la forme écrite dans la phrase, ses homophones (« see » pour « sea »), et le mot tel qu'on l'apprend (« lip » quand la phrase dit « lips »).
  Un homophone compte comme parfait ; le mot appris à la place de sa forme fléchie est un mot écorché, montré en couleur.
- **Ce qui ne suffit pas** : un mot ressemblant, même en exigence souple.
  L'exigence de prononciation joue sur le reste de la phrase.
- **À sa place** : le mot se cherche là où l'alignement l'attend, pas n'importe où dans la phrase.
  La façon de couper les mots ne compte pas (« round about » pour « roundabout »).
  Dit tel quel, le mot garde sa place même si un voisin est écorché (« These sea is calm » pour « The sea is calm »).
- **Message** : « J'ai entendu « dealing » à la place de « delay ». »
  Ce qui a été entendu à la place est la suite de mots entre les voisins du mot obligatoire.
  Quand rien n'y répond, ou qu'une tout autre phrase a été dite, le message est « Je n'ai pas entendu « delay ». ».
- **Plusieurs alternatives** (reconnaissance du navigateur) : une alternative qui valide la phrase passe devant les autres.
- **Où est le mot** : `form` et `homophones`, dans le contenu (voir [Format](#format)).
  Un test vérifie chaque mot du dictionnaire et de chaque thème : la phrase telle quelle est parfaite, et la phrase sans son mot est refusée.
  Dans les thèmes, `python scripts/build_vocabulary.py themes` écrit les homophones et les autres écritures ; la commande se relance sans risque.

Pourquoi la phrase, et plus le mot seul : Whisper est entraîné sur des phrases, et invente volontiers la suite d'un mot isolé.
Un jugement propre au mot isolé (marge face à ses voisins par le son, BIZ-041) avait de bons chiffres au banc, mais n'a pas aidé sur un vrai iPhone : « delay » y était entendu « dealing ».
Un mot seul pousse aussi à exagérer les syllabes.
Il a été retiré avec le paramètre `word` de `POST /api/asr` ; une ancienne version de l'app qui l'envoie encore reçoit la simple transcription, et la juge comme avant.

### Mesures

Mesures du 2026-12-22, avec `scripts/bench_sentences.py`, sur la part de mots gardée hors des réglages (493 mots), en % :

| Voix | Exigence | Phrase juste refusée, sans mot obligatoire | avec | Mot faux accepté, sans mot obligatoire | avec |
|---|---|---|---|---|---|
| Propre | souple | 0,1 | 2,3 | 98,7 | 28,3 |
| Propre | **normale** | **0,3** | **2,4** | **92,2** | **28,3** |
| Propre | stricte | 1,9 | 3,3 | 75,9 | 27,8 |
| Bruit et bande du téléphone | souple | 4,7 | 14,3 | 86,1 | 38,0 |
| Bruit et bande du téléphone | **normale** | **11,4** | **17,5** | **69,1** | **37,2** |
| Bruit et bande du téléphone | stricte | 16,9 | 20,9 | 53,5 | 34,8 |
| Accent français | souple | 0,8 | 6,5 | 95,7 | 41,7 |
| Accent français | **normale** | **2,6** | **7,3** | **83,9** | **41,3** |
| Accent français | stricte | 6,7 | 9,5 | 63,0 | 39,6 |

« Phrase juste refusée » porte sur 986 prises (493 avec l'accent), « mot faux accepté » sur 460 (230 avec l'accent).
Un mot faux est un piège d'un francophone (« sink » pour « think »), un mot voisin, ou un oubli.

- **Ces chiffres ne prédisent pas ce que donnera un vrai francophone** : toutes les voix sont synthétiques (Kokoro), même l'accent, une voix française qui lit des phonèmes anglais.
  Le banc du mot isolé avait de bons chiffres, et n'a pas aidé sur un vrai téléphone.
- **Ce qui reste accepté à tort** : Whisper corrige de lui-même le mot d'après la phrase.
  « I sink it's a good idea. » s'écrit « I think it's a good idea. », et le comparateur ne peut pas le voir.
  En exigence normale, avec des voix propres, 41 % des pièges passent ainsi, contre 6 % des mots voisins et aucun oubli.
- **Avec du bruit**, les refus viennent surtout de mots mal entendus : la qualité de la prise compte plus que le jugement.
- **Autres écritures** : vingt mots en ont reçu avant de lire la part de test, et comptent dans le tableau.
  Les unes viennent des erreurs de la part de réglage (« let me » pour « lemme »), les autres sont écrites par analogie (« want to » pour « wanna »).
  Trois autres mots, une écriture de « brekkie » et un correctif (« you all » pour « y'all ») sont venus de la lecture de cette part de test, une fois mesurée.
  « nosey » et « pricy » viennent de la revue de code.
  Avec eux, le refus en voix propre et exigence normale passe de 2,4 à 1,7 ; le tableau garde 2,4.

**Les thèmes**, mesurés le même jour avec `--deck themes` : la part de phrases justes refusées, en %, sur 1 274 prises avec les voix propres (deux voix) et 637 avec l'accent.
« Automatique » est l'exigence par défaut de chaque niveau : souple en débutant, normale en intermédiaire, stricte en avancé.

| Thème | Voix propre, automatique | Voix propre, normale | Accent français, automatique | Accent français, normale |
|---|---|---|---|---|
| Pilote de chasse | 6,9 | 5,2 | 17,2 | 13,8 |
| Se déplacer en ville | 4,2 | 4,2 | 12,5 | 12,5 |
| Courses et santé | 3,1 | 1,0 | 8,3 | 8,3 |
| Diablo 4 en coop | 3,0 | 3,0 | 12,0 | 8,0 |
| Soirée jeux de société | 2,1 | 1,0 | 8,3 | 10,4 |
| Premier rendez-vous | 2,1 | 2,1 | 6,4 | 8,5 |
| Survie zombie | 2,1 | 2,1 | 6,2 | 8,3 |
| Voyage : aéroport et hôtel | 1,9 | 0,9 | 7,4 | 7,4 |
| Sport : salle, boxe, danse, gym | 1,1 | 0,0 | 8,7 | 6,5 |
| Enquête au manoir | 0,0 | 0,0 | 6,4 | 6,4 |
| Restaurant et café | 0,0 | 0,0 | 6,1 | 6,1 |
| Faire connaissance | 0,0 | 0,0 | 4,2 | 6,2 |
| K-dramas : émotions et relations | 0,0 | 0,0 | 2,2 | 0,0 |
| **Tous les thèmes** | **2,1** | **1,6** | **8,3** | **8,0** |

- Avec les voix propres et l'exigence automatique, le mot obligatoire compte pour la moitié des refus : la phrase seule en donnerait 1,1 % (4,4 % avec l'accent).
- Le thème « Pilote de chasse » est le plus refusé : Whisper écrit mal les indicatifs, les chiffres radio et les mots de brevity.
  Le détail des phrases est dans le ticket [BIZ-043](../.backlog/DICO/tickets/06-themes-dire-la-phrase.md).
- Deux corrections sont venues de la lecture de ces refus : « $10 » se lit « ten dollars », et « Juliet » vaut « Juliett ».
  Avec elles, le refus en voix propre passe de 2,1 à 1,8 en automatique, et de 1,6 à 1,4 en normale ; l'accent ne change pas.
  Depuis la revue, neuf expressions de deux mots (« I'm sorry ») se disent dans leur phrase : en normale avec l'accent, le refus passe de 8,0 à 8,2.
  Le tableau garde les chiffres d'avant.
- **Shadowing et activités bonus** : l'option `--alone` mesure le mot ou l'expression sans sa phrase, et le rapport a une ligne par exercice.
  Pour les textes que le shadowing peut tirer, en automatique, dire la phrase au lieu de l'expression fait passer le refus de 2,8 à 1,8 en voix propre, et de 13,4 à 8,8 avec l'accent.
  Le détail est dans le ticket [BIZ-044](../.backlog/DICO/tickets/07-shadowing-dire-la-phrase.md).

## Micro gardé ouvert

Sur iPhone, rouvrir le micro à chaque tentative faisait perdre le début de la phrase : mesuré sur `/diag-micro` (iOS 27, 2026-12-21), 0,95 s entre l'appui et `audiostart` au premier essai, environ 0,4 s ensuite.

- **Avec la reconnaissance du serveur**, le flux du micro reste ouvert pendant tout un exercice (`retainMic`, `services/voice/recorder.ts`).
  Il s'ouvre au premier appui, pas avant : pas de témoin d'enregistrement tant que l'apprenant n'a rien demandé.
  Chaque tentative démarre un enregistreur sur ce flux déjà ouvert : le micro capte dès l'appui.
- **Fermeture** : chaque `MicButton` monté retient le flux ; le dernier démonté le coupe.
  Les pages qui jouent des activités le retiennent aussi (`useMicHold`, `components/voice/useMicHold.ts`) : `PlayView` jusqu'au bilan de l'activité, `SessionView` pendant tout le vol, sauf dans une séance sans micro.
  Un micro qui disparaît entre deux étapes (réplique de l'autre personnage, activité suivante de la séance, manche suivante) ne coupe donc plus le flux.
  Le flux se coupe au bilan, ou quand on quitte la page.
  L'app passée en arrière-plan (`visibilitychange`) ou la page quittée (`pagehide`) le coupent aussi ; l'appui suivant le rouvre.
  Un flux coupé ou rendu muet par le système (appel, autre app) est rouvert à l'appui suivant.
- **Pas d'étape avant le micro** : une activité montre le micro directement, prêt à être maintenu, jamais derrière un bouton « À toi ».
  Quand l'activité passe au mot suivant, elle garde le même `MicButton` et le remet au départ (`reset`, ou une nouvelle `expected`), sans le recréer.
- **Avec la reconnaissance du navigateur** (Chrome Android, ordinateur), rien ne change : les pistes se coupent à chaque fin de tentative, ce qui protège du bug WebKit, et le flux gardé est coupé si un réglage change en cours d'exercice.
- **Risque à vérifier sur iPhone** : tant qu'un flux micro est ouvert, iOS passe la session audio en lecture et enregistrement.
  Il peut alors envoyer la lecture vers l'écouteur du haut, ou baisser le volume de « Modèle » et des voix.
  `navigator.audioSession.type` (Safari 16.4+) n'est pas réglé : rien ne garantit qu'il évite ce basculement, et on ne règle pas à l'aveugle ce qu'on ne peut pas mesurer.
  Si le défaut se voit, la parade est de couper le flux gardé avant chaque lecture : le micro se rouvre au prochain appui, en 0,4 s.

## Réglages du micro

L'app ouvre le micro avec `getUserMedia({ audio: true })`, sans réglage.
La page `/diag-micro` compare cinq prises de la même phrase, avec et sans chaque traitement (`services/voice/mic-compare.ts`).
Chaque prise se réécoute, et montre les réglages appliqués (`track.getSettings()`), la durée, le format, le débit et ce que Whisper a compris.

Ce que ces options font dans WebKit, lu le 2026-12-22 :

| Option | Sur iOS | Source |
|---|---|---|
| `echoCancellation` | Prise en charge, active par défaut. Active, la capture passe par l'unité audio d'Apple pour la voix (`VoiceProcessingIO`) ; à `false`, par l'unité ordinaire (`RemoteIO`). | [`CoreAudioCaptureUnit.cpp`](https://github.com/WebKit/WebKit/blob/5cfe7f7be963eba1e9d567ddf9a27c41b480daae/Source/WebCore/platform/mediastream/cocoa/CoreAudioCaptureUnit.cpp), [`BaseAudioCaptureUnit.h`](https://github.com/WebKit/WebKit/blob/5cfe7f7be963eba1e9d567ddf9a27c41b480daae/Source/WebCore/platform/mediastream/cocoa/BaseAudioCaptureUnit.h) |
| `autoGainControl` | Ignorée : la demande est ouverte depuis 2019. Couper l'écho coupe aussi le volume automatique. | [bug 204444](https://bugs.webkit.org/show_bug.cgi?id=204444), [bug 179411, commentaire 19](https://bugs.webkit.org/show_bug.cgi?id=179411#c19) |
| `noiseSuppression` | Ignorée : absente des contraintes connues de WebKit. | [`RealtimeMediaSourceSupportedConstraints.h`](https://github.com/WebKit/WebKit/blob/5cfe7f7be963eba1e9d567ddf9a27c41b480daae/Source/WebCore/platform/mediastream/RealtimeMediaSourceSupportedConstraints.h), [tables de MDN](https://github.com/mdn/browser-compat-data/blob/main/api/MediaStreamTrack.json) |

Sur iPhone, les cinq prises se ramènent donc à deux sons : avec ou sans le traitement de la voix.
La page montre « non réglable » pour les deux options ignorées.

À confirmer sur iPhone :

- le son est-il plus naturel sans traitement, et Whisper comprend-il mieux ;
- le niveau n'est-il pas trop faible sans volume automatique ;
- la lecture sort-elle toujours par le haut-parleur, avec le même volume.

## Limites connues des navigateurs

- **Chrome Android** (cible principale) : synthèse et reconnaissance disponibles.
  La reconnaissance envoie l'audio aux serveurs de Google et demande du réseau : hors ligne, le repli « Je l'ai dit » prend le relais.
- **iOS Safari** : `webkitSpeechRecognition` existe depuis iOS 14.5 mais reste instable ; la synthèse fonctionne.
  Depuis iOS 27, une seconde écoute devient souvent sourde : `start` et `audiostart` arrivent, puis plus rien, ni texte ni erreur ([bug WebKit 321436](https://bugs.webkit.org/show_bug.cgi?id=321436), ouvert, sans réponse d'Apple au 2026-12-21).
  Ses rapporteurs l'attribuent à une écoute coupée (`stop()`, `abort()`), à une voix de synthèse jouée entre deux écoutes, ou à rien de visible ; seul quitter Safari, ou attendre une à deux minutes, le remet en état.
  L'app réduit les causes connues (pas de chevauchement, pas de coupure à la fin de la parole, lecture arrêtée avant le micro) sans pouvoir garantir la correction : c'est un défaut du navigateur.
  Mesuré sur iOS 18.7, Safari comme Firefox : la 1re écoute marche, les suivantes restent sourdes, même sans audio joué ni piste ouverte.
  En automatique, l'app passe donc par le serveur sur tout moteur WebKit.
- **Diagnostic** : la page `/diag-micro` (tout compte connecté, lien dans « Voix et micro ») lance des essais à la demande.
  Deux écoutes de suite ; une écoute après un fichier audio ; une avec l'enregistreur puis une sans ; trois sur le même mot ; trois par le serveur, avec la durée de l'aller-retour de chaque envoi.
  Les essais d'écoute passent par la reconnaissance du navigateur, quel que soit le réglage ; seul l'essai « serveur » passe par le serveur.
  Deux essais de plus servent à comparer : l'ancienne coupure à la fin de la parole, et une voix muette (volume 0) avant chaque écoute, contournement proposé sur le bug WebKit.
  Chaque étape part d'un geste, comme dans l'app ; le journal horodaté montre chaque événement de la reconnaissance (`start`, `audiostart`, `soundstart`, `speechstart`, `result` avec son texte, `error` avec son code, `end`) et les pistes du micro ouvertes.
  Un verdict ✅ / ❌ par essai s'affiche en tête, et « Copier le journal » prend le tout, navigateur compris.
- **Firefox** : pas de reconnaissance vocale (l'app passe par le serveur) ; synthèse disponible.
- Synthèse et reconnaissance se déclenchent toujours depuis un geste de l'utilisateur (contrainte des navigateurs mobiles).

## Activités

Les activités vivent dans `frontend/src/activities/` : `WordCards`, `ListeningQuiz` (et sa variante `reverse`), `GapDialogue`, `PlayScene`.
Les activités bonus de voix sont dans `frontend/src/activities/bonus/` : `SpeedPhrase`, `Shadowing`, `QuestionChain`.
Chacune reçoit son thème (et son dialogue), émet `progress(étape, total)` pour la barre d'étapes, et `done({ summary })` à la fin : la séance les enchaîne.
Leurs règles de réponse vivent dans `core/answers.ts` : `spokenAnswerOk` (réponse orale juste) et `quizQuestions` (tirage des propositions).
Chacune se termine par une production orale, et chaque texte français passe par `accorder` selon le genre du profil.

- Route de lancement autonome : `/play/:themeId/:activity`, avec `activity` parmi `words`, `quiz`, `quiz-reverse`, `gaps`, `scene`, et `?dialogue=<id>` pour `gaps` et `scene` (par défaut, la première scène du thème ; une quête est refusée).
  Les activités bonus côté jeu y passent aussi : `couch` (mission canapé), `chat` avec `?chat=<id>` (par défaut, le premier chat du thème) et `quest` avec `?dialogue=<id>` (par défaut, la première quête).
  Un thème sans ce contenu affiche un refus ; la page du thème ne montre le lien que si le contenu existe.
  L'écran `PlayView` montre à la fin le bilan, l'XP gagnée (écart de `xp.total` entre le début et la fin) et un tampon.
- **Mots** : la carte montre le mot, sa phrase et leurs traductions, et c'est la phrase qui se dit (voir [Dire la phrase](#dire-la-phrase)).
  Sous la carte, « La phrase », « Lentement », puis le micro, prêt à être maintenu ; après une réponse, « Mot suivant » prend la place du micro.
  Un mot réussi au micro ou par « Je l'ai dit » produit `word_said` ; un échec au micro ne produit rien.
  En révision (`review`), chaque mot produit un `word_reviewed`, réussi seulement s'il est passé sans échec au micro.
  Un paquet peut aussi mêler les deux : `reviewIds` désigne alors les mots en révision (exercice [Dictionnaire](#tirage)).
  Le slot `card-action` pose un bouton sur la carte : l'étoile du [carnet](#carnet), dans cet exercice seulement.
- **Quiz d'écoute** : il interroge les mots reçus (`words`), sinon `count` mots tirés du thème.
  `quizId` vaut `listening`, ou `listening-reverse` pour la variante inverse ; `questionId` est l'identifiant du mot.
  Les quatre propositions sont des sens différents une fois accordés, tous tirés du thème.
  La question porte sur le mot seul, à l'écoute : c'est le but de l'exercice.
  Le quiz finit par un mot à dire dans sa phrase (le premier raté, sinon le dernier), avec la carte de l'activité Mots, puis `quiz_completed`.
  En variante inverse, l'écran montre le sens français et la phrase anglaise, avec un trou à la place du mot ; l'apprenant dit la phrase entière.
  Un mot que rien ne laisse deviner reste visible (`cloze`) : « ___ her ___ », pour « to give someone a ride ».
  Le trou a toujours la même largeur, et la traduction de la phrase ne vient qu'après la réponse, car elle contient parfois le mot anglais (« Magnum »).
  Une expression qui se dit seule n'a que son sens français : il n'y a pas de phrase autour.
  Le tirage évite les mots que leur traduction donne (« bus », `givesAway`), sauf si le niveau n'en a pas assez d'autres.
  En variante inverse, une réponse est juste si elle passe au micro sans échec, ou par « Je l'ai dit » sans échec ni silence préalable : un silence ne montre pas que l'apprenant connaissait la réponse (`claimedAnswerOk`).
  Un silence n'enlève rien à une phrase validée ensuite au micro, et une panne (réseau, micro refusé) n'est pas un silence.
  `done` rend aussi les mots ratés (`missed`) : lancé depuis un thème, le bilan propose « Revoir les mots ratés », l'activité Mots avec ces mots-là (`?words=id1,id2`).
- **Dialogue à trous** : la banque montre chaque texte de trou une fois, avec le nombre d'exemplaires restants ; un trou juste ne se vide plus.
  `dialogue_completed` part quand tout est juste, puis l'apprenant relit ses répliques au micro.
- **Joue la scène** : l'app lit l'autre rôle (sans synthèse vocale, elle laisse le temps de lire) et enchaîne seule ; seul le micro demande un geste, sauf sur un embranchement où l'apprenant touche la réplique choisie.
  `scene_played` part à la fin du parcours.
- **Phrase la plus rapide** (`speed`) : série de 5 phrases d'exemple, mot appris obligatoire ; « Go ! » affiche la phrase et lance le chrono, qui s'arrête quand le micro valide la phrase (un essai raté ne l'arrête pas).
  Le temps comprend donc le geste sur le micro et l'analyse du navigateur : il compare une phrase à elle-même.
  Les records d'avant BIZ-044, faits sur l'expression seule, restent dans l'écran Progrès sous leur propre texte ; la phrase d'exemple repart sans record.
  `sprint_said` ne part que d'une validation au micro, sans « Je l'ai dit », et seulement pour un temps crédible ; `sprint_completed` part à la fin d'une série qui compte au moins une phrase validée.
  Sans reconnaissance vocale, `/play/:themeId/speed` refuse de se lancer et la page du thème n'en montre pas le lien.
- **Shadowing** (`shadowing`) : 3 mots (des expressions d'abord), chacun répété dans sa phrase d'exemple, avec la carte et le micro de l'activité Mots.
  La carte n'a pas les boutons qui lisent le mot seul, et « Passer cette phrase » est au-dessus d'elle, pour laisser la phrase visible au-dessus du micro.
  Pour chaque phrase, l'app la lit lentement puis normalement, sans geste ; seul le passage final demande le micro (ou « Je l'ai dit », noté `selfAssessed`).
  `shadowing_completed` part à chaque phrase ; « Passer cette phrase » l'enregistre avec `ok: false`.
  Sans synthèse vocale, les deux premiers passages sont sautés, la phrase reste à l'écran.
- **Chaîne question-réponse** (`chain`, `?chain=<id>`, par défaut la première du thème) : l'app lit la question, l'apprenant répond librement ; les mots-clés décident (`core/bonus/chain.ts`).
  Après un échec la réponse modèle s'affiche ; « Je l'ai dit » avance sans vérifier.
  `chain_completed` part à la dernière réponse.

Activités bonus côté jeu, dans `frontend/src/activities/bonus/` (règles des contenus dans [Activités bonus](#activités-bonus)) :

- **Mission canapé** (`CouchMission`) : la carte du jour (`drawCouchCard`) se tire au lancement, puis l'apprenant dit chaque expression une fois, dans sa phrase d'exemple (micro ou « Je l'ai dit »).
  La carte, elle, ne montre que les expressions : c'est à lui de les placer dans ses propres phrases.
  Pendant l'activité à deux, la carte reste à l'écran et l'API Wake Lock garde l'écran allumé quand le navigateur la fournit ; le verrou est redemandé au retour au premier plan.
  À la fin, le partenaire coche les phrases entendues : `couch_completed` avec les mots cochés, même si aucun.
  Une mission déjà comptée aujourd'hui se rejoue, avec un avertissement : elle ne rapporte plus d'XP.
- **Chat de jeu** (`GameChat`) : avant de rejoindre le groupe, le jargon du thème s'affiche avec sa forme longue.
  Pendant le délai d'un message, « IronMoose écrit… » s'affiche ; le message arrive, l'app le lit, et le jargon y est souligné avec sa forme longue.
  La réponse reconnue (mots-clés) s'affiche comme message de l'apprenant ; avec « Je l'ai dit », c'est la réponse modèle.
  `chat_completed` à la fin, avec `selfAssessed` si une réponse est passée par « Je l'ai dit ».
- **Quête** (`RpgQuest`) : le personnage parle dans une boîte de dialogue, puis la roue montre trois répliques.
  Le micro départage (`pickChoice`) ; en cas de doute, seules les deux plus proches se touchent, ou l'apprenant redit.
  Avec « Je l'ai dit », la roue se touche.
  La fin atteinte s'affiche avec son nom, nouvelle ou déjà connue, et le compte des fins découvertes ; `quest_completed` porte la ligne de fin.

### Donner sa langue au chat

« Je donne ma langue au chat » (`GiveUpButton`) sort des activités où, sans la réponse, on resterait coincé.
Il est là dès le début, avec ou sans micro, et ne fait jamais échouer toute l'activité.

- **Quiz inversé** : l'écran montre le mot, sa prononciation, la phrase d'exemple et sa traduction, et permet de les écouter.
  La question est perdue (`ok: false`, `givenUp: true`), le quiz continue, et le mot part dans les révisions du jour.
  Une réponse fausse sans abandon ne touche pas aux révisions.
- **Dialogue à trous** : les trous qui restent se remplissent et les traductions s'affichent, puis l'apprenant relit ses répliques.
  `dialogue_completed` ne part pas : pas d'XP, et le dialogue reste à faire.
  `done` porte alors `unfinished`, et le bilan ne félicite pas.
- **Chaîne question-réponse** : la réponse modèle s'affiche, sans rien coûter, comme après une réponse refusée.

Les autres activités n'en ont pas besoin : la phrase à dire y est affichée, ou une réponse au hasard suffit pour avancer.

### Continuer un thème

La page d'un thème conseille une activité et montre l'avancement de chacune.
Tout se calcule dans `core/theme-progress.ts`, fonctions pures et testées ; `ThemeView` n'a aucune règle de jeu.

- `themeProgress(thème, mots, journal)` : « nouveau », « en cours » ou « fait » pour chaque activité du niveau affiché, avec un chiffre quand il existe (mots dits, meilleur score d'un quiz, fins d'une quête).
  Un événement de quiz ne porte pas son niveau : c'est celui de la dernière question répondue qui compte.
  Un quiz de moins de 5 questions, comme la fin d'une séance, laisse le quiz « en cours ».
  Un dialogue est fait quand sa scène a été jouée, et en cours quand seuls ses trous sont remplis.
  Le Défi à deux n'a pas d'avancement : le journal n'en garde pas le niveau.
- `nextActivity` : dans l'ordre, les mots jamais dits, le quiz, le quiz inversé, chaque dialogue (ses trous, puis sa scène), et enfin les révisions dues.
  Les bonus ne se conseillent pas.
  Quand il ne reste rien, la page dit « Tout est fait à ce niveau ».
- L'activité Mots tire 5 mots par manche (`wordsToSay`) : les jamais dits d'abord, dans l'ordre du thème, puis ceux dits il y a le plus longtemps, d'après le journal.
  `?review=1` prend à la place les mots à revoir de ce niveau (`dueWords`, 8 au plus) ; sans mot à revoir, la manche est ordinaire.

## Parcours d'accueil

Un compte neuf passe par `/bienvenue` (`WelcomeView`) avant son premier accueil : prénom et accord des titres, niveau, un à trois thèmes, essai du micro, puis la première séance.

- **Compte neuf** : le profil n'a jamais été modifié (`updatedAt` à sa valeur d'origine, 1970), et c'est le serveur qui l'a dit (`profile.untouched`).
  Un profil lu dans le cache ne suffit pas : le compte a pu servir sur un autre appareil depuis.
- **Entrée** : la garde du routeur renvoie `home` vers `welcome` pour un compte neuf, et `welcome` vers `home` pour les autres.
  Au démarrage, l'accueil s'affiche avant l'arrivée du profil ; `leadNewcomers` le remplace alors par le parcours.
  Une autre adresse ouverte directement n'est pas détournée.
- **Enregistrement** : chaque étape écrit dans le profil par `save`, sans attendre le réseau.
  La toute première écriture relit d'abord le profil (2 secondes au plus) : s'il a été réglé entre-temps sur un autre appareil, le parcours s'efface au lieu de l'écraser.
  Le profil est donc modifié dès la première étape : fermer l'app en route, ou toucher « Plus tard », termine le parcours pour de bon.
- **Étape** : elle est dans l'adresse (`?etape=2`), et le bouton retour du téléphone revient d'une étape.
- **Micro** : la demande d'autorisation part d'un bouton, par le même `startRecording` que les exercices ; l'essai utilise `MicButton`.
  L'essai n'écrit rien dans le journal.
- **Indicatif** : le parcours n'en parle pas ; la page « Pilote de chasse » le propose à sa première ouverture, même si le thème a été mis à bord ici.

## Séance de 10 minutes

Composée automatiquement par `buildSession` (`frontend/src/core/session.ts`), dans cet ordre :

1. Révisions dues (8 mots au plus), une étape par thème, les plus en retard d'abord.
2. 3 à 5 mots nouveaux d'un thème actif, pris dans son niveau joué, dans l'ordre (moins s'il ne lui en reste pas 3).
3. Un quiz d'écoute sur ces mots : 4 questions au moins, complétées par les mots vus il y a le plus longtemps, puis par d'autres mots neufs du thème.
4. Un dialogue à trous ou une scène jouée : une scène du thème (jamais une quête), le mode tiré au sort ; une scène sans trou se joue.
5. Une production orale finale : le quiz inverse sur 3 des mots nouveaux, ou des mots du quiz quand il n'y en a pas (l'apprenant voit le français et dit l'anglais).
   Un mot que sa traduction donne (« bus ») n'y passe que faute d'autres : des mots déjà vus le remplacent.

- Les étapes 2 à 5 restent dans le niveau joué du thème (voir [Niveaux](#niveaux)) ; `SessionPlan.level` le donne.
  Les révisions portent sur tous les niveaux.
- Le thème est tiré parmi les thèmes actifs qui ont encore des mots jamais dits à leur niveau joué.
  Quand tous sont épuisés, la séance saute l'étape 2 et fait travailler les mots les plus anciens.
  Sans thème actif, la séance est vide et l'écran invite à en choisir un.
- Chaque étape a une durée estimée (révision 20 s par mot, mot nouveau 45 s, question 15 s plus 20 s pour le mot final du quiz, dialogue 150 s, production finale 20 s par mot).
  Au-delà de 10 minutes, la séance retire des mots nouveaux (jusqu'à 3), puis des révisions.
- Le tirage dépend d'une graine : l'écran en prend une neuve à chaque ouverture, pour varier le dialogue.
- L'écran `/session` montre le programme, puis enchaîne les activités sous une barre de progression façon vol (départ, une encoche par étape, l'avion avance aussi dans l'étape).
  Le programme est figé au départ : les révisions faites en route ne le recomposent pas.
- Chaque activité enregistre ses événements : quitter en route ne perd rien.
  Avant toute action, la croix ramène à l'accueil ; ensuite, elle ouvre une feuille : « Mettre en pause » ou « Abandonner ».
  « Abandonner » oublie la séance et montre le bilan de ce qui est fait, sans `session_completed`.
- Le bilan (`sessionReport`) compare l'état d'avant la séance (les événements antérieurs au départ) à l'état d'après, calculés tous deux sur le jour du départ : XP gagnée qui défile, niveau et nouveau titre, tampons obtenus, série, mots dits, missions avancées.
  `stepXp` donne l'XP de chaque étape, et celle de l'étape en cours quand la séance s'arrête avant la fin.
  `session_completed` part quand toutes les étapes sont faites.
- Quitter le bilan installe une nouvelle version de l'app si elle attend : c'est le moment calme prévu par le service worker.

### Reprendre une séance

- Une séance commencée se garde sur l'appareil à chaque action écrite au journal, à chaque étape finie et à chaque passage en arrière-plan.
  Un appel, un rechargement ou une page tuée ne la perdent donc pas.
- `SavedSession` (`core/session.ts`) contient le programme figé, le bilan des étapes finies, l'indicatif du départ, le choix « sans micro » et les moments joués.
  Aucun événement n'y est : ils sont au journal.
- Elle vit dans `localStorage`, sous une clé par compte (`accountKey` du store `auth`, `services/savedSession.ts`) : l'écriture y est immédiate, donc sûre quand la page se ferme.
  Un autre compte du même téléphone ne la voit pas, et elle ne passe pas d'un appareil à l'autre.
- L'accueil et l'écran du programme proposent « Reprendre ma séance » (`components/session/ResumeSession.vue`), qui mène à `/session?reprise=1`.
  Il n'y a qu'une séance gardée par compte : une nouvelle séance remplace celle en pause dès sa première action.
  Tous les chemins vers une nouvelle séance passent par « Embarquer », sur l'écran du programme : avec une séance en pause, ce bouton ouvre une feuille, « Reprendre ma séance », « Commencer une nouvelle séance » ou « Annuler ».
  Sans séance en pause, il part tout de suite.
  Tant qu'une séance attend, « Reprendre » est le bouton principal de ces deux écrans, et celui d'une nouvelle séance passe en secondaire.
- La reprise repart du début de l'étape atteinte, avec les mêmes mots : ils sont dans le programme figé, pas retirés du journal.
  Ce qui est refait ne rapporte rien de plus : chaque gain a une clé par jour (voir [Gamification](#gamification)).
- `resumeSession` décide ce qui peut reprendre :
  - passé minuit dans le fuseau du profil, la séance est oubliée, et la feuille ne propose plus la pause ;
  - les étapes à venir d'un thème retiré, du catalogue ou des thèmes à bord, tombent ; de même les mots et les dialogues disparus ;
  - un niveau ou un indicatif changé entre-temps attend la séance suivante ;
  - s'il ne reste rien à jouer, la séance est oubliée.
- Le bilan additionne les moments joués (`sessionReportOver`, `xpDuring`) : l'XP gagnée ailleurs pendant la pause n'est pas à la séance.

### Séance sans micro

- « Je ne peux pas parler », sur l'écran du programme, vaut pour cette séance seulement, pause comprise ; ce n'est pas un réglage du profil.
  Il peut aussi se choisir sur cet écran juste avant de reprendre une séance commencée au micro.
- L'écran l'annonce avec `provideSilentMode`, et chaque `MicButton` en dessous le lit : il fait écouter la phrase, puis « Je l'ai dit » prend la place du micro.
  Rien n'appelle `getUserMedia` ni la reconnaissance du navigateur.
- Les points suivent la règle de « Je l'ai dit » : même XP, et les mots dits ou révisés portent `selfAssessed`.
