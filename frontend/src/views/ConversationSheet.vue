<script setup lang="ts">
// Fiche conversation d'un thème : les mots avec leur prononciation approchée, puis les questions
// de conversation. Elle sert de support à deux personnes ; la feuille de style d'impression la
// tient sur une page A4 (Voyage : 26 mots, 6 questions).
import { computed } from 'vue'

import { shareLink } from '@/components/sheet/share'
import BpButton from '@/components/ui/BpButton.vue'
import LoadState from '@/components/ui/LoadState.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import { toast } from '@/components/ui/toasts'
import { useRouteTheme } from '@/components/themes/useRouteTheme'
import { pronDisplay } from '@/core/levels'
import { accorder } from '@/core/state'
import { useProfileStore } from '@/stores/profile'

const profile = useProfileStore()

const { content, theme } = useRouteTheme()
const { status: contentStatus, retry: retryContent } = content
// Fiche imprimée : pas de geste pour révéler, la prononciation y figure jusqu'en intermédiaire
const withPron = computed(() => !!theme.value && pronDisplay(theme.value.level) !== 'none')
const genre = computed(() => profile.profile?.genre ?? 'neutre')

function print(): void {
  window.print()
}

async function share(): Promise<void> {
  if (!theme.value) return
  const outcome = await shareLink(`Fiche conversation : ${theme.value.title}`, window.location.href)
  if (outcome === 'copied') toast('Lien copié.', { tone: 'ok' })
  else if (outcome === 'failed') toast("Le lien n'a pas pu être copié.", { tone: 'bad' })
}
</script>

<template>
  <ScreenHeader class="no-print" :back="{ name: 'themes' }" title="Fiche conversation" />

  <div v-if="contentStatus !== 'ready'" class="body">
    <LoadState :failed="contentStatus === 'failed'" :retry="retryContent" />
  </div>

  <div v-else-if="!theme" class="body">
    <p>Ce thème n'existe pas (ou plus).</p>
    <BpButton :to="{ name: 'themes' }">Voir les thèmes</BpButton>
  </div>

  <article v-else class="sheet">
    <h2>
      <span aria-hidden="true">{{ theme.emoji }}</span> {{ theme.title }}
    </h2>

    <section aria-labelledby="sheet-words">
      <h3 id="sheet-words">Les mots</h3>
      <ul class="words">
        <li v-for="word in theme.words" :key="word.id">
          <strong lang="en">{{ word.en }}</strong>
          <span v-if="withPron && word.pron" class="pron">{{ word.pron }}</span>
          <span class="fr">{{ accorder(word.fr, genre) }}</span>
        </li>
      </ul>
    </section>

    <section aria-labelledby="sheet-questions">
      <h3 id="sheet-questions">Les questions</h3>
      <ol class="questions">
        <li v-for="question in theme.challenge" :key="question.en">
          <span lang="en">{{ question.en }}</span>
          <span class="fr">{{ accorder(question.fr, genre) }}</span>
        </li>
      </ol>
    </section>

    <div class="actions no-print">
      <BpButton variant="ghost" @click="share">Partager</BpButton>
      <BpButton variant="ghost" @click="print">Imprimer</BpButton>
    </div>
  </article>
</template>

<style scoped>
.body,
.sheet {
  padding: 4px var(--gutter) var(--gutter);
  display: grid;
  gap: var(--gap);
  align-content: start;
}

h2 {
  font-size: var(--text-30);
}

h3 {
  font-size: var(--text-22);
  margin-bottom: 8px;
  color: var(--tangerine-ink);
}

ul,
ol {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}

/* Grand texte : la prononciation passe sous le mot */
.words {
  container-type: inline-size;
}

.words li {
  display: grid;
  grid-template-columns: 1fr auto;
  column-gap: 12px;
  padding: 8px 12px;
  border-radius: var(--r-s);
  background: var(--sunk);
}

.pron {
  color: var(--muted);
  font-style: italic;
  justify-self: end;
}

.words .fr {
  grid-column: 1 / -1;
  color: var(--muted);
}

@container (max-width: 15em) {
  .words li {
    grid-template-columns: 1fr;
  }

  .pron {
    justify-self: start;
  }
}

.questions {
  counter-reset: q;
}

.questions li {
  counter-increment: q;
  display: grid;
  padding: 10px 12px 10px calc(44px + var(--text-grow));
  border-radius: var(--r-s);
  background: var(--sunk);
  position: relative;
}

.questions li::before {
  content: counter(q);
  position: absolute;
  left: 12px;
  top: 10px;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-20);
  color: var(--lagoon);
}

.questions .fr {
  color: var(--muted);
}

.actions {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--gap-s);
}
</style>

<style>
@media print {
  @page {
    size: A4;
    margin: 12mm;
  }

  /* Seule la fiche s'imprime : ni indicateur hors ligne, ni barre, ni boutons */
  .no-print,
  .app > :not(main) {
    display: none !important;
  }

  html,
  body,
  .app {
    background: #fff !important;
    padding: 0 !important;
    max-width: none !important;
    min-height: 0 !important;
  }

  .sheet {
    --ink: #000;
    --muted: #444;
    --sunk: #fff;
    --tangerine-ink: #000;
    --lagoon: #000;
    color: #000;
    font-size: 9.5pt;
    gap: 4mm !important;
    padding: 0 !important;
  }

  .sheet h2 {
    font-size: 18pt;
  }

  .sheet h3 {
    font-size: 12pt;
    margin-bottom: 2mm;
    border-bottom: 1px solid #000;
  }

  .sheet .words {
    grid-template-columns: 1fr 1fr;
    gap: 1.5mm 8mm;
  }

  .sheet .words li {
    padding: 0;
    break-inside: avoid;
    grid-template-columns: auto 1fr;
    column-gap: 6px;
  }

  .sheet .pron {
    justify-self: start;
  }

  .sheet .words .fr {
    grid-column: 1 / -1;
    margin-top: -1px;
  }

  .sheet .questions {
    gap: 1.5mm;
  }

  .sheet .questions li {
    padding: 0 0 0 7mm;
    break-inside: avoid;
  }

  .sheet .questions li::before {
    left: 0;
    top: 0;
    font-size: 11pt;
  }
}
</style>
