<script setup lang="ts">
const open = defineModel<boolean>({ required: true })
defineProps<{ title?: string }>()
</script>

<template>
  <Teleport to="body">
    <Transition name="drawer">
      <div v-if="open" class="fixed inset-0 z-40 flex justify-end" role="dialog" aria-modal="true" :aria-label="title">
        <div class="absolute inset-0 bg-ink/35" @click="open = false" />
        <aside class="drawer-panel relative flex h-full w-[min(88vw,380px)] flex-col bg-paper shadow-pop">
          <header class="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 class="text-lg font-black">{{ title }}</h2>
            <button class="grid size-9 place-items-center rounded-full text-muted hover:bg-ink/5" aria-label="Закрыть" @click="open = false">✕</button>
          </header>
          <div class="min-h-0 flex-1 overflow-y-auto p-4">
            <slot />
          </div>
        </aside>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.drawer-enter-active,
.drawer-leave-active {
  transition: opacity 0.2s ease;
}
.drawer-enter-active .drawer-panel,
.drawer-leave-active .drawer-panel {
  transition: transform 0.25s ease;
}
.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}
.drawer-enter-from .drawer-panel,
.drawer-leave-to .drawer-panel {
  transform: translateX(100%);
}
</style>
