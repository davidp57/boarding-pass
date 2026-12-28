<script setup lang="ts">
// Réglages « Récompenses réelles » : celles que l'apprenant se promet, à débloquer avec son XP.
import { computed, ref } from 'vue'

import { useProfileSettings } from '@/components/settings/useProfileSettings'
import BottomSheet from '@/components/ui/BottomSheet.vue'
import BpButton from '@/components/ui/BpButton.vue'
import IconButton from '@/components/ui/IconButton.vue'
import ScreenHeader from '@/components/ui/ScreenHeader.vue'
import TextField from '@/components/ui/TextField.vue'
import { uuidv4 } from '@/services/sync/ids'

const { profile, save } = useProfileSettings()

const rewards = computed(() => [...(profile.value?.rewards ?? [])].sort((a, b) => a.xp - b.xp))
const rewardSheet = ref(false)
const rewardLabel = ref('')
const rewardXp = ref('')
const rewardXpValue = computed(() => Number.parseInt(rewardXp.value, 10))
const rewardReady = computed(
  () =>
    rewardLabel.value.trim().length > 0 &&
    Number.isInteger(rewardXpValue.value) &&
    rewardXpValue.value > 0,
)
function openReward(): void {
  rewardLabel.value = ''
  rewardXp.value = ''
  rewardSheet.value = true
}
async function addReward(): Promise<void> {
  if (!rewardReady.value) return
  const reward = { id: uuidv4(), label: rewardLabel.value.trim(), xp: rewardXpValue.value }
  await save({ rewards: [...(profile.value?.rewards ?? []), reward] })
  rewardSheet.value = false
}
function removeReward(id: string): void {
  void save({ rewards: (profile.value?.rewards ?? []).filter((r) => r.id !== id) })
}
</script>

<template>
  <ScreenHeader
    title="Récompenses réelles"
    :back="{ name: 'settings' }"
    back-label="Retour aux réglages"
  />
  <p v-if="!profile" class="body muted">Chargement du profil…</p>
  <div v-else class="body stack">
    <p class="hint">Une vraie récompense à débloquer avec ton XP : un resto, un ciné…</p>
    <ul v-if="rewards.length" class="rewards">
      <li v-for="reward in rewards" :key="reward.id">
        <span class="xp">{{ reward.xp }} XP</span>
        <span class="what">{{ reward.label }}</span>
        <IconButton
          icon="close"
          :label="`Retirer la récompense ${reward.label}`"
          @click="removeReward(reward.id)"
        />
      </li>
    </ul>
    <BpButton variant="ghost" block @click="openReward">Ajouter une récompense</BpButton>
  </div>

  <BottomSheet v-model:open="rewardSheet" title="Nouvelle récompense">
    <form class="stack" @submit.prevent="addReward">
      <TextField v-model="rewardLabel" label="Récompense" :maxlength="80" required />
      <TextField
        v-model="rewardXp"
        label="XP à atteindre"
        type="number"
        inputmode="numeric"
        hint="Une séance rapporte environ 50 à 80 XP."
        required
      />
      <BpButton type="submit" :disabled="!rewardReady">Ajouter</BpButton>
    </form>
  </BottomSheet>
</template>

<style scoped>
@import './settings.css';

.rewards {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.rewards li {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 6px 6px 14px;
  border-radius: var(--r-m);
  background: var(--sunk);
}

.rewards .xp {
  font-family: var(--f-display);
  font-weight: 800;
  font-size: var(--text-22);
  color: var(--lagoon);
  white-space: nowrap;
}

.rewards .what {
  flex: 1;
  font-weight: 600;
}

.rewards :deep(.icon-btn) {
  background: transparent;
}
</style>
