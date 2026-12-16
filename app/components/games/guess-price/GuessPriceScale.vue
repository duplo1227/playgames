<script setup lang="ts">
import { formatPrice } from '#shared/games/guess-price/price'
import type { GuessResult } from '#shared/types/guess-price'
import type { PublicPlayer } from '#shared/types/hub'

/**
 * Every guess on a logarithmic bar: ×10 too high and ×10 too low are equally far,
 * which is exactly how the round is scored.
 */
const props = defineProps<{ price: number; guesses: GuessResult[]; players: PublicPlayer[]; meId: string; shown: boolean }>()

const range = computed(() => {
  const all = [props.price, ...props.guesses.map((g) => g.guess)].map(Math.log10)
  let lo = Math.min(...all)
  let hi = Math.max(...all)
  // At least one order of magnitude on screen, and a margin so end markers aren't clipped.
  const span = Math.max(hi - lo, 1)
  const mid = (hi + lo) / 2
  lo = mid - span / 2 - span * 0.08
  hi = mid + span / 2 + span * 0.08
  return { lo, hi }
})
const pos = (v: number) => ((Math.log10(v) - range.value.lo) / (range.value.hi - range.value.lo)) * 100

/** Powers of ten inside the range, thinned to at most 6 labels. */
const ticks = computed(() => {
  const { lo, hi } = range.value
  const all: number[] = []
  for (let k = Math.ceil(lo); k <= Math.floor(hi); k++) all.push(k)
  const step = Math.ceil(all.length / 6)
  return all
    .filter((_, i) => i % step === 0)
    .map((k) => ({ left: pos(10 ** k), label: formatPrice(10 ** k) }))
    // A label hanging over the edge would be clipped on a phone.
    .filter((t) => t.left >= 7 && t.left <= 93)
})

const LANE_GAP = 16 // % of width a label needs before the next one fits in the same lane
const markers = computed(() => {
  const lanes: number[] = []
  return [...props.guesses]
    .sort((a, b) => a.guess - b.guess)
    .map((g) => {
      const left = pos(g.guess)
      let lane = lanes.findIndex((last) => left - last >= LANE_GAP)
      if (lane === -1) lane = lanes.length < 4 ? lanes.length : lanes.indexOf(Math.min(...lanes))
      lanes[lane] = left
      return { ...g, left, lane }
    })
})
const laneCount = computed(() => Math.max(1, ...markers.value.map((m) => m.lane + 1)))
const color = (id: string) => props.players.find((p) => p.id === id)?.color ?? 0
</script>

<template>
  <div class="select-none" data-testid="gp-scale">
    <!-- name labels, stacked in lanes so close guesses don't overlap -->
    <div class="relative" :style="{ height: `${laneCount * 30 + 6}px` }">
      <div
        v-for="(m, i) in markers"
        :key="m.playerId"
        class="marker absolute flex -translate-x-1/2 flex-col items-center"
        :class="shown ? 'opacity-100' : 'opacity-0'"
        :style="{ left: shown ? `${m.left}%` : '50%', bottom: `${m.lane * 30}px`, transitionDelay: `${i * 70}ms` }"
      >
        <span
          class="max-w-28 truncate rounded-full px-2 py-0.5 text-xs font-black shadow-soft"
          :class="[
            m.bullseye ? 'bg-[#f5b301] text-ink' : m.closest ? 'bg-[var(--accent)] text-white' : m.worst ? 'bg-[#ffe1e1] text-team-red' : 'bg-white ring-1 ring-line',
            m.playerId === meId && 'outline-2 outline-offset-1 outline-ink/60',
          ]"
        >
          {{ m.bullseye ? '🎯 ' : m.worst ? '🤡 ' : '' }}{{ m.name }}
        </span>
        <span class="h-3 w-0.5 bg-ink/30" :style="{ height: `${6 + m.lane * 30}px` }" />
      </div>
    </div>

    <!-- the bar -->
    <div class="relative h-4 rounded-full bg-gradient-to-r from-[#e8f7ee] via-[#fff4d1] to-[#e8f7ee] ring-1 ring-line">
      <div
        v-for="m in markers"
        :key="m.playerId"
        class="marker absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full ring-2 ring-white"
        :class="shown ? 'opacity-100' : 'opacity-0'"
        :style="{ left: shown ? `${m.left}%` : '50%', background: avatarColor(color(m.playerId)) }"
      />
      <!-- the price -->
      <div class="absolute top-1/2 h-8 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#f5b301] shadow-[0_0_0_3px_white]" :style="{ left: `${pos(price)}%` }" />
    </div>

    <div class="relative mt-1 h-10">
      <span
        v-for="t in ticks"
        :key="t.label"
        class="absolute top-0 -translate-x-1/2 whitespace-nowrap text-[10px] font-bold text-muted/80"
        :style="{ left: `${t.left}%` }"
      >
        {{ t.label }}
      </span>
      <span
        class="absolute top-3.5 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#f5b301] px-2 py-0.5 text-xs font-black text-ink"
        :style="{ left: `clamp(3rem, ${pos(price)}%, calc(100% - 3rem))` }"
      >
        💰 {{ formatPrice(price) }}
      </span>
    </div>
  </div>
</template>

<style scoped>
.marker {
  transition:
    left 0.7s cubic-bezier(0.2, 0.8, 0.2, 1),
    opacity 0.3s;
}
</style>
