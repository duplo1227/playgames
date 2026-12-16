<script setup lang="ts">
import type { GuessPriceView } from '#shared/types/guess-price'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: GuessPriceView }>()
const winnerNames = computed(() =>
  props.view.scores.filter((r) => props.view.winners?.includes(r.playerId)).map((r) => r.name),
)
const title = computed(() => {
  const w = winnerNames.value
  if (!w.length) return 'Никто не набрал очков 🤷'
  return `🏆 ${w.length > 1 ? `Побеждают ${w.join(' и ')}!` : `Побеждает ${w[0]}!`}`
})
const busy = ref(false)
async function again() {
  busy.value = true
  await props.api.restart()
  busy.value = false
}
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'Ведущий')
</script>

<template>
  <div class="relative flex flex-col gap-4" data-testid="gp-game-end">
    <ConfettiBurst v-if="winnerNames.length" />
    <UiCard>
      <p class="text-sm font-extrabold uppercase tracking-wider text-muted">
        {{ view.endReason === 'items' ? 'Предметы закончились — побеждает лидер' : `Все ${view.totalRounds} раундов сыграны` }}
      </p>
      <h2 class="text-3xl font-black" data-testid="gp-winner">{{ title }}</h2>
      <div v-if="isHost" class="mt-4 flex flex-col gap-2 sm:flex-row">
        <UiButton size="lg" :loading="busy" data-testid="gp-again" @click="again">Новая игра</UiButton>
        <UiButton size="lg" variant="secondary" data-testid="gp-to-lobby" @click="api.toLobby()">В лобби</UiButton>
      </div>
      <p v-else class="mt-4 font-bold text-muted">{{ hostName }} решает, что дальше: новая игра или лобби.</p>
    </UiCard>
    <UiCard>
      <h2 class="mb-3 text-xl font-black">Итоговые очки</h2>
      <MemeScoreboard :scores="view.scores" :players="room.players" :me-id="me.id" :highlight="view.winners?.[0]" />
    </UiCard>
  </div>
</template>
