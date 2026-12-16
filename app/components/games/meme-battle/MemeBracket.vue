<script setup lang="ts">
import { memeUrl, type BracketView } from '#shared/types/meme-shared'

/** The round's bracket; authors are passed only once they are revealed. */
defineProps<{ bracket: BracketView; authors?: Record<string, string> }>()
const viewer = ref<string | null>(null)
</script>

<template>
  <div class="overflow-x-auto pb-2" data-testid="mb-bracket">
    <div class="flex min-w-max gap-4">
      <div v-for="(round, r) in bracket.rounds" :key="r" class="flex w-52 flex-col">
        <p class="mb-2 text-sm font-black uppercase tracking-wide text-muted">{{ bracket.roundNames[r] }}</p>
        <div class="flex flex-1 flex-col justify-around gap-3">
          <div v-for="(m, i) in round" :key="i" class="rounded-2xl bg-white p-1.5 shadow-soft ring-1 ring-line/70">
            <template v-for="side in (['a', 'b'] as const)" :key="side">
              <div
                v-if="side === 'a' || !m.bye"
                class="flex items-center gap-2 rounded-xl p-1"
                :class="m[side] && m.winner === m[side] ? 'bg-[#fff1d6]' : m.done ? 'opacity-60' : ''"
              >
                <button
                  v-if="m[side]"
                  class="size-10 shrink-0 overflow-hidden rounded-lg bg-[#2a211b]"
                  aria-label="Открыть мем"
                  @click="viewer = m[side]"
                >
                  <img :src="memeUrl(m[side]!)" alt="" class="size-full object-contain" loading="lazy" />
                </button>
                <span v-else class="size-10 shrink-0 rounded-lg bg-ink/5" />
                <span class="min-w-0 flex-1 truncate text-sm font-bold">{{ m[side] ? (authors?.[m[side]!] ?? '???') : '—' }}</span>
                <span v-if="!m.bye && m.done" class="text-sm font-black tabular-nums">{{ side === 'a' ? m.votesA : m.votesB }}</span>
              </div>
            </template>
            <p v-if="m.bye" class="px-1 pb-0.5 text-xs font-bold text-muted">без пары</p>
            <p v-else-if="m.coin" class="px-1 pb-0.5 text-xs font-bold text-muted">🪙 монетка</p>
          </div>
        </div>
      </div>
    </div>
    <MemeViewer v-model="viewer" />
  </div>
</template>
