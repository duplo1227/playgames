<script setup lang="ts">
import type { WhatMemeView } from '#shared/types/what-meme'
import type { GameApi } from '~/games'

const props = defineProps<{ view: WhatMemeView; api: GameApi }>()
const sending = ref<string | null>(null)
async function vote(memeId: string) {
  if (sending.value || props.view.myVote === memeId) return
  sending.value = memeId
  await props.api.action({ type: 'vote', memeId })
  sending.value = null
}
const viewer = ref<string | null>(null)
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="wm-vote">
    <WhatMemeSituation :view="view" />
    <div class="flex items-center gap-3">
      <div class="flex-1"><MemeTimerBar :deadline="view.deadline" :total-seconds="view.voteSeconds" /></div>
      <span class="font-black text-muted" data-testid="wm-voted">Проголосовали {{ view.voted }}/{{ view.voters }}</span>
    </div>
    <p class="text-center font-bold text-muted">
      {{ view.canVote ? (view.myVote ? 'Голос принят — можно передумать, пока все голосуют.' : 'Какой мем подходит лучше всего? За свой голосовать нельзя.') : 'В этом раунде вы не голосуете.' }}
    </p>
    <div class="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
      <div v-for="e in view.entries" :key="e.memeId" class="flex flex-col gap-2" data-testid="wm-entry">
        <MemeCard
          :meme-id="e.memeId"
          :state="view.myVote === e.memeId ? 'selected' : null"
          class="aspect-square"
          @open="viewer = $event"
        >
          <span v-if="e.mine" class="pointer-events-none absolute left-2 top-2 rounded-lg bg-white/90 px-2 py-0.5 text-xs font-black">Ваш мем</span>
        </MemeCard>
        <MemeVoteButton
          v-if="view.canVote && !e.mine"
          :selected="view.myVote === e.memeId"
          :loading="sending === e.memeId"
          :disabled="!!sending"
          data-testid="wm-vote-btn"
          @vote="vote(e.memeId)"
        />
      </div>
    </div>
    <MemeViewer v-model="viewer" />
  </div>
</template>
