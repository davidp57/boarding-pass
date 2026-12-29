<script setup lang="ts">
// Micro de 104 px, à maintenir pour parler (voir docs/architecture.md, « Maintenir pour parler ») :
// l'apprenant garde le doigt dessus, dit `expected`, puis relâche pour envoyer. Un appui court
// (moins de `HOLD_MS`) garde l'ancien mode, un appui pour commencer et un pour envoyer, pour qui
// ne peut pas maintenir le doigt. Glisser hors du bouton puis relâcher annule, sans échec.
// Espace et Entrée maintenus font la même chose. Pendant l'appui, le bouton grossit et une jauge
// suit le niveau de la voix. Le bouton passe par les états écoute → analyse → réussi ou à refaire ;
// une phrase refusée montre ce que l'app a entendu, une phrase validée avec des mots écorchés aussi
// (« Validé ! »), ces mots mis en valeur. Le mot appris dit seul n'est ni validé ni refusé : l'app
// demande toute la phrase. Un ou deux mots manquants qui se suivent sont cités ; sinon, `missing`
// donne leurs places à l'activité, qui les marque dans la phrase affichée. Le seuil suit l'exigence
// de prononciation du profil. Le repli « Je l'ai dit » apparaît dès que `needsSelfAssessment()` le
// demande : API absente, micro refusé ou absent, réseau absent, reconnaissance en panne,
// enregistrement qui gêne la reconnaissance, ou deux échecs d'affilée sur la phrase.
// Pendant l'écoute, la voix est aussi enregistrée (en mémoire) : après la tentative, « Moi » la
// rejoue et « Modèle » lit la phrase, pour comparer. Quand la reconnaissance passe par le serveur,
// c'est l'écoute elle-même qui enregistre (un seul micro ouvert), sur un flux gardé ouvert tant que
// le bouton est monté (`retainMic`), ou que la page le retient (`useMicHold`) : le micro capte dès
// l'appui suivant. Le bouton ne dit « Parle ! »
// (couleur lagon, anneau) qu'une fois le micro vraiment ouvert ; avant, « Une seconde… ».
// Avec `next`, le micro glisse sur le côté et rétrécit, et le bouton suivant prend sa place :
// le bouton principal reste au même endroit, sous le pouce (l'activité colle le bloc du micro en
// bas de l'écran avec `.thumb-foot`).
// Hors ligne, le micro ne fait qu'enregistrer : l'apprenant se compare au modèle, puis touche « Je
// l'ai dit ». La vérification revient seule avec le réseau (`services/voice/network.ts`).
// Dans une séance sans micro (`useSilentMode`), le bouton n'ouvre rien : il fait écouter la phrase,
// et « Je l'ai dit » prend la place du micro.
// Le slot `listen` met les boutons d'écoute du modèle sur la rangée de « Moi », à la place de
// « Modèle » : une rangée de moins, pour que la phrase à dire reste visible sur un petit écran.
// Événements : `result` (MatchResult, réussi ou non), `said` (« Je l'ai dit », sans
// vérification) et `next`. Le composant n'attribue aucune XP : l'activité enregistre l'événement.
import { computed, onBeforeUnmount, onMounted, ref, useSlots, useId, watch } from 'vue'

import { announce, type AnnouncementPart } from '@/components/ui/announcer'
import BpIcon from '@/components/ui/BpIcon.vue'
import { useSounds } from '@/components/ui/sounds'
import { toast } from '@/components/ui/toasts'
import {
  isMicFailure,
  matchUtterance,
  type HeardWord,
  type MatchResult,
  type RequiredWord,
} from '@/core/match'
import { missingGroups, missingHint } from '@/core/missing'
import {
  ASR_MESSAGES,
  AsrError,
  finishListening,
  listenAndScore,
  stopListening,
  usesServerRecognition,
} from '@/services/voice/asr'
import { playAudio, stopAudio } from '@/services/voice/audio'
import { primeLevelMeter, startLevelMeter } from '@/services/voice/level'
import {
  cancelRecording,
  isRecordingAvailable,
  lastRecording,
  retainMic,
  startRecording,
  stopRecording,
} from '@/services/voice/recorder'
import {
  canSpeak,
  needsSelfAssessment,
  recordRecordingConflict,
  resetFailures,
} from '@/services/voice/state'
import { speak, stopSpeaking } from '@/services/voice/tts'
import { useProfileStore } from '@/stores/profile'

import { usePronunciation } from './usePronunciation'
import { useSilentMode } from './useSilentMode'
import { useAudioNotice } from './useAudioNotice'
import { useVoiceState } from './useVoiceState'

/** `alone` : le mot appris a été dit sans sa phrase. */
export type MicStatus =
  | 'idle'
  | 'listen'
  | 'analyse'
  | 'ok'
  | 'retry'
  | 'alone'
  | 'error'
  | 'recorded'

/** En deçà, un appui est un appui court : l'écoute continue après le relâcher. */
const HOLD_MS = 300
/** Marge autour du bouton avant qu'un doigt qui glisse soit « dehors » (annulation). */
const OUTSIDE_MARGIN_PX = 24

