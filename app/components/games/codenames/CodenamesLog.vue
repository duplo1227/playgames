<script setup lang="ts">
import type { CardType, LogEntry, Team } from '#shared/types/codenames'
import { TEAM_LABEL } from '#shared/types/codenames'

const props = defineProps<{ log: LogEntry[] }>()
const tab = ref<'clues' | 'log'>('clues')

const clues = computed(() => props.log.filter((e) => e.kind === 'clue').reverse())
const entries = computed(() => [...props.log].reverse())
const teamText = (t: Team) => (t === 'red' ? 'text-team-red' : 'text-team-blue')
const DOT: Record<CardType, string> = {
  red: 'bg-team-red',
  blue: 'bg-team-blue',
  neutral: 'bg-neutral-card ring-1 ring-ink/15',
  assassin: 'bg-assassin',
}
const fmt = (n: number | 'inf') => (n === 'inf' ? '∞' : n)
const reason = { manual: 'завершили ход', limit: 'попытки закончились', miss: 'промах — ход переходит' }

/** Guesses that followed each clue, for the clue history. */
function guessesAfter(clue: LogEntry) {
  const i = props.log.indexOf(clue)
  const out: Extract<LogEntry, { kind: 'guess' }>[] = []
  for (const e of props.log.slice(i + 1)) {
    if (e.kind === 'clue') break
    if (e.kind === 'guess') out.push(e)
  }
  return out
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <div class="grid grid-cols-2 gap-1 rounded-2xl bg-ink/5 p-1" role="tablist">
      <button
        v-for="[key, label] in [['clues', 'Подсказки'], ['log', 'Журнал']] as const"
        :key="key"
        role="tab"
        :aria-selected="tab === key"
        class="h-9 rounded-xl text-sm font-extrabold transition"
        :class="tab === key ? 'bg-white shadow-soft' : 'text-muted'"
        @click="tab = key"
      >
        {{ label }}
      </button>
    </div>

    <ul v-if="tab === 'clues'" class="flex flex-col gap-2">
      <li v-if="!clues.length" class="py-6 text-center font-semibold text-muted">Подсказок пока не было</li>
      <li v-for="(c, i) in clues" :key="i" class="rounded-2xl bg-white px-3 py-2 shadow-soft">
        <template v-if="c.kind === 'clue'">
          <div class="flex items-baseline justify-between gap-2">
            <span class="text-lg font-black uppercase" :class="teamText(c.team)">{{ c.word }} · {{ fmt(c.number) }}</span>
            <span class="truncate text-xs font-bold text-muted">{{ c.playerName }}</span>
          </div>
          <div v-if="guessesAfter(c).length" class="mt-1.5 flex flex-wrap gap-1">
            <span v-for="g in guessesAfter(c)" :key="g.index" class="inline-flex items-center gap-1 rounded-lg bg-paper px-1.5 py-0.5 text-xs font-bold">
              <span class="size-2.5 rounded-full" :class="DOT[g.cardType]" />{{ g.word }}
            </span>
          </div>
        </template>
      </li>
    </ul>

    <ol v-else class="flex flex-col gap-1.5 text-sm">
      <li v-if="!entries.length" class="py-6 text-center font-semibold text-muted">Ходов пока не было</li>
      <li v-for="(e, i) in entries" :key="i" class="flex items-start gap-2 rounded-xl px-2 py-1.5 odd:bg-white/60">
        <template v-if="e.kind === 'clue'">
          <span aria-hidden="true">💬</span>
          <span><b :class="teamText(e.team)">{{ e.playerName }}</b>: подсказка <b class="uppercase">{{ e.word }} · {{ fmt(e.number) }}</b></span>
        </template>
        <template v-else-if="e.kind === 'guess'">
          <span class="mt-1 size-3 shrink-0 rounded-full" :class="DOT[e.cardType]" />
          <span><b :class="teamText(e.team)">{{ e.playerName }}</b> открывает «{{ e.word }}»</span>
        </template>
        <template v-else-if="e.kind === 'end-turn'">
          <span aria-hidden="true">⏭</span>
          <span class="text-muted"><b :class="teamText(e.team)">{{ TEAM_LABEL[e.team] }}</b>: {{ reason[e.reason] }}</span>
        </template>
        <template v-else-if="e.kind === 'spymaster'">
          <span aria-hidden="true">🎩</span>
          <span>Новый капитан: <b :class="teamText(e.team)">{{ e.playerName }}</b></span>
        </template>
        <template v-else-if="e.kind === 'win'">
          <span aria-hidden="true">🏆</span>
          <span class="font-black" :class="teamText(e.team)">Победа: {{ TEAM_LABEL[e.team] }}</span>
        </template>
      </li>
    </ol>
  </div>
</template>
