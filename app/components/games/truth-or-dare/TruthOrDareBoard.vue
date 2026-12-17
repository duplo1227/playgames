<script setup lang="ts">
import { TOD_VOTE_SECONDS, type TruthOrDareView } from '#shared/types/truth-or-dare'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const view = computed(() => props.room.game as TruthOrDareView)
const hub = useHub()

const isActive = computed(() => view.value.activeId === props.me.id)
const nameOf = (id: string | null) => props.room.players.find((p) => p.id === id)?.name ?? view.value.ring.find((p) => p.playerId === id)?.name ?? 'Игрок'
const activeName = computed(() => nameOf(view.value.activeId))

const busy = ref(false)
async function send(action: Record<string, unknown>) {
  if (busy.value) return
  busy.value = true
  await props.api.action(action)
  busy.value = false
}

const roundLabel = computed(() => (view.value.totalRounds ? `Раунд ${view.value.round} из ${view.value.totalRounds}` : `Раунд ${view.value.round}`))
const lastText = computed(() => {
  const l = view.value.last
  if (!l) return null
  if (l.outcome === 'done') return `✅ ${l.name}: +${l.points}`
  if (l.outcome === 'penalty') return `🤡 ${l.name}: штраф`
  return `⏭️ ${l.name}: ход пропущен`
})

const scoresOpen = ref(false)
const playersOpen = ref(false)
const endOpen = ref(false)
async function endGame() {
  endOpen.value = false
  await send({ type: 'end' })
}
</script>

