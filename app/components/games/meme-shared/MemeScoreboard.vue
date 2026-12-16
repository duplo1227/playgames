<script setup lang="ts">
import type { ScoreRow } from '#shared/types/meme-shared'
import type { PublicPlayer } from '#shared/types/hub'

const props = defineProps<{ scores: ScoreRow[]; players: PublicPlayer[]; meId: string; highlight?: string | null }>()
const color = (id: string) => props.players.find((p) => p.id === id)?.color ?? 0
const medal = (i: number) => ['🥇', '🥈', '🥉'][i] ?? `${i + 1}.`
</script>

<template>
  <ol class="flex flex-col gap-1.5" data-testid="meme-scores">
    <li
      v-for="(row, i) in scores"
      :key="row.playerId"
      class="flex items-center gap-3 rounded-2xl px-3 py-2"
      :class="row.playerId === highlight ? 'bg-[#fff1d6]' : 'bg-white ring-1 ring-line/70'"
    >
      <span class="w-7 text-center font-black">{{ i < 3 && row.score > 0 ? medal(i) : `${i + 1}.` }}</span>
      <PlayerAvatar :name="row.name" :color="color(row.playerId)" :size="30" />
      <span class="min-w-0 flex-1 truncate font-extrabold">
        {{ row.name }}<span v-if="row.playerId === meId" class="font-bold text-muted"> (вы)</span>
      </span>
      <span class="text-lg font-black tabular-nums">{{ row.score.toLocaleString("ru-RU") }}</span>
    </li>
  </ol>
</template>
