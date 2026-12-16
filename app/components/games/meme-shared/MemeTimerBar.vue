<script setup lang="ts">
/** Countdown bar + seconds for a server deadline. */
const props = defineProps<{ deadline: number | null; totalSeconds: number; label?: string }>()
const { seconds, fraction } = useCountdown(() => props.deadline, () => props.totalSeconds * 1000)
</script>

<template>
  <div class="flex items-center gap-3">
    <div class="h-2 flex-1 overflow-hidden rounded-full bg-ink/10" role="timer" :aria-label="`Осталось ${seconds ?? 0} секунд`">
      <div
        class="h-full rounded-full bg-gradient-to-r from-[#ff8a3d] to-[#ff4f7b] transition-[width] duration-200 ease-linear"
        :style="{ width: `${fraction * 100}%` }"
      />
    </div>
    <span class="w-12 text-right font-black tabular-nums" :class="(seconds ?? 0) <= 5 && 'text-team-red'" data-testid="meme-timer">
      {{ seconds ?? 0 }} с
    </span>
  </div>
</template>
