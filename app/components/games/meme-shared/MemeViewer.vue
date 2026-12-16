<script setup lang="ts">
import { memeUrl } from '#shared/types/meme-shared'
/** Fullscreen meme. Tap anywhere or press Esc to close. */
const memeId = defineModel<string | null>({ required: true })
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') memeId.value = null
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <Transition name="viewer">
      <div
        v-if="memeId"
        class="fixed inset-0 z-[55] grid cursor-zoom-out place-items-center bg-black/90 p-3"
        role="dialog"
        aria-modal="true"
        aria-label="Мем на весь экран"
        @click="memeId = null"
      >
        <img :src="memeUrl(memeId)" alt="Мем" class="max-h-full max-w-full rounded-xl object-contain" />
        <span class="absolute right-4 top-3 text-sm font-bold text-white/70">Нажмите, чтобы закрыть</span>
        <slot />
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.viewer-enter-active,
.viewer-leave-active {
  transition: opacity 0.18s ease;
}
.viewer-enter-from,
.viewer-leave-to {
  opacity: 0;
}
</style>
