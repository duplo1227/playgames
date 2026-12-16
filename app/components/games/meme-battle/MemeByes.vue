<script setup lang="ts">
import { BYES_SECONDS, type MemeBattleView } from '#shared/types/meme-battle'

defineProps<{ view: MemeBattleView }>()
const viewer = ref<string | null>(null)
</script>

<template>
  <UiCard>
    <div class="text-center" data-testid="mb-byes">
      <p class="text-sm font-extrabold uppercase tracking-wider text-muted">{{ view.bracket!.roundNames[0] }}</p>
      <h2 class="mt-1 text-2xl font-black">Проходят дальше без пары 🎟️</h2>
      <p class="mt-1 font-semibold text-muted">Для сетки не хватило соперников — этим мемам повезло.</p>
    </div>
    <div class="mx-auto my-4 grid max-w-2xl grid-cols-3 gap-3 sm:grid-cols-4">
      <MemeCard v-for="id in view.bracket!.byes" :key="id" :meme-id="id" class="aspect-square" @open="viewer = id" />
    </div>
    <MemeTimerBar :deadline="view.deadline" :total-seconds="BYES_SECONDS" />
    <MemeViewer v-model="viewer" />
  </UiCard>
</template>
