<script setup lang="ts">
import type { WhatMemeView } from '#shared/types/what-meme'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: WhatMemeView }>()
const busy = ref(false)
async function run(action: unknown) {
  busy.value = true
  await props.api.action(action)
  busy.value = false
}
const done = computed(() => props.view.pickProgress.filter((p) => p.done).length)
const nameOf = (id: string) => props.room.players.find((p) => p.id === id)?.name ?? 'Игрок'
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="wm-pick">
    <WhatMemeSituation :view="view" />
    <div class="flex items-center gap-3">
      <div class="flex-1"><MemeTimerBar :deadline="view.deadline" :total-seconds="view.pickSeconds" /></div>
      <span class="font-black text-muted" data-testid="wm-pick-progress">Выбрали {{ done }}/{{ view.pickProgress.length }}</span>
    </div>
    <MemeHand
      v-if="view.hand?.length"
      :hand="view.hand"
      :need="1"
      :picked="view.myPick ? [view.myPick] : null"
      :redraws-left="view.redrawsLeft"
      :busy="busy"
      @pick="run({ type: 'pick', memeId: $event[0] })"
      @redraw="run({ type: 'redraw' })"
    />
    <UiCard v-else><p class="text-center font-bold text-muted">В этом раунде у вас нет карт — ждём остальных.</p></UiCard>
    <div class="flex flex-wrap gap-2">
      <span
        v-for="p in view.pickProgress"
        :key="p.playerId"
        class="rounded-full px-3 py-1 text-sm font-extrabold"
        :class="p.done ? 'bg-[#e3f5ea] text-[#1f7a52]' : 'bg-white text-muted ring-1 ring-line'"
      >
        {{ p.done ? '✓' : '…' }} {{ nameOf(p.playerId) }}
      </span>
    </div>
  </div>
</template>
