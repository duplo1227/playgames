<script setup lang="ts">
const open = defineModel<boolean>({ required: true })
defineProps<{ title?: string; dismissible?: boolean }>()

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') open.value = false
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div v-if="open" class="fixed inset-0 z-50 flex items-end justify-center p-3 sm:items-center" role="dialog" aria-modal="true" :aria-label="title">
        <div class="absolute inset-0 bg-ink/40 backdrop-blur-[2px]" @click="dismissible !== false && (open = false)" />
        <div class="modal-panel relative w-full max-w-md rounded-[22px] bg-white p-5 shadow-pop sm:p-6">
          <div v-if="title" class="mb-4 flex items-start justify-between gap-3">
            <h2 class="text-xl font-black">{{ title }}</h2>
            <button
              v-if="dismissible !== false"
              class="-m-1 grid size-9 place-items-center rounded-full text-muted hover:bg-ink/5"
              aria-label="Закрыть"
              @click="open = false"
            >
              ✕
            </button>
          </div>
          <slot />
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.18s ease;
}
.modal-enter-active .modal-panel,
.modal-leave-active .modal-panel {
  transition: transform 0.22s cubic-bezier(0.2, 0.9, 0.3, 1.2);
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-from .modal-panel,
.modal-leave-to .modal-panel {
  transform: translateY(16px) scale(0.97);
}
</style>
