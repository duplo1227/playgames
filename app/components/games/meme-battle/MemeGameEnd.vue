<script setup lang="ts">
import type { MemeBattleView } from '#shared/types/meme-battle'
import { genitive } from '#shared/utils/genitive'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: MemeBattleView }>()
const winner = computed(() => props.view.scores[0] ?? null)
const night = computed(() => props.view.memeOfNight)
const busy = ref(false)
async function newBattle() {
  busy.value = true
  await props.api.restart()
  busy.value = false
}
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'Ведущий')
const viewer = ref<string | null>(null)
const votes = (n: number) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'голос' : [2, 3, 4].includes(n % 10) && ![12, 13, 14].includes(n % 100) ? 'голоса' : 'голосов'}`
</script>

<template>
  <div class="relative flex flex-col gap-4" data-testid="mb-game-end">
    <ConfettiBurst />
    <UiCard>
      <p class="text-sm font-extrabold uppercase tracking-wider text-muted">Баттл окончен</p>
      <h2 v-if="winner" class="text-3xl font-black" data-testid="mb-winner">🏆 Побеждает {{ winner.name }}!</h2>
      <div v-if="isHost" class="mt-4 flex flex-col gap-2 sm:flex-row">
        <UiButton size="lg" :loading="busy" data-testid="mb-new-battle" @click="newBattle">Новый баттл</UiButton>
        <UiButton size="lg" variant="secondary" data-testid="mb-to-lobby" @click="api.toLobby()">В лобби</UiButton>
      </div>
      <p v-else class="mt-4 font-bold text-muted">{{ hostName }} решает, что дальше: новый баттл или лобби.</p>
    </UiCard>

    <div class="grid gap-4 md:grid-cols-2">
      <UiCard>
        <h2 class="mb-3 text-xl font-black">Итоговые очки</h2>
        <MemeScoreboard :scores="view.scores" :players="room.players" :me-id="me.id" :highlight="winner?.playerId" />
      </UiCard>
      <UiCard v-if="night">
        <h2 class="text-xl font-black">Мем вечера ✨</h2>
        <p class="mb-3 font-bold text-muted" data-testid="mb-meme-of-night">
          {{ votes(night.votes) }} за игру · от {{ genitive(night.authorName) ?? night.authorName }}
        </p>
        <MemeCard :meme-id="night.memeId" class="aspect-square w-full is-winner" @open="viewer = $event" />
      </UiCard>
    </div>
    <MemeViewer v-model="viewer" />
  </div>
</template>
