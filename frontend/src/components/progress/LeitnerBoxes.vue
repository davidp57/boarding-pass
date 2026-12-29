<script setup lang="ts">
// Mots par boîte Leitner : cinq boîtes puis les mots acquis. Chaque boîte se déplie sur ses mots.
// Un mot entre en boîte 1 la première fois qu'il est dit juste, ou quand l'apprenant en demande la
// réponse au quiz (`unsaid`), et monte à chaque révision réussie.
// Avec `level`, seuls les mots de ce niveau des thèmes comptent, ou ceux du dictionnaire.
import { computed } from 'vue'

import { dictionaryWords } from '@/content/dictionary'
import { getAllLevels, levelOfWord } from '@/content/themes'
import { DICTIONARY_ID } from '@/core/dictionary'
import type { LevelId } from '@/core/levels'
import type { WordProgress } from '@/core/state'
import { useProfileStore } from '@/stores/profile'

import { plural } from './labels'

const props = defineProps<{
  words: Record<string, WordProgress>
  today: string
  level?: LevelId | typeof DICTIONARY_ID
}>()

const profile = useProfileStore()

const BOXES: { key: number | 'acquired'; label: string; hint: string }[] = [
  { key: 1, label: 'Boîte 1', hint: 'revient le jour même' },
  { key: 2, label: 'Boîte 2', hint: 'revient le lendemain' },
  { key: 3, label: 'Boîte 3', hint: 'revient après 3 jours' },
  { key: 4, label: 'Boîte 4', hint: 'revient après 7 jours' },
  { key: 5, label: 'Boîte 5', hint: 'revient après 14 jours' },
  { key: 'acquired', label: 'Acquis', hint: 'revient tous les 30 jours' },
]

function english(word: WordProgress): string {
  if (word.themeId === DICTIONARY_ID)
    // Liste pas encore chargée, ou mot retiré : l'identifiant dit le mot, au préfixe près
    return (
      dictionaryWords.value?.find((w) => w.id === word.wordId)?.en ??
      word.wordId.replace(/^dico-/, '').replace(/-/g, ' ')
    )
  return (
    getAllLevels(word.themeId, profile.profile ?? {})?.words.find((w) => w.id === word.wordId)
      ?.en ?? word.wordId
  )
}

const shown = computed(() =>
  Object.values(props.words).filter(
    (w) =>
      !props.level ||
      (props.level === DICTIONARY_ID
        ? w.themeId === DICTIONARY_ID
        : levelOfWord(w.themeId, w.wordId) === props.level),
  ),
)

const boxes = computed(() => {
  const all = shown.value
  const max = Math.max(1, ...BOXES.map((b) => all.filter((w) => w.box === b.key).length))
  return BOXES.map((box) => {
    const words = all
      .filter((w) => w.box === box.key)
      .map((w) => ({ key: `${w.themeId}/${w.wordId}`, en: english(w), due: w.due <= props.today }))
      .sort((a, b) => a.en.localeCompare(b.en))
    return { ...box, words, ratio: words.length / max }
  })
})

const total = computed(() => shown.value.length)
</script>

<template>
  <div class="leitner">
    <p v-if="Object.keys(words).length === 0" class="empty">
      Dis ton premier mot : il entre en boîte 1, puis monte à chaque révision réussie.
    </p>
    <p v-else-if="total === 0" class="empty">Aucun mot dit à ce niveau pour l’instant.</p>
    <ul v-else class="boxes">
      <li v-for="box in boxes" :key="box.key" :class="{ acquired: box.key === 'acquired' }">
        <details :open="false">
          <summary>
            <span class="name"
              ><strong>{{ box.label }}</strong
              ><small>{{ box.hint }}</small></span
            >
            <span class="meter" aria-hidden="true"
              ><i :style="{ width: `${Math.round(box.ratio * 100)}%` }"
            /></span>
            <span class="n">{{ plural(box.words.length, 'mot') }}</span>
          </summary>
          <ul v-if="box.words.length" class="words">
            <li v-for="word in box.words" :key="word.key" lang="en" :class="{ due: word.due }">
              {{ word.en
              }}<span v-if="word.due" class="sr-only" lang="fr"> (à réviser aujourd’hui)</span>
            </li>
          </ul>
          <p v-else class="none">Aucun mot ici pour l’instant.</p>
        </details>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.boxes {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

details {
  border-radius: var(--r-m);
  background: var(--sunk);
}

summary {
  display: grid;
  grid-template-columns: minmax(min-content, 1.2fr) minmax(0, 1fr) auto;
  align-items: center;
  gap: 12px;
  min-height: var(--tap-main);
  padding: 8px 14px;
  cursor: pointer;
  list-style: none;
}

summary::-webkit-details-marker {
  display: none;
}

.name {
  display: flex;
  flex-direction: column;
}

.name strong {
  font-family: var(--f-display);
  font-size: var(--text-20);
  line-height: 1.1;
}

.name small {
  color: var(--muted);
  font-size: var(--text-13);
}

.meter {
  height: 10px;
  border-radius: var(--r-pill);
  background: var(--bg);
  overflow: hidden;
}

.meter i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--lagoon);
}

.acquired .meter i {
  background: var(--ok);
}

.n {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-18);
  color: var(--lagoon);
  white-space: nowrap;
}

.words {
  list-style: none;
  margin: 0;
  padding: 0 14px 12px;
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.words li {
  padding: 4px 10px;
  border-radius: var(--r-pill);
  background: var(--surface);
  font-weight: 600;
  font-size: var(--text-15);
}

.words li.due {
  box-shadow: inset 0 0 0 2px var(--tangerine);
}

.none,
.empty {
  margin: 0;
  color: var(--muted);
}

.none {
  padding: 0 14px 12px;
  font-size: var(--text-14);
}
</style>
