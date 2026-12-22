// Doubles de test des API vocales du navigateur (jsdom n'en fournit aucune).

export function voice(lang: string, name = lang, isDefault = false): SpeechSynthesisVoice {
  return { lang, name, default: isDefault, localService: true, voiceURI: name }
}

export class FakeUtterance {
  lang = ''
  voice: SpeechSynthesisVoice | null = null
  rate = 1
  onend: (() => void) | null = null
  onerror: ((event: { error: string }) => void) | null = null
  constructor(readonly text: string) {}
}

export class FakeSynthesis extends EventTarget {
  voices: SpeechSynthesisVoice[] = []
  spoken: FakeUtterance[] = []
  cancels = 0
  private pending: FakeUtterance[] = []

  getVoices() {
    return this.voices
  }
  speak(utterance: FakeUtterance) {
    this.spoken.push(utterance)
    this.pending.push(utterance)
  }
  cancel() {
    this.cancels++
    const interrupted = this.pending
    this.pending = []
    for (const u of interrupted) u.onerror?.({ error: 'interrupted' })
  }
  /** Le navigateur finit de lire l'énoncé le plus ancien. */
  finish() {
    this.pending.shift()?.onend?.()
  }
  fail(error: string) {
    this.pending.shift()?.onerror?.({ error })
  }
  /** Le navigateur a fini de charger ses voix. */
  loadVoices(voices: SpeechSynthesisVoice[]) {
    this.voices = voices
    this.dispatchEvent(new Event('voiceschanged'))
  }
}

type Handler<E> = ((event: E) => void) | null

export interface FakeResultEvent {
  resultIndex: number
  results: { isFinal: boolean; length: number; [i: number]: { transcript: string } }[]
}

/**
 * Double de la reconnaissance vocale. Avec `FakeRecognition.ios`, il reproduit deux défauts de
 * Safari iOS : `abort()` n'émet `end` que plus tard (`end()` à appeler par le test), et une
 * écoute démarrée avant le `end` de la précédente reste sourde (elle ne reçoit aucun texte).
 */
export class FakeRecognition {
  static instances: FakeRecognition[] = []
  static ios = false
  lang = ''
  continuous = true
  interimResults = false
  maxAlternatives = 1
  started = false
  stopped = false
  aborted = false
  ended = false
  /** Démarrée avant le `end` d'une autre : n'entend rien (mode `ios`). */
  deaf = false
  onstart: Handler<Event> = null
  onsoundstart: Handler<Event> = null
  onspeechstart: Handler<Event> = null
  onsoundend: Handler<Event> = null
  onaudioend: Handler<Event> = null
  onnomatch: Handler<Event> = null
  onresult: Handler<FakeResultEvent> = null
  onerror: Handler<{ error: string }> = null
  onend: Handler<Event> = null
  onspeechend: Handler<Event> = null
  onaudiostart: Handler<Event> = null

  constructor() {
    FakeRecognition.instances.push(this)
  }
  static get last(): FakeRecognition {
    return FakeRecognition.instances[FakeRecognition.instances.length - 1]!
  }
  start() {
    if (FakeRecognition.ios) {
      this.deaf = FakeRecognition.instances.some((r) => r !== this && r.started && !r.ended)
    }
    this.started = true
  }
  stop() {
    this.stopped = true
  }
  abort() {
    this.aborted = true
    this.onerror?.({ error: 'aborted' })
    if (!FakeRecognition.ios) this.end()
  }

  /** Le micro commence à capter (après l'autorisation, au premier usage). */
  audioStart() {
    this.onaudiostart?.(new Event('audiostart'))
  }
  /** Résultat provisoire (affiché pendant que l'on parle). */
  interim(transcript: string) {
    if (this.deaf) return
    this.onresult?.({
      resultIndex: 0,
      results: [{ isFinal: false, length: 1, 0: { transcript } }],
    })
  }
  /** Résultat final avec ses alternatives, puis fin de session. */
  final(...alternatives: string[]) {
    if (this.deaf) return this.end()
    const result: FakeResultEvent['results'][number] = {
      isFinal: true,
      length: alternatives.length,
    }
    alternatives.forEach((transcript, i) => (result[i] = { transcript }))
    this.onresult?.({ resultIndex: 0, results: [result] })
    this.end()
  }
  error(code: string) {
    this.onerror?.({ error: code })
    this.end()
  }
  end() {
    if (this.ended) return
    this.ended = true
    this.onend?.(new Event('end'))
  }
}

