<script setup lang="ts">
const { toasts, dismiss } = useToasts()
const tone = {
  info: 'bg-ink text-white',
  success: 'bg-[#2f9e6e] text-white',
  warning: 'bg-[#f4b740] text-ink',
  error: 'bg-team-red text-white',
}
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 top-2 z-[60] flex flex-col items-center gap-1.5 px-3 sm:gap-2" aria-live="polite">
    <TransitionGroup name="toast">
      <button
        v-for="t in toasts"
        :key="t.id"
        class="pointer-events-auto max-w-md rounded-2xl px-3.5 py-2 text-left text-[13px] font-bold shadow-pop sm:px-4 sm:py-2.5 sm:text-sm"
        :class="tone[t.kind]"
        data-testid="toast"
        @click="dismiss(t.id)"
      >
        {{ t.text }}
      </button>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toast-enter-active,
.toast-leave-active {
  transition: all 0.25s ease;
}
.toast-enter-from {
  opacity: 0;
  transform: translateY(-12px) scale(0.96);
}
.toast-leave-to {
  opacity: 0;
  transform: scale(0.96);
}
</style>