const props = withDefaults(
  defineProps<{
    /** Phrase anglaise attendue. */
    expected: string
    /** Aide affichée avant l'écoute. */
    idleHelp?: string
    /** Texte affiché sous « Parfait ! » ; par défaut, la phrase reconnue. */
    successHelp?: string
    /**
     * Juge autrement qu'en comparant à `expected` (réponse libre par mots-clés) ; `expected`
     * sert alors de clé pour compter les échecs du repli « Je l'ai dit ».
     */
    judge?: (alternatives: string[]) => MatchResult
    /** Mot de `expected` à dire absolument : sans lui, la phrase est refusée. */
    required?: RequiredWord
    /** La phrase est à trouver : tant qu'elle n'est pas validée, aucun message n'en donne un mot. */
    secret?: boolean
    /** Montre le repli « Je l'ai dit » quand il est utile ; faux pour une mesure au micro seul. */
    allowSaid?: boolean
    /** Libellé du bouton suivant ; présent, il prend la place du micro. */
    next?: string
    /**
     * Phrase lue par « Modèle » ; par défaut `expected`, sauf avec `judge` (pas de modèle).
     * Une chaîne vide masque le bouton.
     */
    model?: string
    /** Enregistre la voix pendant l'écoute, pour « Moi » ; vrai par défaut. */
    record?: boolean
  }>(),
  {
    idleHelp: 'Garde le doigt sur le micro et lis la phrase à voix haute, tranquillement.',
    successHelp: undefined,
    judge: undefined,
    required: undefined,
    secret: false,
    allowSaid: true,
    next: undefined,
    model: undefined,
    record: true,
  },
)

const emit = defineEmits<{
  result: [result: MatchResult]
  /** Le micro marchait, et n'a rien entendu (silence, ou délai dépassé) : aucun `result`. */
  silence: []
  said: []
  next: []
}>()
/**
 * Mots à marquer dans la phrase que l'activité affiche (`missing.ts`), quand il en manquait trop
 * pour les citer ; vide le reste du temps.
 */
const marked = defineModel<readonly number[]>('missing', { default: () => [] })

const voice = useVoiceState()
const notice = useAudioNotice()
const silent = useSilentMode()
const sounds = useSounds()
const profile = useProfileStore()
const { threshold } = usePronunciation()
const slots = useSlots()
const status = ref<MicStatus>('idle')
const interim = ref('')
/** Mots attendus absents de la dernière tentative jugée : leurs places dans la phrase. */
const missing = ref<number[]>([])
/** Le mot obligatoire n'a pas été dit, et ce qui a été entendu à sa place. */
const lacking = ref<MatchResult['lacking']>()
/** Le mot appris, dit sans sa phrase. */
const alone = ref<string>()
const errorMessage = ref<string | null>(null)
/** URL `blob:` de la dernière tentative, pour « Moi ». */
const mine = ref<string | null>(null)
const comparing = ref<'me' | 'model' | null>(null)
/** La tentative en cours passe par le serveur (relevé à chaque appui). */
const viaServer = ref(false)
/** La tentative en cours n'est qu'un enregistrement (relevé à chaque appui, le réseau peut changer). */
const recordingOnly = ref(false)
/** Le réseau a lâché pendant l'analyse : la tentative reste à comparer. */
const unsent = ref(false)
/** Le doigt (ou la touche) tient le micro depuis le début de la tentative. */
const held = ref(false)
/** Le micro capte (après l'autorisation, au premier usage) : un relâcher a de quoi envoyer. */
const capturing = ref(false)
/** Le doigt a glissé hors du bouton : le relâcher annulera. */
const outside = ref(false)
/** Niveau de la voix, de 0 à 1, pour la jauge ; `levelSeen` : une mesure est arrivée. */
const level = ref(0)
const levelSeen = ref(false)
/** Ce que l'app a entendu à la dernière tentative jugée, mot à mot (écorchés marqués). */
const heard = ref<HeardWord[]>([])
/** Score de la dernière tentative jugée. */
const lastScore = ref(0)
const micEl = ref<HTMLButtonElement | null>(null)

const canRecord = computed(() => !silent.value && props.record && isRecordingAvailable())
/** Le navigateur ou le serveur sait écouter, et rien ne l'en empêche en ce moment. */
const canCheck = computed(() => voice.value.asrAvailable && !voice.value.offline)
// Sans reconnaissance (hors ligne, ou quand elle se bat avec l'enregistrement pour le micro), le micro
// ne fait plus qu'enregistrer : un appui pour commencer, un autre pour arrêter. Seulement si
// « Je l'ai dit » existe : c'est lui qui valide, une mesure au micro seul n'a pas d'autre issue
const recordOnly = computed(
  () => props.allowSaid && canRecord.value && (!canCheck.value || voice.value.recordingConflict),
)
const micEnabled = computed(() => !silent.value && (canCheck.value || recordOnly.value))
const showSaid = computed(
  () =>
    props.allowSaid &&
    (silent.value ||
      needsSelfAssessment(voice.value) ||
      // Rien n'a jugé cette tentative : même le réseau revenu, « Je l'ai dit » la valide
      status.value === 'recorded' ||
      (status.value === 'error' && recordingOnly.value)),
)
const busy = computed(() => status.value === 'listen' || status.value === 'analyse')
/** Une tentative commencée se termine toujours, même si le réseau lâche en route. */
const pressable = computed(() => micEnabled.value || busy.value)
const hasNext = computed(() => Boolean(props.next))
const modelText = computed(() => props.model ?? (props.judge ? '' : props.expected))
const showCompare = computed(() => mine.value !== null && !busy.value)
/** « Modèle » : pour comparer, ou pour écouter la phrase quand on ne peut pas la dire. */
const showModel = computed(
  () => (showCompare.value || silent.value) && Boolean(modelText.value) && !slots.listen,
)
/** Validée sans être parfaite : un mot écorché, manquant ou en trop. Retour sur l'accent. */
const imperfect = computed(() => status.value === 'ok' && lastScore.value < 1)
const hasClose = computed(() => heard.value.some((word) => word.close))
const showHeard = computed(
  () => (status.value === 'retry' || imperfect.value) && heard.value.length > 0,
)

