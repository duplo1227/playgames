<script setup lang="ts">
import type { MemeBattleView } from '#shared/types/meme-battle'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const view = computed(() => props.room.game as MemeBattleView)
</script>

<template>
  <MemePick v-if="view.phase === 'pick'" v-bind="props" :view="view" />
  <MemeByes v-else-if="view.phase === 'byes'" :view="view" />
  <MemeDuel
    v-else-if="view.phase === 'duel' || view.phase === 'result'"
    :key="`${view.round}-${view.duel?.round}-${view.duel?.match}`"
    :view="view"
    :api="api"
  />
  <MemeRoundEnd v-else-if="view.phase === 'round-end'" :key="view.round" v-bind="props" :view="view" />
  <MemeGameEnd v-else v-bind="props" :view="view" />
</template>
