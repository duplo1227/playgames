<script setup lang="ts">
import { memeUrl } from '#shared/types/meme-shared'
/** Your hand: tap to select `need` memes, then confirm. Optional «Сменить руку». */
const props = defineProps<{
  hand: string[]
  need: number
  picked: string[] | null
  redrawsLeft: number | null
  busy?: boolean
}>()
const emit = defineEmits<{ pick: [ids: string[]]; redraw: [] }>()

const selected = ref<string[]>([])
watch(() => props.hand.join(), () => (selected.value = selected.value.filter((id) => props.hand.includes(id))))
const need = computed(() => Math.min(props.need, props.hand.length))
const locked = computed(() => !!props.picked)

function toggle(id: string) {
  if (locked.value) return
  const i = selected.value.indexOf(id)
  if (i >= 0) selected.value.splice(i, 1)
  else if (need.value === 1) selected.value = [id]
  else if (selected.value.length < need.value) selected.value.push(id)
}
const order = (id: string) => (props.picked ?? selected.value).indexOf(id)
const viewer = ref<string | null>(null)
const plural = (n: number) => (n === 1 ? 'мем' : 'мема')
</script>

<template>
  <div class="flex flex-col gap-3" data-testid="meme-hand">
    <div v-if="redrawsLeft !== null && !locked" class="flex items-center justify-between gap-2">
      <span class="text-sm font-bold text-muted">Ваша рука</span>
      <UiButton
        size="sm"
        variant="secondary"
        :disabled="redrawsLeft <= 0 || busy"
        data-testid="meme-redraw"
        @click="emit('redraw')"
      >
        🔄 Сменить руку ({{ redrawsLeft }})
      </UiButton>
    </div>
    <div class="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 md:gap-3">
      <div v-for="id in hand" :key="id" class="relative">
        <button
          class="hand-card block w-full overflow-hidden rounded-card bg-[#2a211b] shadow-soft transition"
          :class="[
            order(id) >= 0 ? 'ring-4 ring-[var(--accent)] scale-[0.97]' : 'ring-1 ring-black/5',
            locked && order(id) < 0 && 'opacity-40',
          ]"
          :aria-pressed="order(id) >= 0"
          :disabled="locked"
          data-testid="meme-hand-card"
          @click="toggle(id)"
        >
          <img :src="memeUrl(id)" alt="Мем из руки" class="size-full object-contain" loading="lazy" draggable="false" />
        </button>
        <span
          v-if="order(id) >= 0"
          class="pointer-events-none absolute left-2 top-2 grid size-7 place-items-center rounded-full bg-[var(--accent)] font-black text-white shadow"
        >
          {{ need > 1 ? order(id) + 1 : '✓' }}
        </span>
        <button
          class="absolute right-1.5 top-1.5 grid size-8 place-items-center rounded-full bg-black/55 text-sm text-white"
          aria-label="Открыть мем на весь экран"
          @click="viewer = id"
        >
          ⤢
        </button>
      </div>
    </div>

    <!-- Solid backing so the (semi-transparent) disabled button never shows the memes through it. -->
    <div class="sticky bottom-2 z-10 rounded-3xl bg-paper p-1.5 shadow-soft ring-1 ring-line/70">
      <UiButton
        size="lg"
        block
        :disabled="locked || selected.length !== need"
        :loading="busy"
        data-testid="meme-pick-confirm"
        @click="emit('pick', [...selected])"
      >
        <template v-if="locked">Выбрано ✓ Ждём остальных</template>
        <template v-else-if="selected.length === need">Играю {{ need > 1 ? 'эти мемы' : 'этот мем' }}!</template>
        <template v-else>Выберите {{ need === 1 ? 'один мем' : `${need - selected.length} ${plural(need - selected.length)}` }}</template>
      </UiButton>
    </div>
    <MemeViewer v-model="viewer" />
  </div>
</template>

<style scoped>
.hand-card {
  aspect-ratio: 1;
}
</style>