const title = computed(() => {
  if (silent.value) {
    if (hasNext.value) return "C'est noté"
    return modelText.value || slots.listen ? 'Écoute la phrase' : 'Dis-le dans ta tête'
  }
  switch (status.value) {
    case 'listen':
      if (outside.value) return 'Relâche pour annuler'
      // Le micro ne capte pas encore (ouverture, autorisation) : parler maintenant serait perdu
      return capturing.value ? 'Parle !' : 'Une seconde…'
    case 'analyse':
      return "J'analyse…"
    case 'ok':
      return imperfect.value ? 'Validé !' : 'Parfait !'
    case 'retry':
      return 'Presque !'
    case 'alone':
      return 'Bon début !'
    case 'error':
      return 'On réessaie ?'
    case 'recorded':
      return 'Écoute-toi'
    default:
      if (micEnabled.value) return 'Maintiens pour parler'
      return props.allowSaid ? 'Dis-le à voix haute' : 'Pas de vérification'
  }
})

/** Nom du modèle dans l'aide : celui du bouton qui le lit. */
const modelName = slots.listen ? 'la phrase' : 'le modèle'

/** Rien à dévoiler : la phrase est encore à trouver. */
const hidden = computed(() => props.secret && status.value !== 'ok')
/** Ce qui manquait à une phrase jugée, sauf si le message parle déjà du mot appris. */
const hint = computed(() => {
  if (status.value !== 'ok' && (status.value !== 'retry' || lacking.value)) return null
  return missingHint(props.expected, missing.value)
})
watch(
  () => (hint.value?.kind === 'part' && !hidden.value ? missing.value : []),
  (words) => {
    if (words.length > 0 || marked.value.length > 0) marked.value = words
  },
)

/** « Il manquait… », sans point final. */
const lackingText = computed(() =>
  hint.value?.kind === 'quote' && !hidden.value
    ? `Il manquait «\u00a0${hint.value.text}\u00a0»`
    : 'Il manquait une partie de la phrase',
)

const offlineHelp = computed(() => {
  const start = 'Hors ligne, je ne peux pas vérifier ta voix.'
  if (!props.allowSaid) return `${start} Cet exercice demande le réseau.`
  if (!recordOnly.value) return `${start} Dis la phrase, puis touche « Je l'ai dit ».`
  return `${start} Enregistre-toi, compare, puis touche « Je l'ai dit ».`
})

const help = computed(() => {
  if (silent.value) {
    if (hasNext.value) return 'Tu la diras à voix haute une prochaine fois.'
    return "Répète dans ta tête, puis touche « Je l'ai dit »."
  }
  switch (status.value) {
    case 'listen':
      if (outside.value) return 'Rien ne sera envoyé.'
      if (!capturing.value) return "J'ouvre le micro."
      if (interim.value) return `« ${interim.value} »`
      // Appui court : la capture continue, c'est un second appui qui l'arrête
      if (!held.value && recordingOnly.value) return 'Touche le micro pour arrêter.'
      if (!held.value && viaServer.value) return 'Touche le micro pour envoyer.'
      if (held.value) return recordingOnly.value ? 'Relâche pour arrêter.' : 'Relâche pour envoyer.'
      return 'Lis la phrase à voix haute, tranquillement.'
    case 'analyse':
      return interim.value ? `« ${interim.value} »` : 'Un instant.'
    case 'ok':
      if (props.successHelp) return props.successHelp
      // Validée mais imparfaite : ce qui manquait, puis les mots écorchés
      if (hint.value) {
        // Les mots manquants sont déjà marqués dans la phrase : pas d'autre « mots en couleur »
        return hasClose.value && hint.value.kind === 'quote'
          ? `${lackingText.value} ; écoute ${modelName} pour les mots en couleur.`
          : `${lackingText.value}.`
      }
      return hasClose.value ? `Écoute ${modelName} pour les mots en couleur.` : 'Bien dit.'
    case 'retry':
      if (lacking.value) {
        const { form, heard: instead } = lacking.value
        if (hidden.value)
          return instead
            ? `J'ai entendu «\u00a0${instead}\u00a0» à la place du mot à trouver. Réessaie.`
            : "Je n'ai pas entendu le mot à trouver. Réessaie."
        return instead
          ? `J'ai entendu «\u00a0${instead}\u00a0» à la place de «\u00a0${form}\u00a0». Réessaie.`
          : `Je n'ai pas entendu «\u00a0${form}\u00a0». Réessaie.`
      }
      return hint.value ? `${lackingText.value}. Réessaie.` : 'Réessaie, un peu plus lentement.'
    case 'alone':
      return hidden.value
        ? "C'est le bon mot. Maintenant, dis toute la phrase."
        : `Oui pour «\u00a0${alone.value}\u00a0»\u00a0! Maintenant, dis toute la phrase.`
    case 'error':
      return errorMessage.value ?? ASR_MESSAGES.other
    case 'recorded': {
      const next = modelText.value
        ? `Compare avec ${modelName}, puis touche « Je l'ai dit ».`
        : "Réécoute-toi, puis touche « Je l'ai dit »."
      return unsent.value ? `Je n'ai pas pu envoyer ta voix. ${next}` : next
    }
    default:
      if (voice.value.offline && voice.value.asrAvailable) return offlineHelp.value
      if (recordOnly.value) return 'Garde le doigt sur le micro pendant que tu dis la phrase.'
      return voice.value.asrAvailable ? props.idleHelp : ASR_MESSAGES.unavailable
  }
})

