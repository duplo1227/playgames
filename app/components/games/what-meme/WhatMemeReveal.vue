<script setup lang="ts">
import { WM_REVEAL_SECONDS, type WhatMemeView } from '#shared/types/what-meme'
import { genitive } from '#shared/utils/genitive'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: WhatMemeView }>()
const results = computed(() => props.view.results ?? [])
const winners = computed(() => results.value.filter((r) => r.winner))
const title = computed(() => {
  const w = winners.value
  if (w.length === 0) return 'Никто не набрал голосов 🤷'
  if (w.length > 1) return 'Ничья! Лучшие ответы раунда 🤝'
  const gen = genitive(w[0]!.authorName)
  return gen ? `Лучший ответ от ${gen} 🏆` : `Лучший ответ: ${w[0]!.authorName} 🏆`
})
const busy = ref(false)
async function next() {
  busy.value = true
  await props.api.action({ type: 'next' })
  busy.value = false
}
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'Ведущий')
const votes = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'голос' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'голоса' : 'голосов'}`
const viewer = ref<string | null>(null)
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="wm-reveal">
    <WhatMemeSituation :view="view" />
    <UiCard>
      <h2 class="text-2xl font-black" data-testid="wm-round-winner">{{ title }}</h2>
      <div class="mt-3 flex flex-col gap-2">
        <MemeTimerBar :deadline="view.deadline" :total-seconds="WM_REVEAL_SECONDS" />
        <UiButton v-if="isHost" size="lg" :loading="busy" data-testid="wm-next" @click="next">Дальше</UiButton>
        <p v-else class="font-bold text-muted">{{ hostName }} продолжит игру, или она продолжится сама.</p>
      </div>
    </UiCard>

    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div class="grid grid-cols-2 gap-3 md:grid-cols-3">
        <div v-for="r in results" :key="r.memeId" class="flex flex-col gap-1.5" data-testid="wm-result">
          <MemeCard :meme-id="r.memeId" :state="r.winner ? 'winner' : null" class="aspect-square" @open="viewer = $event" />
          <div class="flex items-center justify-between gap-2 px-1">
            <span class="truncate font-extrabold">{{ r.authorName }}<span v-if="r.authorId === me.id" class="text-muted"> (вы)</span></span>
            <span class="shrink-0 font-black tabular-nums" :class="r.winner && 'text-[var(--accent)]'">{{ votes(r.votes) }}</span>
          </div>
        </div>
      </div>
      <UiCard>
        <h2 class="mb-3 text-xl font-black">Очки</h2>
        <MemeScoreboard :scores="view.scores" :players="room.players" :me-id="me.id" />
        <p class="mt-2 text-xs font-semibold text-muted">+1 очко за каждый голос за ваш мем</p>
      </UiCard>
    </div>
    <MemeViewer v-model="viewer" />
  </div>
</template>
