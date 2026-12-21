// Écoute par le serveur (voir docs/architecture.md, « Reconnaissance sur le serveur ») : le
// téléphone enregistre la phrase, repère la fin de la parole au niveau sonore, puis envoie
// l'enregistrement à `/api/asr`, où Whisper le transcrit. Un seul `getUserMedia` par écoute :
// l'enregistrement de « Moi » est celui-là même.

import { ApiError, asrApi, NetworkError } from '@/services/api'

import { AsrError, LISTEN_TIMEOUT_MS, type AsrEventName, type ListenOptions } from './asr'
import { rms, SpeechEndpoint } from './endpoint'
import {
  cancelRecording,
  lastStartError,
  type Recording,
  startRecording,
  stopRecording,
} from './recorder'

/** Intervalle entre deux mesures du niveau sonore. */
export const LEVEL_INTERVAL_MS = 50

interface Handle {
  /** Fin de la capture : l'enregistrement part au serveur. */
  finish(): void
  /** Abandon : rien n'est envoyé, la promesse est rejetée (`aborted`). */
  cancel(): void
}

let current: Handle | null = null
let context: AudioContext | null = null

/** Une écoute par le serveur est en cours (capture ou transcription). */
export function isServerListening(): boolean {
  return current !== null
}

/** Arrête la capture et envoie ce qui a été dit (appui sur le micro). */
export function finishServerListening(): void {
  current?.finish()
}

/** Abandonne l'écoute en cours : rien n'est envoyé. */
export function cancelServerListening(): void {
  current?.cancel()
}

/**
 * Contexte audio de la mesure du niveau, créé et relancé dans le geste (iOS laisse muet un
 * contexte créé hors geste). Il n'est relié à aucune sortie : rien n'est joué.
 */
function audioContext(): AudioContext | null {
  const Ctor =
    globalThis.AudioContext ??
    (globalThis as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctor) return null
  try {
    context ??= new Ctor()
    void context.resume().catch(() => {})
    return context
  } catch {
    return null
  }
}

/** Mesure le niveau du micro et signale le début et la fin de la parole. */
function startMeter(
  ctx: AudioContext,
  stream: MediaStream,
  onEvent: (event: 'speechstart' | 'speechend') => void,
): () => void {
  let source: MediaStreamAudioSourceNode
  try {
    source = ctx.createMediaStreamSource(stream)
  } catch {
    return () => {}
  }
  const analyser = ctx.createAnalyser()
  analyser.fftSize = 1024
  source.connect(analyser)
  const samples = new Float32Array(analyser.fftSize)
  const endpoint = new SpeechEndpoint()
  const timer = setInterval(() => {
    analyser.getFloatTimeDomainData(samples)
    const event = endpoint.feed(rms(samples), performance.now())
    if (event) onEvent(event)
  }, LEVEL_INTERVAL_MS)
  // Le contexte reste actif entre deux écoutes : un `suspend()` qui finirait après le `resume()`
  // de l'écoute suivante laisserait l'analyseur muet
  return () => {
    clearInterval(timer)
    source.disconnect()
  }
}

function toAsrError(error: unknown): AsrError {
  if (error instanceof AsrError) return error
  if (error instanceof NetworkError) return new AsrError('network')
  if (error instanceof ApiError) {
    if (error.status === 413) return new AsrError('timeout')
    if (error.status >= 500 || error.status === 429) return new AsrError('server')
  }
  return new AsrError('other')
}

/**
 * Écoute une phrase et la fait transcrire par le serveur. À appeler depuis le geste.
 * La capture s'arrête au premier silence d'une seconde après la parole, à l'appui suivant sur
 * le micro (`finishServerListening`), ou au bout de `timeoutMs`. L'enregistrement reste
 * disponible par `lastRecording()`, pour « Moi ».
 */
export function listenOnServer(options: ListenOptions = {}): Promise<string[]> {
  current?.cancel()
  const ctx = audioContext()
  const emit = (name: AsrEventName, detail?: string, ms?: number) =>
    options.onEvent?.({ name, detail, ms })

  let resolveCapture: (how: 'finish' | 'cancel') => void = () => {}
  const capture = new Promise<'finish' | 'cancel'>((resolve) => (resolveCapture = resolve))
  let rejectCancelled: (error: AsrError) => void = () => {}
  const cancelled = new Promise<never>((_, reject) => (rejectCancelled = reject))
  // Évite un rejet non traité quand l'écoute finit sans abandon
  cancelled.catch(() => {})
  let aborted = false
  let capturing = false
  const handle: Handle = {
    // Un appui avant que le micro capte abandonne, comme avec la reconnaissance du navigateur :
    // il n'y a encore rien à envoyer, et un abandon ne compte pas comme un échec
    finish: () => (capturing ? resolveCapture('finish') : handle.cancel()),
    cancel: () => {
      if (aborted) return
      aborted = true
      // Tout de suite, et pas après l'ouverture du micro : un départ de cette écoute encore en
      // attente est annulé, sans toucher à celui d'une écoute plus récente
      void cancelRecording()
      resolveCapture('cancel')
      rejectCancelled(new AsrError('aborted'))
    },
  }
  current = handle

  const run = async (): Promise<string[]> => {
    emit('start')
    let stopMeter = () => {}
    const started = await startRecording(
      () => handle.finish(),
      (stream) => {
        if (!ctx) return
        stopMeter = startMeter(ctx, stream, (event) => {
          emit(event)
          if (event === 'speechend') handle.finish()
        })
      },
    )
    if (aborted) {
      stopMeter()
      throw new AsrError('aborted')
    }
    if (!started) throw new AsrError(lastStartError() ?? 'audio-capture')
    capturing = true
    emit('audiostart')
    const timer = setTimeout(() => handle.finish(), options.timeoutMs ?? LISTEN_TIMEOUT_MS)
    const how = await capture
    clearTimeout(timer)
    stopMeter()
    if (how === 'cancel') throw new AsrError('aborted')
    emit('audioend')
    options.onSpeechEnd?.()
    const recording: Recording | null = await stopRecording()
    if (aborted) throw new AsrError('aborted')
    if (!recording) throw new AsrError('no-speech')
    emit('upload')
    const sentAt = performance.now()
    let alternatives: string[]
    try {
      const result = await Promise.race([asrApi.recognize(recording.blob), cancelled])
      alternatives = result.alternatives.map((text) => text.trim()).filter(Boolean)
    } catch (error) {
      const asrError = toAsrError(error)
      emit('error', asrError.code, Math.round(performance.now() - sentAt))
      throw asrError
    }
    emit('result', alternatives[0] ?? '', Math.round(performance.now() - sentAt))
    if (alternatives.length === 0) throw new AsrError('no-speech')
    return alternatives
  }

  return run().finally(() => {
    if (current === handle) current = null
    emit('end')
  })
}
