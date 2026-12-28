<script setup lang="ts">
// Récompenses réelles fixées à deux : débloquées (à réclamer ou réclamées) puis à venir, avec
// leur seuil d'XP. Une récompense qui vient d'être débloquée (`fresh`) s'anime avec un tampon.
// Réclamer demande confirmation : `reward_claimed` part dans le journal et ne s'annule pas.
import { computed, ref } from 'vue'

import { BottomSheet, BpButton, PassportStamp, XpBar } from '@/components/ui'
import type { RewardState } from '@/core/state'

import { shortDate } from './labels'

const props = withDefaults(
  defineProps<{
    rewards: readonly RewardState[]
    xp: number
    /** Récompenses qui viennent de passer le seuil : elles s'animent. */
    fresh?: readonly string[]
    /** Accueil : seulement celles à réclamer et la prochaine à venir. */
    compact?: boolean
  }>(),
  { fresh: () => [], compact: false },
)

const emit = defineEmits<{ claim: [id: string] }>()

const sorted = computed(() => [...props.rewards].sort((a, b) => a.xp - b.xp))
const toClaim = computed(() => sorted.value.filter((r) => r.unlockedOn && !r.claimedOn))
const claimed = computed(() => sorted.value.filter((r) => r.claimedOn))
const upcoming = computed(() => sorted.value.filter((r) => !r.unlockedOn))
const shownUpcoming = computed(() => (props.compact ? upcoming.value.slice(0, 1) : upcoming.value))

const asking = ref<RewardState | null>(null)
const sheetOpen = computed({
  get: () => asking.value !== null,
  set: (open: boolean) => {
    if (!open) asking.value = null
  },
})

function confirm(): void {
  if (!asking.value) return
  emit('claim', asking.value.id)
  asking.value = null
}
</script>

<template>
  <div class="rewards">
    <ul v-if="toClaim.length" class="list">
      <li
        v-for="reward in toClaim"
        :key="reward.id"
        class="reward unlocked"
        :class="{ fresh: fresh.includes(reward.id) }"
      >
        <div class="what">
          <strong>{{ reward.label }}</strong>
          <span>Débloquée le {{ shortDate(reward.unlockedOn!) }} · {{ reward.xp }} XP</span>
        </div>
        <div v-if="fresh.includes(reward.id)" class="seal" aria-hidden="true">
          <PassportStamp title="Débloquée" tone="visa" size="s" :tilt="12" slam />
        </div>
        <BpButton variant="sun" @click="asking = reward">Réclamer</BpButton>
      </li>
    </ul>

    <ul v-if="shownUpcoming.length" class="list">
      <li v-for="reward in shownUpcoming" :key="reward.id" class="reward">
        <div class="what">
          <strong>{{ reward.label }}</strong>
          <span>À {{ reward.xp }} XP, encore {{ reward.xp - xp }} XP</span>
          <XpBar
            :value="xp"
            :max="reward.xp"
            size="s"
            :label="`Progression vers ${reward.label}`"
            :value-text="`${xp} XP sur ${reward.xp}`"
          />
        </div>
      </li>
    </ul>

    <ul v-if="!compact && claimed.length" class="list">
      <li v-for="reward in claimed" :key="reward.id" class="reward claimed">
        <div class="what">
          <strong>{{ reward.label }}</strong>
          <span>Réclamée le {{ shortDate(reward.claimedOn!) }} · {{ reward.xp }} XP</span>
        </div>
        <span class="ok" aria-hidden="true">✓</span>
      </li>
    </ul>

    <BottomSheet v-model:open="sheetOpen" title="Réclamer la récompense">
      <div v-if="asking" class="confirm">
        <p>
          <strong>{{ asking.label }}</strong> sera marquée comme réclamée. Touche ce bouton le jour
          où vous la fêtez : ça ne s'annule pas.
        </p>
        <BpButton variant="sun" @click="confirm">Réclamer {{ asking.label }}</BpButton>
        <BpButton variant="ghost" block @click="asking = null">Pas maintenant</BpButton>
      </div>
    </BottomSheet>
  </div>
</template>

<style scoped>
.rewards,
.list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.reward {
  position: relative;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  border-radius: var(--r-m);
  border: 2px solid var(--line);
  min-height: var(--tap-main);
}

.what {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.what strong {
  font-family: var(--f-display);
  font-size: var(--text-22);
  line-height: 1.1;
}

.what span {
  color: var(--muted);
  font-size: var(--text-14);
  font-weight: 600;
}

.unlocked {
  border: 2px dashed var(--sun-deep);
  background: color-mix(in srgb, var(--sun) 16%, var(--surface));
}

.fresh {
  animation: pop var(--t-mid) var(--ease-bounce) both;
}

.unlocked {
  flex-direction: column;
  align-items: stretch;
}

.seal {
  position: absolute;
  right: 6px;
  top: 4px;
  transform: scale(0.5);
  transform-origin: top right;
  pointer-events: none;
}

.claimed {
  background: var(--sunk);
  border-color: transparent;
}

.claimed strong {
  color: var(--muted);
}

.ok {
  width: calc(28px + var(--text-grow));
  height: calc(28px + var(--text-grow));
  border-radius: 50%;
  background: var(--ok);
  color: var(--on-state);
  display: grid;
  place-items: center;
  font-weight: 800;
}

.confirm {
  display: flex;
  flex-direction: column;
  gap: var(--gap-s);
}

.confirm p {
  margin: 0 0 6px;
}

@keyframes pop {
  0% {
    transform: scale(0.85);
  }
  100% {
    transform: none;
  }
}
</style>
