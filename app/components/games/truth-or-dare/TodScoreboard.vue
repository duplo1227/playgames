<script setup lang="ts">
import type { PublicPlayer } from '#shared/types/hub'
import type { TruthOrDareView } from '#shared/types/truth-or-dare'

const props = defineProps<{ view: TruthOrDareView; players: PublicPlayer[]; meId: string }>()
const color = (id: string) => props.players.find((p) => p.id === id)?.color ?? 0
const partnered = (id: string) => props.view.couples.some(([a, b]) => a === id || b === id)
</script>

<template>
  <ol class="flex flex-col gap-1.5" data-testid="tod-scores">
    <li
      v-for="(row, i) in view.scores"
      :key="row.playerId"
      class="flex items-center gap-2.5 rounded-2xl px-2.5 py-1.5"
      :class="row.playerId === view.activeId ? 'bg-[#fdf0fb] ring-2 ring-[#e9a8e0]' : 'bg-white ring-1 ring-line/70'"
    >
      <span class="w-5 text-center text-sm font-black text-muted">{{ i + 1 }}</span>
      <PlayerAvatar :name="row.name" :color="color(row.playerId)" :size="28" />
      <span class="min-w-0 flex-1">
        <span class="block truncate font-extrabold">
          {{ row.name }}<span v-if="row.playerId === meId" class="font-bold text-muted"> (вы)</span>
          <span v-if="partnered(row.playerId)" title="В паре"> 💞</span>
        </span>
        <span class="block text-xs font-bold text-muted">
          🗣️ {{ view.stats[row.playerId]?.truths ?? 0 }} · ⚡ {{ view.stats[row.playerId]?.dares ?? 0 }} · 🤡 {{ view.stats[row.playerId]?.penalties ?? 0 }}
        </span>
      </span>
      <span class="text-lg font-black tabular-nums">{{ row.score }}</span>
    </li>
  </ol>
</template>
