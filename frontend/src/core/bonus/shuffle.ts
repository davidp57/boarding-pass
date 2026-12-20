import { seededRandom } from '../state/random'

/** Tire `count` éléments distincts, toujours les mêmes pour une graine (Fisher-Yates partiel). */
export function drawSeeded<T>(items: readonly T[], count: number, seed: string): T[] {
  const pool = [...items]
  const random = seededRandom(seed)
  const size = Math.min(count, pool.length)
  for (let i = 0; i < size; i++) {
    const j = i + Math.floor(random() * (pool.length - i))
    ;[pool[i], pool[j]] = [pool[j]!, pool[i]!]
  }
  return pool.slice(0, size)
}
