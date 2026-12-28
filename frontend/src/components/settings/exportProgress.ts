// Export de la progression (journal brut et profil) dans un fichier JSON, depuis Progrès, les réglages
// du compte et sa suppression.
import { plural } from '@/components/progress/labels'
import { toast } from '@/components/ui/toasts'
import { useGameStore } from '@/stores/game'
import { useProfileStore } from '@/stores/profile'

export function exportProgress(): void {
  const game = useGameStore()
  const data = {
    format: 'boarding-pass-progression',
    version: 1,
    exportedAt: new Date().toISOString(),
    profile: useProfileStore().profile,
    events: game.events,
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `boarding-pass-progression-${game.today ?? 'export'}.json`
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  toast(`Progression exportée : ${plural(game.events.length, 'action')}.`, { tone: 'ok' })
}
