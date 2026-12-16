<script setup lang="ts">
import { CATEGORY_ICON } from '#shared/games/guess-price'
import {
  GP_GUESS_SECONDS,
  GP_ROUNDS,
  PRICE_CATEGORIES,
  type GuessPriceConfig,
  type PriceCategory,
} from '#shared/types/guess-price'
import type { LibraryFilter } from '#shared/types/meme-shared'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const config = computed(() => props.room.config as GuessPriceConfig)
const set = (patch: Partial<GuessPriceConfig>) => props.api.config({ type: 'set', patch })

const on = computed(() => new Set(config.value.categories))
function toggle(c: PriceCategory) {
  // At least one category always stays on.
  if (on.value.has(c) && on.value.size === 1) return
  // The server flips the category against its own current list, so fast taps never overwrite each other.
  props.api.config({ type: 'toggle', category: c })
}

const hostName = computed(() => props.room.players.find((p) => p.isHost)?.name ?? 'ведущий')
const summary = computed<[string, string][]>(() => [
  ['Раундов', String(config.value.rounds)],
  ['На ответ', `${config.value.guessSeconds} с`],
  [
    'Категории',
    config.value.categories.length === PRICE_CATEGORIES.length ? 'все' : config.value.categories.join(', '),
  ],
])
// The summary card is shared with the meme games; this game has no meme filter.
const noFilter: LibraryFilter = { source: 'all', categories: [] }
</script>

<template>
  <MemeSettingsSummary v-if="!isHost" title="Настройки игры" :rows="summary" :filter="noFilter" :host-name="hostName" />
  <UiCard v-else>
    <h2 class="text-lg font-black">Настройки игры</h2>
    <p class="mb-4 text-sm font-semibold text-muted">
      Каждый раунд — новая вещь. Втайне назовите её цену в долларах: чем ближе, тем больше очков — до 1000 за раунд. Больше всех за игру — победа.
    </p>

    <div class="flex flex-col gap-5">
      <MemeSegmented
        :options="GP_ROUNDS"
        :model-value="config.rounds"
        label="Раундов"
        testid="gp-rounds"
        @update:model-value="set({ rounds: $event })"
      />
      <MemeSegmented
        :options="GP_GUESS_SECONDS"
        :model-value="config.guessSeconds"
        label="Время на ответ"
        :format="(s) => `${s} с`"
        testid="gp-seconds"
        @update:model-value="set({ guessSeconds: $event })"
      />
      <div>
        <p class="mb-2 text-sm font-extrabold text-muted">Категории</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="c in PRICE_CATEGORIES"
            :key="c"
            class="chip capitalize"
            :class="on.has(c) && 'chip-on'"
            :aria-pressed="on.has(c)"
            :title="on.has(c) && on.size === 1 ? 'Нужна хотя бы одна категория' : undefined"
            :data-testid="`gp-cat-${c}`"
            @click="toggle(c)"
          >
            {{ CATEGORY_ICON[c] }} {{ c }}
          </button>
        </div>
      </div>
    </div>
  </UiCard>
</template>

<style scoped>
@reference "~/assets/css/main.css";
.chip {
  @apply h-9 rounded-full bg-white px-3.5 text-sm font-extrabold ring-2 ring-line transition;
}
.chip:hover {
  @apply ring-[var(--accent)]/50;
}
.chip-on {
  @apply bg-[var(--accent)] text-white ring-[var(--accent)];
}
</style>
