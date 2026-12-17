<script setup lang="ts">
import type { TruthOrDareView } from '#shared/types/truth-or-dare'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: TruthOrDareView }>()
const nameOf = (id: string) => props.view.scores.find((r) => r.playerId === id)?.name ?? 'Игрок'
const top = computed(() => props.view.scores[0]?.score ?? 0)
const winners = computed(() => (top.value > 0 ? props.view.scores.filter((r) => r.score === top.value).map((r) => r.name) : []))
const title = computed(() => {
  const w = winners.value
  if (!w.length) return 'Никто не набрал очков 🤷'
  return `🏆 ${w.length > 1 ? `Побеждают ${w.join(' и ')}!` : `Побеждает ${w[0]}!`}`
})
const ICON = { brave: '⚡', honest: '🗣️', refuser: '' } as const
const FORMS = {
  brave: ['действие', 'действия', 'действий'],
  honest: ['правда', 'правды', 'правд'],
  refuser: ['штраф', 'штрафа', 'штрафов'],
} as const
/** 1 правда, 2 правды, 5 правд. */
function plural(n: number, [one, few, many]: readonly [string, string, string]) {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}
const busy = ref(false)
async function again() {
  busy.value = true
  await props.api.restart()
  busy.value = false
}
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'Ведущий')
</script>

<template>
  <div class="relative flex flex-col gap-4" data-testid="tod-game-end">
    <ConfettiBurst v-if="winners.length" />
    <UiCard>
      <p class="text-sm font-extrabold uppercase tracking-wider text-muted">Игра окончена</p>
      <h2 class="text-3xl font-black" data-testid="tod-winner">{{ title }}</h2>
      <ul v-if="view.titles?.length" class="mt-4 grid gap-2 sm:grid-cols-3" data-testid="tod-titles">
        <li v-for="t in view.titles" :key="t.key" class="rounded-2xl bg-gradient-to-br from-[#fde7f3] to-[#f3e8ff] px-4 py-3">
          <p class="font-black">{{ ICON[t.key] }} {{ t.title }}</p>
          <p class="font-extrabold">{{ t.playerIds.map(nameOf).join(', ') }}</p>
          <p class="text-sm font-bold text-muted">{{ t.value }} {{ plural(t.value, FORMS[t.key]) }}</p>
        </li>
      </ul>
      <div v-if="isHost" class="mt-4 flex flex-col gap-2 sm:flex-row">
        <UiButton size="lg" :loading="busy" data-testid="tod-again" @click="again">Новая игра</UiButton>
        <UiButton size="lg" variant="secondary" data-testid="tod-to-lobby" @click="api.toLobby()">В лобби</UiButton>
      </div>
      <p v-else class="mt-4 font-bold text-muted">{{ hostName }} решает, что дальше: новая игра или лобби.</p>
    </UiCard>
    <UiCard>
      <h2 class="mb-3 text-xl font-black">Итоговые очки</h2>
      <TodScoreboard :view="view" :players="room.players" :me-id="me.id" />
    </UiCard>
  </div>
</template>
