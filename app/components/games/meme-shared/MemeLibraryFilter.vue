<script setup lang="ts">
import {
  SOURCE_LABEL,
  type LibraryFilter,
  type LibrarySummary,
  type SourceFilter,
} from '#shared/types/meme-shared'

/** «Все / Только стикеры / Только мемы» + multi-select categories. Empty selection = all categories. */
const props = defineProps<{ filter: LibraryFilter; isHost: boolean }>()
const emit = defineEmits<{ change: [patch: Partial<LibraryFilter>] }>()

const { data: library } = useFetch<LibrarySummary>('/api/library', { server: false })
const SOURCES = Object.keys(SOURCE_LABEL) as SourceFilter[]

const visible = computed(() =>
  (library.value?.categories ?? []).filter(
    (c) => props.filter.source === 'all' || (props.filter.source === 'stickers' ? c.kind === 'sticker' : c.kind === 'meme'),
  ),
)
const selected = computed(() => new Set(props.filter.categories))
const allOn = computed(() => !visible.value.some((c) => selected.value.has(c.key)))
const available = computed(() =>
  visible.value.filter((c) => allOn.value || selected.value.has(c.key)).reduce((n, c) => n + c.count, 0),
)

function toggle(key: string) {
  const next = new Set(selected.value)
  if (next.has(key)) next.delete(key)
  else next.add(key)
  emit('change', { categories: [...next] })
}
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="meme-library-filter">
    <MemeSegmented
      v-if="!library || (library.memes > 0 && library.stickers > 0)"
      :options="SOURCES"
      :model-value="filter.source"
      :disabled="!isHost"
      label="Что играем"
      :format="(s) => SOURCE_LABEL[s]"
      testid="meme-source"
      @update:model-value="emit('change', { source: $event, categories: [] })"
    />
    <div v-if="library">
      <p v-if="library.categories.length > 1" class="mb-2 text-sm font-extrabold text-muted">Категории</p>
      <p v-if="!library.total" class="rounded-2xl bg-team-red/10 p-3 text-sm font-bold text-team-red">
        Библиотека мемов пуста. Положите картинки в content/raw/ и запустите npm run memes:import
      </p>
      <div v-else-if="library.categories.length > 1" class="flex flex-wrap gap-2">
        <button
          class="chip"
          :class="allOn && 'chip-on'"
          :disabled="!isHost"
          :aria-pressed="allOn"
          @click="emit('change', { categories: [] })"
        >
          Все категории
        </button>
        <button
          v-for="c in visible"
          :key="c.key"
          class="chip"
          :class="selected.has(c.key) && 'chip-on'"
          :disabled="!isHost"
          :aria-pressed="selected.has(c.key)"
          @click="toggle(c.key)"
        >
          {{ c.kind === 'sticker' ? '🏷️ ' : '' }}{{ c.name }} <span class="opacity-60">{{ c.count }}</span>
        </button>
      </div>
      <p v-if="library.total" class="mt-1.5 text-xs font-semibold text-muted">В игре картинок: {{ available }}</p>
    </div>
  </div>
</template>

<style scoped>
@reference "~/assets/css/main.css";
.chip {
  @apply h-9 rounded-full bg-white px-3.5 text-sm font-extrabold ring-2 ring-line transition disabled:cursor-default;
}
.chip:not(:disabled):hover {
  @apply ring-[var(--accent)]/50;
}
.chip-on {
  @apply bg-[var(--accent)] text-white ring-[var(--accent)];
}
</style>
