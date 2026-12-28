// Choix proposés dans les réglages ; la page d'entrée reprend leurs libellés pour dire la valeur
// courante.
import type { SegmentOption } from '@/components/ui/types'
import type { PronunciationSetting, Strictness } from '@/core/match'
import type { Genre } from '@/core/state'
import type { Appearance } from '@/design/appearance'
import type { Level, Voice } from '@/services/api'
import type { AsrMode } from '@/services/voice/strategy'

export const GENRES: SegmentOption<Genre>[] = [
  { value: 'f', label: 'Au féminin' },
  { value: 'm', label: 'Au masculin' },
  { value: 'neutre', label: 'Neutre' },
]
export const VOICES: SegmentOption<Voice>[] = [
  { value: 'en-US', label: 'Américaine' },
  { value: 'en-GB', label: 'Britannique' },
]
export const SPEEDS: SegmentOption<'normal' | 'slow'>[] = [
  { value: 'normal', label: 'Normale' },
  { value: 'slow', label: 'Lente' },
]
export const ASR_MODES: SegmentOption<AsrMode>[] = [
  { value: 'auto', label: 'Automatique' },
  { value: 'browser', label: 'Navigateur' },
  { value: 'server', label: 'Serveur', note: 'le plus privé' },
]
export const PRONUNCIATIONS: SegmentOption<PronunciationSetting>[] = [
  { value: 'auto', label: 'Auto' },
  { value: 'lenient', label: 'Souple' },
  { value: 'normal', label: 'Normale' },
  { value: 'strict', label: 'Stricte' },
]
export const STRICTNESS_NAMES: Record<Strictness, string> = {
  lenient: 'souple',
  normal: 'normale',
  strict: 'stricte',
}
export const LEVELS: SegmentOption<Level>[] = [
  { value: 'beginner', label: 'Débutant' },
  { value: 'intermediate', label: 'Intermédiaire' },
  { value: 'advanced', label: 'Avancé' },
]
export const APPEARANCES: SegmentOption<Appearance>[] = [
  { value: 'auto', label: 'Automatique' },
  { value: 'light', label: 'Claire' },
  { value: 'dark', label: 'Sombre' },
]

/** Libellé d'un choix, en minuscules : « intermédiaire ». */
export function choiceName<V extends string>(options: SegmentOption<V>[], value: V): string {
  return options.find((o) => o.value === value)?.label.toLowerCase() ?? ''
}
