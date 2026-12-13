<script setup lang="ts">
import type { PublicPlayer } from '#shared/types/hub'

const props = defineProps<{ players: PublicPlayer[]; meId: string; canKick?: boolean }>()
const emit = defineEmits<{ kick: [playerId: string] }>()

// Two-tap confirm: first tap arms the button, second tap kicks.
const armed = ref<string | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
function disarm() {
  armed.value = null
  clearTimeout(timer)
}
function tapKick(id: string) {
  if (armed.value === id) {
    disarm()
    emit('kick', id)
    return
  }
  armed.value = id
  clearTimeout(timer)
  timer = setTimeout(disarm, 3000)
}
watch(() => props.players.map((p) => p.id).join(), disarm)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<template>
  <ul class="flex flex-col gap-1.5">
    <li
      v-for="p in players"
      :key="p.id"
      class="flex items-center gap-3 rounded-2xl px-2 py-1.5"
      :class="p.id === meId && 'bg-paper-2/60'"
      data-testid="player"
    >
      <PlayerAvatar :name="p.name" :color="p.color" :offline="!p.connected" />
      <span class="min-w-0 flex-1 truncate font-bold" :class="!p.connected && 'text-muted'">
        {{ p.name }}
        <span v-if="p.id === meId" class="font-semibold text-muted">(вы)</span>
      </span>
      <span v-if="!p.connected" class="text-xs font-bold text-muted">не в сети</span>
      <span v-if="p.isHost" class="rounded-lg bg-[#ffe7a8] px-2 py-0.5 text-xs font-extrabold text-[#7a5600]" title="Ведущий">👑 ведущий</span>
      <button
        v-if="canKick && p.id !== meId"
        class="h-8 shrink-0 rounded-xl text-sm font-extrabold transition"
        :class="armed === p.id ? 'bg-team-red px-2.5 text-white' : 'w-8 text-muted hover:bg-ink/5 hover:text-team-red'"
        :aria-label="armed === p.id ? `Подтвердить удаление: ${p.name}` : `Удалить ${p.name} из комнаты`"
        :data-testid="`kick-${p.id}`"
        @click="tapKick(p.id)"
      >
        {{ armed === p.id ? 'Удалить?' : '✕' }}
      </button>
    </li>
  </ul>
</template>
