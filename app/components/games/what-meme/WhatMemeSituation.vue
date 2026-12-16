<script setup lang="ts">
import type { WhatMemeView } from '#shared/types/what-meme'

/** The round's situation card plus round / goal info. */
defineProps<{ view: WhatMemeView }>()
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm font-bold text-muted">
      <span class="rounded-xl bg-ink px-2.5 py-1 font-black text-white" data-testid="wm-round">
        Раунд {{ view.round }}<template v-if="view.goal === 'rounds'"> из {{ view.roundLimit }}</template>
      </span>
      <span v-if="view.goal === 'points'">Играем до {{ view.pointsToWin }} очков</span>
    </div>
    <div
      class="situation rounded-card px-5 py-6 text-center text-2xl font-black leading-snug text-white shadow-soft sm:text-3xl"
      data-testid="wm-situation"
    >
      {{ view.situation }}
    </div>
  </div>
</template>

<style scoped>
.situation {
  background: linear-gradient(135deg, #7c5cff, #b04fff 60%, #ff4f7b);
  text-wrap: balance;
}
</style>
