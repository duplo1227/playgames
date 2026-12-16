<script setup lang="ts">
import { MULTIPLIERS, formatPrice, parsePriceInput } from '#shared/games/guess-price/price'
import { GP_MAX_GUESS, GP_MIN_GUESS, type GuessPriceView } from '#shared/types/guess-price'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: GuessPriceView }>()

const text = ref('')
const multiplier = ref<number>(1)
const editing = ref(props.view.myGuess === null)
const busy = ref(false)
const input = ref<HTMLInputElement>()

const value = computed(() => parsePriceInput(text.value, multiplier.value))
const problem = computed(() => {
  if (!text.value.trim()) return null
  if (value.value === null) return 'Введите число, например 1 199 или 45,6'
  if (value.value < GP_MIN_GUESS) return 'Минимум 1 цент'
  if (value.value > GP_MAX_GUESS) return 'Слишком много даже для этой игры'
  return null
})
const canSend = computed(() => value.value !== null && !problem.value && !busy.value)

async function send() {
  if (!canSend.value) return
  busy.value = true
  const ok = await props.api.action({ type: 'guess', value: value.value })
  busy.value = false
  if (ok) editing.value = false
}
function change() {
  editing.value = true
  nextTick(() => input.value?.focus())
}
onMounted(() => {
  // Don't pop the phone keyboard over the photo; focus only on wide screens.
  if (editing.value && window.matchMedia('(min-width: 640px)').matches) input.value?.focus()
})

const done = computed(() => props.view.progress.filter((p) => p.done).length)
const nameOf = (id: string) => props.room.players.find((p) => p.id === id)?.name ?? 'Игрок'
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="gp-guess">
    <GuessPriceItem :item="view.item!" :round="view.round" :total="view.totalRounds" />

    <div class="flex items-center gap-3">
      <div class="flex-1">
        <MemeTimerBar :deadline="view.deadline" :total-seconds="view.guessSeconds" bar-class="from-[#22c55e] to-[#f5b301]" />
      </div>
      <span class="font-black text-muted" data-testid="gp-progress">Ответили {{ done }}/{{ view.progress.length }}</span>
    </div>

    <UiCard v-if="editing">
      <form class="flex flex-col gap-3" @submit.prevent="send">
        <label for="gp-input" class="text-sm font-extrabold text-muted">Ваша цена, $ (никто не увидит до конца раунда)</label>
        <div class="flex items-stretch gap-2">
          <div class="relative flex-1">
            <input
              id="gp-input"
              ref="input"
              v-model="text"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              enterkeyhint="send"
              placeholder="Например, 1 199"
              class="h-14 w-full rounded-2xl bg-white pl-4 pr-10 text-2xl font-black tabular-nums ring-2 ring-line outline-none transition placeholder:text-base placeholder:font-bold placeholder:text-muted/60 focus:ring-[var(--accent)]"
              :aria-invalid="!!problem"
              data-testid="gp-input"
            />
            <span class="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-xl font-black text-muted">$</span>
          </div>
        </div>
        <div class="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Множитель">
          <button
            v-for="m in MULTIPLIERS"
            :key="m.value"
            type="button"
            role="radio"
            :aria-checked="multiplier === m.value"
            class="h-11 rounded-2xl font-black ring-2 transition"
            :class="multiplier === m.value ? 'bg-[var(--accent)] text-white ring-[var(--accent)]' : 'bg-white ring-line hover:ring-[var(--accent)]/50'"
            :data-testid="`gp-mult-${m.label}`"
            @click="multiplier = m.value"
          >
            {{ m.value === 1 ? '× 1' : m.label }}
          </button>
        </div>
        <p class="min-h-7 text-center text-lg font-black" :class="problem ? 'text-team-red text-sm' : 'text-[#1f7a52]'" aria-live="polite" data-testid="gp-preview">
          <template v-if="problem">{{ problem }}</template>
          <template v-else-if="value !== null">= {{ formatPrice(value) }}</template>
          <span v-else class="text-sm font-bold text-muted">Можно писать и словами: «45,6 млн», «2к»</span>
        </p>
        <UiButton type="submit" size="lg" :disabled="!canSend" :loading="busy" data-testid="gp-send">
          {{ view.myGuess === null ? 'Ответить' : 'Изменить ответ' }}
        </UiButton>
      </form>
    </UiCard>

    <UiCard v-else>
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p class="text-sm font-extrabold text-muted">Ваш ответ</p>
          <p class="text-3xl font-black text-[#1f7a52] tabular-nums" data-testid="gp-my-guess">{{ formatPrice(view.myGuess!) }}</p>
          <p class="text-sm font-bold text-muted">Ждём остальных — до конца раунда ответ можно изменить.</p>
        </div>
        <UiButton variant="secondary" data-testid="gp-change" @click="change">Изменить</UiButton>
      </div>
    </UiCard>

    <div class="flex flex-wrap gap-2">
      <span
        v-for="p in view.progress"
        :key="p.playerId"
        class="rounded-full px-3 py-1 text-sm font-extrabold"
        :class="p.done ? 'bg-[#e3f5ea] text-[#1f7a52]' : 'bg-white text-muted ring-1 ring-line'"
      >
        {{ p.done ? '✓' : '…' }} {{ nameOf(p.playerId) }}<template v-if="p.playerId === me.id"> (вы)</template>
      </span>
    </div>
  </div>
</template>
