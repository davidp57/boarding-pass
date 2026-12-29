# Design system et coquille du front

Ce document dit ce que les écrans et les activités trouvent tout prêt dans `frontend/src/`.
La direction visuelle vient de la maquette validée : [design/index.html](../design/index.html) et [design/tokens.md](../design/tokens.md).
Une vitrine de chaque composant, en clair et en sombre, est servie à l'admin sur `/vitrine` (lien dans « Mon compte et l'app », dans les réglages).

## Règles

- Un composant n'emploie que les variables de [`design/tokens.css`](../frontend/src/design/tokens.css), jamais une couleur en dur.
  Les couleurs suivent le thème du système (`light-dark()`) ; `data-theme="light"` ou `"dark"` sur `<html>` le force.
- L'apparence (automatique, claire, sombre) est un réglage de l'appareil, gardé dans `localStorage` (`bp.appearance`) et changé par `setAppearance()` (`design/appearance.ts`).
  `public/appearance.js` l'applique dans le `<head>`, avant le premier affichage ; il corrige aussi `theme-color`.
  C'est un fichier à part, car une politique de sécurité (CSP) refuse les scripts écrits dans la page.
- Le texte posé sur la mandarine ou le soleil est `--on-bright` (sombre), jamais blanc.
  Pour du texte mandarine sur fond clair, prendre `--tangerine-ink` : la mandarine vive n'y tient pas le contraste AA.
- Une seule audace par écran : la carte d'embarquement, la carte du mot, le micro, le tampon ou le tableau des départs.
- Cible tactile : 44 px au moins (`--tap`), bouton principal à 56 px (`--tap-main`), micro à 104 px.
- Un libellé de bouton ne se sélectionne pas (`base.css`, et `BpButton`, `IconButton` en lien) : un doigt qui reste posé ne lance ni sélection ni menu « Copier » sur iPhone.
  Un bouton qui porte du contenu à lire, comme la carte de l'activité Mots, rend la sélection (`user-select: text`).
- Le bouton principal d'une activité reste sous le pouce : collé en bas de l'écran (`position: sticky`), au-dessus de `env(safe-area-inset-bottom)`.
  L'activité pose le bloc qui contient le micro, ou son bouton principal (« Go ! », « Embarquer »), dans un pied `.thumb-foot` (`base.css`).
  Ce pied doit être un enfant direct de la colonne de l'activité : `sticky` ne sort pas de son parent, et dans un bloc trop petit, le bouton finit sous la barre du navigateur.
  Un pied qui contient aussi du texte, comme celui du micro, prend en plus `.thumb-foot--tall` : au-delà de 22 px de texte courant (environ 137 %), il ne colle plus et défile avec la page, sinon il cacherait la phrase à dire.
  Les écrans plein cadre prennent `100dvh`, avec repli `100svh`.
- Un fil de dialogue (scène, chaîne de questions, chat de jeu) descend en douceur jusqu'au dernier message à chaque nouveau message, avec `useFollowBottom` (`src/activities/useFollowBottom.ts`).
  Sans conteneur, la page défile jusqu'en bas, pied `.thumb-foot` compris : le dernier message reste visible au-dessus du micro.
  L'apprenant qui remonte lire n'est pas ramené en bas ; il suit de nouveau le fil dès qu'il redescend tout en bas.
  Un geste de sa part, comme le choix d'une réplique, fait descendre même s'il était remonté (`follow({ force: true })`).
- Un bloc qui contient du texte du thème n'a pas de hauteur fixe : il grandit avec son contenu, car les expressions des niveaux A2 et B1 sont longues.
  La carte d'un mot (`SentenceCard`) et la question du quiz inverse réduisent leur titre quand il est long, pour laisser la place à la phrase et garder le micro visible en 375 × 667.
  `SentenceText` met le mot appris en valeur dans sa phrase ; sur un fond coloré, régler `--mark-ink` et `--mark-line`.
