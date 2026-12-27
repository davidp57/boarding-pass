import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { browserVendor, voiceDestination } from '../privacy'
import { memoryStorage } from './fakes'

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36'
const ANDROID =
  'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'
const IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.7 Mobile/15E148 Safari/604.1'

describe('qui écoute, avec la reconnaissance du navigateur', () => {
  it.each([
    ['Chrome', CHROME, undefined, 'google'],
    ['Chrome sur Android', ANDROID, ['Not A(Brand', 'Chromium', 'Google Chrome'], 'google'],
    ['Edge', `${CHROME} Edg/143.0.0.0`, undefined, 'microsoft'],
    ['Edge sur Android', `${ANDROID} EdgA/143.0.0.0`, undefined, 'microsoft'],
    ['Edge, par ses marques', CHROME, ['Chromium', 'Microsoft Edge'], 'microsoft'],
    ['Brave, par ses marques', CHROME, ['Chromium', 'Brave'], 'other'],
    ['Opera', `${CHROME} OPR/125.0.0.0`, ['Chromium', 'Opera'], 'other'],
    [
      'Samsung Internet',
      ANDROID.replace('Chrome', 'SamsungBrowser/29.0 Chrome'),
      undefined,
      'other',
    ],
    ['une page dans une autre app', ANDROID.replace('; K)', '; K; wv)'), undefined, 'other'],
    ['Firefox', 'Mozilla/5.0 (X11; rv:146.0) Gecko/20100101 Firefox/146.0', undefined, 'other'],
    ['Safari', IPHONE, undefined, 'apple'],
    ['Chrome sur iPhone', IPHONE.replace('Version/18.7', 'CriOS/143.0'), undefined, 'apple'],
    ['Edge sur iPhone', IPHONE.replace('Version/18.7', 'EdgiOS/143.0'), undefined, 'apple'],
  ] as const)('%s', (_name, userAgent, brands, vendor) => {
    expect(browserVendor(userAgent, brands)).toBe(vendor)
  })
})

describe('texte du mode réellement actif', () => {
  beforeEach(() => vi.stubGlobal('localStorage', memoryStorage()))
  afterEach(() => vi.unstubAllGlobals())

  function device(userAgent: string, { recognition = true, recording = true } = {}) {
    vi.stubGlobal('navigator', {
      userAgent,
      mediaDevices: recording ? { getUserMedia: vi.fn() } : undefined,
    })
    vi.stubGlobal('MediaRecorder', recording ? class {} : undefined)
    vi.stubGlobal('webkitSpeechRecognition', recognition ? class {} : undefined)
    vi.stubGlobal('SpeechRecognition', undefined)
  }

  it('Chrome : Google en automatique et en navigateur, le serveur sur demande', () => {
    device(CHROME)
    expect(voiceDestination('auto')).toContain('Google')
    expect(voiceDestination('browser')).toContain('Google')
    expect(voiceDestination('server')).toContain("serveur de l'app")
  })

  it('iPhone : le serveur en automatique, Apple sur demande', () => {
    device(IPHONE)
    expect(voiceDestination('auto')).toContain("serveur de l'app")
    expect(voiceDestination('browser')).toContain('Apple')
  })

  it('un choix impossible ici ne ment pas : c’est le mode de repli qui compte', () => {
    device(CHROME, { recording: false })
    expect(voiceDestination('server')).toContain('Google')
    device(CHROME, { recognition: false })
    expect(voiceDestination('browser')).toContain("serveur de l'app")
    device(CHROME, { recognition: false, recording: false })
    expect(voiceDestination('server')).toContain('ne quitte pas')
  })
})
