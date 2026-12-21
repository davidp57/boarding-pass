// Défilement d'un fil de dialogue (scène, chaîne de questions, chat de jeu) : à chaque nouveau
// message, la vue descend en douceur jusqu'en bas, là où sont le dernier message et la zone de
// réponse. Sans conteneur, c'est la page qui défile : le pied collant (`.thumb-foot`) est le
// dernier élément de la page, donc descendre tout en bas montre le dernier message juste au-dessus
// du micro, et le pied garde sa marge `env(safe-area-inset-bottom)`.
//
// Exception : l'apprenant qui remonte relire un message plus haut n'est pas ramené en bas. Il
// suit de nouveau le fil dès qu'il redescend lui-même tout en bas.
import { nextTick, onBeforeUnmount, onMounted, ref, watch, type Ref } from 'vue'

import { prefersReducedMotion } from '@/design/motion'

/** Distance au bas, en pixels, sous laquelle la vue est considérée « en bas ». */
export const BOTTOM_SLACK_PX = 64

interface Scroller {
  /** Élément dont on lit les cotes de défilement. */
  box: () => Element | null
  /** Cible des écouteurs `scroll`. */
  target: () => EventTarget | null
  /** Hauteur visible de la zone qui défile. */
  view: (box: Element) => number
}

function pageScroller(): Scroller {
  return {
    box: () =>
      typeof document === 'undefined'
        ? null
        : (document.scrollingElement ?? document.documentElement),
    target: () => (typeof window === 'undefined' ? null : window),
    // Pas `clientHeight` : sur Safari iOS, c'est la hauteur avec les barres du navigateur
    // affichées. Barres repliées, l'écran est plus haut, et le vrai bas de la page paraîtrait
    // à plusieurs dizaines de pixels : la vue ne se rattacherait plus au fil. `innerHeight`
    // suit l'état des barres.
    view: () => window.innerHeight,
  }
}

/**
 * Suit le bas d'un fil. `container` : l'élément qui défile en lui-même (fenêtre de chat) ;
 * absent, c'est la page.
 */
export function useFollowBottom(container?: Ref<HTMLElement | null>) {
  const scroller: Scroller = container
    ? { box: () => container.value, target: () => container.value, view: (box) => box.clientHeight }
    : pageScroller()

  function distanceToBottom(box: Element): number {
    return box.scrollHeight - box.scrollTop - scroller.view(box)
  }
  /** La vue suit le fil : elle était en bas au dernier défilement. */
  const following = ref(true)
  let lastTop = 0

  function onScroll(): void {
    const box = scroller.box()
    if (!box) return
    const top = box.scrollTop
    // Remonter (le haut recule) détache ; revenir en bas rattache. Une descente qui n'atteint
    // pas encore le bas, comme le défilement doux lancé ici, ne change rien. L'arrivée d'un
    // message allonge le fil sans bouger `scrollTop` : elle ne détache pas non plus.
    if (distanceToBottom(box) <= BOTTOM_SLACK_PX) following.value = true
    else if (top < lastTop) following.value = false
    lastTop = top
  }

  let bound: EventTarget | null = null
  function bind(target: EventTarget | null): void {
    if (bound === target) return
    bound?.removeEventListener('scroll', onScroll)
    bound = target
    bound?.addEventListener('scroll', onScroll, { passive: true })
    lastTop = scroller.box()?.scrollTop ?? 0
  }

  if (container) watch(container, () => bind(scroller.target()), { flush: 'post' })
  onMounted(() => bind(scroller.target()))
  onBeforeUnmount(() => bind(null))

  /**
   * Descend jusqu'au dernier message, après le rendu en cours. Sans effet si l'apprenant est
   * remonté lire, sauf avec `force` (un geste de sa part, comme le choix d'une réplique).
   */
  async function follow(options: { force?: boolean } = {}): Promise<void> {
    await nextTick()
    if (!following.value && !options.force) return
    const box = scroller.box()
    if (!box) return
    following.value = true
    const behavior = prefersReducedMotion() ? 'auto' : 'smooth'
    const top = box.scrollHeight
    if (container) box.scrollTo?.({ top, behavior })
    else window.scrollTo?.({ top, behavior })
  }

  return { follow, following }
}
