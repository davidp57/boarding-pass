import { describe, expect, it } from 'vitest'

import { dayOf, epochDayResolver, fromEpochDay, isoWeekIndex, toEpochDay } from '../day'

describe('jours dans le fuseau du profil', () => {
  it('un événement à 23 h 30 compte pour le jour local', () => {
    const instant = Date.parse('2026-12-20T23:30:00+01:00')
    expect(dayOf(instant, 'Europe/Paris')).toBe('2026-12-20')
    expect(dayOf(instant, 'UTC')).toBe('2026-12-20')
    expect(dayOf(instant, 'Asia/Seoul')).toBe('2026-12-21')
    expect(dayOf(instant, 'America/New_York')).toBe('2026-12-20')
  })

  it("passe le changement d'heure sans décaler les jours", () => {
    const resolve = epochDayResolver('Europe/Paris')
    // Passage à l'heure d'été le 29 mars 2026 à 2 h (1 h UTC).
    const cases: [string, string][] = [
      ['2026-03-28T22:59:00Z', '2026-03-28'], // 23 h 59 heure d'hiver
      ['2026-03-28T23:00:00Z', '2026-03-29'], // minuit heure d'hiver
      ['2026-03-29T21:59:00Z', '2026-03-29'], // 23 h 59 heure d'été
      ['2026-03-29T22:00:00Z', '2026-03-30'], // minuit heure d'été
      // Retour à l'heure d'hiver le 25 octobre 2026 à 3 h (1 h UTC).
      ['2026-10-25T22:30:00Z', '2026-10-25'], // 23 h 30 heure d'hiver
      ['2026-10-24T22:30:00Z', '2026-10-25'], // 0 h 30 heure d'été
    ]
    const resolved = cases.map(([ts]) => [ts, fromEpochDay(resolve(Date.parse(ts)))])
    const formatted = cases.map(([ts]) => [ts, dayOf(Date.parse(ts), 'Europe/Paris')])
    expect(resolved).toEqual(cases)
    expect(formatted).toEqual(cases)
  })

  it('suit les fuseaux décalés d’une demi-heure', () => {
    const resolve = epochDayResolver('Asia/Kolkata') // UTC+5:30
    expect(fromEpochDay(resolve(Date.parse('2026-12-20T18:29:00Z')))).toBe('2026-12-20')
    expect(fromEpochDay(resolve(Date.parse('2026-12-20T18:30:00Z')))).toBe('2026-12-21')
  })

  it.each([
    'Europe/Paris',
    'America/New_York',
    'Asia/Kolkata',
    'Australia/Lord_Howe',
    'Pacific/Chatham',
  ])(
    'le cache donne le même jour que Intl, quart d’heure par quart d’heure sur un an (%s)',
    (timeZone) => {
      const resolve = epochDayResolver(timeZone)
      const start = Date.parse('2026-01-01T00:00:00Z')
      const mismatches: string[] = []
      for (let ms = start; ms < start + 366 * 86_400_000; ms += 900_000) {
        const expected = dayOf(ms, timeZone)
        const actual = fromEpochDay(resolve(ms))
        if (actual !== expected) mismatches.push(`${new Date(ms).toISOString()} ${actual}`)
      }
      expect(mismatches).toEqual([])
    },
  )

  it('numérote les semaines ISO du lundi au dimanche', () => {
    const monday = toEpochDay('2026-12-14')
    const sunday = toEpochDay('2026-12-20')
    expect(isoWeekIndex(monday)).toBe(isoWeekIndex(sunday))
    expect(isoWeekIndex(sunday + 1)).toBe(isoWeekIndex(sunday) + 1)
    expect(isoWeekIndex(monday - 1)).toBe(isoWeekIndex(monday) - 1)
  })

  it('convertit les jours dans les deux sens', () => {
    expect(fromEpochDay(toEpochDay('2026-02-28') + 1)).toBe('2026-03-01')
    expect(toEpochDay('1970-01-01')).toBe(0)
  })
})
