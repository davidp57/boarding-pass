// Repérage du jargon dans un message de chat, pour l'afficher avec sa forme longue.
// Logique d'affichage : l'acceptation des réponses (forme longue, lettres épelées) est dans
// `core/bonus/keywords.ts`.

import type { Slang } from '@/types/generated/theme'

export interface SlangSegment {
  text: string
  /** Terme de jargon que ce morceau écrit, s'il en est un. */
  slang?: Slang
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** Découpe `text` en morceaux, le jargon (mot entier, casse ignorée) à part. */
export function slangSegments(text: string, slang: readonly Slang[]): SlangSegment[] {
  if (slang.length === 0) return [{ text }]
  const byShort = new Map(slang.map((s) => [s.short.toLowerCase(), s]))
  const pattern = new RegExp(`\\b(${slang.map((s) => escape(s.short)).join('|')})\\b`, 'gi')
  const parts: SlangSegment[] = []
  let last = 0
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push({ text: text.slice(last, match.index) })
    parts.push({ text: match[0], slang: byShort.get(match[0].toLowerCase())! })
    last = match.index + match[0].length
  }
  if (last < text.length) parts.push({ text: text.slice(last) })
  return parts
}

/** Termes de jargon présents dans `text`, sans doublon, dans l'ordre d'apparition. */
export function slangIn(text: string, slang: readonly Slang[]): Slang[] {
  const found: Slang[] = []
  for (const part of slangSegments(text, slang)) {
    if (part.slang && !found.includes(part.slang)) found.push(part.slang)
  }
  return found
}
