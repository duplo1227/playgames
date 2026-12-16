<script setup lang="ts">
import { REVOTE_SECONDS, RESULT_SECONDS, type MemeBattleView } from '#shared/types/meme-battle'
import type { Side } from '#shared/types/meme-shared'
import type { GameApi } from '~/games'

const props = defineProps<{ view: MemeBattleView; api: GameApi }>()
const duel = computed(() => props.view.duel!)
const match = computed(() => props.view.bracket!.rounds[duel.value.round]![duel.value.match]!)
const isResult = computed(() => props.view.phase === 'result')

const sides: Side[] = ['a', 'b']
const memeOf = (side: Side) => (side === 'a' ? duel.value.a : duel.value.b)
const votesOf = (side: Side) => (side === 'a' ? match.value.votesA : match.value.votesB)
const isWinner = (side: Side) => isResult.value && match.value.winner === memeOf(side)
const cardState = (side: Side) => {
  if (isResult.value) return isWinner(side) ? 'winner' : 'loser'
  return duel.value.myVote === side ? 'selected' : null
}

/** "Дуэль 2 из 4" counts only real duels (byes excluded). */
const duelNumber = computed(() => {
  const round = props.view.bracket!.rounds[duel.value.round]!
  const real = round.map((m, i) => ({ m, i })).filter(({ m }) => !m.bye)
  return { n: real.findIndex(({ i }) => i === duel.value.match) + 1, of: real.length }
})

const total = () =>
  isResult.value ? RESULT_SECONDS * 1000 : (duel.value.revote ? REVOTE_SECONDS : props.view.voteSeconds) * 1000
const { seconds, fraction } = useCountdown(() => props.view.deadline, total)

const voting = ref<Side | null>(null)
async function vote(side: Side) {
  if (voting.value) return
  voting.value = side
  await props.api.action({ type: 'vote', side })
  voting.value = null
}
const viewer = ref<string | null>(null)
</script>

<template>
  <div class="flex flex-col gap-2 md:gap-3" data-testid="mb-duel">
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm md:text-base">
      <span class="rounded-xl bg-ink px-2.5 py-1 font-black text-white md:rounded-2xl md:px-3 md:py-1.5" data-testid="mb-round">{{ duel.roundName }}</span>
      <span v-if="duelNumber.of > 1" class="font-bold text-muted">Дуэль {{ duelNumber.n }} из {{ duelNumber.of }}</span>
      <span v-if="duel.revote && !isResult" class="rounded-xl bg-[#f4b740] px-2.5 py-1 font-black">Ничья! Переголосование</span>
      <span v-if="view.theme" class="font-bold">· {{ view.theme }}</span>
      <span v-if="!isResult" class="ml-auto font-black text-muted" data-testid="mb-voted">Проголосовали {{ duel.voted }}/{{ duel.eligible }}</span>
    </div>

    <div class="h-2 overflow-hidden rounded-full bg-ink/10" role="timer" :aria-label="`Осталось ${seconds ?? 0} секунд`">
      <div
        class="h-full rounded-full bg-gradient-to-r from-[#ff8a3d] to-[#ff4f7b] transition-[width] duration-200 ease-linear"
        :style="{ width: `${fraction * 100}%` }"
      />
    </div>

    <div class="grid items-center gap-2 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] md:gap-4">
      <template v-for="(side, i) in sides" :key="side">
        <div v-if="i === 1" class="vs grid place-items-center leading-none" aria-hidden="true">
          <span class="text-3xl font-black italic text-[var(--accent)] drop-shadow md:text-6xl">VS</span>
        </div>
        <div class="flex flex-col gap-2" :data-testid="`mb-side-${side}`">
          <MemeCard
            :meme-id="memeOf(side)"
            :state="cardState(side)"
            class="duel-card"
            :alt="side === 'a' ? 'Левый мем' : 'Правый мем'"
            @open="viewer = $event"
          >
            <div
              v-if="isResult"
              class="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between bg-gradient-to-t from-black/75 to-transparent p-3 text-white"
            >
              <span class="text-3xl font-black tabular-nums" data-testid="mb-votes">{{ votesOf(side) }}</span>
              <span v-if="isWinner(side)" class="rounded-xl bg-[#ffb020] px-2.5 py-1 font-black text-ink">Победа!</span>
            </div>
            <span
              v-if="duel.mine === side"
              class="pointer-events-none absolute left-2 top-2 rounded-lg bg-white/90 px-2 py-0.5 text-xs font-black"
            >
              Ваш мем
            </span>
          </MemeCard>
          <MemeVoteButton
            v-if="duel.canVote && !isResult"
            :selected="duel.myVote === side"
            :loading="voting === side"
            :disabled="!!voting"
            :data-testid="`mb-vote-${side}`"
            @vote="vote(side)"
          />
        </div>
      </template>
    </div>

    <p v-if="!isResult && duel.mine" class="text-center font-bold text-muted">В этой дуэли ваш мем — голосуют другие.</p>
    <p v-else-if="!isResult && !duel.canVote" class="text-center font-bold text-muted">Вы не голосуете в этой дуэли.</p>
    <p v-if="isResult && match.coin" class="text-center text-xl font-black" data-testid="mb-coin">Решила монетка 🪙</p>

    <MemeViewer v-model="viewer" />
  </div>
</template>

<style scoped>
/* Phone: both memes, VS and vote buttons fit on one screen. Desktop: side by side, capped to the viewport. */
.duel-card {
  height: max(140px, calc((100dvh - 300px) / 2));
}
@media (min-width: 768px) {
  .duel-card {
    height: min(calc(100dvh - 300px), 620px);
  }
}
</style>