/** Double de `HTMLAudioElement` : ne joue rien, retient ce qu'on lui demande. */
export class FakeAudio extends EventTarget {
  static instances: FakeAudio[] = []
  /** Rejet que le prochain `play()` renverra (lecture refusée par le navigateur). */
  static nextPlayError: Error | null = null
  src = ''
  preload = ''
  playbackRate = 1
  defaultPlaybackRate = 1
  preservesPitch = false
  paused = true
  plays: { src: string; rate: number }[] = []
  constructor() {
    super()
    FakeAudio.instances.push(this)
  }
  play(): Promise<void> {
    this.plays.push({ src: this.src, rate: this.playbackRate })
    const error = FakeAudio.nextPlayError
    FakeAudio.nextPlayError = null
    if (error) return Promise.reject(error)
    this.paused = false
    return Promise.resolve()
  }
  pause() {
    this.paused = true
  }
  /** Le fichier commence à jouer. */
  start() {
    this.dispatchEvent(new Event('playing'))
  }
  /** Le fichier a fini de jouer. */
  end() {
    this.paused = true
    this.dispatchEvent(new Event('ended'))
  }
  /** Le fichier est introuvable ou illisible. */
  fail() {
    this.dispatchEvent(new Event('error'))
  }
}

/** Doubles de `MediaStream` et `MediaRecorder` : rien n'est capté. */
export class FakeTrack {
  stopped = false
  constructor(private readonly settings: MediaTrackSettings = {}) {}
  getSettings(): MediaTrackSettings {
    return this.settings
  }
  get readyState(): 'live' | 'ended' {
    return this.stopped ? 'ended' : 'live'
  }
  stop() {
    this.stopped = true
  }
}

export class FakeStream {
  tracks: FakeTrack[]
  constructor(settings: MediaTrackSettings = {}) {
    this.tracks = [new FakeTrack(settings)]
  }
  getTracks() {
    return this.tracks
  }
  getAudioTracks() {
    return this.tracks
  }
}

export class FakeMediaRecorder extends EventTarget {
  static instances: FakeMediaRecorder[] = []
  state: 'inactive' | 'recording' = 'inactive'
  mimeType = 'audio/webm'
  constructor(readonly stream: FakeStream) {
    super()
    FakeMediaRecorder.instances.push(this)
  }
  start() {
    this.state = 'recording'
  }
  stop() {
    this.state = 'inactive'
    const data = Object.assign(new Event('dataavailable'), { data: new Blob(['voix']) })
    this.dispatchEvent(data)
    this.dispatchEvent(new Event('stop'))
  }
}

/**
 * Double d'`AudioContext` pour la mesure du niveau : `FakeAudioContext.level` est le niveau
 * (amplitude constante) que lit l'analyseur. Aucun nœud n'est relié à une sortie : rien ne sonne.
 */
/** Nœud audio factice : garde la trace de ce à quoi il est relié. */
export interface FakeNode {
  kind: 'source' | 'analyser' | 'gain' | 'destination'
  outputs: FakeNode[]
  gain?: { value: number }
}

export class FakeAudioContext {
  static level = 0
  static instances: FakeAudioContext[] = []
  state: 'running' | 'suspended' = 'suspended'
  /** Sources du micro encore reliées. */
  connected = 0
  readonly destination: FakeNode = { kind: 'destination', outputs: [] }
  constructor() {
    FakeAudioContext.instances.push(this)
  }
  resume() {
    this.state = 'running'
    return Promise.resolve()
  }
  suspend() {
    this.state = 'suspended'
    return Promise.resolve()
  }
  private node<T extends FakeNode>(node: T) {
    return Object.assign(node, {
      connect: (target: FakeNode) => void node.outputs.push(target),
      disconnect: () => void (node.outputs = []),
    })
  }
  createMediaStreamSource() {
    const node = this.node<FakeNode>({ kind: 'source', outputs: [] })
    return Object.assign(node, {
      connect: (target: FakeNode) => {
        this.connected++
        node.outputs.push(target)
      },
      disconnect: () => {
        this.connected--
        node.outputs = []
      },
    })
  }
  createAnalyser() {
    return Object.assign(this.node<FakeNode>({ kind: 'analyser', outputs: [] }), {
      fftSize: 2048,
      getFloatTimeDomainData(samples: Float32Array) {
        samples.fill(FakeAudioContext.level)
      },
    })
  }
  createGain() {
    return this.node<FakeNode>({ kind: 'gain', outputs: [], gain: { value: 1 } })
  }
}

/** Stockage en mémoire : Node n'offre pas `localStorage` sans fichier. */
export function memoryStorage(): Storage {
  const items = new Map<string, string>()
  return {
    get length() {
      return items.size
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  }
}
