<script setup lang="ts">
import type { ClueNumber, CodenamesView, Team } from '#shared/types/codenames'
import { ROLE_LABEL, TEAM_LABEL, TEAM_LABEL_GEN } from '#shared/types/codenames'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const view = computed(() => props.room.game as CodenamesView)
const seat = computed(() => view.value.me)
const TEAMS: Team[] = ['red', 'blue']

const finished = computed(() => view.value.phase === 'finished')
const myTurn = computed(() => seat.value?.team === view.value.turn && !finished.value)
const canGuess = computed(() => myTurn.value && seat.value?.role === 'operative' && view.value.phase === 'guess')
const canClue = computed(() => myTurn.value && seat.value?.role === 'spymaster' && view.value.phase === 'clue')
const canEndTurn = computed(() => canGuess.value && view.value.guessesMade > 0)

// ----- guessing: tap to select, then confirm -----
const selected = ref<number | null>(null)
const busy = ref(false)
watch(
  () => [view.value.turn, view.value.phase, view.value.cards.filter((c) => c.revealed).length],
  () => (selected.value = null),
)
function select(i: number) {
  if (!canGuess.value || busy.value || view.value.cards[i]?.revealed) return
  selected.value = selected.value === i ? null : i
}
async function confirm() {
  if (selected.value === null || busy.value) return
  busy.value = true
  await props.api.action({ type: 'guess', index: selected.value })
  busy.value = false
  selected.value = null
}
async function endTurn() {
  if (busy.value) return
  busy.value = true
  await props.api.action({ type: 'end-turn' })
  busy.value = false
}
async function giveClue(word: string, number: ClueNumber) {
  busy.value = true
  await props.api.action({ type: 'clue', word, number })
  busy.value = false
}

// ----- spymaster replacement -----
const playerById = (id: string) => props.room.players.find((p) => p.id === id)
const missingSpymasters = computed(() =>
  finished.value
    ? []
    : TEAMS.filter((team) => {
        const id = Object.keys(view.value.seats).find(
          (pid) => view.value.seats[pid]!.team === team && view.value.seats[pid]!.role === 'spymaster',
        )
        return !id || !playerById(id)?.connected
      }),
)
function candidates(team: Team) {
  return props.room.players.filter((p) => {
    if (!p.connected) return false
    const s = view.value.seats[p.id]
    return !s || (s.team === team && s.role === 'operative')
  })
}
const assignPick = reactive<Record<Team, string>>({ red: '', blue: '' })
async function assign(team: Team) {
  if (!assignPick[team]) return
  if (await props.api.action({ type: 'assign-spymaster', team, playerId: assignPick[team] })) assignPick[team] = ''
}

// ----- panels -----
const drawer = ref(false)
const victoryDismissed = ref(false)
watch(finished, (f) => !f && (victoryDismissed.value = false))
const showVictory = computed({
  get: () => finished.value && !victoryDismissed.value,
  set: (v) => (victoryDismissed.value = !v),
})
const restarting = ref(false)
async function restart() {
  restarting.value = true
  await props.api.restart()
  restarting.value = false
}

const fmt = (n: ClueNumber) => (n === 'inf' ? '∞' : String(n))
const teamBg = (t: Team) => (t === 'red' ? 'bg-team-red' : 'bg-team-blue')
const teamText = (t: Team) => (t === 'red' ? 'text-team-red' : 'text-team-blue')
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'ведущий')
</script>

