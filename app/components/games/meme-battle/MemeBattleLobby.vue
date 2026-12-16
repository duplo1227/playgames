<script setup lang="ts">
import {
  HAND_MAX,
  HAND_MIN,
  PICK_SECONDS,
  ROUND_OPTIONS,
  THEME_MAX,
  VOTE_SECONDS_MAX,
  VOTE_SECONDS_MIN,
  type MemeBattleConfig,
} from '#shared/types/meme-battle'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const config = computed(() => props.room.config as MemeBattleConfig)

const theme = ref(config.value.theme)
watch(() => config.value.theme, (t) => (theme.value = t))

const set = (patch: Partial<MemeBattleConfig>) => props.api.config({ type: 'set', patch })
function saveTheme() {
  if (theme.value.trim() !== config.value.theme) set({ theme: theme.value })
}

const range = (a: number, b: number, step = 1) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step)
const HAND_OPTIONS = range(HAND_MIN, HAND_MAX)
const VOTE_OPTIONS = range(VOTE_SECONDS_MIN, VOTE_SECONDS_MAX, 5)
const roundsLabel = (n: number) => `${n} ${n === 1 ? 'раунд' : n < 5 ? 'раунда' : 'раундов'}`
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'ведущий')
const summary = computed<[string, string][]>(() => {
  const c = config.value
  const rows: [string, string][] = [
    ['Раунды', roundsLabel(c.rounds)],
    ['Карт в руке', String(c.handSize)],
    ['Мемов за раунд', String(c.picksPerRound)],
    ['На выбор', `${c.pickSeconds} с`],
    ['На голосование', `${c.voteSeconds} с`],
  ]
  if (c.theme) rows.push(['Тема', c.theme])
  return rows
})
</script>

<template>
  <MemeSettingsSummary v-if="!isHost" title="Настройки баттла" :rows="summary" :filter="config" :host-name="hostName" />
  <UiCard v-else>
    <h2 class="text-lg font-black">Настройки баттла</h2>
    <p class="mb-4 text-sm font-semibold text-muted">
      Каждый выбирает лучший мем из своей руки, а потом мемы сражаются один на один. Решают голоса!
    </p>

    <div class="flex flex-col gap-5">
      <MemeSegmented :options="ROUND_OPTIONS" :model-value="config.rounds" :disabled="!isHost" label="Раундов" :format="roundsLabel" testid="mb-rounds" @update:model-value="set({ rounds: $event })" />
      <MemeSegmented :options="HAND_OPTIONS" :model-value="config.handSize" :disabled="!isHost" label="Карт в руке" testid="mb-hand" @update:model-value="set({ handSize: $event })" />
      <MemeSegmented :options="[1, 2]" :model-value="config.picksPerRound" :disabled="!isHost" label="Мемов от игрока за раунд" testid="mb-picks" @update:model-value="set({ picksPerRound: $event })" />
      <MemeSegmented :options="PICK_SECONDS" :model-value="config.pickSeconds" :disabled="!isHost" label="Время на выбор" :format="(s) => `${s} с`" @update:model-value="set({ pickSeconds: $event })" />
      <MemeSegmented :options="VOTE_OPTIONS" :model-value="config.voteSeconds" :disabled="!isHost" label="Время на голосование в дуэли" :format="(s) => `${s} с`" @update:model-value="set({ voteSeconds: $event })" />

      <div>
        <label for="mb-theme" class="mb-2 block text-sm font-extrabold text-muted">Тема (необязательно)</label>
        <input
          v-if="isHost"
          id="mb-theme"
          v-model="theme"
          :maxlength="THEME_MAX"
          placeholder="Например, «Понедельник на работе»"
          class="h-12 w-full rounded-2xl border-2 border-line bg-paper/60 px-4 font-bold outline-none transition focus:border-[var(--accent)] focus:bg-white"
          data-testid="mb-theme"
          @blur="saveTheme"
          @keydown.enter.prevent="($event.target as HTMLInputElement).blur()"
        />
        <p v-else class="font-bold">{{ config.theme || 'Без темы' }}</p>
      </div>

      <MemeLibraryFilter :filter="config" :is-host="isHost" @change="set" />
    </div>
  </UiCard>
</template>
