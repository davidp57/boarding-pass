# Architecture et décisions

Ce document fixe les décisions prises au cadrage (2026-12-20).
Les tickets s'y réfèrent ; une décision qui change se corrige ici, dans le même commit que le code.

## Vue d'ensemble

```
backend/                 FastAPI : comptes, profils, journal d'événements, sert le front
frontend/                Vue 3 + Vite, PWA
  src/core/              logique pure et testée (calcul de l'état, comparateur, séance)
  src/services/          voix (synthèse, reconnaissance), file d'événements, API
content/themes/*.json    un fichier par thème, validé par le schéma Pydantic
design/                  maquette cliquable (lot SOCLE)
```

Une seule image Docker : l'étape Node construit le front, FastAPI sert `dist/` et l'API.
Le reverse proxy du serveur (Caddy) fournit le HTTPS.

## Décisions

| Sujet | Décision | Raison |
|---|---|---|
| Stack | FastAPI, SQLAlchemy async, aiosqlite, Alembic, pydantic-settings ; Vue 3, Pinia, vue-router, vue-i18n, Vitest, Playwright | Même stack que les autres projets du mainteneur : un seul outillage à maintenir |
| Composants UI | Composants maison, sans PrimeVue ni bibliothèque de composants | Le rendu doit faire jeu vidéo, pas back-office |
| Animations | `<Transition>` de Vue, CSS, une lib de confettis ; sons courts désactivables | Retour immédiat et joyeux, sans dépendance lourde |
| HTTPS | Obligatoire, fourni par le reverse proxy | Le micro et le service worker ne marchent qu'en contexte sécurisé |
| Comptes | Sur invitation uniquement : l'admin génère un lien à usage unique | Pas de serveur d'e-mail, pas d'inconnus sur le serveur |
| Connexion | Identifiant + mot de passe ; session de 90 jours renouvelée à l'usage (cookie httpOnly, `PyJWT`) | Sur téléphone, on ne retape jamais son mot de passe |
| Mot de passe oublié | L'admin génère un lien de réinitialisation à usage unique | Toujours sans e-mail |
| Synchro | Journal d'événements, voir plus bas | Hors ligne sans conflit, plusieurs appareils |
| Thèmes | Fichiers JSON dans le dépôt, embarqués dans le front au build | Un thème invalide n'atteint jamais un téléphone, tout est disponible hors ligne |
| Schéma des thèmes | Modèle Pydantic, source unique ; JSON Schema exporté, puis types TypeScript générés | Pas de double définition Python/TypeScript |
| Thèmes par utilisateur | Chaque profil active des thèmes du catalogue et choisit son niveau | Le catalogue sert à tous |
| Voix | en-US ou en-GB au choix dans les réglages ; reconnaissance en `en-US` | La reconnaissance en-US accepte bien l'accent britannique |
| Prononciation approchée | Écrite pour l'accent américain, une seule version | Doubler les transcriptions doublerait le travail de contenu |
| Interface | Français seulement ; vue-i18n en place pour la suite | Public visé francophone |
| Dépôt | Public, licence MIT | Aucune donnée personnelle dans le dépôt |

## Règles du dépôt public

- Aucun prénom réel ni donnée personnelle dans le contenu, les tests ou la doc.
  Dans un dialogue, le rôle de l'apprenant s'appelle `you` ; le prénom affiché vient du profil.
- Aucun secret commité : clés et jetons passent par des variables d'environnement (`.env.example` documente les noms).
- Les récompenses réelles sont des données de profil, jamais du contenu du dépôt.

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

Types d'événements du MVP : `word_said`, `word_reviewed`, `quiz_answered`, `quiz_completed`, `dialogue_completed`, `scene_played`, `challenge_completed`, `session_completed`, `reward_claimed`.

## Schéma d'un thème

Esquisse ; le modèle Pydantic du ticket TEC-003 fait foi.

```json
{
  "schemaVersion": 1,
  "id": "travel-airport-hotel",
  "title": "Voyage : aéroport et hôtel",
  "emoji": "🛫",
  "level": "beginner",
  "tags": ["voyage"],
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
}
```

