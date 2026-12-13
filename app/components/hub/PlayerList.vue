<script setup lang="ts">
import type { PublicPlayer } from '#shared/types/hub'

defineProps<{ players: PublicPlayer[]; meId: string }>()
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
    </li>
  </ul>
</template>
