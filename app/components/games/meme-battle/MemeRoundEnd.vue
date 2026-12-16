<script setup lang="ts">
import { ROUND_END_SECONDS, type MemeBattleView } from '#shared/types/meme-battle'
import { memeUrl } from '#shared/types/meme-shared'
import { genitive } from '#shared/utils/genitive'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps & { view: MemeBattleView }>()
const champion = computed(() => props.view.reveal?.champion ?? null)
const showChampion = ref(!!champion.value)
const isLast = computed(() => props.view.round >= props.view.rounds)

const championTitle = computed(() => {
  if (!champion.value) return 'Чемпион раунда 🏆'
  const gen = genitive(champion.value.authorName)
  return gen ? `Мем-чемпион от ${gen} 🏆` : `Мем-чемпион 🏆 Автор: ${champion.value.authorName}`
})
const busy = ref(false)
async function next() {
  busy.value = true
  await props.api.action({ type: 'next-round' })
  busy.value = false
}
const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'Ведущий')
</script>

<template>
  <div class="flex flex-col gap-4" data-testid="mb-round-end">
    <Teleport to="body">
      <Transition name="champ">
        <div
          v-if="showChampion && champion"
          class="fixed inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#1d1511]/95 p-4"
          role="dialog"
          aria-modal="true"
          :aria-label="championTitle"
        >
          <ConfettiBurst />
          <p class="relative text-sm font-extrabold uppercase tracking-wider text-white/60">Раунд {{ view.round }} из {{ view.rounds }}</p>
          <h2 class="relative text-center text-3xl font-black text-white sm:text-4xl" data-testid="mb-champion-title">
            {{ championTitle }}
          </h2>
          <img
            :src="memeUrl(champion.memeId)"
            alt="Мем-чемпион"
            class="champ-img relative max-h-[60vh] max-w-full rounded-2xl object-contain shadow-[0_0_0_5px_#ffb020,0_30px_80px_-20px_rgb(255_120_40/0.7)]"
          />
          <UiButton class="relative" size="lg" data-testid="mb-show-bracket" @click="showChampion = false">
            Смотреть сетку и очки
          </UiButton>
        </div>
      </Transition>
    </Teleport>

    <UiCard>
      <div class="flex flex-wrap items-center gap-4">
        <button
          v-if="champion"
          class="size-24 shrink-0 overflow-hidden rounded-2xl bg-[#2a211b] ring-4 ring-[#ffb020]"
          aria-label="Показать мем-чемпиона"
          @click="showChampion = true"
        >
          <img :src="memeUrl(champion.memeId)" alt="Мем-чемпион" class="size-full object-contain" />
        </button>
        <div class="min-w-0 flex-1">
          <p class="text-sm font-extrabold uppercase tracking-wider text-muted">Раунд {{ view.round }} из {{ view.rounds }}</p>
          <p class="text-2xl font-black">{{ championTitle }}</p>
        </div>
      </div>
      <div class="mt-4 flex flex-col gap-2">
        <MemeTimerBar :deadline="view.deadline" :total-seconds="ROUND_END_SECONDS" />
        <UiButton v-if="isHost" size="lg" :loading="busy" data-testid="mb-next-round" @click="next">
          {{ isLast ? 'К итогам' : 'Следующий раунд' }}
        </UiButton>
        <p v-else class="font-bold text-muted">{{ isLast ? 'Скоро итоги игры…' : `${hostName} начнёт следующий раунд, или он начнётся сам.` }}</p>
      </div>
    </UiCard>

    <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
      <UiCard v-if="view.bracket">
        <h2 class="mb-3 text-xl font-black">Сетка раунда</h2>
        <MemeBracket :bracket="view.bracket" :authors="view.reveal?.authors" />
      </UiCard>
      <UiCard>
        <h2 class="mb-3 text-xl font-black">Очки</h2>
        <MemeScoreboard :scores="view.scores" :players="room.players" :me-id="me.id" :highlight="champion?.authorId" />
        <p class="mt-2 text-xs font-semibold text-muted">+1 за каждую выигранную дуэль, +3 за чемпиона раунда</p>
      </UiCard>
    </div>
  </div>
</template>

<style scoped>
.champ-enter-active,
.champ-leave-active {
  transition: opacity 0.25s ease;
}
.champ-enter-from,
.champ-leave-to {
  opacity: 0;
}
.champ-img {
  animation: champ 0.8s cubic-bezier(0.2, 1.5, 0.4, 1) both;
}
@keyframes champ {
  from { transform: scale(0.6) rotate(-6deg); opacity: 0; }
  to { transform: none; opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .champ-img { animation: none; }
}
</style>
