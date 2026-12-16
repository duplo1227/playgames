<script setup lang="ts">
import type { WhatMemeView } from '#shared/types/what-meme'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const view = computed(() => props.room.game as WhatMemeView)
</script>

<template>
  <WhatMemePick v-if="view.phase === 'pick'" :key="`pick-${view.round}`" v-bind="props" :view="view" />
  <WhatMemeVote v-else-if="view.phase === 'vote'" :key="`vote-${view.round}`" :view="view" :api="api" />
  <WhatMemeReveal v-else-if="view.phase === 'reveal'" :key="`reveal-${view.round}`" v-bind="props" :view="view" />
  <WhatMemeGameEnd v-else v-bind="props" :view="view" />
</template>
