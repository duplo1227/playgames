<script setup lang="ts">
import { TOD_ROUNDS, TOD_SKIPS, type TruthOrDareConfig } from '#shared/types/truth-or-dare'
import type { LibraryFilter } from '#shared/types/meme-shared'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const config = computed(() => props.room.config as TruthOrDareConfig)
const set = (patch: Partial<TruthOrDareConfig>) => props.api.config({ type: 'set', patch })

const MODES = ['live', 'video'] as const
const MODE_LABEL = { live: 'Вживую', video: 'По видеосвязи' } as const
const LEVELS = ['light', 'hot'] as const
const LEVEL_LABEL = { light: 'Лайт', hot: 'Лайт + Огонь 🔥' } as const
const roundsLabel = (r: number) => (r ? String(r) : 'без лимита')

const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'ведущий')
const summary = computed<[string, string][]>(() => [
  ['Режим', MODE_LABEL[config.value.mode]],
  ['Уровень', LEVEL_LABEL[config.value.level]],
  ['Раундов', roundsLabel(config.value.rounds)],
  ['Пропусков', String(config.value.skips)],
])
const noFilter: LibraryFilter = { source: 'all', categories: [] }
</script>

<template>
  <div class="flex flex-col gap-4">
    <MemeSettingsSummary v-if="!isHost" title="Настройки игры" :rows="summary" :filter="noFilter" :host-name="hostName" />
    <UiCard v-else>
      <h2 class="text-lg font-black">Настройки игры</h2>
      <p class="mb-4 text-sm font-semibold text-muted">
        Бутылочка выбирает игрока, он — правду (+1) или действие (+2). Остальные решают, засчитать ли. Отказ — штраф.
      </p>
      <div class="flex flex-col gap-5">
        <MemeSegmented
          :options="MODES"
          :model-value="config.mode"
          label="Как играем"
          :format="(m) => MODE_LABEL[m]"
          testid="tod-mode"
          @update:model-value="set({ mode: $event })"
        />
        <MemeSegmented
          :options="LEVELS"
          :model-value="config.level"
          label="Уровень"
          :format="(l) => LEVEL_LABEL[l]"
          testid="tod-level"
          @update:model-value="set({ level: $event })"
        />
        <MemeSegmented
          :options="TOD_ROUNDS"
          :model-value="config.rounds"
          label="Раундов"
          :format="roundsLabel"
          testid="tod-rounds"
          @update:model-value="set({ rounds: $event })"
        />
        <MemeSegmented
          :options="TOD_SKIPS"
          :model-value="config.skips"
          label="Пропусков на игрока"
          testid="tod-skips"
          @update:model-value="set({ skips: $event })"
        />
      </div>
    </UiCard>
    <TodCouples v-bind="props" />
  </div>
</template>