<template>
  <TodGameEnd v-if="view.phase === 'game-end'" v-bind="props" :view="view" />
  <div v-else class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]" data-testid="tod-board">
    <div class="flex flex-col gap-4">
      <div class="flex flex-wrap items-center gap-2">
        <span class="rounded-full bg-gradient-to-r from-[#e5484d] to-[#a21caf] px-3 py-1 text-sm font-black text-white" data-testid="tod-round">{{ roundLabel }}</span>
        <span class="text-sm font-bold text-muted">{{ view.mode === 'video' ? '📹 По видеосвязи' : '🏠 Вживую' }}<template v-if="view.level === 'hot'"> · 🔥</template></span>
        <span class="flex-1" />
        <UiButton size="sm" variant="secondary" class="lg:hidden" :aria-expanded="scoresOpen" data-testid="tod-scores-toggle" @click="scoresOpen = !scoresOpen">
          🏆 Очки {{ scoresOpen ? '▴' : '▾' }}
        </UiButton>
      </div>

      <UiCard v-if="scoresOpen" class="lg:hidden">
        <TodScoreboard :view="view" :players="room.players" :me-id="me.id" />
      </UiCard>

      <!-- Bottle: spin + choose -->
      <UiCard v-if="view.phase === 'spin' || view.phase === 'choose'">
        <p v-if="view.phase === 'spin' && lastText" class="mb-2 text-center font-extrabold text-muted" data-testid="tod-last">{{ lastText }}</p>
        <TodBottle
          :ring="view.ring"
          :players="room.players"
          :active-id="view.activeId"
          :spin-no="view.spinNo"
          :spinning="view.phase === 'spin'"
          :from-id="view.last?.playerId ?? null"
          :deadline="view.deadline"
          :me-id="me.id"
        />
        <p v-if="view.phase === 'spin'" class="mt-3 text-center text-xl font-black" aria-live="polite">Крутим бутылочку… 🍾</p>
        <template v-else>
          <p class="mt-3 text-center text-2xl font-black" aria-live="polite" data-testid="tod-active">
            {{ isActive ? 'Бутылочка выбрала вас!' : `Ходит ${activeName}` }}
          </p>
          <div v-if="isActive" class="mt-4 grid grid-cols-2 gap-3">
            <button class="choice bg-gradient-to-br from-[#2f74e0] to-[#1d4ed8]" :disabled="busy" data-testid="tod-truth" @click="send({ type: 'choose', choice: 'truth' })">
              🗣️ Правда<span class="block text-sm font-bold opacity-80">+1</span>
            </button>
            <button class="choice bg-gradient-to-br from-[#fb923c] to-[#ea580c]" :disabled="busy" data-testid="tod-dare" @click="send({ type: 'choose', choice: 'dare' })">
              ⚡ Действие<span class="block text-sm font-bold opacity-80">+2</span>
            </button>
          </div>
          <p v-else class="mt-1 text-center font-bold text-muted">Выбирает: правда или действие</p>
        </template>
      </UiCard>

      <!-- Card / vote / penalty -->
      <template v-else>
        <p class="text-center text-lg font-black" data-testid="tod-active">
          {{ isActive ? 'Ваш ход' : `Ходит ${activeName}` }}
        </p>

        <template v-if="view.phase === 'penalty' && view.penalty">
          <TodCard :card="view.penalty" />
          <UiCard>
            <p class="mb-3 text-center font-bold text-muted">
              {{ isActive ? 'Не отвертеться: выполните штраф. Очков не будет — только позор.' : `${activeName} выполняет штраф…` }}
            </p>
            <UiButton v-if="isActive || isHost" block size="lg" :loading="busy" data-testid="tod-penalty-done" @click="send({ type: 'penalty-done' })">
              Выполнил(а)
            </UiButton>
          </UiCard>
        </template>

        <template v-else-if="view.card">
          <TodCard :card="view.card" />

          <UiCard v-if="view.phase === 'card'">
            <div v-if="isActive" class="flex flex-col gap-2">
              <UiButton block size="lg" :loading="busy" data-testid="tod-done" @click="send({ type: 'done' })">Сделал(а)</UiButton>
              <div class="grid grid-cols-2 gap-2">
                <UiButton variant="secondary" :disabled="busy || view.skipsLeft === 0" data-testid="tod-skip" @click="send({ type: 'skip' })">
                  Пропустить ({{ view.skipsLeft }})
                </UiButton>
                <UiButton variant="danger" :disabled="busy" data-testid="tod-refuse" @click="send({ type: 'refuse' })">Отказываюсь</UiButton>
              </div>
            </div>
            <p v-else class="text-center font-bold text-muted">{{ activeName }} {{ view.choice === 'truth' ? 'отвечает' : 'выполняет' }}… Потом решите, засчитать ли.</p>
          </UiCard>

          <UiCard v-else-if="view.phase === 'vote' && view.votes" data-testid="tod-vote">
            <MemeTimerBar :deadline="view.deadline" :total-seconds="TOD_VOTE_SECONDS" bar-class="from-[#e5484d] to-[#a21caf]" />
            <p class="my-3 text-center font-black">
              {{ isActive ? 'Остальные решают, засчитать ли…' : `${activeName}: засчитываем?` }}
            </p>
            <div v-if="!isActive" class="grid grid-cols-2 gap-2">
              <button
                class="vote"
                :class="view.myVote === true ? 'bg-[#1f9d55] text-white ring-[#1f9d55]' : 'bg-white ring-line'"
                :disabled="busy"
                :aria-pressed="view.myVote === true"
                data-testid="tod-vote-yes"
                @click="send({ type: 'vote', ok: true })"
              >
                Засчитано ✅
              </button>
              <button
                class="vote"
                :class="view.myVote === false ? 'bg-team-red text-white ring-team-red' : 'bg-white ring-line'"
                :disabled="busy"
                :aria-pressed="view.myVote === false"
                data-testid="tod-vote-no"
                @click="send({ type: 'vote', ok: false })"
              >
                Не засчитано ❌
              </button>
            </div>
            <p class="mt-3 text-center text-sm font-bold text-muted" data-testid="tod-vote-count">
              ✅ {{ view.votes.yes }} · ❌ {{ view.votes.no }} — без голосов считается «засчитано»
            </p>
          </UiCard>
        </template>
      </template>

      <div v-if="isHost" class="flex flex-wrap gap-2" data-testid="tod-host">
        <UiButton size="sm" variant="secondary" :disabled="view.phase === 'spin' || busy" data-testid="tod-skip-turn" @click="send({ type: 'skip-turn' })">
          ⏭️ Пропустить ход
        </UiButton>
        <UiButton size="sm" variant="secondary" @click="playersOpen = true">👥 Игроки</UiButton>
        <UiButton size="sm" variant="ghost" data-testid="tod-end" @click="endOpen = true">Завершить игру</UiButton>
      </div>
    </div>

    <aside class="hidden lg:block">
      <UiCard>
        <h2 class="mb-3 text-lg font-black">Очки</h2>
        <TodScoreboard :view="view" :players="room.players" :me-id="me.id" />
      </UiCard>
    </aside>

    <UiDrawer v-model="playersOpen" title="Игроки">
      <PlayerList :players="room.players" :me-id="me.id" can-kick @kick="(playerId) => hub.run('player:kick', { playerId })" />
    </UiDrawer>
    <UiModal v-model="endOpen" title="Завершить игру?">
      <p class="mb-5 font-semibold text-muted">Покажем итоговые очки и титулы.</p>
      <div class="flex gap-2">
        <UiButton variant="secondary" block @click="endOpen = false">Играем дальше</UiButton>
        <UiButton block data-testid="tod-end-confirm" @click="endGame">Завершить</UiButton>
      </div>
    </UiModal>
  </div>
</template>

<style scoped>
@reference "~/assets/css/main.css";
.choice {
  @apply h-28 rounded-3xl text-2xl font-black text-white shadow-[0_4px_0_rgb(0_0_0/0.2)] transition active:translate-y-px disabled:opacity-60;
}
.vote {
  @apply h-14 rounded-2xl font-black ring-2 transition disabled:opacity-60;
}
</style>
