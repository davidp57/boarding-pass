# API du backend

Toutes les routes sont sous `/api`, en JSON avec des clés en camelCase.
Avec `SWAGGER_ENABLED=true` (ou `DEBUG=true`), la documentation interactive est sur `/api/docs`.

## Session

La connexion pose un cookie `bp_session` : httpOnly, `Secure`, `SameSite=Lax`, valable 90 jours.
Il porte un JWT signé avec `JWT_SECRET_KEY`.
Quand il lui reste moins de 60 jours, toute requête authentifiée le réémet pour 90 jours : on ne retape pas son mot de passe tant qu'on revient.

Sans cookie, ou avec un cookie altéré, expiré ou révoqué, les routes protégées répondent 401.
Une route admin appelée par un compte `learner` répond 403.

La déconnexion efface le cookie de l'appareil seulement.
Une réinitialisation du mot de passe coupe toutes les sessions du compte.

## Comptes

| Route | Rôle | Effet |
|---|---|---|
| `POST /auth/login` | tous | `{username, password}` ; pose le cookie, renvoie le compte. 401 si refusé, 429 (avec `Retry-After`) après trop d'essais |
| `POST /auth/logout` | tous | Efface le cookie (204) |
| `GET /auth/me` | connecté | Compte de la session : `{id, username, role, createdAt}` |
| `POST /auth/register` | tous | `{token, username, password}` ; consomme l'invitation, crée le compte et pose le cookie (201). 400 si l'invitation est invalide, expirée ou déjà utilisée, 409 si l'identifiant est pris |
| `POST /auth/reset` | tous | `{token, password}` ; consomme le lien, change le mot de passe et pose le cookie. 400 si le lien est invalide, expiré ou déjà utilisé |
| `GET /admin/users` | admin | Liste des comptes |
| `POST /admin/invitations` | admin | `{role?}` (`learner` par défaut) ; renvoie `{token, expiresAt}`, valable 7 jours |
| `POST /admin/users/{id}/reset-link` | admin | Renvoie `{token, expiresAt}`, valable 24 heures ; remplace le lien précédent non utilisé |

L'identifiant fait 3 à 32 caractères parmi lettres, chiffres, `.`, `-` et `_`, sans distinction de casse.
Le mot de passe fait 8 caractères au moins et 72 octets au plus (limite de bcrypt).

Les jetons d'invitation et de réinitialisation ne sont montrés qu'une fois, à l'admin.
La base n'en garde que l'empreinte SHA-256 ; c'est au front de construire le lien à transmettre.

## Profil

`GET /profile` renvoie le profil du compte connecté :

```json
{ "displayName": "", "timezone": "Europe/Paris", "level": "beginner",
  "themeLevels": { "kdramas": "intermediate" }, "dismissedLevelUps": ["sport-solo:beginner"],
  "activeThemes": [], "voice": "en-US", "slowSpeech": false, "genre": "neutre", "soundsEnabled": true, "pronunciation": "auto",
  "rewards": [{ "id": "resto", "label": "Soirée resto", "xp": 1000 }], "updatedAt": "2026-12-20T17:04:11Z" }
```

`PUT /profile` reçoit le profil complet, avec `updatedAt` : l'heure, avec fuseau, à laquelle l'appareil l'a modifié.
Le dernier qui écrit gagne : une modification plus ancienne que celle stockée est ignorée, et la réponse renvoie le profil qui fait foi.
Un `updatedAt` dans le futur est ramené à l'heure du serveur.
Un profil jamais modifié porte `updatedAt` au 1970-01-01 : la première modification d'un appareil l'emporte toujours, même si son horloge retarde.
Chaque récompense porte un `id` choisi par le client, unique dans la liste : l'événement `reward_claimed` s'y réfère.

`themeLevels` donne les thèmes montés au-dessus du niveau du profil, `dismissedLevelUps` les propositions de monter refusées, sous la forme `<thème>:<niveau maîtrisé>` (voir [architecture.md](architecture.md#niveaux)).
Un client qui n'envoie pas ces deux champs (une version de l'app d'avant les niveaux) les laisse tels quels.

Valeurs permises : `level`, et chaque valeur de `themeLevels`, parmi `beginner`, `intermediate`, `advanced` ; `voice` parmi `en-US`, `en-GB` ; `genre` parmi `f`, `m`, `neutre` ; `pronunciation` (exigence de prononciation) parmi `auto`, `lenient`, `normal`, `strict`, `auto` par défaut ; `timezone`, un fuseau IANA.

## Journal d'événements

Le format et son rôle sont décrits dans [architecture.md](architecture.md#journal-dévénements).

`POST /events` reçoit `{ "events": [{id, ts, type, payload}, …] }`, 500 événements au plus :

- `id` est un UUID ; un `id` déjà reçu pour ce compte est ignoré, donc renvoyer un lot ne crée aucun doublon.
- `ts` est une date ISO 8601 avec son décalage horaire ; elle est stockée telle quelle.
- `type` fait partie des types du MVP, et `payload` est un objet de 4 Kio au plus.

La réponse liste les événements présents sur le serveur (`accepted`, reçus maintenant ou avant) et ceux refusés (`rejected`, avec `reason`).
Le client peut oublier les uns comme les autres : renvoyer un événement refusé ne changera rien.
Un lot mal formé (UUID ou date invalide, payload qui n'est pas un objet) est refusé en entier (422).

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

`POST /asr?word=sheep` annonce un mot isolé du dictionnaire (voir [architecture.md](architecture.md#mot-isolé)).
Le serveur le compare alors à ses voisins par le son :

```json
{ "alternatives": ["ship"], "word": { "margin": -5.2, "heard": "ship" } }
```

- `margin` : avance du mot attendu sur son meilleur rival ; négative quand le rival va mieux, `null` quand autre chose a été dit.
- `heard` : le mot attendu, son rival, ou la transcription libre.
- `word` vaut `null` sans le paramètre, pour un mot que le dictionnaire ne connaît pas, ou sans parole.

Le mot fait 40 caractères au plus : des lettres sans accent, une apostrophe ou un tiret ; autrement, `422`.

Réponses d'erreur : `401` sans session ; `413` au-delà de 1 Mo ou de 15 s ; `415` pour un autre type ; `422` pour un fichier vide ou illisible ; `429` au-delà de 20 requêtes par minute pour le compte (avec `Retry-After`) ; `503` quand le serveur est occupé (avec `Retry-After`) ou la reconnaissance désactivée.
