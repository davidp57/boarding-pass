// Écoute par le serveur (voir docs/architecture.md, « Reconnaissance sur le serveur ») : le
// téléphone enregistre la phrase tant que l'apprenant maintient le micro, puis envoie
// l'enregistrement à `/api/asr`, où Whisper le transcrit. Au plus un `getUserMedia` par écoute :
// l'enregistrement de « Moi » est celui-là même, sur le flux du micro gardé ouvert entre les
// tentatives (`keep`, voir `retainMic`). Le téléphone ne cherche pas la fin de la parole :
// c'est l'apprenant qui la donne, en relâchant le micro.

import { ApiError, asrApi, NetworkError } from '@/services/api'

import { AsrError, LISTEN_TIMEOUT_MS, type AsrEventName, type ListenOptions } from './asr'
import { primeLevelMeter, startLevelMeter } from './level'
import {
  cancelRecording,
  lastStartError,
  type Recording,
  startRecording,
  stopRecording,
} from './recorder'

interface Handle {
  /** Fin de la capture : l'enregistrement part au serveur. */
  finish(): void
  /** Abandon : rien n'est envoyé, la promesse est rejetée (`aborted`). */
  cancel(): void
}

let current: Handle | null = null

/** Une écoute par le serveur est en cours (capture ou transcription). */
export function isServerListening(): boolean {
  return current !== null
}

/** Arrête la capture et envoie ce qui a été dit (micro relâché). */
export function finishServerListening(): void {
  current?.finish()
}

/** Abandonne l'écoute en cours : rien n'est envoyé. */
export function cancelServerListening(): void {
  current?.cancel()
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
 * La capture s'arrête quand l'apprenant relâche le micro (`finishServerListening`), ou au bout de
 * `timeoutMs`. Pendant la capture, `options.onLevel` reçoit le niveau sonore (jauge du bouton).
 * L'enregistrement reste disponible par `lastRecording()`, pour « Moi ».
 */
export function listenOnServer(options: ListenOptions = {}): Promise<string[]> {
  current?.cancel()
  // Dans le geste : iOS laisse muet un contexte audio créé ou relancé plus tard
  if (options.onLevel) primeLevelMeter()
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
        if (options.onLevel) stopMeter = startLevelMeter(stream, options.onLevel)
      },
      true,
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
      const result = await Promise.race([asrApi.recognize(recording.blob, options.word), cancelled])
      if (result.word) options.onWord?.(result.word)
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
