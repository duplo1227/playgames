<script setup lang="ts">
import { SOURCE_LABEL, type LibraryFilter } from '#shared/types/meme-shared'

/** Read-only lobby settings for players who aren't the host. */
const props = defineProps<{ title: string; rows: [label: string, value: string][]; filter: LibraryFilter; hostName: string }>()
const filterRows = computed<[string, string][]>(() => {
  const rows: [string, string][] = []
  if (props.filter.source !== 'all') rows.push(['Картинки', SOURCE_LABEL[props.filter.source]])
  if (props.filter.categories.length) {
    const names = props.filter.categories.map((k) => k.slice(k.indexOf(':') + 1) || 'Без категории')
    rows.push(['Категории', names.join(', ')])
  }
  return rows
})
</script>

<template>
  <UiCard data-testid="meme-settings-summary">
    <h2 class="text-lg font-black">{{ title }}</h2>
    <p class="mb-3 text-sm font-semibold text-muted">Настройки выбирает {{ hostName }}.</p>
    <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
      <template v-for="[label, value] in [...rows, ...filterRows]" :key="label">
        <dt class="font-bold text-muted">{{ label }}</dt>
        <dd class="font-extrabold">{{ value }}</dd>
      </template>
    </dl>
  </UiCard>
</template>