/**
 * Dit le résultat de la tentative, une fois. Le texte affiché, lui, n'est pas une zone annoncée : il
 * change à chaque état et à chaque mot reconnu, et le lecteur d'écran parlerait dans le micro.
 */
function announceOutcome(): void {
  const parts: AnnouncementPart[] = [title.value]
  if (status.value !== 'ok' || imperfect.value || props.successHelp) parts.push(help.value)
  // Marqués à l'écran dans la phrase : à l'oreille, il faut les dire
  if (hint.value?.kind === 'part' && !hidden.value)
    parts.push('Mots manquants :', {
      en: missingGroups(props.expected, missing.value).join(', '),
    })
  if (showHeard.value)
    parts.push("J'ai entendu :", { en: heard.value.map((word) => word.text).join(' ') })
  announce(parts)
}

const micLabel = computed(() => {
  if (busy.value) return recordingOnly.value ? "Arrêter l'enregistrement" : "Arrêter l'écoute"
  if (hasNext.value) return 'Redire la phrase'
  return 'Parler dans le micro'
})

let attempt = 0

/** Arrête « Moi » ou « Modèle » en cours. */
function stopComparing(): void {
  if (comparing.value) stopSpeaking()
  comparing.value = null
}

/** Nouvelle tentative : l'enregistrement précédent ne sert plus. */
function forgetMine(): void {
  stopComparing()
  mine.value = null
}

/** Oublie ce que la dernière tentative a donné. */
function forgetOutcome(): void {
  interim.value = ''
  missing.value = []
  lacking.value = undefined
  alone.value = undefined
  heard.value = []
  lastScore.value = 0
  errorMessage.value = null
  unsent.value = false
}

// ── Appui sur le micro ───────────────────────────────────────────────────────────────────────
// Un appui commence la tentative ; son relâcher l'envoie s'il a duré au moins `HOLD_MS`, sinon
// la tentative continue jusqu'à l'appui suivant. Le `click` qui suit un appui au doigt ou au
// clavier est ignoré ; un `click` seul (lecteur d'écran, contrôle de sélection) bascule.

let pressedAt = 0
let pressTurn = 0
let pressKey: string | null = null
// Le `click` que le navigateur tire d'un appui déjà traité : avalé s'il suit de près le relâcher
let swallowClick = false
let swallowUntil = 0
let stopMeter = () => {}

function press(): void {
  swallowClick = true
  if (!pressable.value || status.value === 'analyse') return
  // Second appui d'un appui court : on envoie (ou on arrête l'enregistrement) tout de suite
  if (busy.value) return finishAttempt()
  void startAttempt()
  held.value = true
  outside.value = false
  pressedAt = Date.now()
  pressTurn = attempt
}

function release(cancel: boolean): void {
  swallowUntil = Date.now() + 1000
  if (!held.value) return
  held.value = false
  const wasOutside = outside.value
  outside.value = false
  // Le butoir a pu arrêter la capture, ou l'écoute a pu conclure seule, pendant l'appui
  if (pressTurn !== attempt || status.value !== 'listen') return
  if (cancel || wasOutside) reset()
  // Relâché avant que le micro capte (le doigt s'est levé pour autoriser le micro, au premier
  // usage) : rien à envoyer encore, la tentative continue comme après un appui court
  else if (Date.now() - pressedAt >= HOLD_MS && capturing.value) finishAttempt()
}

function onPointerDown(event: PointerEvent): void {
  if (event.button !== 0) return
  // Le doigt reste « au bouton » même s'il glisse : le relâcher arrive ici, où qu'il soit
  try {
    micEl.value?.setPointerCapture(event.pointerId)
  } catch {
    // Pointeur déjà relâché : rien à capturer
  }
  press()
}

// iOS lance sa propre reconnaissance de geste sur un doigt maintenu : il sélectionne le texte le
// plus proche du point d'appui (le libellé d'un bouton voisin), avec loupe et menu « Copier ».
// `user-select: none` sur le micro ne l'en empêche pas. Annuler `touchstart` coupe ce geste à la
// source ; les Pointer Events, eux, arrivent toujours (`pointerdown` est déjà passé, et
// `pointermove`, `pointerup` suivent). Seul le `click` de compatibilité disparaît : il était de
// toute façon avalé après un appui au doigt. L'écouteur doit être non passif pour pouvoir annuler.
function onTouchStart(event: TouchEvent): void {
  if (event.cancelable) event.preventDefault()
}

/** Une sélection apparue malgré tout pendant l'appui est vidée aussitôt. */
function clearSelection(): void {
  const selection = document.getSelection()
  if (selection && selection.rangeCount > 0) selection.removeAllRanges()
}

// Le flux du micro reste ouvert tant qu'un bouton est monté (reconnaissance par le serveur) ;
// quitter l'activité, la séance ou la page le coupe
let releaseMic = () => {}

onMounted(() => {
  micEl.value?.addEventListener('touchstart', onTouchStart, { passive: false })
  if (!silent.value) releaseMic = retainMic()
})

