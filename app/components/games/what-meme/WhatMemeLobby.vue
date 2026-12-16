<script setup lang="ts">
import {
  POINTS_TO_WIN,
  ROUND_LIMITS,
  SITUATION_TAGS,
  WM_HAND_MAX,
  WM_HAND_MIN,
  WM_PICK_SECONDS,
  WM_VOTE_SECONDS,
  type SituationTag,
  type WhatMemeConfig,
  type WhatMemeGoal,
} from '#shared/types/what-meme'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const config = computed(() => props.room.config as WhatMemeConfig)
const set = (patch: Partial<WhatMemeConfig>) => props.api.config({ type: 'set', patch })

const GOALS: WhatMemeGoal[] = ['points', 'rounds']
const goalLabel = (g: WhatMemeGoal) => (g === 'points' ? 'До N очков' : 'N раундов')
const HAND_OPTIONS = Array.from({ length: WM_HAND_MAX - WM_HAND_MIN + 1 }, (_, i) => WM_HAND_MIN + i)

const tags = computed(() => new Set(config.value.tags))
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'ведущий')
const summary = computed<[string, string][]>(() => {
  const c = config.value
  return [
    ['Игра идёт', c.goal === 'points' ? `до ${c.pointsToWin} очков` : `${c.roundLimit} раундов`],
    ['Карт в руке', String(c.handSize)],
    ['На выбор', `${c.pickSeconds} с`],
    ['На голосование', `${c.voteSeconds} с`],
    ['Темы ситуаций', c.tags.length ? c.tags.join(', ') : 'все'],
  ]
})
function toggleTag(t: SituationTag) {
  const next = new Set(tags.value)
  if (next.has(t)) next.delete(t)
  else next.add(t)
  set({ tags: next.size === SITUATION_TAGS.length ? [] : [...next] })
}
</script>

<template>
  <MemeSettingsSummary v-if="!isHost" title="Настройки игры" :rows="summary" :filter="config" :host-name="hostName" />
  <UiCard v-else>
    <h2 class="text-lg font-black">Настройки игры</h2>
    <p class="mb-4 text-sm font-semibold text-muted">
      Каждый раунд — новая ситуация. Подберите к ней мем из своей руки и голосуйте за самый смешной ответ (кроме своего).
    </p>

    <div class="flex flex-col gap-5">
      <MemeSegmented :options="GOALS" :model-value="config.goal" :disabled="!isHost" label="Игра идёт" :format="goalLabel" testid="wm-goal" @update:model-value="set({ goal: $event })" />
      <MemeSegmented
        v-if="config.goal === 'points'"
        :options="POINTS_TO_WIN"
        :model-value="config.pointsToWin"
        :disabled="!isHost"
        label="Очков для победы"
        testid="wm-points"
        @update:model-value="set({ pointsToWin: $event })"
      />
      <MemeSegmented
        v-else
        :options="ROUND_LIMITS"
        :model-value="config.roundLimit"
        :disabled="!isHost"
        label="Раундов"
        testid="wm-rounds"
        @update:model-value="set({ roundLimit: $event })"
      />
      <MemeSegmented :options="HAND_OPTIONS" :model-value="config.handSize" :disabled="!isHost" label="Карт в руке" testid="wm-hand" @update:model-value="set({ handSize: $event })" />
      <MemeSegmented :options="WM_PICK_SECONDS" :model-value="config.pickSeconds" :disabled="!isHost" label="Время на выбор" :format="(s) => `${s} с`" @update:model-value="set({ pickSeconds: $event })" />
      <MemeSegmented :options="WM_VOTE_SECONDS" :model-value="config.voteSeconds" :disabled="!isHost" label="Время на голосование" :format="(s) => `${s} с`" @update:model-value="set({ voteSeconds: $event })" />

      <div>
        <p class="mb-2 text-sm font-extrabold text-muted">Темы ситуаций</p>
        <div class="flex flex-wrap gap-2">
          <button class="chip" :class="tags.size === 0 && 'chip-on'" :disabled="!isHost" :aria-pressed="tags.size === 0" @click="set({ tags: [] })">
            Все темы
          </button>
          <button
            v-for="t in SITUATION_TAGS"
            :key="t"
            class="chip capitalize"
            :class="tags.has(t) && 'chip-on'"
            :disabled="!isHost"
            :aria-pressed="tags.has(t)"
            :data-testid="`wm-tag-${t}`"
            @click="toggleTag(t)"
          >
            {{ t }}
          </button>
        </div>
      </div>

      <MemeLibraryFilter :filter="config" :is-host="isHost" @change="set" />
    </div>
  </UiCard>
</template>

<style scoped>
@reference "~/assets/css/main.css";
.chip {
  @apply h-9 rounded-full bg-white px-3.5 text-sm font-extrabold ring-2 ring-line transition disabled:cursor-default;
}
.chip:not(:disabled):hover {
  @apply ring-[var(--accent)]/50;
}
.chip-on {
  @apply bg-[var(--accent)] text-white ring-[var(--accent)];
}
</style>
