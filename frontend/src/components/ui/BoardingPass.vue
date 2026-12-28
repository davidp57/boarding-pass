<script setup lang="ts">
// Carte d'embarquement de l'accueil : en-tête et numéro de vol, trajet en grands codes
// d'aéroport, trois champs, perforation, puis un pied libre (la barre d'XP en général).
// Posée sous un en-tête coloré, elle le chevauche (`overlap`).

import type { PassCity, PassField } from './types'

withDefaults(
  defineProps<{
    flight: string
    from: PassCity
    to: PassCity
    fields: PassField[]
    title?: string
    /** Remonte la carte de 56 px sur l'en-tête qui la précède. */
    overlap?: boolean
  }>(),
  { title: "Carte d'embarquement", overlap: false },
)
</script>

<template>
  <article class="pass" :class="{ 'pass--overlap': overlap }" :aria-label="title">
    <div class="pass-head">
      <span>{{ title }}</span
      ><b>{{ flight }}</b>
    </div>
    <div class="route">
      <div>
        <div class="city">{{ from.code }}</div>
        <small>{{ from.name }}</small>
      </div>
      <div class="path" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="currentColor">
          <path
            d="M21 16v-2l-8-5V3.5a1.5 1.5 0 0 0-3 0V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5z"
            transform="rotate(90 12 12)"
          />
        </svg>
      </div>
      <div class="to">
        <div class="city">{{ to.code }}</div>
        <small>{{ to.name }}</small>
      </div>
    </div>
    <dl class="pass-grid">
      <div v-for="field in fields" :key="field.label" class="field">
        <dt>{{ field.label }}</dt>
        <dd>{{ field.value }}</dd>
      </div>
    </dl>
    <div class="perf" aria-hidden="true"><i /></div>
    <div v-if="$slots.default" class="foot">
      <slot />
    </div>
  </article>
</template>

<style scoped>
.pass {
  container-type: inline-size;
  position: relative;
  background: var(--surface);
  border-radius: var(--r-m);
  box-shadow: var(--shadow-ticket);
}

.pass--overlap {
  margin: -56px 14px 0;
}

.pass-head {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  border-bottom: 2px dashed var(--line);
  font-weight: 700;
  color: var(--muted);
  font-size: var(--text-14);
}

.pass-head b {
  flex: none;
  color: var(--lagoon);
  font-family: var(--f-display);
  font-size: var(--text-20);
}

.route {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px 6px;
}

.route .to {
  text-align: right;
}

.city {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-44);
  line-height: 1;
}

.route small {
  color: var(--muted);
  font-size: var(--text-13);
}

.path {
  flex: 1;
  height: 2px;
  background: repeating-linear-gradient(90deg, var(--line) 0 6px, transparent 6px 11px);
  position: relative;
}

.path svg {
  position: absolute;
  left: 62%;
  top: -11px;
  width: 24px;
  height: 24px;
  color: var(--tangerine);
}

.pass-grid {
  display: grid;
  /* Colonnes à la taille du contenu : un titre long (« Voyageuse ») tient sur 375 px */
  grid-template-columns: repeat(3, auto);
  justify-content: space-between;
  gap: 10px;
  margin: 0;
  padding: 14px 16px;
}

/* Grand texte : une case passe à la ligne */
@container (max-width: 18em) {
  .pass-grid {
    display: flex;
    flex-wrap: wrap;
  }
}

.field dt {
  color: var(--muted);
  font-size: var(--text-13);
  font-weight: 600;
}

.field dd {
  margin: 0;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-26);
  line-height: 1.1;
  overflow-wrap: anywhere;
}

.perf {
  position: relative;
  height: 22px;
  margin: 4px 0;
}

.perf::before,
.perf::after {
  content: '';
  position: absolute;
  top: 0;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--bg);
  box-shadow: var(--shadow-inset-hole);
}

.perf::before {
  left: -11px;
}

.perf::after {
  right: -11px;
}

.perf i {
  position: absolute;
  left: 18px;
  right: 18px;
  top: 10px;
  border-top: 2px dashed var(--line);
}

.foot {
  padding: 4px 16px 16px;
}
</style>