watch(held, (value) => {
  if (value) {
    clearSelection()
    document.addEventListener('selectionchange', clearSelection)
  } else {
    document.removeEventListener('selectionchange', clearSelection)
  }
})

function onPointerMove(event: PointerEvent): void {
  if (!held.value || !micEl.value) return
  const box = micEl.value.getBoundingClientRect()
  outside.value =
    event.clientX < box.left - OUTSIDE_MARGIN_PX ||
    event.clientX > box.right + OUTSIDE_MARGIN_PX ||
    event.clientY < box.top - OUTSIDE_MARGIN_PX ||
    event.clientY > box.bottom + OUTSIDE_MARGIN_PX
}

function onKeyDown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && held.value) {
    event.preventDefault()
    pressKey = null
    return release(true)
  }
  if (event.key !== ' ' && event.key !== 'Enter') return
  // Sans ça, le navigateur transformerait la touche en `click`
  event.preventDefault()
  if (event.repeat || pressKey) return
  pressKey = event.key
  press()
}

function onKeyUp(event: KeyboardEvent): void {
  if (event.key !== pressKey) return
  event.preventDefault()
  pressKey = null
  release(false)
}

function onBlur(): void {
  // Le focus part pendant l'appui au clavier : la touche relâchée ailleurs ne reviendra pas
  if (pressKey) {
    pressKey = null
    release(true)
  }
}

function onClick(): void {
  if (swallowClick) {
    swallowClick = false
    if (held.value || Date.now() < swallowUntil) return
  }
  if (!pressable.value || status.value === 'analyse') return
  if (busy.value) finishAttempt()
  else void startAttempt()
}

/** L'apprenant a fini sa phrase : elle part être jugée, ou l'enregistrement s'arrête. */
function finishAttempt(): void {
  if (status.value !== 'listen') return
  if (recordingOnly.value) {
    void finishRecording(attempt)
    return
  }
  finishListening()
  // Le navigateur conclut sans prévenir que la parole est finie : l'écran passe à l'analyse
  // (une écoute qui n'avait pas encore capté s'interrompt, et l'écran revient au départ)
  if (status.value === 'listen') status.value = 'analyse'
}

/** Reçoit le niveau de la voix (jauge). */
function onLevel(value: number): void {
  level.value = value
  if (value > 0) levelSeen.value = true
}

/** Jauge branchée sur le flux de l'enregistrement (la reconnaissance du navigateur n'en donne pas). */
function meterOn(stream: MediaStream): void {
  stopMeter()
  stopMeter = startLevelMeter(stream, onLevel)
}

function meterOff(): void {
  stopMeter()
  stopMeter = () => {}
  level.value = 0
}

async function startAttempt(): Promise<void> {
  const turn = ++attempt
  recordingOnly.value = recordOnly.value
  viaServer.value = !recordingOnly.value && usesServerRecognition()
  forgetMine()
  // Une lecture (phrase modèle, « Moi ») qui joue encore se coupe avant d'ouvrir le micro
  stopSpeaking()
  forgetOutcome()
  levelSeen.value = false
  capturing.value = false
  status.value = 'listen'
  // Dans le geste : iOS laisse muet un contexte audio créé ou relancé plus tard
  if (canRecord.value && !viaServer.value) primeLevelMeter()
  if (recordingOnly.value) {
    // La garde de durée coupe le micro : l'écran passe à la réécoute au lieu de rester sur « Parle ! »
    const autoStop = () => {
      if (turn === attempt && status.value === 'listen') void finishRecording(turn)
    }
    // Hors ligne sur iPhone, le flux gardé sert aussi à s'enregistrer : un seul micro ouvert
    const started = await startRecording(autoStop, meterOn, usesServerRecognition())
    if (started && turn === attempt) capturing.value = true
    if (!started && turn === attempt) {
      errorMessage.value = "Je n'arrive pas à enregistrer ta voix. Touche « Je l'ai dit »."
      status.value = 'error'
      announceOutcome()
    }
    return
  }
  // La reconnaissance part d'abord, dans le geste (contrainte iOS) ; l'enregistrement suit
  const listening = listenAndScore(
    {
      key: props.expected,
      score: (alternatives) => {
        const result = props.judge
          ? props.judge(alternatives)
          : matchUtterance(props.expected, alternatives, threshold.value, props.required)
        // Ce que l'app a entendu, montré si la phrase est refusée ou imparfaite (retour sur
        // l'accent) ; un juge qui ne compare pas de phrase laisse la première alternative
        if (turn === attempt) {
          heard.value = result.heard ?? plainWords(alternatives[0] ?? '')
          lastScore.value = result.score
        }
        return result
      },
    },
    {
      onInterim: (text) => {
        if (turn === attempt) interim.value = text
      },
      onSpeechEnd: () => {
        if (turn === attempt) status.value = 'analyse'
      },
      onLevel: (value) => {
        if (turn === attempt) onLevel(value)
      },
      onEvent: (event) => {
        if (event.name === 'audiostart' && turn === attempt) capturing.value = true
      },
    },
  )
  // Par le serveur, l'écoute enregistre déjà : on ne rouvre pas le micro une seconde fois
  const recording =
    canRecord.value && !viaServer.value
      ? startRecording(undefined, (stream) => turn === attempt && meterOn(stream))
      : Promise.resolve(false)
  try {
    const result = await listening
    await keepRecording(turn)
    if (turn !== attempt) return
    missing.value = result.missing
    lacking.value = result.lacking
    alone.value = result.alone
    status.value = result.ok ? 'ok' : isMicFailure(result) ? 'retry' : 'alone'
    // Avant l'événement : l'activité qui en sait plus remplace cette annonce par la sienne
    announceOutcome()
    // Ni réussite ni échec : pas de bruitage pour le mot dit seul
    if (status.value !== 'alone') sounds.play(result.ok ? 'ok' : 'retry')
    emit('result', result)
  } catch (error) {
    const recorded = await recording
    await keepRecording(turn)
    if (turn !== attempt) return
    if (error instanceof AsrError && error.code === 'aborted') {
      status.value = 'idle'
      return
    }
    // Le réseau a lâché : la voix enregistrée reste, l'apprenant la compare lui-même
    if (props.allowSaid && voice.value.offline) {
      unsent.value = mine.value !== null
      status.value = unsent.value ? 'recorded' : 'idle'
      announceOutcome()
      return
    }
    // Le micro « absent » alors qu'on l'enregistrait : c'est l'enregistrement qui le prenait
    if (recorded && error instanceof AsrError && error.code === 'audio-capture') {
      recordRecordingConflict()
    }
    errorMessage.value = error instanceof Error ? error.message : ASR_MESSAGES.other
    status.value = 'error'
    announceOutcome()
    if (error instanceof AsrError && (error.code === 'no-speech' || error.code === 'timeout'))
      emit('silence')
  }
}

