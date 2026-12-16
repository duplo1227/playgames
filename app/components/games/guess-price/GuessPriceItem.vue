<script setup lang="ts">
import { CATEGORY_ICON } from '#shared/games/guess-price'
import type { PriceCard } from '#shared/types/guess-price'

/** The item on the table: photo (or a 💸 placeholder), title, hint. */
defineProps<{ item: PriceCard; round: number; total: number; compact?: boolean }>()
const broken = ref(false)
</script>

<template>
  <UiCard>
    <div class="flex gap-4" :class="compact ? 'flex-row items-center' : 'flex-col sm:flex-row sm:items-center'">
      <div
        class="relative shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-[#e8f7ee] to-[#fff4d1] ring-1 ring-line/70"
        :class="compact ? 'size-24 sm:size-28' : 'h-[32vh] max-h-72 min-h-40 w-full sm:aspect-[4/3] sm:h-auto sm:max-h-none sm:w-72'"
      >
        <img
          v-if="item.image && !broken"
          :src="item.image"
          :alt="item.title"
          class="absolute inset-0 size-full object-contain"
          data-testid="gp-photo"
          @error="broken = true"
        />
        <div v-else class="absolute inset-0 grid place-items-center p-3 text-center" data-testid="gp-placeholder">
          <div>
            <div :class="compact ? 'text-4xl' : 'text-7xl'" aria-hidden="true">💸</div>
            <p v-if="!compact" class="mt-2 line-clamp-2 font-black text-[#1f7a52]">{{ item.title }}</p>
          </div>
        </div>
      </div>

      <div class="min-w-0 flex-1">
        <p class="text-xs font-extrabold uppercase tracking-wider text-muted">
          Предмет {{ round }} из {{ total }} · {{ CATEGORY_ICON[item.category] }} {{ item.category }}<template v-if="item.year"> · {{ item.year }}</template>
        </p>
        <h2 class="mt-1 font-black leading-tight" :class="compact ? 'text-xl' : 'text-2xl sm:text-3xl'" data-testid="gp-title">
          {{ item.title }}
        </h2>
        <p v-if="item.hint" class="mt-1 font-bold text-muted" data-testid="gp-hint">{{ item.hint }}</p>
        <p v-if="item.credit && item.image && !compact" class="mt-2 text-[11px] font-semibold text-muted/80">Фото: {{ item.credit }}</p>
      </div>
    </div>
  </UiCard>
</template>
