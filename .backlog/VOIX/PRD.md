# Lot VOIX — Une voix qui sonne juste, et s'entendre soi-même

Status: 🧑 waiting-human
Branch: claude/voix-86a221 → develop

## Problem Statement

Le premier essai sur iPhone (Safari) a montré trois défauts.

1. Le bouton « Suivant » se cache sous la barre d'onglets de Safari : l'apprenant ne le trouve pas.
2. La synthèse vocale du navigateur prononce certains mots de façon risible.
   Une app d'oral qui donne un mauvais modèle apprend un mauvais accent.
3. L'apprenant ne peut pas s'entendre : il ne sait pas ce qui sépare sa phrase de celle du modèle.

## Solution

- **BIZ-017** — Le bouton d'action principal reste au même endroit, sous le pouce, au-dessus des barres du navigateur.
  Après une réponse, le micro glisse sur le côté et rétrécit ; « Suivant » prend sa place.
- **TEC-008** — Un script génère à l'avance un fichier audio par texte anglais des thèmes, avec un modèle libre qui tourne en local (Kokoro), pour l'accent américain et l'accent britannique.
- **TEC-009** — L'app joue ces fichiers, et garde la synthèse du navigateur en secours.
  Les fichiers se mettent en cache au fil de l'usage, pour le hors-ligne.
- **BIZ-018** — Une page d'écoute, réservée à l'admin, liste tous les textes avec leur audio, pour repérer les mots ratés.
- **BIZ-019** — Se réécouter : l'app enregistre la voix de l'apprenant pendant qu'il parle, en mémoire seulement ; deux boutons « Moi » et « Modèle » permettent de comparer.
- **TEC-010** — Sur iPhone, la reconnaissance du navigateur n'écoute qu'une fois par page : le serveur transcrit la voix avec Whisper, en local.
  « Moi » réutilise ce même enregistrement.
- **BIZ-020** — Le micro se maintient pour parler et se relâche pour envoyer ; la version qui tourne se lit dans les Réglages ; une phrase refusée montre ce que l'app a entendu.

## User Stories

- En tant qu'apprenant sur iPhone, je trouve toujours le bouton qui fait avancer, au même endroit, sans faire défiler la page.
- En tant qu'apprenant, j'entends une voix naturelle, avec l'accent que j'ai choisi, même hors ligne une fois la phrase déjà écoutée.
- En tant qu'apprenant, je compare ma phrase à celle du modèle, puis je recommence.
- En tant que mainteneur, j'écoute tous les textes d'un thème en une page, et je corrige un mot raté sans toucher au texte affiché.

## Implementation Decisions

- **Hauteurs** : `100dvh` (avec repli `100svh`) pour les écrans plein cadre ; la zone d'action est collée en bas (`position: sticky`) et respecte `env(safe-area-inset-bottom)`.
  `index.html` déclare déjà `viewport-fit=cover`.
- **Zone d'action** : `MicButton` porte aussi le bouton suivant (prop `next`, événement `next`), pour que le bouton principal reste à la même place dans toutes les activités.
  L'animation du micro qui glisse est coupée sous « animations réduites ».
- **Modèle de voix** : Kokoro-82M (licence Apache 2.0, poids et voix), par `kokoro-onnx` : pas de PyTorch, un modèle ONNX et un fichier de voix.
  Voix `af_heart` pour l'accent américain, `bf_emma` pour l'accent britannique : les mieux notées de chaque accent par l'auteur du modèle.
  Piper reste le repli : plus léger, mais sa voix est plus plate, ce qui compte pour un modèle d'accent.
- **Format** : MP3 mono, 24 kHz, 48 kbit/s.
  C'est le seul format que tous les Safari iOS lisent sans condition ; Opus en WebM ne marche que depuis iOS 17.4 environ, et Opus en CAF demande un autre fichier pour les autres navigateurs.
  Opus serait 30 % plus léger : sur des phrases de deux secondes, l'écart ne pèse rien.
- **Nom des fichiers** : empreinte du texte prononcé, de la voix et de la version du générateur.
  Un texte inchangé garde son fichier ; un texte modifié en reçoit un nouveau, et l'ancien est supprimé.
  Un index (`audio/index.json`) relie chaque texte affiché à son fichier, par accent : le front y trouve le fichier sans calcul ni attente.
