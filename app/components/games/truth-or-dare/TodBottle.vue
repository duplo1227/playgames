<script setup lang="ts">
import type { PublicPlayer } from '#shared/types/hub'

/**
 * Players sit in a circle; the bottle in the middle spins and stops on the active player.
 * Every new spin (spinNo) adds full turns, so the CSS transition always spins forward.
 * prefers-reduced-motion: the global CSS cuts transitions to ~0, so it just points.
 */
const props = defineProps<{
  ring: { playerId: string; name: string }[]
  players: PublicPlayer[]
  activeId: string | null
  spinNo: number
  spinning: boolean
  /** Who the bottle pointed at before this spin (it starts from there). */
  fromId: string | null
  /** When the spin ends (server clock). */
  deadline: number | null
  meId: string
}>()
const { serverNow } = useHub()

const n = computed(() => Math.max(1, props.ring.length))
const angleOf = (i: number) => (360 / n.value) * i
const activeIndex = computed(() => props.ring.findIndex((p) => p.playerId === props.activeId))
const seatAngle = (id: string | null) => {
  const i = props.ring.findIndex((p) => p.playerId === id)
  return i >= 0 ? angleOf(i) : 0
}
const rotation = computed(() => props.spinNo * 360 * 4 + seatAngle(props.activeId))

/*
 * The board hides the bottle while a card is shown, so it mounts again for every spin already
 * pointing at the new player. Start it at the previous player instead, then turn to the target
 * on the next frame so the CSS transition has something to animate.
 */
const shown = ref(props.spinning ? (props.spinNo - 1) * 360 * 4 + seatAngle(props.fromId) : rotation.value)
const duration = ref(3.2)
function spinTo() {
  // Joined mid-spin (or a slow phone): finish with the server's spin, not after it.
  const left = props.deadline === null ? 3.2 : (props.deadline - serverNow()) / 1000 - 0.2
  duration.value = Math.max(0.4, Math.min(3.2, left))
  shown.value = rotation.value
}
onMounted(() => {
  if (shown.value !== rotation.value) requestAnimationFrame(() => requestAnimationFrame(spinTo))
})
watch(rotation, spinTo)
const seat = (i: number) => {
  const a = (angleOf(i) * Math.PI) / 180
  return { left: `${50 + 41 * Math.sin(a)}%`, top: `${50 - 41 * Math.cos(a)}%` }
}
const colorOf = (id: string) => props.players.find((p) => p.id === id)?.color ?? 0
const online = (id: string) => props.players.find((p) => p.id === id)?.connected ?? false
</script>

<template>
  <div class="relative mx-auto aspect-square w-full max-w-[340px]" data-testid="tod-bottle">
    <div class="absolute inset-[14%] rounded-full bg-gradient-to-br from-[#fde7f3] to-[#f3e8ff] ring-2 ring-[#ecd2f2]" />
    <div
      class="bottle absolute left-1/2 top-1/2 h-[46%] w-[15%]"
      :style="{ transform: `translate(-50%, -50%) rotate(${shown}deg)`, transitionDuration: `${duration}s` }"
      aria-hidden="true"
    >
      <svg viewBox="0 0 40 120" class="h-full w-full drop-shadow-md">
        <defs>
          <linearGradient id="tod-glass" x1="0" x2="1">
            <stop offset="0" stop-color="#15803d" />
            <stop offset="0.45" stop-color="#4ade80" />
            <stop offset="1" stop-color="#166534" />
          </linearGradient>
        </defs>
        <rect x="15" y="2" width="10" height="8" rx="2" fill="#a21caf" />
        <path d="M16 10 h8 v22 c0 6 12 10 12 22 v58 a6 6 0 0 1 -6 6 h-20 a6 6 0 0 1 -6 -6 v-58 c0 -12 12 -16 12 -22 z" fill="url(#tod-glass)" />
        <rect x="9" y="62" width="22" height="26" rx="3" fill="#fff7ec" opacity="0.9" />
        <text x="20" y="80" text-anchor="middle" font-size="12">🔥</text>
      </svg>
    </div>
    <div
      v-for="(p, i) in ring"
      :key="p.playerId"
      class="absolute flex w-20 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 text-center transition"
      :class="!spinning && p.playerId === activeId ? 'scale-110' : spinning ? '' : 'opacity-60'"
      :style="seat(i)"
    >
      <span class="rounded-full p-0.5" :class="!spinning && p.playerId === activeId ? 'bg-gradient-to-br from-[#e5484d] to-[#a21caf]' : ''">
        <PlayerAvatar :name="p.name" :color="colorOf(p.playerId)" :size="40" :offline="!online(p.playerId)" />
      </span>
      <span class="max-w-full truncate text-xs font-extrabold">{{ p.playerId === meId ? 'Вы' : p.name }}</span>
    </div>
  </div>
</template>

<style scoped>
.bottle {
  transition-property: transform;
  transition-timing-function: cubic-bezier(0.17, 0.67, 0.2, 1);
  transform-origin: 50% 50%;
}
</style>
