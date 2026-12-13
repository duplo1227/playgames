<script setup lang="ts">
import type { RoomView } from '#shared/types/hub'

const props = defineProps<{ room: RoomView; gameName: string; isHost: boolean }>()
const emit = defineEmits<{ rename: []; leave: []; restart: []; lobby: [] }>()
const open = ref(false)
const menu = ref<HTMLElement>()

function pick(e: 'rename' | 'leave' | 'restart' | 'lobby') {
  open.value = false
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ;(emit as any)(e)
}
function onDoc(e: MouseEvent) {
  if (menu.value && !menu.value.contains(e.target as Node)) open.value = false
}
onMounted(() => document.addEventListener('click', onDoc))
onBeforeUnmount(() => document.removeEventListener('click', onDoc))
const playing = computed(() => props.room.status === 'playing')
</script>

<template>
  <header class="flex items-center gap-3">
    <div class="hidden sm:block"><AppLogo /></div>
    <NuxtLink to="/" class="grid size-10 place-items-center rounded-xl bg-brand text-white sm:hidden" aria-label="На главную">▶</NuxtLink>
    <div class="min-w-0 flex-1 sm:pl-3">
      <p class="truncate text-sm font-extrabold text-muted">{{ gameName }}</p>
      <p class="font-mono text-lg font-black leading-none tracking-widest">{{ room.code }}</p>
    </div>
    <slot />
    <div ref="menu" class="relative">
      <UiButton variant="secondary" size="sm" aria-haspopup="menu" :aria-expanded="open" data-testid="room-menu" @click="open = !open">
        ☰ <span class="hidden sm:inline">Меню</span>
      </UiButton>
      <div
        v-if="open"
        role="menu"
        class="absolute right-0 top-11 z-30 flex w-56 flex-col overflow-hidden rounded-2xl bg-white p-1.5 shadow-pop ring-1 ring-line"
      >
        <button role="menuitem" class="menu-item" @click="pick('rename')">✏️ Сменить имя</button>
        <template v-if="isHost && playing">
          <button role="menuitem" class="menu-item" @click="pick('restart')">🔄 Новая партия</button>
          <button role="menuitem" class="menu-item" @click="pick('lobby')">🏠 Вернуться в лобби</button>
        </template>
        <button role="menuitem" class="menu-item text-team-red" @click="pick('leave')">🚪 Выйти из комнаты</button>
      </div>
    </div>
  </header>
</template>

<style scoped>
@reference "~/assets/css/main.css";
.menu-item {
  @apply rounded-xl px-3 py-2.5 text-left font-bold hover:bg-paper-2/60;
}
</style>