<template>
  <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
    <div class="flex min-w-0 flex-col gap-3">
      <!-- Status bar -->
      <div class="flex flex-wrap items-center gap-2 sm:gap-3" data-testid="status">
        <div class="flex items-center gap-1.5 rounded-2xl bg-white px-2 py-1.5 shadow-soft" aria-label="Осталось карточек">
          <span
            v-for="t in TEAMS"
            :key="t"
            class="flex items-center gap-1 rounded-xl px-2.5 py-1 font-black text-white"
            :class="teamBg(t)"
            :title="`Осталось у ${TEAM_LABEL_GEN[t]}`"
            :data-testid="`remaining-${t}`"
          >
            <span aria-hidden="true">{{ t === 'red' ? '★' : '◆' }}</span>{{ view.remaining[t] }}
          </span>
        </div>

        <div
          v-if="!finished"
          class="flex items-center gap-2 rounded-2xl px-3 py-2 font-black text-white shadow-soft"
          :class="teamBg(view.turn)"
          data-testid="turn"
        >
          Ход {{ TEAM_LABEL_GEN[view.turn] }}
        </div>

        <div v-if="seat" class="ml-auto flex items-center gap-1.5 text-sm font-bold text-muted">
          Вы: <span :class="teamText(seat.team)" class="font-black">{{ ROLE_LABEL[seat.role] }} · {{ TEAM_LABEL[seat.team] }}</span>
        </div>
        <div v-else class="ml-auto text-sm font-bold text-muted">Вы наблюдаете</div>

        <UiButton variant="secondary" size="sm" class="lg:hidden" @click="drawer = true">📜 Журнал</UiButton>
      </div>

      <!-- Clue banner -->
      <div class="rounded-card bg-white px-4 py-3 shadow-soft ring-1 ring-line/70" data-testid="clue-banner">
        <template v-if="finished">
          <p class="text-lg font-black" :class="view.winner && teamText(view.winner)">
            🏆 Победили {{ view.winner && TEAM_LABEL[view.winner] }}!
          </p>
          <p class="font-semibold text-muted">Ключ открыт всем. <button class="font-extrabold text-ink underline" @click="showVictory = true">Итоги</button></p>
        </template>
        <template v-else-if="view.clue">
          <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p class="text-2xl font-black uppercase tracking-wide" :class="teamText(view.clue.team)" data-testid="current-clue">
              {{ view.clue.word }} · {{ fmt(view.clue.number) }}
            </p>
            <p class="font-bold text-muted" data-testid="guesses-left">
              <template v-if="view.guessesLeft === null">Попыток: без ограничений</template>
              <template v-else>Осталось попыток: {{ view.guessesLeft }}</template>
            </p>
          </div>
          <p class="text-sm font-semibold text-muted">
            <template v-if="canGuess">Нажмите на карточку и подтвердите выбор.</template>
            <template v-else-if="myTurn">Агенты вашей команды отгадывают.</template>
            <template v-else>Агенты {{ TEAM_LABEL_GEN[view.turn] }} отгадывают.</template>
          </p>
        </template>
        <template v-else>
          <p class="font-black">
            <template v-if="canClue">Ваш ход: дайте подсказку агентам</template>
            <template v-else>Капитан {{ TEAM_LABEL_GEN[view.turn] }} придумывает подсказку…</template>
          </p>
          <p class="text-sm font-semibold text-muted">Одно слово и число — сколько карточек к нему относится.</p>
        </template>
      </div>

      <!-- Missing spymaster -->
      <div
        v-for="team in missingSpymasters"
        :key="team"
        class="flex flex-wrap items-center gap-2 rounded-2xl bg-[#fff1cc] px-4 py-2.5 ring-1 ring-[#f4b740]/60"
        role="alert"
      >
        <p class="flex-1 font-bold">⚠️ Капитан {{ TEAM_LABEL_GEN[team] }} не в сети.</p>
        <template v-if="isHost">
          <select v-model="assignPick[team]" class="h-9 rounded-xl border-2 border-line bg-white px-2 font-bold" :aria-label="`Новый капитан ${TEAM_LABEL_GEN[team]}`">
            <option value="" disabled>Выберите игрока</option>
            <option v-for="p in candidates(team)" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
          <UiButton size="sm" :disabled="!assignPick[team]" @click="assign(team)">Назначить</UiButton>
        </template>
        <p v-else class="text-sm font-semibold text-muted">Ведущий может назначить нового.</p>
      </div>

      <!-- Board -->
      <div class="grid grid-cols-5 gap-1.5 sm:gap-2.5" data-testid="board">
        <CodenamesCard
          v-for="(card, i) in view.cards"
          :key="i"
          :card="card"
          :index="i"
          :selectable="canGuess && !busy"
          :selected="selected === i"
          :busy="busy"
          @select="select(i)"
          @confirm="confirm"
        />
      </div>

      <!-- Actions -->
      <UiCard v-if="canClue">
        <CodenamesClueForm :busy="busy" @submit="giveClue" />
      </UiCard>
      <div v-if="canGuess" class="flex justify-center" :class="selected !== null && 'pb-20 sm:pb-0'">
        <UiButton
          variant="secondary"
          size="lg"
          :disabled="!canEndTurn || busy"
          data-testid="end-turn"
          @click="endTurn"
        >
          ⏭ Завершить ход
        </UiButton>
      </div>
    </div>

    <!-- Mobile confirm bar -->
    <Transition name="bar">
      <div
        v-if="canGuess && selected !== null"
        class="fixed inset-x-3 z-30 sm:hidden"
        style="bottom: max(12px, env(safe-area-inset-bottom))"
      >
        <div class="flex items-center gap-2 rounded-2xl bg-ink p-2 shadow-pop">
          <span class="min-w-0 flex-1 truncate pl-2 text-lg font-black text-white">«{{ view.cards[selected]?.word }}»</span>
          <UiButton variant="secondary" size="md" :disabled="busy" @click="selected = null">Отмена</UiButton>
          <UiButton size="md" :loading="busy" data-testid="confirm-guess-mobile" @click="confirm">✓ Открыть</UiButton>
        </div>
      </div>
    </Transition>

    <!-- Side panel -->
    <aside class="hidden lg:block">
      <UiCard>
        <CodenamesLog :log="view.log" />
      </UiCard>
    </aside>
    <UiDrawer v-model="drawer" title="Журнал игры">
      <CodenamesLog :log="view.log" />
    </UiDrawer>

    <!-- Victory -->
    <UiModal v-model="showVictory">
      <div class="text-center" data-testid="victory">
        <div class="mb-2 text-6xl" aria-hidden="true">{{ view.winReason === 'assassin' ? '☠️' : '🏆' }}</div>
        <h2 class="text-3xl font-black" :class="view.winner && teamText(view.winner)">
          Победили {{ view.winner && TEAM_LABEL[view.winner] }}!
        </h2>
        <p class="mt-1 font-semibold text-muted">
          <template v-if="view.winReason === 'assassin'">Соперники наткнулись на убийцу.</template>
          <template v-else>Все агенты команды найдены.</template>
        </p>
        <div v-if="isHost" class="mt-6 flex flex-col gap-2 sm:flex-row">
          <UiButton size="lg" block :loading="restarting" data-testid="new-game" @click="restart">Новая игра</UiButton>
          <UiButton size="lg" variant="secondary" block data-testid="to-lobby" @click="api.toLobby()">В лобби</UiButton>
        </div>
        <p v-else class="mt-6 font-bold text-muted">{{ hostName }} решает, что дальше: новая игра или лобби.</p>
        <button class="mt-3 text-sm font-extrabold text-muted underline" @click="showVictory = false">Посмотреть поле</button>
      </div>
    </UiModal>
  </div>
</template>

<style scoped>
.bar-enter-active,
.bar-leave-active {
  transition: all 0.2s ease;
}
.bar-enter-from,
.bar-leave-to {
  opacity: 0;
  transform: translateY(16px);
}
</style>
