import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import {
  ASR_MODE_KEY,
  getAsrMode,
  isWebKitEngine,
  resolveStrategy,
  setAsrMode,
  type AsrEnvironment,
} from '../strategy'
import { memoryStorage } from './fakes'

const UA = {
  iphoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1',
  iphoneFirefox:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) FxiOS/133.0 Mobile/15E148 Safari/605.1.15',
  // iPadOS se présente comme un Mac
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Safari/605.1.15',
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
  desktopChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  desktopEdge:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0',
  desktopFirefox:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
}

function env(userAgent: string, browserRecognition = true, recording = true): AsrEnvironment {
  return { userAgent, browserRecognition, recording }
}

beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
afterEach(() => vi.unstubAllGlobals())

describe('moteur WebKit', () => {
  it.each([
    ['iphoneSafari', true],
    ['iphoneChrome', true],
    ['iphoneFirefox', true],
    ['ipad', true],
    ['androidChrome', false],
    ['desktopChrome', false],
    ['desktopEdge', false],
    ['desktopFirefox', false],
  ] as const)('%s : %s', (name, webkit) => {
    expect(isWebKitEngine(UA[name])).toBe(webkit)
  })
})

describe('choix automatique', () => {
  it('le serveur sur iPhone, quel que soit le navigateur', () => {
    expect(resolveStrategy('auto', env(UA.iphoneSafari))).toBe('server')
    expect(resolveStrategy('auto', env(UA.iphoneChrome))).toBe('server')
    expect(resolveStrategy('auto', env(UA.iphoneFirefox, false))).toBe('server')
  })

  it('le navigateur sur Chrome Android et ordinateur', () => {
    expect(resolveStrategy('auto', env(UA.androidChrome))).toBe('browser')
    expect(resolveStrategy('auto', env(UA.desktopChrome))).toBe('browser')
  })

  it('le serveur quand le navigateur ne sait pas écouter', () => {
    expect(resolveStrategy('auto', env(UA.desktopFirefox, false))).toBe('server')
  })

  it('aucune sans reconnaissance ni enregistreur', () => {
    expect(resolveStrategy('auto', env(UA.desktopFirefox, false, false))).toBe('none')
  })

  it('le navigateur sur iPhone si le téléphone ne sait pas enregistrer', () => {
    expect(resolveStrategy('auto', env(UA.iphoneSafari, true, false))).toBe('browser')
  })
})

describe('choix imposé', () => {
  it('suit le réglage quand il est possible', () => {
    expect(resolveStrategy('server', env(UA.desktopChrome))).toBe('server')
    expect(resolveStrategy('browser', env(UA.iphoneSafari))).toBe('browser')
  })

  it("cède la place à l'autre quand il n'est pas possible", () => {
    expect(resolveStrategy('browser', env(UA.desktopFirefox, false))).toBe('server')
    expect(resolveStrategy('server', env(UA.desktopChrome, true, false))).toBe('browser')
  })
})

describe('réglage sur l’appareil', () => {
  it('automatique par défaut, puis garde le choix', () => {
    expect(getAsrMode()).toBe('auto')
    setAsrMode('server')
    expect(localStorage.getItem(ASR_MODE_KEY)).toBe('server')
    expect(getAsrMode()).toBe('server')
    setAsrMode('auto')
    expect(localStorage.getItem(ASR_MODE_KEY)).toBeNull()
  })

  it('ignore une valeur inconnue', () => {
    localStorage.setItem(ASR_MODE_KEY, 'cloud')
    expect(getAsrMode()).toBe('auto')
  })
})
