<script setup lang="ts">
import type { GuessPriceView } from '#shared/types/guess-price'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const view = computed(() => props.room.game as GuessPriceView)
</script>

<template>
  <GuessPriceGuess v-if="view.phase === 'guess' && view.item" :key="`guess-${view.round}`" v-bind="props" :view="view" />
  <GuessPriceReveal v-else-if="view.phase === 'reveal' && view.reveal" :key="`reveal-${view.round}`" v-bind="props" :view="view" />
  <GuessPriceGameEnd v-else v-bind="props" :view="view" />
</template>