- **Où vivent les fichiers** : dans le dépôt, sous `frontend/public/audio/`.
  702 fichiers et 7 Mo pour les quatre thèmes ; la génération complète prend 6 minutes sur un PC, et ne se refait que pour les textes modifiés.
  Les générer en CI ferait télécharger 300 Mo de modèle à chaque image, et un fichier validé à l'écoute pourrait changer sans qu'on le voie.
  La licence Apache 2.0 de Kokoro permet de redistribuer les fichiers.
- **Correction de prononciation** : champ facultatif `speechFixes` d'un thème, une liste `{ match, say }`.
  Le générateur remplace `match` (mot entier, sans tenir compte de la casse) par `say` avant de synthétiser ; le texte affiché ne change pas.
  Le validateur refuse une correction qui ne s'applique à aucun texte du thème.
- **Lecture** : `tts.ts` joue le fichier s'il existe, sinon la synthèse du navigateur.
  `play()` part dans le geste de l'apprenant, sans attente avant ; un seul élément `<audio>` sert toutes les lectures (iOS le débloque une fois pour toutes).
  La vitesse lente se règle par `playbackRate` (0,7), hauteur de voix préservée (`preservesPitch`).
- **Cache** : le service worker garde les fichiers audio au fil de l'usage (`CacheFirst`, lectures partielles prises en charge pour Safari) ; rien n'est préchargé d'avance.
- **Réécoute** : `MediaRecorder` enregistre pendant l'écoute du micro ; l'enregistrement reste en mémoire (URL `blob:`), jamais envoyé au serveur, libéré à la tentative suivante.
  Si l'enregistrement empêche la reconnaissance sur un navigateur, l'app garde l'enregistrement et propose « Je l'ai dit ».

## Testing Decisions

- Vitest : choix entre fichier et synthèse de secours, vitesse lente, réécoute (enregistreur simulé).
- Pytest : le générateur (collecte des textes, noms de fichiers, corrections, suppression des fichiers orphelins) avec une synthèse simulée, sans charger le modèle.
- Les fichiers générés se vérifient par leur durée et leur format, jamais à l'écoute sur la machine du mainteneur.
- Vérification dans le navigateur intégré au format mobile, clair et sombre, sans aucun son.

## Out of Scope

- L'analyse automatique de la prononciation : voir plus bas.
- Des fichiers audio pour les textes saisis par l'apprenant : il n'y en a pas.

## Plus tard : analyse de prononciation

Le but : dire à l'apprenant quel son il rate, pas seulement si la phrase est reconnue.
Deux voies existent.

### Voie 1 : un service cloud (Azure Pronunciation Assessment ou équivalent)

- **Ce que ça donne** : une note par phonème, par mot et pour la phrase (précision, fluidité, complétude, prosodie), prête à afficher.
- **Coût** : facturé à l'heure d'audio, environ 1 $ de l'heure au tarif standard ; une offre gratuite couvre 5 heures par mois.
  Pour un petit cercle d'apprenants qui parlent quelques minutes par jour, on reste dans l'offre gratuite ou à quelques euros par mois.
- **Vie privée** : la voix part chez un tiers (Microsoft), ce qui demande l'accord de chaque apprenant et une mention dans l'app.
  La reconnaissance de Chrome envoie déjà l'audio chez Google, mais là, ce serait notre choix et notre clé.
- **Difficulté** : faible côté code (un appel REST ou le SDK), mais il faut une clé gardée par le serveur, un proxy qui relaie l'audio, et du réseau.

### Voie 2 : un modèle local de reconnaissance de phonèmes

- **Ce que ça donne** : un modèle (par exemple wav2vec2 entraîné sur les phonèmes, de la famille `facebook/wav2vec2-lv-60-espeak-cv-ft`) transcrit l'audio en phonèmes ; on les aligne sur les phonèmes attendus (ceux du texte, par espeak-ng ou par le phonémiseur de Kokoro) et on signale les écarts.
- **Coût** : nul à l'usage ; un serveur qui supporte un modèle de 300 Mo à 1 Go, ou un modèle plus petit qui tourne dans le navigateur (ONNX, WebGPU), au prix de téléchargements lourds sur le téléphone.
- **Vie privée** : la voix reste sur notre serveur, ou même sur le téléphone.
- **Difficulté** : élevée.
  Les modèles de phonèmes se trompent souvent sur les voix d'apprenants, l'alignement demande du réglage, et il faut traduire les écarts en conseils lisibles (« ton *th* sonne comme un *z* »).
  Compter un lot entier d'essais avant de savoir si la note est assez juste pour être montrée.

**Reco** : commencer par la voie 1 en essai, avec l'accord explicite des apprenants, pour voir si la note aide vraiment ; ne passer à la voie 2 que si l'usage le justifie.
