<script setup lang="ts">
import type { TodCardView } from '#shared/types/truth-or-dare'

const props = defineProps<{ card: TodCardView }>()
const LOOK = {
  truth: { label: 'Правда', icon: '🗣️', cls: 'from-[#2f74e0] to-[#1d4ed8]' },
  dare: { label: 'Действие', icon: '⚡', cls: 'from-[#fb923c] to-[#ea580c]' },
  penalty: { label: 'Штраф', icon: '🤡', cls: 'from-[#e5484d] to-[#b91c1c]' },
} as const
const look = computed(() => LOOK[props.card.type])
</script>

<template>
  <div
    class="card-in relative overflow-hidden rounded-[28px] bg-gradient-to-br p-5 text-white shadow-pop sm:p-7"
    :class="look.cls"
    :data-testid="`tod-card-${card.type}`"
  >
    <div class="mb-3 flex flex-wrap items-center gap-2">
      <span class="rounded-full bg-white/20 px-3 py-1 text-sm font-black uppercase tracking-wider">{{ look.icon }} {{ look.label }}</span>
      <span v-if="card.level === 'hot'" class="rounded-full bg-white px-2.5 py-1 text-sm font-black text-[#c2410c]" data-testid="tod-hot">🔥 Огонь</span>
      <span v-if="card.partnerName" class="rounded-full bg-white/20 px-3 py-1 text-sm font-black">💞 с партнёром: {{ card.partnerName }}</span>
      <span v-else-if="card.couples" class="rounded-full bg-white/20 px-3 py-1 text-sm font-black">💞 для пары</span>
    </div>
    <p class="text-balance text-2xl font-black leading-snug sm:text-3xl" data-testid="tod-card-text">{{ card.text }}</p>
    <p v-if="card.points" class="mt-3 font-black">{{ card.points > 0 ? '+' : '' }}{{ card.points }} очка</p>
  </div>
</template>

<style scoped>
.card-in {
  animation: card-in 0.35s cubic-bezier(0.2, 0.9, 0.3, 1.2);
}
@keyframes card-in {
  from {
    transform: translateY(12px) scale(0.96);
    opacity: 0;
  }
}
</style>
