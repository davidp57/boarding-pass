// `test` des parcours : celui de Playwright, plus deux règles valables partout. Tout parcours
// l'importe d'ici plutôt que de `@playwright/test`.
// - Aucun son : Chromium est lancé muet (`playwright.config.ts`), mais WebKit n'a pas d'option pour
//   ça, donc la page elle-même se tait, sur les deux moteurs.
// - Il échoue dès que le navigateur refuse une ressource au nom de la CSP du serveur
//   (`backend/services/security.py`) : un écran qui charge une ressource nouvelle se voit.
// Les deux valent aussi pour les autres appareils qu'un parcours ouvre lui-même.

import { expect, test as base, type BrowserContext } from '@playwright/test'

export { expect }

/** Muets : synthèse vocale, éléments `<audio>` et Web Audio. */
function silence(context: BrowserContext): Promise<unknown> {
  return context.addInitScript(() => {
    const synthesis = window.speechSynthesis
    if (synthesis) {
      // Le double annonce la fin de la phrase, pour que les enchaînements de l'app continuent
      synthesis.speak = (utterance) => {
        setTimeout(() => utterance.onend?.(new Event('end') as SpeechSynthesisEvent), 30)
      }
    }
    const play = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = function () {
      this.muted = true
      return play.call(this)
    }
    // Et les lectures qui ne passent pas par `play()` : contrôles natifs, `autoplay`
    document.addEventListener(
      'play',
      (event) => void ((event.target as HTMLMediaElement).muted = true),
      true,
    )
    if (typeof AudioNode === 'undefined') return
    const connect = AudioNode.prototype.connect as (...args: unknown[]) => AudioNode
    const muted = new WeakMap<BaseAudioContext, GainNode>()
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      const [target] = args
      if (!(target instanceof AudioDestinationNode)) return connect.apply(this, args)
      let gain = muted.get(this.context)
      if (!gain) {
        gain = this.context.createGain()
        gain.gain.value = 0
        connect.call(gain, target)
        muted.set(this.context, gain)
      }
      connect.call(this, gain)
      return target
    } as typeof AudioNode.prototype.connect
  })
}

export const test = base.extend<{ cspViolations: string[] }>({
  cspViolations: [
    async ({ browser, context }, use) => {
      const violations: string[] = []
      const watch = (watched: BrowserContext) =>
        void watched.on('console', (message) => {
          if (/content security policy|permissions policy/i.test(message.text()))
            violations.push(message.text())
        })
      // Posés avant toute page : les ordres à un contexte arrivent au navigateur dans l'ordre
      const other = (opened: BrowserContext) => {
        watch(opened)
        void silence(opened)
      }
      watch(context)
      await silence(context)
      browser.on('context', other)
      await use(violations)
      browser.off('context', other)
      expect(violations, 'ressources refusées par la CSP').toEqual([])
    },
    { auto: true },
  ],
})