/** Une alternative mot à mot, sans mot écorché marqué. */
function plainWords(text: string): HeardWord[] {
  return text
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => ({ text: word, close: false }))
}

/** Arrête l'enregistrement de la tentative `turn` et le garde pour « Moi ». */
async function keepRecording(turn: number): Promise<void> {
  if (!canRecord.value) return
  // La garde de durée, ou l'écoute par le serveur, a pu arrêter l'enregistrement avant
  const recording = (await stopRecording()) ?? lastRecording()
  if (turn === attempt) mine.value = recording?.url ?? null
}

/** `quiet` : l'apprenant a déjà touché « Je l'ai dit », il n'y a plus rien à lui demander. */
async function finishRecording(turn: number, quiet = false): Promise<void> {
  // La garde de durée a pu arrêter l'enregistrement avant l'apprenant
  const recording = (await stopRecording()) ?? lastRecording()
  if (turn === attempt) mine.value = recording?.url ?? null
  if (turn !== attempt) return
  status.value = mine.value ? 'recorded' : 'idle'
  if (!quiet) announceOutcome()
}

async function playMine(): Promise<void> {
  if (!mine.value) return
  if (comparing.value === 'me') return stopComparing()
  stopComparing()
  comparing.value = 'me'
  try {
    await playAudio(mine.value)
  } catch {
    toast("Ton enregistrement n'a pas pu être lu.", { tone: 'bad' })
  } finally {
    if (comparing.value === 'me') comparing.value = null
  }
}

async function playModel(): Promise<void> {
  if (comparing.value === 'model') return stopComparing()
  stopComparing()
  comparing.value = 'model'
  try {
    await speak(modelText.value, { accent: profile.profile?.voice ?? 'en-US' })
  } catch (error) {
    if (notice.tell(error)) return
    toast(error instanceof Error ? error.message : 'La lecture a échoué.', { tone: 'bad' })
  } finally {
    if (comparing.value === 'model') comparing.value = null
  }
}

function onSaid(): void {
  if (busy.value) {
    if (recordingOnly.value) void finishRecording(attempt, true)
    else stopListening()
  }
  announce("C'est noté.")
  emit('said')
}

function onNext(): void {
  stopComparing()
  emit('next')
}

/** Revient à l'état de départ ; `forgetFailures` remet aussi à zéro les échecs de la phrase. */
function reset(forgetFailures = false): void {
  attempt += 1
  if (busy.value) stopListening()
  void cancelRecording()
  forgetMine()
  meterOff()
  held.value = false
  outside.value = false
  status.value = 'idle'
  forgetOutcome()
  if (forgetFailures) resetFailures()
}

// Le signal de départ : sans lui, qui n'a pas l'écran parle dans un micro encore fermé
watch(capturing, (value) => {
  if (value && status.value === 'listen') announce('Parle !')
})

// La jauge ne suit la voix que pendant la capture
watch(status, (value) => {
  if (value !== 'listen') meterOff()
})

// Nouvelle phrase : on repart de l'état de départ et de zéro échec, sinon « Je l'ai dit »
// resterait affiché d'emblée après deux échecs sur la phrase précédente
watch(
  () => props.expected,
  () => reset(true),
)

onBeforeUnmount(() => {
  attempt += 1
  // L'activité garde sa phrase, ou en affiche une autre : les marques ne valent plus
  if (marked.value.length > 0) marked.value = []
  micEl.value?.removeEventListener('touchstart', onTouchStart)
  document.removeEventListener('selectionchange', clearSelection)
  meterOff()
  if (busy.value) stopListening()
  void cancelRecording().then(releaseMic)
  if (comparing.value === 'me') stopAudio()
  else if (comparing.value) stopSpeaking()
})

// Un lecteur d'écran clique, il ne maintient pas : la consigne se lit avec le bouton, avant l'écoute
const tapHelpId = useId()

defineExpose({ reset, status })
</script>

