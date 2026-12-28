# TEC-018 — Journal d'événements : rythme et total limités, contenu contrôlé

Status: ✅ done
Type: feature · P1
Files: `backend/api/events.py`, `backend/schemas/events.py`, `backend/config.py`, `backend/services/rate_limit.py`, `frontend/src/services/sync/queue.ts`, `tests/test_events.py`, `docs/api.md`, `docs/architecture.md`, `.env.example`

## Pourquoi

Mesuré le 2026-12-27 sur un serveur local : un compte a envoyé trois lots de 500 événements de 4 Ko en 0,2 s.
La base est passée à 4,6 Mo, plus 4,7 Mo de WAL.
Rien ne limite le rythme ni le total, et le contenu d'un événement n'est pas contrôlé selon son type : `session_completed` a été accepté avec 4 000 caractères de contenu.
Un compte invité, ou une session volée, peut donc remplir le disque du serveur.
Ces événements redescendent ensuite sur tous les appareils du compte, et `computeState` les relit à chaque action.

## What to build

- **Rythme** : un nombre de requêtes `POST /api/events` par compte et par minute, sur le modèle du limiteur de la reconnaissance vocale.
  Au-delà : 429 avec `Retry-After`.
  Valeur par défaut : 60, réglable (`EVENTS_PER_MINUTE`).
- **Total** : un nombre maximal d'événements par compte, réglable (`EVENTS_MAX_PER_USER`, 200 000 par défaut).
  Repère : une séance écrit quelques dizaines d'événements ; 200 000 couvre plusieurs années d'usage quotidien.
  Au-delà, la requête entière est refusée par un code HTTP à part (507), jamais par la liste `rejected`.
- **Contenu par type** : un modèle Pydantic par type d'événement, d'après le tableau de `docs/architecture.md`.
  Un champ connu du mauvais type fait refuser l'événement.
  Un champ inconnu est toléré (voir le PRD), mais la taille maximale du contenu baisse de 4 096 à 1 024 octets.
  Vérifier d'abord la plus grosse charge légitime : `couch_completed` porte une liste de mots.
- **Le client** traite le 429 comme une erreur passagère : il attend `Retry-After`, et ne retire rien de sa file.
- **Attention au journal plein** : aujourd'hui, le client retire de son journal local tout événement de la liste `rejected`, et tout événement refusé seul par un 422 (`queue.ts`, fonction `send`).
  Un journal plein signalé par l'une de ces deux voies effacerait la progression de l'appareil.
  Sur un 507, le client arrête l'envoi, garde tout, et affiche un message : « Ton journal est plein, préviens la personne qui gère l'app. »

## Acceptance criteria

- [x] Un test envoie plus de requêtes que la limite : la suivante répond 429, avec `Retry-After`.
  Mesure : `test_rythme_limite_par_compte`.
- [x] Un test atteint le total : la requête répond 507, les événements déjà stockés restent lisibles.
  Mesure : `test_journal_plein_507`.
- [x] Côté client : un 507 ne retire rien du journal local ni de la file (test de `queue.ts`).
  Mesure : statut `full`, puis reprise quand la limite est relevée.
- [x] Un test par type : contenu juste accepté, champ du mauvais type refusé, champ inconnu accepté.
  Mesure : `test_contenu_controle_par_type`, sur les 16 types ; un champ absent est accepté aussi.
- [x] Le test qui compare la liste des types du front et du serveur couvre aussi les champs.
  Mesure : `test_payload_fields_match_frontend` compare noms et types.
- [x] Côté client : un 429 ne vide ni la file ni le journal local (test de `queue.ts`).
  Mesure : trois tests, dont la reprise au bout de `Retry-After`.
- [x] Aucun événement n'est refusé pour sa date.
  Mesure : dates de 1970 à 2099 acceptées.
- [x] Doc à jour : `docs/api.md`, `docs/architecture.md`, `.env.example`.

## Relevé

- Plus grosse charge légitime : 308 octets, soit `couch_completed` avec les 26 mots du thème le plus long (une vraie carte en tire 5).
  La limite de 1 024 octets garde une marge de trois fois.
- Une synchro après des jours hors ligne tient en quelques envois : 10 000 actions partent en 20 requêtes.
