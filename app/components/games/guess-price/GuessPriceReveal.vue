<script setup lang="ts">
import { formatPrice } from '#shared/games/guess-price/price'
import { GP_REVEAL_SECONDS, type GuessPriceView, type GuessResult } from '#shared/types/guess-price'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: GuessPriceView }>()
const reveal = computed(() => props.view.reveal!)
const price = computed(() => reveal.value.priceUsd)
const guesses = computed(() => reveal.value.guesses)

// ---- price counter: rolls up on a log scale, so 0,33 $ and 150 млрд $ both take the same time
const DURATION = 1600
const shownPrice = ref(price.value)
const landed = ref(true)
let raf = 0
onMounted(() => {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  landed.value = false
  const to = Math.log(price.value)
  const from = Math.log(Math.max(0.01, price.value / 2000))
  const t0 = performance.now()
  const frame = (t: number) => {
    const k = Math.min(1, (t - t0) / DURATION)
    const eased = 1 - (1 - k) ** 3
    shownPrice.value = k < 1 ? Math.exp(from + (to - from) * eased) : price.value
    if (k < 1) raf = requestAnimationFrame(frame)
    else landed.value = true
  }
  raf = requestAnimationFrame(frame)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))

// ---- headline
const bullseyes = computed(() => guesses.value.filter((g) => g.bullseye))
const closest = computed(() => guesses.value.filter((g) => g.closest))
const names = (rows: GuessResult[]) => rows.map((r) => r.name).join(', ')
const headline = computed(() => {
  if (!guesses.value.length) return 'Никто не ответил 🤷'
  if (bullseyes.value.length) return `В яблочко! 🎯 ${names(bullseyes.value)}`
  return `Ближе всех: ${names(closest.value)}`
})

/** How far off: «+15%», «−40%», «×3,2», «÷12». */
function offBy(g: GuessResult): string {
  const r = g.guess / price.value
  const n = (x: number) =>
    x >= 10 ? Math.round(x).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0') : (Math.round(x * 10) / 10).toString().replace('.', ',')
  if (r >= 2) return `×${n(r)}`
  if (r <= 0.5) return `÷${n(1 / r)}`
  const pct = Math.round((r - 1) * 100)
  return pct === 0 ? 'точно' : `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`
}

const busy = ref(false)
async function next() {
  busy.value = true
  await props.api.action({ type: 'next' })
  busy.value = false
}
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'Ведущий')
const linkHost = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}
</script>

<template>
  <div class="relative flex flex-col gap-4" data-testid="gp-reveal">
    <ConfettiBurst v-if="landed && bullseyes.some((g) => g.playerId === me.id)" />
    <GuessPriceItem :item="view.item!" :round="view.round" :total="view.totalRounds" compact />

    <UiCard>
      <p class="text-sm font-extrabold uppercase tracking-wider text-muted">Настоящая цена</p>
      <p class="text-5xl font-black tabular-nums text-[#b07d00] sm:text-6xl" data-testid="gp-price" :aria-label="formatPrice(price)">
        {{ formatPrice(shownPrice) }}
      </p>
      <Transition name="pop">
        <h2 v-if="landed" class="mt-2 text-2xl font-black" data-testid="gp-headline">{{ headline }}</h2>
      </Transition>

      <GuessPriceScale v-if="guesses.length" class="mt-4" :price="price" :guesses="guesses" :players="room.players" :me-id="me.id" :shown="landed" />

      <div class="mt-3 flex flex-col gap-2">
        <MemeTimerBar :deadline="view.deadline" :total-seconds="GP_REVEAL_SECONDS" bar-class="from-[#22c55e] to-[#f5b301]" />
        <UiButton v-if="isHost" size="lg" :loading="busy" data-testid="gp-next" @click="next">Дальше</UiButton>
        <p v-else class="font-bold text-muted">{{ hostName }} может пропустить паузу, или игра продолжится сама.</p>
      </div>
    </UiCard>

    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <UiCard v-if="guesses.length">
        <h2 class="mb-3 text-xl font-black">Ответы</h2>
        <ol class="flex flex-col gap-1.5">
          <li
            v-for="g in guesses"
            :key="g.playerId"
            class="flex items-center gap-3 rounded-2xl px-3 py-2"
            :class="g.closest ? 'bg-[#fff4d1] ring-1 ring-[#f5b301]/60' : g.worst ? 'bg-[#fff0f0]' : 'bg-white ring-1 ring-line/70'"
            data-testid="gp-answer"
          >
            <span class="min-w-0 flex-1">
              <span class="block truncate font-extrabold">
                {{ g.name }}<span v-if="g.playerId === me.id" class="font-bold text-muted"> (вы)</span>
              </span>
              <span v-if="g.bullseye" class="text-xs font-black text-[#b07d00]">В яблочко! 🎯</span>
              <span v-else-if="g.closest" class="text-xs font-black text-[#1f7a52]">Ближе всех</span>
              <span v-else-if="g.worst" class="text-xs font-black text-team-red">Промах года 🤡</span>
            </span>
            <span class="text-right">
              <span class="block font-black tabular-nums">{{ formatPrice(g.guess) }}</span>
              <span class="text-xs font-bold text-muted tabular-nums">{{ offBy(g) }}</span>
            </span>
            <span class="w-14 text-right font-black tabular-nums" :class="g.points ? 'text-[var(--accent)]' : 'text-muted/50'" data-testid="gp-points">
              {{ g.points ? `+${g.points}` : '0' }}
            </span>
          </li>
        </ol>
      </UiCard>
      <UiCard>
        <h2 class="mb-3 text-xl font-black">Очки</h2>
        <MemeScoreboard :scores="view.scores" :players="room.players" :me-id="me.id" />
        <p class="mt-2 text-xs font-semibold text-muted">
          Раунд {{ view.round }} из {{ view.totalRounds }} · до 1000 очков за раунд: ±2% — 1000, ×2 — ~720, ×10 — 250, ×100 — 0
        </p>
      </UiCard>
    </div>

    <p v-if="reveal.source || reveal.creditPage" class="text-center text-xs font-semibold text-muted">
      <template v-if="reveal.source">
        Цена: <a :href="reveal.source" target="_blank" rel="noopener noreferrer" class="underline">{{ linkHost(reveal.source) }}</a>
      </template>
      <template v-if="reveal.creditPage && view.item?.image">
        · Фото: <a :href="reveal.creditPage" target="_blank" rel="noopener noreferrer" class="underline">{{ view.item.credit ?? linkHost(reveal.creditPage) }}</a>
      </template>
    </p>
  </div>
</template>

<style scoped>
.pop-enter-active {
  transition:
    transform 0.35s cubic-bezier(0.2, 1.4, 0.4, 1),
    opacity 0.2s;
}
.pop-enter-from {
  transform: scale(0.8);
  opacity: 0;
}
</style>