<template>
  <div
    class="mic-zone"
    :class="{ 'mic-zone--next': hasNext }"
    :data-mic="status"
    :data-level="levelSeen ? 'live' : undefined"
    :data-capture="status === 'listen' && capturing ? 'on' : undefined"
    :style="{ '--level': level.toFixed(2) }"
  >
    <div class="mic-text">
      <p class="mic-state">{{ title }}</p>
      <p class="mic-help">{{ help }}</p>
      <p v-if="showHeard" class="mic-heard">
        J'ai entendu :
        <em lang="en"
          ><template v-for="(word, index) in heard" :key="index"
            >{{ index > 0 ? ' ' : ''
            }}<mark v-if="word.close" class="mic-close">{{ word.text }}</mark
            ><template v-else>{{ word.text }}</template></template
          ></em
        >
      </p>
    </div>
    <div
      v-if="showCompare || showModel || $slots.listen"
      class="compare"
      role="group"
      :aria-label="showCompare ? 'Comparer' : 'Écouter'"
    >
      <slot name="listen" />
      <button
        v-if="showCompare"
        type="button"
        class="cmp"
        :class="{ 'cmp--on': comparing === 'me' }"
        @click="playMine"
      >
        <BpIcon name="mic" :size="18" />Moi
      </button>
      <button
        v-if="showModel"
        type="button"
        class="cmp"
        :class="{ 'cmp--on': comparing === 'model' }"
        :disabled="!canSpeak(voice)"
        @click="playModel"
      >
        <BpIcon name="speaker" :size="18" />Modèle
      </button>
    </div>
    <div class="dock" :class="{ 'dock--silent': silent }">
      <button
        v-if="!silent"
        ref="micEl"
        type="button"
        class="mic"
        :class="{ 'mic--held': held, 'mic--outside': outside }"
        :aria-label="micLabel"
        :aria-pressed="busy"
        :aria-describedby="busy ? undefined : tapHelpId"
        :disabled="!pressable"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="release(false)"
        @pointercancel="release(true)"
        @keydown="onKeyDown"
        @keyup="onKeyUp"
        @blur="onBlur"
        @click="onClick"
        @contextmenu.prevent
      >
        <BpIcon v-if="status === 'ok'" name="check" :size="48" />
        <BpIcon v-else-if="status === 'retry'" name="retry" :size="44" />
        <BpIcon v-else name="mic" :size="44" />
      </button>
      <span v-if="!silent" :id="tapHelpId" class="sr-only" aria-hidden="true"
        >Un appui pour parler, un second pour envoyer.</span
      >
      <Transition name="swap">
        <button v-if="hasNext" type="button" class="next" @click="onNext">{{ next }}</button>
      </Transition>
      <button v-if="showSaid && !hasNext" type="button" class="said" @click="onSaid">
        Je l'ai dit
      </button>
    </div>
  </div>
</template>

<style scoped>
/*
 * L'activité pose le bloc qui contient le micro dans un pied `.thumb-foot` (base.css), collé en
 * bas de l'écran : `sticky` ne sort pas de son parent, c'est donc le bloc enfant direct de
 * l'activité qui colle, pas cette zone.
 */
/*
 * Rien à copier dans la zone du micro (état, aide, « J'ai entendu », « Moi », « Modèle ») : sans
 * ça, iOS y lance une sélection quand un doigt reste posé à côté.
 */
.mic-zone {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  width: 100%;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}

.dock {
  position: relative;
  width: 100%;
  height: 104px;
}

.mic {
  position: absolute;
  top: 0;
  left: calc(50% - 52px);
  width: 104px;
  height: 104px;
  border-radius: 50%;
  border: 0;
  display: grid;
  place-items: center;
  background: var(--tangerine);
  color: var(--on-bright);
  box-shadow: var(--shadow-press);
  transform-origin: left center;
  /* Pendant l'appui : ni défilement ni double-tap zoom ; la sélection est coupée par la zone et par
     l'annulation de `touchstart` */
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
  transition:
    left var(--t-mid) var(--ease-out),
    scale var(--t-mid) var(--ease-out),
    translate var(--t-fast) var(--ease-out),
    box-shadow var(--t-fast),
    background var(--t-fast);
}

/* Le micro glisse à gauche et rétrécit : le bouton suivant prend sa place */
.mic-zone--next .mic {
  left: 0;
  scale: 0.6;
}

.mic:active:not(:disabled) {
  translate: 0 4px;
  box-shadow: 0 1px 0 var(--tangerine-deep);
}

/* Le doigt tient le micro : il grossit, sous le doigt */
.mic--held {
  scale: 1.12;
  transform-origin: center;
}

.mic-zone--next .mic--held {
  scale: 0.68;
  transform-origin: left center;
}

/* Doigt sorti du bouton : le relâcher annule */
.mic--outside {
  background: var(--sunk);
  color: var(--muted);
}

.mic:disabled {
  background: var(--sunk);
  color: var(--muted);
  box-shadow: none;
}

.mic::before {
  content: '';
  position: absolute;
  inset: -10px;
  border-radius: 50%;
  border: 4px solid var(--tangerine);
  opacity: 0;
}

/* Le micro ne capte pas encore : bouton éteint, sans anneau (« Une seconde… ») */
[data-mic='listen']:not([data-capture]) .mic:not(.mic--outside) {
  background: var(--sunk);
  color: var(--muted);
  box-shadow: 0 5px 0 var(--line);
}

/* Le micro capte : bouton lagon et anneau (« Parle ! ») */
[data-mic='listen'][data-capture] .mic:not(.mic--outside) {
  background: var(--lagoon);
  color: var(--on-lagoon);
  box-shadow: 0 5px 0 color-mix(in srgb, var(--lagoon) 60%, black);
}

