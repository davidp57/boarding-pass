import { describe, expect, it } from 'vitest'

import { APP_VERSION, GIT_SHA, VERSION_LABEL } from '../version'

describe('version affichée', () => {
  it('donne le numéro de version et le commit ; hors image, le commit est `dev`', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/)
    expect(GIT_SHA).toBe(process.env.GIT_SHA ? process.env.GIT_SHA.slice(0, 7) : 'dev')
    expect(VERSION_LABEL).toBe(`${APP_VERSION} (${GIT_SHA})`)
  })
})
