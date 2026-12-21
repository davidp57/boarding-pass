// Défilement d'un fil de dialogue : jsdom ne calcule aucune mise en page, chaque test fixe donc
// lui-même la hauteur du contenu, celle de la zone visible et la position de défilement.
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, ref } from 'vue'

import { BOTTOM_SLACK_PX, useFollowBottom } from '../useFollowBottom'

type Api = ReturnType<typeof useFollowBottom>

/**
 * Cotes de défilement modifiables d'un élément. `scrollTo` déplace `scrollTop` et, comme un
 * navigateur, émet `scroll` sur `target` (l'élément, ou la fenêtre pour la page).
 */
function sizeBox(el: Element, height: { content: number; view: number }, target: EventTarget = el) {
  const box = { content: height.content, view: height.view }
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => box.content })
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => box.view })
  const scrollTo = vi.fn(({ top }: ScrollToOptions) => {
    el.scrollTop = Math.min(top ?? 0, box.content - box.view)
    target.dispatchEvent(new Event('scroll'))
  })
  return { box, scrollTo }
}

/** L'apprenant fait défiler lui-même le fil jusqu'à `top`. */
function userScroll(el: Element, target: EventTarget, top: number): void {
  el.scrollTop = top
  target.dispatchEvent(new Event('scroll'))
}

function mountWithContainer() {
  let api!: Api
  const wrapper = mount(
    defineComponent({
      setup() {
        const log = ref<HTMLElement | null>(null)
        api = useFollowBottom(log)
        return () => h('ol', { ref: log })
      },
    }),
    { attachTo: document.body },
  )
  return { wrapper, api: () => api, el: wrapper.element as HTMLElement }
}

describe('useFollowBottom, fil qui défile en lui-même', () => {
  it('descend jusqu’au dernier message quand la vue est en bas', async () => {
    const { api, el, wrapper } = mountWithContainer()
    const { box, scrollTo } = sizeBox(el, { content: 400, view: 300 })
    el.scrollTo = scrollTo as typeof el.scrollTo
    await flushPromises()

    await api().follow()
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 400, behavior: 'smooth' })
    expect(el.scrollTop).toBe(100)

    // Un nouveau message allonge le fil : la vue suit toujours
    box.content = 600
    await api().follow()
    expect(el.scrollTop).toBe(300)
    wrapper.unmount()
  })

  it('ne ramène pas en bas l’apprenant remonté lire, puis le suit de nouveau quand il redescend', async () => {
    const { api, el, wrapper } = mountWithContainer()
    const { box, scrollTo } = sizeBox(el, { content: 1000, view: 300 })
    el.scrollTo = scrollTo as typeof el.scrollTo
    await flushPromises()
    await api().follow()
    expect(el.scrollTop).toBe(700)

    userScroll(el, el, 200)
    expect(api().following.value).toBe(false)
    box.content = 1200
    await api().follow()
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(el.scrollTop).toBe(200)

    // Revenir près du bas suffit à rattacher la vue au fil
    userScroll(el, el, 1200 - 300 - BOTTOM_SLACK_PX)
    expect(api().following.value).toBe(true)
    box.content = 1400
    await api().follow()
    expect(el.scrollTop).toBe(1100)
    wrapper.unmount()
  })

  it('ne détache pas la vue pendant sa propre descente', async () => {
    const { api, el, wrapper } = mountWithContainer()
    sizeBox(el, { content: 1000, view: 300 })
    await flushPromises()
    // Le défilement doux passe par des positions intermédiaires, loin du bas, mais en descendant
    userScroll(el, el, 100)
    userScroll(el, el, 400)
    expect(api().following.value).toBe(true)
    wrapper.unmount()
  })

  it('force la descente sur un geste de l’apprenant', async () => {
    const { api, el, wrapper } = mountWithContainer()
    const { scrollTo } = sizeBox(el, { content: 1000, view: 300 })
    el.scrollTo = scrollTo as typeof el.scrollTo
    await flushPromises()
    userScroll(el, el, 500)
    userScroll(el, el, 100)
    expect(api().following.value).toBe(false)

    await api().follow({ force: true })
    expect(el.scrollTop).toBe(700)
    expect(api().following.value).toBe(true)
    wrapper.unmount()
  })

  it('cesse d’écouter le défilement une fois démonté', async () => {
    const { api, el, wrapper } = mountWithContainer()
    sizeBox(el, { content: 1000, view: 300 })
    await flushPromises()
    userScroll(el, el, 600)
    const state = api()
    wrapper.unmount()
    userScroll(el, el, 0)
    expect(state.following.value).toBe(true)
  })
})

describe('useFollowBottom, page qui défile', () => {
  const page = document.documentElement

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    page.scrollTop = 0
  })

  function mountOnPage(): { api: Api; unmount: () => void } {
    let api!: Api
    const wrapper = mount(
      defineComponent({
        setup() {
          api = useFollowBottom()
          return () => h('ol')
        },
      }),
    )
    return { api, unmount: () => wrapper.unmount() }
  }

  it('fait défiler la fenêtre jusqu’au bas de la page, pied collant compris', async () => {
    vi.stubGlobal('innerHeight', 800)
    const { scrollTo } = sizeBox(page, { content: 1600, view: 800 }, window)
    const windowScroll = vi
      .spyOn(window, 'scrollTo')
      .mockImplementation(((options: ScrollToOptions) =>
        scrollTo(options)) as typeof window.scrollTo)
    const { api, unmount } = mountOnPage()

    await api.follow()
    expect(windowScroll).toHaveBeenCalledWith({ top: 1600, behavior: 'smooth' })
    expect(page.scrollTop).toBe(800)

    userScroll(page, window, 300)
    await api.follow()
    expect(windowScroll).toHaveBeenCalledTimes(1)
    unmount()
  })

  it('se rattache au vrai bas de la page quand Safari iOS a replié ses barres', async () => {
    // Barres repliées : l'écran fait 820 px, mais `clientHeight` garde les 740 px de l'écran
    // barres affichées. Le vrai bas est à `scrollTop` 1180, à 80 px du « bas » selon clientHeight.
    vi.stubGlobal('innerHeight', 820)
    sizeBox(page, { content: 2000, view: 740 })
    const { api, unmount } = mountOnPage()

    userScroll(page, window, 2000 - 820)
    userScroll(page, window, 500)
    expect(api.following.value).toBe(false)
    userScroll(page, window, 2000 - 820)
    expect(api.following.value).toBe(true)
    unmount()
  })

  it('saute sans animation quand le système demande des animations réduites', async () => {
    sizeBox(page, { content: 1600, view: 800 })
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    const windowScroll = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    const { api, unmount } = mountOnPage()

    await api.follow()
    expect(windowScroll).toHaveBeenCalledWith({ top: 1600, behavior: 'auto' })
    unmount()
  })
})