[data-mic='listen'][data-capture] .mic::before {
  border-color: var(--lagoon);
  animation: pulse 1.4s var(--ease-out) infinite;
}

/* Jauge : l'anneau suit le niveau de la voix dès qu'une mesure arrive (sinon, il pulse) */
[data-mic='listen'][data-capture][data-level='live'] .mic::before {
  animation: none;
  opacity: calc(0.35 + var(--level) * 0.65);
  scale: calc(1 + var(--level) * 0.3);
  transition:
    scale 80ms linear,
    opacity 80ms linear;
}

[data-mic='analyse'] .mic::before {
  opacity: 1;
  border-style: dashed;
  animation: spin 1.6s linear infinite;
}

[data-mic='ok'] .mic {
  background: var(--ok);
  color: var(--on-state);
  box-shadow: 0 5px 0 var(--ok-deep);
}

[data-mic='retry'] .mic {
  background: var(--bad);
  color: var(--on-state);
  box-shadow: 0 5px 0 var(--bad-deep);
}

[data-mic='ok'] .mic svg {
  animation: pop var(--t-mid) var(--ease-bounce);
}

.next {
  position: absolute;
  top: 50%;
  left: 50%;
  translate: -50% -50%;
  width: min(220px, calc(100% - 140px));
  min-height: 72px;
  padding: 0 18px;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--tangerine);
  color: var(--on-bright);
  box-shadow: var(--shadow-press);
  font-family: var(--f-display);
  font-size: var(--text-24);
  font-weight: 800;
  letter-spacing: 0.02em;
  transition:
    translate var(--t-fast) var(--ease-out),
    box-shadow var(--t-fast);
}

.next:active {
  translate: -50% calc(-50% + 4px);
  box-shadow: 0 1px 0 var(--tangerine-deep);
}

/* Le bouton suivant naît du micro : il grossit depuis le centre, avec un léger rebond */
.swap-enter-active {
  transition:
    scale var(--t-mid) var(--ease-bounce),
    opacity var(--t-fast);
}

.swap-enter-from {
  scale: 0.5;
  opacity: 0;
}

.said {
  position: absolute;
  top: 50%;
  right: 0;
  translate: 0 -50%;
  /* La place libre à droite du micro (104 px) : à grand texte, passe sur deux lignes, jamais dessus */
  width: min(140px, calc(50% - 62px));
  min-height: var(--tap-main);
  padding: 4px;
  border: 2px solid var(--sun-deep);
  border-radius: var(--r-m);
  background: var(--sun);
  color: var(--on-bright);
  box-shadow: 0 4px 0 var(--sun-deep);
  font-weight: 800;
  font-size: min(var(--text-17), 6.5vw);
  line-height: 1.15;
}

.said:active {
  translate: 0 calc(-50% + 3px);
  box-shadow: 0 1px 0 var(--sun-deep);
}

/* Séance sans micro : « Je l'ai dit » est le bouton principal, à la place du micro */
.dock--silent {
  height: 72px;
}

.dock--silent .said {
  right: auto;
  left: 50%;
  translate: -50% -50%;
  width: min(220px, 100%);
  min-height: 72px;
  border: 0;
  border-radius: var(--r-pill);
  background: var(--tangerine);
  box-shadow: var(--shadow-press);
  font-family: var(--f-display);
  font-size: var(--text-24);
}

.dock--silent .said:active {
  translate: -50% calc(-50% + 4px);
  box-shadow: 0 1px 0 var(--tangerine-deep);
}

.mic-text {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
  text-align: center;
}

.mic-state {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-26);
  line-height: 1.1;
}

.mic-help {
  color: var(--muted);
  font-size: var(--text-15);
  max-width: 32ch;
}

/* Ce que l'app a entendu : un retour sur l'accent, sans jugement */
.mic-heard {
  color: var(--muted);
  font-size: var(--text-15);
  max-width: 32ch;
}

.mic-heard em {
  color: var(--ink);
  font-weight: 700;
}

/* Mot écorché : en couleur et souligné d'une vague (la couleur seule ne suffit pas) */
.mic-close {
  background: none;
  color: var(--tangerine-ink);
  text-decoration: underline wavy var(--tangerine);
  text-decoration-skip-ink: none;
  text-underline-offset: 4px;
}

.compare {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 10px;
}

.compare:has(:deep(.speak)) {
  gap: 8px;
}

.compare:has(:deep(.speak)) .cmp {
  min-width: 0;
  padding: 0 12px;
  font-size: var(--text-14);
}

.cmp {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: var(--tap);
  min-width: 112px;
  justify-content: center;
  padding: 0 16px;
  border: 2px solid var(--line);
  border-radius: var(--r-pill);
  background: var(--surface);
  color: var(--ink);
  font-weight: 700;
}

.cmp svg {
  color: var(--lagoon);
}

.cmp--on {
  border-color: var(--lagoon);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--lagoon) 25%, transparent);
}

.cmp:disabled {
  opacity: 0.55;
}

@keyframes pulse {
  0% {
    transform: scale(0.9);
    opacity: 0.8;
  }
  100% {
    transform: scale(1.25);
    opacity: 0;
  }
}

@keyframes spin {
  to {
    transform: rotate(1turn);
  }
}

@keyframes pop {
  0% {
    transform: scale(0.4);
  }
}
</style>
