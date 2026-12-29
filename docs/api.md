# API du backend

Toutes les routes sont sous `/api`, en JSON avec des clés en camelCase.
Avec `SWAGGER_ENABLED=true` (ou `DEBUG=true`), la documentation interactive est sur `/api/docs`.

## Session

La connexion pose un cookie `__Host-bp_session` : httpOnly, `Secure`, `SameSite=Lax`, valable 90 jours.
Sans HTTPS (`COOKIE_SECURE=false`), il s'appelle `bp_session`.
Il porte un JWT signé avec `JWT_SECRET_KEY`.
Quand il lui reste moins de 60 jours, toute requête authentifiée le réémet pour 90 jours : on ne retape pas son mot de passe tant qu'on revient.

Sans cookie, ou avec un cookie altéré, expiré ou révoqué, les routes protégées répondent 401.
Une route admin appelée par un compte `learner` répond 403.

Une session ouverte avant ce changement de nom, sous `bp_session`, reste valable et reçoit le nouveau nom à sa première requête ([détails](architecture.md#session)).

Un envoi (`POST`, `PUT`, `PATCH`, `DELETE`) dont l'en-tête `Origin` désigne un autre site répond 403, sauf si ce site est dans `CORS_ALLOWED_ORIGINS`.
Sans `Origin` (un script, `curl`), il passe.

La déconnexion efface le cookie de l'appareil seulement : une copie de ce cookie reste valable.
Une réinitialisation du mot de passe et une désactivation coupent toutes les sessions du compte.
Un changement de mot de passe et `POST /auth/logout-others` les coupent aussi, et rendent un cookie neuf à l'appareil qui les demande.

## Comptes

| Route | Rôle | Effet |
|---|---|---|
| `POST /auth/login` | tous | `{username, password}` ; pose le cookie, renvoie le compte. 401 si refusé, 429 (avec `Retry-After`) après trop d'essais |
| `POST /auth/logout` | tous | Efface le cookie (204) |
| `GET /auth/me` | connecté | Compte de la session : `{id, publicId, username, role, createdAt}` |
| `POST /auth/register` | tous | `{token, username, password}` ; consomme l'invitation, crée le compte et pose le cookie (201). 400 si l'invitation est invalide, expirée ou déjà utilisée, 409 si l'identifiant est pris |
| `GET /auth/invitations/{token}` | tous | Dit si l'invitation peut encore servir, sans la consommer : 204 si oui, 404 si elle est inconnue, expirée ou déjà utilisée, sans préciser |
| `GET /auth/reset-links/{token}` | tous | Même réponse pour un lien de réinitialisation |
| `POST /auth/reset` | tous | `{token, password}` ; consomme le lien, change le mot de passe et pose le cookie. 400 si le lien est invalide, expiré ou déjà utilisé |
| `POST /auth/password` | connecté | `{currentPassword, newPassword}` ; change le mot de passe, coupe les autres sessions, retire le lien de réinitialisation en cours, pose un cookie neuf et renvoie le compte. 401 si le mot de passe actuel est faux, 422 si le nouveau est refusé, 429 comme la connexion |
| `POST /auth/logout-others` | connecté | Coupe les autres sessions, pose un cookie neuf et renvoie le compte |
| `DELETE /auth/me` | connecté | `{password}` ; supprime le compte et toutes ses données (204). 401 si le mot de passe est faux, 409 pour le dernier admin actif, 429 comme la connexion |
| `GET /auth/accounts/{publicId}` | tous | `{exists}` : dit si ce compte existe encore. Sert à l'appareil dont la demande de suppression n'a pas reçu de réponse |
| `GET /admin/users` | admin | Liste des comptes, avec `disabledAt` et `lastActivityAt` (arrivée du dernier événement, ou `null`) |
| `POST /admin/users/{id}/disable` | admin | Désactive le compte (204) : ses sessions tombent, sa connexion est refusée, ses données restent. 409 pour le dernier admin actif ou pour son propre compte |
| `POST /admin/users/{id}/enable` | admin | Réactive le compte (204) ; il doit se reconnecter |
| `DELETE /admin/users/{id}` | admin | Supprime le compte et toutes ses données (204). Mêmes 409 |
| `POST /admin/users/{id}/reset-link` | admin | Renvoie `{token, expiresAt}`, valable 24 heures ; remplace le lien précédent non utilisé. 409 pour un compte désactivé |
| `POST /admin/invitations` | admin | `{role?}` (`learner` par défaut) ; renvoie `{token, expiresAt}`, valable 7 jours |
| `GET /admin/invitations` | admin | Invitations ni utilisées ni expirées : `{id, role, createdAt, expiresAt}`, jamais le jeton |
| `DELETE /admin/invitations/{id}` | admin | Retire une invitation en cours (204) ; 404 si elle est inconnue ou déjà utilisée |

`publicId` est un UUID v4 tiré à la création du compte, qui ne change plus.
Seul un retour de la base à une version d'avant la migration 0006 le perd : la remise à jour en tire un nouveau, et l'app reprend la base locale de l'ancien.
Le front en nomme la base locale du compte (voir [architecture.md](architecture.md#base-locale-dun-compte)).
Un numéro (`id`) n'est jamais réutilisé, même après la suppression d'un compte.

L'identifiant fait 3 à 32 caractères parmi lettres, chiffres, `.`, `-` et `_`, sans distinction de casse.

Un nouveau mot de passe fait 10 caractères au moins et 72 octets au plus (limite de bcrypt).
Il n'est ni dans la liste des 10 000 plus courants (sans distinction de casse), ni égal à l'identifiant.
La règle vaut à l'inscription, à la réinitialisation, au changement et pour `ADMIN_PASSWORD` ; un mot de passe déjà en place marche toujours, même court.
Un refus répond 422, avec le motif dans `detail[].type` : `password_too_short`, `password_too_long`, `password_too_common` ou `password_is_username`.

Sur une route qui a déjà une session, un 401 dit dans `detail` s'il s'agit du mot de passe (`mot de passe incorrect`) ou de la session (`session invalide`).
Un compte désactivé répond à la connexion comme un mauvais mot de passe.

Une suppression efface le compte, son profil, son journal et ses liens de réinitialisation (`ON DELETE CASCADE`).
Les invitations déjà utilisées restent, sans lui.
Un admin désactivé ou supprimé perd aussi les liens qu'il a pu garder pour revenir : ses invitations en cours, et tous les liens de réinitialisation en cours, car rien ne dit qui les a créés.

Les jetons d'invitation et de réinitialisation ne sont montrés qu'une fois, à l'admin.
La base n'en garde que l'empreinte SHA-256 ; c'est au front de construire le lien à transmettre.

## Profil

`GET /profile` renvoie le profil du compte connecté :

```json
{ "displayName": "", "timezone": "Europe/Paris", "level": "beginner",
  "themeLevels": { "kdramas": "intermediate" }, "dismissedLevelUps": ["sport-solo:beginner"],
  "activeThemes": [], "voice": "en-US", "slowSpeech": false, "genre": "neutre", "soundsEnabled": true, "pronunciation": "auto",
  "callsign": "archer",
  "rewards": [{ "id": "resto", "label": "Soirée resto", "xp": 1000 }], "updatedAt": "2026-12-20T17:04:11Z" }
```

`PUT /profile` reçoit le profil complet, avec `updatedAt` : l'heure, avec fuseau, à laquelle l'appareil l'a modifié.
Le dernier qui écrit gagne : une modification plus ancienne que celle stockée est ignorée, et la réponse renvoie le profil qui fait foi.
Un `updatedAt` dans le futur est ramené à l'heure du serveur.
Un profil jamais modifié porte `updatedAt` au 1970-01-01 : la première modification d'un appareil l'emporte toujours, même si son horloge retarde.
Chaque récompense porte un `id` choisi par le client, unique dans la liste : l'événement `reward_claimed` s'y réfère.

`themeLevels` donne les thèmes montés au-dessus du niveau du profil, `dismissedLevelUps` les propositions de monter refusées, sous la forme `<thème>:<niveau maîtrisé>` (voir [architecture.md](architecture.md#niveaux)).
`callsign` est l'identifiant de la patrouille choisie dans `content/flights.json`, ou `null` tant que l'apprenant n'a pas choisi (voir [architecture.md](architecture.md#indicatif-radio)).
Le serveur n'en contrôle que la forme : une patrouille retirée de la liste reste un profil valide.
Un client qui n'envoie pas l'un de ces trois champs (une version de l'app plus ancienne) le laisse tel quel.

Valeurs permises : `level`, et chaque valeur de `themeLevels`, parmi `beginner`, `intermediate`, `advanced` ; `voice` parmi `en-US`, `en-GB` ; `genre` parmi `f`, `m`, `neutre` ; `pronunciation` (exigence de prononciation) parmi `auto`, `lenient`, `normal`, `strict`, `auto` par défaut ; `timezone`, un fuseau IANA.

## Journal d'événements

Le format et son rôle sont décrits dans [architecture.md](architecture.md#journal-dévénements).

`POST /events` reçoit `{ "events": [{id, ts, type, payload}, …] }`, 500 événements au plus :

- `id` est un UUID ; un `id` déjà reçu pour ce compte est ignoré, donc renvoyer un lot ne crée aucun doublon.
- `ts` est une date ISO 8601 avec son décalage horaire ; elle est stockée telle quelle.
- `type` fait partie des types connus, et `payload` est un objet de 1 024 octets au plus.
- Un champ connu du mauvais type fait refuser l'événement ; un champ inconnu ou absent est accepté, et le contenu est stocké tel quel.
- La date n'est jamais un motif de refus, tant qu'elle est bien formée : une horloge déréglée ne fait rien perdre.

La réponse liste les événements présents sur le serveur (`accepted`, reçus maintenant ou avant) et ceux refusés (`rejected`, avec `reason`).
Le client peut oublier les uns comme les autres : renvoyer un événement refusé ne changera rien.
Un lot mal formé (UUID ou date invalide, payload qui n'est pas un objet) est refusé en entier (422).

Deux limites par compte protègent le disque du serveur ; dans les deux cas, rien n'est stocké et le client garde tout :

- `429`, avec `Retry-After`, au-delà de 60 envois par minute (`EVENTS_PER_MINUTE`) ; un envoi refusé en 422 compte aussi, sauf un corps qui n'est pas du JSON.
- `507` quand le lot ferait dépasser 200 000 événements stockés (`EVENTS_MAX_PER_USER`).
  La requête entière est refusée, jamais par `rejected`, que le client efface de son appareil.
  Un lot déjà stocké en entier reste accepté, et la lecture marche toujours.

`GET /events?after=<seq>&limit=<n>` renvoie les événements du compte dont le `seq` dépasse `after`, dans l'ordre d'arrivée :

```json
{ "events": [{ "seq": 12, "id": "…", "ts": "…", "type": "word_said", "payload": {} }],
  "nextAfter": 12, "hasMore": false }
```

`limit` vaut 200 par défaut, 500 au plus.
On repart de `nextAfter` tant que `hasMore` vaut `true`.
Le `seq` est attribué par le serveur et strictement croissant : un appareil qui garde son dernier `nextAfter` récupère tout ce que ses autres appareils ont envoyé depuis.

## Reconnaissance vocale

Le fonctionnement et ses raisons sont décrits dans [architecture.md](architecture.md#reconnaissance-sur-le-serveur).

`POST /asr` reçoit un enregistrement en corps brut, avec son type dans `Content-Type` : `audio/webm`, `audio/ogg`, `audio/mp4` (ou `audio/x-m4a`), `audio/mpeg`, `audio/wav`.
Il renvoie les alternatives reconnues, en anglais, la plus probable d'abord ; la liste est vide quand rien n'a été entendu :

```json
{ "alternatives": ["Excuse me, is this seat free?"] }
```

Le modèle n'en rend qu'une : la liste garde la forme de la reconnaissance du navigateur.
Réponses d'erreur : `401` sans session ; `413` au-delà de 1 Mo ou de 15 s ; `415` pour un autre type ; `422` pour un fichier vide ou illisible ; `429` au-delà de 20 requêtes par minute pour le compte (avec `Retry-After`) ; `503` quand le serveur est occupé (avec `Retry-After`) ou la reconnaissance désactivée.

## Erreurs du front

`POST /client-errors` écrit une ligne `WARNING` dans le journal du serveur, avec le numéro du compte connecté ; rien n'est stocké en base (204).

```json
{ "message": "TypeError: x is undefined", "stack": "at f (/assets/index-….js:1:2)",
  "route": "session", "version": "0.3.0", "commit": "a1b2c3d" }
```

`route` est le nom de la route de vue-router, jamais une adresse : celle d'une invitation porte un jeton.
Seul `message` est obligatoire.
L'app n'envoie ni les coupures réseau, ni un morceau introuvable après une mise à jour du serveur ([détails](architecture.md#morceau-introuvable)).
Réponses d'erreur : `401` sans session ; `413` au-delà de 4 Ko ; `422` pour un corps mal formé ; `429` au-delà de 10 envois par minute pour le compte (`CLIENT_ERRORS_PER_MINUTE`), avec `Retry-After`.

## Santé

`GET /health`, sans session, relit la base et renvoie `{"status": "ok", "version": "…", "commit": "…"}`.
Base absente ou illisible : 503, avec `"status": "error"`.
Une base verrouillée par une écriture répond 200.
