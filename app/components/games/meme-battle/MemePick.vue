<script setup lang="ts">
import type { MemeBattleView } from '#shared/types/meme-battle'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: MemeBattleView }>()
const busy = ref(false)
async function run(action: unknown) {
  busy.value = true
  await props.api.action(action)
  busy.value = false
}
const done = computed(() => props.view.pickProgress.filter((p) => p.done).length)
const nameOf = (id: string) => props.room.players.find((p) => p.id === id)
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="mb-pick">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span class="rounded-xl bg-ink px-2.5 py-1 font-black text-white" data-testid="mb-round-no">Раунд {{ view.round }} из {{ view.rounds }}</span>
      <span class="font-bold text-muted">Выберите {{ view.picksPerRound === 1 ? 'самый сильный мем' : 'два самых сильных мема' }}</span>
      <span class="ml-auto font-black text-muted" data-testid="mb-pick-progress">Выбрали {{ done }}/{{ view.pickProgress.length }}</span>
    </div>
    <p v-if="view.theme" class="rounded-2xl bg-[#fff1d6] px-4 py-3 text-center text-xl font-black" data-testid="mb-theme-banner">
      Тема: {{ view.theme }}
    </p>
    <MemeTimerBar :deadline="view.deadline" :total-seconds="view.pickSeconds" />
    <MemeHand
      v-if="view.hand?.length"
      :hand="view.hand"
      :need="view.picksPerRound"
      :picked="view.myPicks"
      :redraws-left="view.redrawsLeft"
      :busy="busy"
      @pick="run({ type: 'pick', memeIds: $event })"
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
        {{ p.done ? '✓' : '…' }} {{ nameOf(p.playerId)?.name ?? 'Игрок' }}
      </span>
    </div>
  </div>
</template>
