<script setup lang="ts">
import { memeUrl } from '#shared/types/meme-shared'
/** A meme in a uniform card. The image keeps its aspect ratio (object-contain). */
const props = withDefaults(
  defineProps<{ memeId: string; state?: 'winner' | 'loser' | 'selected' | null; alt?: string; zoomable?: boolean }>(),
  { state: null, alt: 'Мем', zoomable: true },
)
const emit = defineEmits<{ open: [memeId: string] }>()
const loaded = ref(false)
const failed = ref(false)
watch(() => props.memeId, () => {
  loaded.value = false
  failed.value = false
})
</script>

<template>
  <div
    class="meme-card relative overflow-hidden rounded-card bg-[#2a211b] shadow-soft ring-1 ring-black/5"
    :class="{
      'is-winner': state === 'winner',
      'opacity-45 saturate-50': state === 'loser',
      'ring-4 ring-[var(--accent)]': state === 'selected',
    }"
  >
    <button
      class="absolute inset-0 grid place-items-center"
      :class="zoomable ? 'cursor-zoom-in' : 'cursor-default'"
      :aria-label="zoomable ? 'Открыть мем на весь экран' : alt"
      :disabled="!zoomable"
      @click="emit('open', memeId)"
    >
      <span v-if="!loaded && !failed" class="size-8 animate-spin rounded-full border-4 border-white/30 border-t-white" />
      <span v-if="failed" class="px-3 text-center text-sm font-bold text-white/70">Мем недоступен</span>
      <img
        v-show="loaded"
        :src="memeUrl(memeId)"
        :alt="alt"
        class="absolute inset-0 size-full object-contain"
        draggable="false"
        @load="loaded = true"
        @error="failed = true"
      />
    </button>
    <slot />
  </div>
</template>

<style scoped>
.is-winner {
  box-shadow: 0 0 0 4px #ffb020, 0 20px 40px -12px rgb(255 120 40 / 0.6);
  animation: win 0.7s cubic-bezier(0.3, 1.6, 0.5, 1) both;
}
@keyframes win {
  0% { transform: scale(1) rotate(0); }
  30% { transform: scale(1.06) rotate(-2deg); }
  55% { transform: scale(1.05) rotate(2deg); }
  80% { transform: scale(1.04) rotate(-1deg); }
  100% { transform: scale(1.03) rotate(0); }
}
@media (prefers-reduced-motion: reduce) {
  .is-winner { animation: none; transform: none; }
}
</style>
