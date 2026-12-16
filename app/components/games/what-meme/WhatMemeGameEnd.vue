<script setup lang="ts">
import type { WhatMemeView } from '#shared/types/what-meme'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: WhatMemeView }>()
const winnerNames = computed(() =>
  props.view.scores.filter((r) => props.view.winners?.includes(r.playerId)).map((r) => r.name),
)
const busy = ref(false)
async function again() {
  busy.value = true
  await props.api.restart()
  busy.value = false
}
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'Ведущий')
</script>

<template>
  <div class="relative flex flex-col gap-4" data-testid="wm-game-end">
    <ConfettiBurst />
    <UiCard>
      <p class="text-sm font-extrabold uppercase tracking-wider text-muted">Игра окончена</p>
      <h2 class="text-3xl font-black" data-testid="wm-winner">
        🏆 {{ winnerNames.length > 1 ? `Побеждают ${winnerNames.join(' и ')}!` : `Побеждает ${winnerNames[0] ?? '—'}!` }}
      </h2>
      <div v-if="isHost" class="mt-4 flex flex-col gap-2 sm:flex-row">
        <UiButton size="lg" :loading="busy" data-testid="wm-again" @click="again">Сыграть ещё</UiButton>
        <UiButton size="lg" variant="secondary" data-testid="wm-to-lobby" @click="api.toLobby()">В лобби</UiButton>
      </div>
      <p v-else class="mt-4 font-bold text-muted">{{ hostName }} решает, что дальше: ещё партия или лобби.</p>
    </UiCard>
    <UiCard>
      <h2 class="mb-3 text-xl font-black">Итоговые очки</h2>
      <MemeScoreboard :scores="view.scores" :players="room.players" :me-id="me.id" :highlight="view.winners?.[0]" />
    </UiCard>
  </div>
</template>