- Un trou se marque `[mot]` dans le texte anglais ; la banque de mots se déduit des trous.
- Une ligne peut porter des `choices` (embranchements) : le moteur de scène les gère dès le lot JEU, les scènes du MVP restent linéaires, le dialogue de RPG (lot BONUS) s'en sert.
- `schemaVersion` permet de faire évoluer le format sans casser les thèmes existants.
- Un texte français qui s'accorde avec l'apprenant porte un groupe `{masculin|féminin|neutre}` : `"Je suis presque {mort|morte|mort·e} !"`, `"{Prêt|Prête|Prêt·e} ?"`.
  Le groupe vaut pour tout texte français du thème : `fr` des mots et des exemples, lignes, questions, missions.
  Les trois formes sont obligatoires, dans cet ordre ; une phrase sans accord n'a pas de groupe.
  Pour le neutre, on préfère une tournure lisible à voix haute (`{Je suis tellement heureux|Je suis tellement heureuse|Je suis aux anges}`) ; à défaut, le point médian.
  Seul l'apprenant est concerné : le rôle `you`, ou le « tu » qui s'adresse à lui ; les autres personnages ne s'accordent pas.
  Le front remplace chaque groupe par la forme du `genre` du profil avec `accorder(texte, genre)`.
  TEC-003 valide la syntaxe : accolades équilibrées, pas de groupe imbriqué, exactement trois formes non vides, aucun groupe dans les textes anglais.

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

- Chaque gain a une clé `(type, id, jour)` ; une clé déjà comptée rapporte 0 XP.
- Le jour se calcule dans le fuseau du profil.
- Un niveau tous les 100 XP : Touriste, Voyageur·se, Explorateur·rice, Aventurier·ère, Globe-trotteur·se, Ambassadeur·rice, puis Ambassadeur·rice 2, 3…
  Le titre s'accorde selon le réglage `genre` du profil : `f`, `m` ou `neutre`.
  Ce même réglage accorde les traductions des thèmes (voir [Schéma d'un thème](#schéma-dun-thème)).
- Série : jours consécutifs avec au moins une activité terminée ; un joker par semaine ISO, consommé automatiquement sur un jour manqué.
- Missions du jour : 3 à 5, tirées de façon déterministe (graine = profil + jour) parmi les missions génériques et celles des thèmes actifs.
- Badges en tampons de passeport : premier mot, 10 mots, 50 mots, thème complet, quiz sans faute, check-in réussi, 3 jours, 7 jours, 30 jours, 500 XP, 1000 XP.
- Récompenses réelles : une liste par profil (« soirée resto à 1000 XP »), débloquée au seuil, réclamée par un bouton.

## Répétition espacée

Leitner à 5 boîtes ; un mot revient après 0, 1, 3, 7 puis 14 jours.
Une réussite fait monter d'une boîte, un échec renvoie en boîte 1.
Un mot sorti de la boîte 5 réussie est « acquis » et revient tous les 30 jours.

## Vérification vocale

- `SpeechRecognition` (ou `webkitSpeechRecognition`), langue `en-US`, `maxAlternatives` à 5.
- Normalisation : minuscules, ponctuation retirée, contractions dépliées (`I'd` → `I would`, `what's` → `what is`), nombres en lettres.
- Score : part des mots attendus retrouvés dans l'ordre (plus longue sous-séquence commune), sur la meilleure alternative.
  Validé à partir de 70 %.
- Sans API, ou micro refusé : bouton « Je l'ai dit » (auto-évaluation), qui produit le même événement avec `selfAssessed: true`.

## Limites connues des navigateurs

- **Chrome Android** (cible principale) : synthèse et reconnaissance disponibles.
  La reconnaissance envoie l'audio aux serveurs de Google et demande du réseau : hors ligne, le repli « Je l'ai dit » prend le relais.
- **iOS Safari** : `webkitSpeechRecognition` existe depuis iOS 14.5 mais reste instable ; la synthèse fonctionne.
- **Firefox** : pas de reconnaissance vocale ; synthèse disponible.
- Synthèse et reconnaissance se déclenchent toujours depuis un geste de l'utilisateur (contrainte des navigateurs mobiles).

## Séance de 10 minutes

Composée automatiquement, dans cet ordre :

1. Révisions dues (8 mots au plus).
2. 3 à 5 mots nouveaux d'un thème actif.
3. Un quiz d'écoute.
4. Un dialogue à trous ou une scène jouée.
5. Une production orale finale (répéter, répondre, jouer).

Elle se termine par un écran de bilan : XP gagnée, tampons, série, missions.