- Rien en dessous de 13 px, sauf le journal du diagnostic et la note d'une option (12 px) ; pas de capitales forcées, sauf sur les tampons et le tableau des départs.
- Une taille de texte est toujours une variable `--text-N`, jamais des pixels : voir [Taille de texte](#taille-de-texte).
- Le résultat d'une réponse s'annonce avec `announce()`, jamais avec un `aria-live` de plus : voir [Annonces](#annonces).
- Sous « animations réduites », `base.css` coupe toute animation CSS ; en JavaScript, tester `prefersReducedMotion()` (`@/design`).
- Les polices (Barlow Condensed pour l'affichage, Figtree pour le texte) sont servies par l'app et précachées : rien ne part chez un tiers.
- La logique de jeu reste dans `src/core/` ; un composant n'attribue jamais d'XP lui-même, il émet un événement et l'écran l'enregistre (`useGameStore().record`).

## Taille de texte

L'app suit la taille de texte choisie sur le téléphone, de 100 à 200 %.

- `--text-N` (`design/tokens.css`) vaut N pixels au réglage par défaut : `--text-16` pour le texte courant, `--text-22` pour un bouton principal.
  Pour une taille nouvelle, ajouter sa variable à l'échelle.
- Jusqu'à 20 px, la taille est proportionnelle au réglage.
  Au-dessus, seule la part jusqu'à 20 px grandit : à 200 %, un texte de 16 px passe à 32 px, et un titre de 40 px à 60 px.
- `--text-unit` est la taille du texte courant, bornée de 16 à 32 px.
  Elle ne descend pas sous 16 px : Safari agrandit la page quand un champ y passe.
- `--text-grow` est ce que le réglage ajoute à 16 px : 0 par défaut, 16 px à 200 %.
  L'ajouter à la largeur d'une boîte qui contient du texte, comme un numéro dans un rond ou la base d'un élément `flex` qui doit passer à la ligne.
- `--text-tab` plafonne les onglets du bas à 17 px, et à 4,6 % de la largeur, pour que les cinq libellés tiennent dès 320 px.
- Une boîte qui contient du texte a une hauteur minimale, jamais une hauteur fixe.
  Une rangée passe à la ligne (`flex-wrap`, ou `@container` avec une largeur en `em`).

D'où vient le réglage :

- **iPhone** : la taille racine de Safari ne suit pas « Taille du texte ».
  La police système `-apple-system-body` la suit : `base.css` la pose sur la racine, sur iOS seulement, et `tokens.css` ramène à 16 px les 17 px qu'elle vaut par défaut.
- **Android** : `<meta name="text-scale" content="scale">` (`index.html`) demande à Chrome, à partir de la version 146, de faire suivre la taille racine.
  Avant cette version, l'app garde sa taille.
- **Ordinateur** : la taille de police réglée dans le navigateur.

Deux contrôles gardent la règle : `src/design/__tests__/text-scale.spec.ts` refuse une taille de police en `px` ou en `rem`, et `e2e/text-size.spec.ts` ouvre l'accueil, une séance, un thème et les réglages à 200 % en 375 × 667.

## Annonces

Un lecteur d'écran dit le résultat de chaque réponse, une seule fois.

- `announce(texte)` (`@/components/ui`) écrit dans la zone unique que `LiveAnnouncer` pose dans `App.vue`.
  La zone existe avant que son texte change : c'est ce qui la fait lire.
- `texte` est une phrase française, `{ en: '…' }` pour de l'anglais, lu avec la voix anglaise, ou un tableau des deux.
- Deux appels rapprochés n'en font qu'un : le dernier gagne.
- `MicButton` annonce lui-même l'issue d'une écoute, avant d'émettre `result` ou `said`.
  L'activité qui a mieux à dire appelle `announce()` dans son gestionnaire, et remplace cette annonce.
- L'annonce dit si la réponse est juste.
  Une réponse fausse et définitive, comme au quiz d'écoute, est suivie de la bonne réponse ; tant que l'apprenant peut réessayer, l'annonce dit ce qu'affiche l'écran.
- La zone se vide après 10 secondes : un vieux résultat ne se retrouve pas en balayant l'écran.
- Ne pas annoncer une réplique que l'app lit déjà à voix haute : les deux voix se couvriraient.
- Une activité nouvelle ajoute son test dans `src/activities/__tests__/announcements.spec.ts`.

## Composants (`@/components/ui`)

Tous s'importent depuis `@/components/ui` (ou leur fichier).

| Composant | Props principales | Usage |
|---|---|---|
| `BpButton` | `variant` (`primary`, `sun`, `ghost`, `link`), `to`, `type`, `loading`, `disabled`, `block` | Bouton épais qui s'enfonce ; avec `to`, lien du routeur au même rendu |
| `IconButton` | `icon`, `label` (obligatoire), `to` | Bouton rond de 44 px : retour, quitter, réglages |
| `BpIcon` | `name`, `size` | Icônes au trait de la maquette (`home`, `globe`, `duo`, `passport`, `gear`, `speaker`, `slow`, `mic`, `check`, `retry`, `close`, `back`, `flame`, `plane`, `offline`, `star`, `star-full`, `hotel`) |
| `BpCard` | `tone` (`surface`, `sunk`, `outline`), `as` | Carte, zone en retrait (missions), case bordée (stats) |
| `ScreenHeader` | `title`, `back`, `backLabel`, slot `actions`, slot par défaut | Barre du haut ; sans titre, le slot accueille la barre d'étapes |
| `BoardingPass` | `flight`, `from`, `to` (`{ code, name }`), `fields` (`{ label, value }[]`), `overlap`, slot du pied | Carte d'embarquement de l'accueil ; `overlap` la fait chevaucher l'en-tête mandarine |
| `XpBar` | `value`, `max`, `min`, `label`, `valueText`, `animateIn`, `size` | Barre d'XP en dégradé lagon, remplie depuis zéro au montage |
| `StreakBadge` | `days` | Pastille de série, flamme soleil |
| `StepsBar` | `total`, `current` (à partir de 1) | Progression d'une séance, du parcours d'accueil |
| `PassportPage` | `shake`, `label` | Page lignée qui reçoit les tampons ; `shake` la fait trembler à l'impact |
| `PassportStamp` | `title`, `lines`, `tone` (`bad`, `lagoon`, `visa`), `size` (`l`, `s`), `tilt`, `slam` | Tampon ; `slam` le fait s'abattre (620 ms) |
| `DepartureBoard` | `rows` (`DepartureRow[]`), `title`, `animate`, `link` ; événement `toggle(id)` | Tableau des départs, une ligne par thème, que l'on touche pour la mettre à bord ; avec `link(row)`, toute la ligne ouvre une page (un « › » l'annonce), rien ne bascule, et une pastille « À bord » marque les thèmes du profil ; `row.sub` porte l'accroche du thème, et ne s'affiche pas quand il est vide ; `row.levels` affiche les niveaux A1, A2, B1, grisés quand ils ne sont pas écrits |
| `FlapText` | `text`, `animate` | Lettres qui basculent, sans couper un mot |
| `BottomSheet` | `v-model:open`, `title` | Feuille du bas modale (`<dialog>` : focus gardé, Échap) ; un appui sur le voile ne la ferme que s'il y commence |
| `TextField` | `v-model`, `label`, `type`, `autocomplete`, `hint`, `error` | Champ avec libellé, aide et erreur reliées ; avec `type="password"`, un bouton à icône affiche ou cache la saisie, sans prendre le focus |
| `SegmentedControl` | `v-model`, `label`, `options` (`{ value, label, disabled?, note? }[]`) | Choix exclusif en pastilles ; une option `disabled` est grisée, avec sa `note` en petit (« Bientôt ») |
| `SwitchToggle` | `v-model`, `label`, `hint` | Interrupteur sur toute la largeur |
| `LoadState` | `failed`, `retry` | « Chargement… » pendant qu'un contenu arrive ; en cas d'échec, un message et « Réessayer » ; l'attente de plus de 0,3 s et chaque échec s'annoncent |
| `ToastHost` | — | Déjà monté dans `App.vue` |
| `LiveAnnouncer` | — | Zone invisible des annonces, déjà montée dans `App.vue` |

Fonctions :

- `toast(text, { tone, duration })` : message court ; `tone` vaut `info`, `ok`, `bad` ou `xp`. Trois au plus à l'écran. Quand une feuille est ouverte, les toasts s'affichent dedans : sinon la feuille modale les cacherait.
- `announce(texte)` : phrase dite par le lecteur d'écran, sans rien afficher ; voir [Annonces](#annonces).
- `celebrate('small' | 'big')` : confettis aux couleurs de la maquette (`canvas-confetti`), rien sous « animations réduites ».
- `useSounds().play(name)` : son court (`tap`, `ok`, `retry`, `xp`, `stamp`), synthétisé, coupé quand le profil désactive les sons.
  Le premier son doit partir d'un geste de l'apprenant.
- `themeDepartures(themes, activeIds)` (`@/components/themes/departures`) : thèmes du catalogue en lignes du tableau des départs, avec leurs niveaux.

Composants de thème (`@/components/themes`) :

| Composant | Props | Rôle |
|---|---|---|
| `PronText` | `text`, `level`, `sep` | Prononciation figurée selon le niveau du contenu : affichée en débutant ; en intermédiaire, un bouton « Prononciation » l'affiche (elle se recache au mot suivant) ; rien en avancé |
| `LevelUpCard` | `offer` (`LevelUpOffer`) | Proposition de monter de niveau : « Passer ce thème en … », « Passer tout mon profil en … » quand le niveau maîtrisé est celui du profil, « Pas maintenant » |
| `OfflineAudio` | `themeId` | « Disponible hors ligne » pour un thème, par `AudioDownload` ; rien pour un thème qui n'est pas à bord ([détails](architecture.md#hors-ligne)) |

- `useLevelUps()` : propositions en cours pour les thèmes actifs, et les gestes qui y répondent (monter le thème, monter le profil, refuser), enregistrés dans le profil.
- `useRouteTheme()` : le thème de la route au niveau demandé par `?level=`, ou au niveau joué du profil ; `content` dit où en est son chargement.
- `useThemeContent(ids)` : charge le contenu de thèmes ; rend `status` et `retry`, que `LoadState` affiche.

## Voix (`@/components/voice`)

### `SpeakButton`

Lit une phrase anglaise avec l'accent du profil : le fichier audio généré s'il existe, sinon la synthèse du navigateur (voir [architecture.md](architecture.md#fichiers-audio)).

| Prop | Défaut | Rôle |
|---|---|---|
| `text` | — | Phrase anglaise |
| `speed` | réglage du profil | `slow` force la lecture lente (bouton « Lentement ») |
| `variant` | `tile` | `tile` : case de 72 px des actions ; `pill` : « Réécouter » sous une bulle ; `icon` : rond de 44 px, sans texte visible |
| `label` | « Écouter » ou « Lentement » | Libellé visible, ou lu par un lecteur d'écran seulement avec `icon` |

Événement `played` en fin de lecture.
Un second appui arrête la lecture ; sans fichiers audio ni synthèse vocale, le bouton se désactive.
Hors ligne, un audio absent de l'appareil donne un message qui dit où le télécharger.

### `useAudioNotice` et `AudioDownload`

- `useAudioNotice()` affiche ce message : `tell(erreur)` après un geste, `tellOnce(erreur)` pour une lecture que l'app lance seule.
  Il renvoie à la page du thème ; un écran qui tient son audio d'ailleurs l'annonce avec `provideAudioHome('dictionary')`, ou `'nowhere'`.
- `AudioDownload` (`urls`, `pitch`, `done`, `purpose`, `scope`) télécharge une liste de fichiers : taille, avancement, annulation, reprise.

### `MicButton`

Micro de 104 px qui écoute la phrase `expected` et passe par les états `idle`, `listen`, `analyse`, `ok`, `retry`, `alone` (le mot appris dit sans sa phrase), `error` et `recorded`.
Il se maintient pour parler : le doigt posé enregistre, le relâcher envoie ; un appui court garde l'ancien mode (un appui pour commencer, un pour envoyer), glisser hors du bouton puis relâcher annule, Espace et Entrée maintenus font la même chose ([détails](architecture.md#maintenir-pour-parler)).
Pendant l'appui, le bouton grossit ; tant que le micro ne capte pas encore, il reste éteint et dit « Une seconde… », puis il passe au lagon avec « Parle ! », et son anneau suit le niveau de la voix.
Une phrase refusée affiche ce que l'app a entendu (« J'ai entendu : *walkout* »).
Une phrase validée avec des mots écorchés titre « Validé ! » au lieu de « Parfait ! », et affiche aussi ce que l'app a entendu, les mots écorchés en mandarine (`--tangerine-ink`) soulignés d'une vague.
Le seuil de validation suit l'exigence de prononciation du profil (`usePronunciation`, voir [architecture.md](architecture.md#vérification-vocale)) ; un `judge` le lit lui-même.
Un lecteur d'écran entend « Parle ! », puis l'issue de l'écoute ([Annonces](#annonces)) ; le texte d'état n'est pas une zone annoncée.
Le texte d'état est au-dessus, la rangée du micro en dessous ; l'activité colle le bloc qui le contient en bas de l'écran (`.thumb-foot`).

| Prop | Rôle |
|---|---|
| `expected` | Phrase anglaise attendue ; la changer remet le bouton au départ |
| `idleHelp` | Aide affichée avant l'écoute |
| `successHelp` | Texte sous « Parfait ! » ou « Validé ! » |
| `judge` | Juge propre à l'activité, `(alternatives) => MatchResult` : mots-clés, roue de choix ; il remplace la comparaison à `expected`, qui reste la clé des échecs du repli et de la remise à zéro |
| `required` | Mot à dire absolument dans `expected` ; absent, la phrase est refusée et l'aide dit ce qui a été entendu à la place ([détails](architecture.md#mot-obligatoire)) |
| `secret` | La phrase est à trouver : tant qu'elle n'est pas validée, aucun message n'en cite un mot |
| `v-model:missing` | Places des mots à marquer dans la phrase affichée, à passer à `MarkedText`, `SentenceText` ou `SentenceCard` ([détails](architecture.md#ce-qui-manquait)) |
| `allowSaid` | Faux pour masquer « Je l'ai dit » (mesure au micro seul) ; vrai par défaut ; hors ligne, le micro est alors désactivé et l'aide dit que l'exercice demande le réseau |
| `next` | Libellé du bouton suivant ; présent, le micro glisse à gauche et rétrécit, et le bouton suivant apparaît à sa place, au centre |
| `model` | Phrase lue par « Modèle » ; par défaut `expected`, sauf avec `judge` ; vide, le bouton est masqué |
| `record` | Faux pour ne pas enregistrer la voix ; vrai par défaut |

Événements :

- `result(MatchResult)` à chaque écoute comparée ou jugée par `judge`, réussie ou non (`result.ok`, `result.missing`).
- `said` quand l'apprenant touche « Je l'ai dit ».
- `next` quand l'apprenant touche le bouton suivant.

Sous une page qui a appelé `provideSilentMode` (séance sans micro), le bouton n'ouvre jamais le micro : il fait écouter, et « Je l'ai dit » prend sa place, au centre.
Une activité qui parle du micro dans ses textes lit `useSilentMode()`.

Pendant l'écoute, la voix est aussi enregistrée, en mémoire seulement (voir [architecture.md](architecture.md#se-réécouter)).
Après la tentative, deux boutons côte à côte : « Moi » rejoue l'enregistrement, « Modèle » lit la phrase.
Le slot `listen` pose les boutons d'écoute de l'activité sur cette même rangée, dès le départ, et remplace « Modèle » : une rangée de moins sur un petit écran.
Sans reconnaissance vocale, hors ligne, ou quand l'enregistrement en prive la reconnaissance, le micro ne fait qu'enregistrer, maintenu comme pour la reconnaissance ou par deux appuis courts (état `recorded`), puis « Je l'ai dit ».
« Je l'ai dit » est un bouton plein, soleil, à droite du micro ; il disparaît quand le bouton suivant arrive.
Hors ligne, l'aide le dit avant le premier appui, et la vérification revient seule avec le réseau ([détails](architecture.md#micro-hors-ligne)).
Sous « animations réduites », le micro change de place sans mouvement.

« Je l'ai dit » apparaît quand `needsSelfAssessment()` le demande : pas de reconnaissance vocale, micro refusé ou absent, réseau absent, reconnaissance en panne, enregistrement qui gêne la reconnaissance (`recordingConflict`), ou deux échecs sur la même phrase.
Il reste aussi après un enregistrement que personne n'a jugé, même si le réseau revient entre-temps.
L'activité décide ce que vaut chaque issue et enregistre l'événement ; le bouton n'attribue rien.
`ref` expose `reset(forgetFailures?)` pour rejouer une phrase de zéro.

Le micro se montre directement, prêt à être maintenu : jamais derrière un bouton intermédiaire comme « À toi ».
D'un mot ou d'une phrase à l'autre, l'activité garde le même `MicButton` et le remet au départ (nouvelle `expected`, ou `reset`), sans `v-if` ni `:key` qui le recréerait.
Une page qui enchaîne des étapes ou des activités appelle `useMicHold(actif)` : en mode serveur, le flux du micro reste ouvert tant que `actif` est vrai, même quand un micro disparaît entre deux étapes (voir [architecture.md](architecture.md#micro-gardé-ouvert)).
Elle appelle aussi `useScreenAwake(actif)` (`services/pwa/wakeLock.ts`), qui garde l'écran allumé.
L'écran Mots de la maquette montre cette disposition : la carte, l'écoute normale et lente, puis le micro.

## Coquille

- Routes : `home` (`/`), `welcome` (`/bienvenue`, parcours d'accueil, plein écran), `session` (`/session`, plein écran), `themes`, `theme` (`/themes/:themeId`), `duo` (`/defi`), `progress` (`/progres`), `settings` (`/reglages`), `admin`, `showcase` (`/vitrine`), `listen` (`/ecoute`, écoute des fichiers audio), `dictionary` (`/dictionnaire`), `dictionary-exercise` (`/dictionnaire/exercice`, plein écran), `diag-micro` (`/diag-micro`, diagnostic du micro), `play` (`/play/:themeId/:activity`, plein écran, voir [architecture.md](architecture.md#activités)), `challenge` (`/challenge/:themeId`, plein cadre), `sheet` (`/themes/:themeId/sheet`, plein cadre, imprimable) ; publiques : `login` (`/connexion`), `register` (`/invitation/:token`), `reset` (`/reinitialisation/:token`).
- Toute route de la coquille demande une session ; la garde attend la fin de `auth.init()`, puis renvoie vers `login` avec `?redirect=`.
- `meta.admin` réserve une route à l'admin ; `meta.fullscreen` cache la navigation basse (séance, activité) ; `meta.title` nomme l'onglet.
- Un lien avec un `hash` (`{ name: 'settings-me', hash: '#indicatif' }`) amène sa section à l'écran ; sinon, la page s'ouvre en haut.
- `AppLayout` porte la colonne mobile (420 px au plus), le bandeau « Hors ligne, N actions en attente », au-dessus de l'écran, et la navigation basse.
  Un écran plein cadre s'étire avec `flex: 1`, jamais `min-height: 100dvh` : le bandeau a besoin de sa place.
  Un écran y ajoute sa propre barre du haut (`ScreenHeader`) ; le bas de page est déjà réservé à la navigation, et un `.thumb-foot` s'y arrête au-dessus d'elle.
- Navigation basse (`TabBar`) : Accueil, Thèmes, Dico, Défi, Progrès.
  Un lecteur d'écran entend « Dico : dictionnaire » et « Défi à deux » : le libellé affiché reste dans le nom, pour la commande vocale.
  La pastille de « Dico » compte les mots à revoir (« 99+ » au-delà de 99, le nombre exact pour un lecteur d'écran) ; à zéro, elle disparaît.
- Accueil : carte d'embarquement (niveau, titre accordé, barre d'XP, joker de la semaine), série, séance en pause à reprendre, bouton de séance (secondaire tant qu'une séance attend), « Mes thèmes » (chaque thème à bord mène à ses exercices ; sans thème à bord, un lien vers la liste des thèmes, et le bouton de séance devient « Choisir mes thèmes »), missions du jour, récompenses à réclamer et la prochaine à venir.
- Parcours d'accueil (`WelcomeView`, `views/welcome/MicStep.vue`) : quatre étapes sous `StepsBar`, un lien « Plus tard » à chacune, le bouton « Continuer » en `.thumb-foot` ; voir [architecture.md](architecture.md#parcours-daccueil).
  Le choix du niveau montre une phrase d'exemple et sa traduction ; les thèmes se choisissent sur `DepartureBoard`, trois au plus.
- Dictionnaire (`/dictionnaire`, `DictionaryView`) : en tête, un champ de recherche ; dès la première lettre, les résultats prennent la place du reste de l'écran.
  Un résultat ouvre la carte du mot dans une feuille du bas (`components/dictionary/WordSheet.vue`) : la carte de l'activité Mots, « La phrase », « Lentement », et l'étoile du carnet.
  Sous la recherche, l'avancement, puis le choix entre « Tous les mots » et « Mon carnet ».
  L'étoile (`NotebookStar`) est vide ou pleine, et son libellé dit ce que fait l'appui ; elle se place à côté de la traduction.
  « Mon carnet » liste les mots mis de côté, et son bouton tire parmi eux.
  « Tous les mots » montre une liste de choix (cinq paliers et « Familier », chacun avec son nombre de mots, ceux déjà dits et ceux à revoir), l'interrupteur « Prononciation difficile », « Audio hors ligne » (`OfflineDictionary`), puis le bouton « Tirer 10 mots », qui annonce le vrai nombre.
  L'exercice reprend l'activité Mots, avec la même carte et la même phrase à dire.
  Sa carte montre tout d'un coup : le mot, sa prononciation, son étiquette « UK », « US » ou « Familier » (`badges`), sa traduction, puis la phrase et sa traduction.
  Le mot appris est en mandarine et souligné dans la phrase.
  Le mot s'écoute par deux boutons ronds à côté de lui ; la phrase, par « La phrase » et « Lentement », sur la rangée de « Moi ».
  La fin propose « Rejouer », qui refait un tirage, ou « Choisir d'autres mots » ; voir [architecture.md](architecture.md#dictionnaire).
- Fin d'une activité (`views/play/ActivityEnd.vue`) : bilan, XP gagnée et tampon, partagés par `/play` et le Dictionnaire ; `useXpGain()` calcule l'XP.
  Une activité qui reste à faire (`unfinished`) finit sur « À retenter » et sa raison, sans tampon.
- Séance (`/session`) : le programme du jour, puis les activités sous une barre de vol (`views/session/FlightProgress.vue`), puis le bilan (`views/session/SessionSummary.vue`).
  La croix ouvre une feuille « Mettre en pause » ou « Abandonner » ; avec une séance en pause, « Embarquer » demande d'abord s'il faut la remplacer ; le programme porte l'interrupteur « Je ne peux pas parler » ; voir [architecture.md](architecture.md#séance-de-10-minutes).
- Thèmes : tableau des départs de tout le catalogue, les thèmes à bord en premier ; toute la ligne ouvre la page du thème.
- Page d'un thème : en tête, le bouton « Continuer », qui nomme l'activité conseillée, puis « Mettre à bord » ou « Retirer de mes séances » (`useBoarding` ; le dernier thème ne se retire pas).
  Au bout de chaque ligne, `ProgressTag` dit « Nouveau », « En cours » ou « Fait », avec un chiffre quand il existe ; voir [architecture.md](architecture.md#continuer-un-thème).
  Les bonus (côté jeu, quêtes comprises, et voix) sont repliés sous un titre.
  Les activités vivent sur `/play/:themeId/:activity` (`words`, `quiz`, `quiz-reverse`, et `gaps` ou `scene` avec `?dialogue=<id>`), le Défi à deux sur `/challenge/:themeId` et la Fiche conversation sur `/themes/:themeId/sheet`.
- Progrès : chiffres clés, passeport de tampons datés, récompenses réelles, mots par boîte Leitner (par niveau, ou « Dictionnaire »), calendrier de la série en cours (jours joués, jokers), records de vitesse et fins de quête, export JSON du journal et du profil.
- Une récompense débloquée aujourd'hui s'anime une fois par appareil (tampon et confettis) sur l'accueil ou Progrès ; l'appareil retient celles déjà montrées dans `localStorage`.
  « Réclamer » demande confirmation, puis enregistre `reward_claimed`.
- Défi à deux (`DuoView`, `ChallengeView`) : le partenaire tient le téléphone, traduction et aides se dévoilent d'un geste, « Encore » remet la question en fin de file, `challenge_completed` s'enregistre à la fin (le jeu le compte une fois par thème et par jour). Les écrans Thèmes et Accueil y mènent par `{ name: 'challenge', params: { themeId } }`.
- Fiche conversation (`ConversationSheet`) : mots avec prononciation, puis questions ; « Partager » (Web Share API, sinon copie du lien) et « Imprimer » (feuille de style `@media print`, une page A4 pour le thème Voyage). Lien : `{ name: 'sheet', params: { themeId } }`.
- Diagnostic du micro (`/diag-micro`, tout compte connecté, lien dans « Voix et micro ») : le verdict ✅ / ❌ de chaque essai en tête, une carte par essai avec le mot à dire et le bouton de l'étape suivante, puis le journal horodaté et « Copier le journal ».
  Avant les essais, « Réglages du micro » compare cinq prises de la même phrase (`components/diag/MicCompare.vue`) : une carte par réglage, « Enregistrer » / « Arrêter », les mesures, puis « Réécouter ».
- Écoute des voix (`/ecoute`, admin, lien dans « Mon compte et l'app ») : chaque texte anglais des thèmes et du dictionnaire avec son fichier audio, par accent, avec un filtre ; chaque lecteur attend un geste, rien ne se lance seul.
  Un texte sans fichier est signalé.
- Réglages (`/reglages`) : une page d'entrée, avec une ligne par sous-page (`SettingsRow`) qui rappelle la valeur courante, et une ligne vers l'onglet Thèmes.
  Les sous-pages sont dans `views/settings/` :

  | Sous-page | Route | Contenu |
  |---|---|---|
  | Toi | `settings-me` | Prénom, accord des titres, niveau, exigence de prononciation, indicatif radio (si un thème qui le dit est à bord) |
  | Voix et micro | `settings-voice` | Accent, vitesse, essai de la voix, reconnaissance et où part la voix, diagnostic du micro |
  | Affichage et sons | `settings-display` | Apparence, sons du jeu |
  | Récompenses réelles | `settings-rewards` | Liste, ajout, retrait |
  | Mon compte et l'app | `settings-account` | Mot de passe, autres appareils, export de la progression, déconnexion, suppression du compte, mise à jour, installation, place occupée, pages de l'admin, version |

  Un réglage du profil s'enregistre tout de suite (`useProfileSettings`).
  Un ancien lien vers une section (`/reglages#s-themes`) mène à la bonne page (`formerSection`, dans le routeur).
- Où part la voix : une phrase sous le réglage « Reconnaissance de la voix », et la même à l'étape « Ton micro » de l'accueil (`voiceDestination()`).
  Elle décrit le mode réellement actif sur l'appareil, pas le choix affiché.
- Comptes (`/admin`, admin) : invitations en cours, puis comptes avec leur dernière activité ; « Gérer » ouvre une feuille (lien de mot de passe, désactivation, suppression).
- Une action sans retour se confirme dans une feuille du bas, avec un bouton bordé de rouge : le mot de passe pour son propre compte, l'identifiant à recopier pour celui d'un autre.

## Icônes de l'app

`frontend/scripts/icons.mjs` dessine le billet d'embarquement des icônes et génère `favicon.svg` et les PNG de `public/` (`node scripts/icons.mjs`, depuis `frontend/`).
