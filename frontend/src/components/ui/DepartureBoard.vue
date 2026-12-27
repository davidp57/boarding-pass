<script setup lang="ts">
// Tableau des départs : une ligne par thème, que l'on touche pour la mettre à bord ou la retirer.
// Fond sombre identique dans les deux thèmes, lettres soleil qui basculent à l'apparition.
// Usage : <DepartureBoard :rows="rows" @toggle="(id) => …" />
// Avec `link`, toute la ligne ouvre une page (un « › » l'annonce) : rien à basculer, mais une
// pastille « À bord » sur les thèmes du profil.
import { onMounted, ref } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'

import FlapText from './FlapText.vue'
import type { DepartureRow } from './types'

withDefaults(
  defineProps<{
    rows: DepartureRow[]
    title?: string
    /** Lettres qui basculent au montage. */
    animate?: boolean
    /** Page ouverte par la ligne ; le tableau ne sert alors plus à mettre un thème à bord. */
    link?: (row: DepartureRow) => RouteLocationRaw
  }>(),
  { title: 'Départs', animate: true, link: undefined },
)

const emit = defineEmits<{ toggle: [id: string] }>()

function clock(): string {
  return new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
}

const time = ref(clock())
// L'animation ne joue qu'à l'arrivée, pas à chaque bascule d'une ligne
const flapping = ref(false)
onMounted(() => (flapping.value = true))

function statusLabel(row: DepartureRow): string {
  if (row.soon) return 'Bientôt'
  return row.on ? 'À bord' : 'Disponible'
}

/** « Niveaux : Débutant, Intermédiaire bientôt, Avancé bientôt » pour les lecteurs d'écran. */
function levelsLabel(row: DepartureRow): string {
  const names = (row.levels ?? []).map((l) => (l.off ? `${l.label} bientôt` : l.label))
  return `Niveaux : ${names.join(', ')}`
}

function onToggle(row: DepartureRow): void {
  flapping.value = false
  emit('toggle', row.id)
}
</script>

<template>
  <div class="board">
    <div class="board-head">
      <span>{{ title }}</span
      ><span class="clock">{{ time }}</span>
    </div>
    <div class="cols" aria-hidden="true">
      <span>Vol</span><span>Destination</span><span v-if="!link" class="right">Statut</span>
    </div>
    <ul class="rows">
      <li v-for="row in rows" :key="row.id">
        <RouterLink v-if="link" :to="link(row)" class="dep dep--link">
          <FlapText class="code" :text="row.code" :animate="animate && flapping" />
          <span class="dest">
            <FlapText class="city" :text="row.city" :animate="animate && flapping" />
            <small v-if="row.sub">{{ row.sub }}</small>
            <span v-if="row.levels?.length" class="levels" :aria-label="levelsLabel(row)">
              <i
                v-for="lvl in row.levels"
                :key="lvl.code"
                :class="{ off: lvl.off }"
                aria-hidden="true"
                >{{ lvl.code }}</i
              >
            </span>
          </span>
          <span class="end">
            <span v-if="row.on" class="status st-board">À bord</span>
            <span class="go" aria-hidden="true">›</span>
          </span>
        </RouterLink>
        <button
          v-else
          type="button"
          class="dep"
          :aria-pressed="row.on"
          :disabled="row.soon"
          @click="onToggle(row)"
        >
          <FlapText class="code" :text="row.code" :animate="animate && flapping" />
          <span class="dest">
            <FlapText class="city" :text="row.city" :animate="animate && flapping" />
            <small v-if="row.sub">{{ row.sub }}</small>
            <span v-if="row.levels?.length" class="levels" :aria-label="levelsLabel(row)">
              <i
                v-for="lvl in row.levels"
                :key="lvl.code"
                :class="{ off: lvl.off }"
                aria-hidden="true"
                >{{ lvl.code }}</i
              >
            </span>
          </span>
          <span class="status" :class="row.soon ? 'st-wait' : row.on ? 'st-board' : 'st-on'">{{
            statusLabel(row)
          }}</span>
        </button>
      </li>
    </ul>
  </div>
</template>

<style scoped>
.board {
  container-type: inline-size;
  background: var(--board);
  border-radius: var(--r-m);
  padding: 12px;
  color: var(--board-ink);
}

.board-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  color: var(--board-text);
  padding: 2px 4px 10px;
  font-weight: 700;
}

.clock {
  font-family: var(--f-display);
  font-size: var(--text-24);
  color: var(--board-ink);
}

.cols,
.dep {
  display: grid;
  grid-template-columns: 44px minmax(0, 1fr) auto;
  gap: 8px;
}

/* Grand texte : le vol et son statut d'abord, la destination dessous sur toute la largeur */
@container (max-width: 15em) {
  .cols {
    display: none;
  }

  .dep {
    grid-template-columns: 1fr auto;
  }

  .dest {
    grid-area: 2 / 1 / auto / -1;
  }
}

.cols {
  color: var(--board-muted);
  font-size: var(--text-13);
  font-weight: 600;
  padding: 0 6px 6px;
}

.right {
  text-align: right;
}

.rows {
  list-style: none;
  margin: 0;
  padding: 0;
}

.dep {
  align-items: center;
  width: 100%;
  min-height: 64px;
  padding: 8px 6px;
  border: 0;
  border-top: 1px solid var(--board-line);
  background: transparent;
  color: inherit;
  text-align: left;
}

.dep[aria-pressed='true'] {
  background: rgba(255, 201, 60, 0.07);
  box-shadow: inset 4px 0 0 var(--sun);
}

.dep--link {
  text-decoration: none;
}

.end {
  display: flex;
  align-items: center;
}

.go {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-30);
  line-height: 1;
  color: var(--board-ink);
  padding: 0 6px;
}

.code {
  font-size: var(--text-20);
}

.dest {
  display: flex;
  flex-direction: column;
}

.city {
  font-size: var(--text-22);
  color: var(--board-text);
}

.dest small {
  color: var(--board-muted);
  font-size: var(--text-13);
}

.levels {
  display: flex;
  gap: 4px;
  margin-top: 4px;
}

.levels i {
  font-style: normal;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-13);
  line-height: 1;
  padding: 3px 6px;
  border-radius: 4px;
  color: var(--on-bright);
  background: var(--sun);
}

.levels i.off {
  color: var(--board-muted);
  background: transparent;
  border: 1px dashed var(--board-muted);
}

.status {
  justify-self: end;
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-17);
  padding: 4px 8px;
  border-radius: 6px;
  text-align: center;
}

.st-board {
  background: var(--sun);
  color: var(--on-bright);
}

.st-on {
  color: #3cc7c4;
  border: 1px solid #3cc7c4;
}

.st-wait {
  color: var(--board-muted);
  border: 1px solid #4a3f66;
}
</style>
