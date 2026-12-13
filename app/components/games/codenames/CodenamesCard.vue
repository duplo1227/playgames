<script setup lang="ts">
import type { CardType, CardView } from '#shared/types/codenames'

const props = defineProps<{
  card: CardView
  index: number
  selectable: boolean
  selected: boolean
  busy: boolean
}>()
const emit = defineEmits<{ select: []; confirm: [] }>()

const ICON: Record<CardType, string> = { red: '★', blue: '◆', neutral: '●', assassin: '☠' }
const LABEL: Record<CardType, string> = { red: 'красные', blue: 'синие', neutral: 'мирный житель', assassin: 'убийца' }

/** Key colour visible but card not yet revealed (spymaster, or after the game). */
const hint = computed(() => (!props.card.revealed ? props.card.type : null))
const len = computed(() => Math.max(props.card.word.length, 4))
const frontWord = ref<HTMLElement>()
const backWord = ref<HTMLElement>()
useFitText(frontWord, () => props.card.word)
useFitText(backWord, () => [props.card.word, props.card.revealed])

const aria = computed(() => {
  const parts = [props.card.word]
  if (props.card.revealed && props.card.type) parts.push(`открыта, ${LABEL[props.card.type]}`)
  else if (hint.value) parts.push(`ключ: ${LABEL[hint.value]}`)
  return parts.join(', ')
})
</script>

<template>
  <div
    class="cn-card relative aspect-[5/4] sm:aspect-[8/5]"
    :class="[selected && 'is-selected', card.revealed && 'is-revealed']"
    :style="{ '--len': len }"
    :data-testid="`card-${index}`"
    :data-revealed="card.revealed"
    :data-type="card.type ?? ''"
  >
    <button
      class="cn-inner absolute inset-0 rounded-[12px] text-left sm:rounded-card"
      :disabled="!selectable || card.revealed"
      :aria-label="aria"
      :aria-pressed="selected"
      @click="emit('select')"
    >
      <!-- Front: the word -->
      <span
        class="cn-face cn-front"
        :class="hint ? `hint-${hint}` : 'bg-[#fffaf2]'"
      >
        <span v-if="hint" class="cn-icon" aria-hidden="true">{{ ICON[hint] }}</span>
        <span ref="frontWord" class="cn-word">{{ card.word }}</span>
      </span>
      <!-- Back: revealed colour -->
      <span class="cn-face cn-back" :class="card.type ? `face-${card.type}` : ''">
        <span v-if="card.type" class="cn-icon cn-icon-big" aria-hidden="true">{{ ICON[card.type] }}</span>
        <span ref="backWord" class="cn-word cn-word-back">{{ card.word }}</span>
      </span>
    </button>

    <Transition name="pop">
      <button
        v-if="selected && !card.revealed"
        class="absolute inset-x-2 bottom-2 z-10 hidden items-center justify-center rounded-[10px] bg-ink py-1.5 text-sm font-black text-white shadow-pop sm:flex"
        :disabled="busy"
        data-testid="confirm-guess"
        @click.stop="emit('confirm')"
      >
        <span v-if="busy" class="size-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
        <span v-else>✓ Открыть</span>
      </button>
    </Transition>
  </div>
</template>

<style scoped>
.cn-card {
  perspective: 900px;
  container-type: inline-size;
}
.cn-inner {
  transform-style: preserve-3d;
  transition: transform 0.4s cubic-bezier(0.3, 0.7, 0.3, 1), box-shadow 0.15s;
  box-shadow: 0 3px 0 rgb(45 36 28 / 0.12), 0 6px 14px -8px rgb(45 36 28 / 0.4);
  border-radius: inherit;
}
.cn-inner:not(:disabled) {
  cursor: pointer;
}
.cn-inner:not(:disabled):hover {
  transform: translateY(-2px);
}
.is-selected .cn-inner {
  transform: translateY(-3px);
  box-shadow: 0 0 0 3px var(--color-ink), 0 10px 20px -8px rgb(45 36 28 / 0.5);
}
.is-revealed .cn-inner {
  transform: rotateY(180deg);
}
.cn-face {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 4%;
  border-radius: inherit;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
  overflow: hidden;
}
.cn-front {
  border: 1px solid rgb(45 36 28 / 0.08);
}
.cn-back {
  transform: rotateY(180deg);
  color: white;
}
.cn-word {
  --k: 135;
  position: relative;
  display: block;
  text-align: center;
  font-weight: 900;
  line-height: 1;
  white-space: nowrap;
  letter-spacing: -0.01em;
  font-size: min(17cqw, calc(var(--k) * 1cqw / var(--len)), 28px);
}
@media (min-width: 640px) {
  .cn-word {
    --k: 122;
    text-transform: uppercase;
  }
}
.cn-word-back {
  opacity: 0.85;
  font-size: min(12cqw, calc(var(--k) * 0.75cqw / var(--len)), 20px);
  align-self: end;
}
.cn-icon {
  position: absolute;
  top: 5%;
  right: 6%;
  font-size: max(11px, 13cqw);
  line-height: 1;
}
.cn-icon-big {
  position: static;
  font-size: 34cqw;
  opacity: 0.9;
}
.cn-back .cn-icon-big {
  grid-area: 1 / 1;
  align-self: center;
}
.cn-back {
  grid-template-rows: 1fr;
}
.cn-back .cn-word-back {
  grid-area: 1 / 1;
  margin-bottom: 4%;
}

/* Spymaster / end-of-game key: muted tints */
.hint-red { background: #fbe0de; color: #9c2a2e; }
.hint-blue { background: #dde8fb; color: #1f4f9b; }
.hint-neutral { background: #f6efe1; color: #6b5c48; }
.hint-assassin { background: #4a423c; color: #f6efe7; }

/* Revealed */
.face-red { background: linear-gradient(160deg, #ee6a6e, var(--color-team-red)); }
.face-blue { background: linear-gradient(160deg, #5b93ea, var(--color-team-blue)); }
.face-neutral { background: linear-gradient(160deg, #efe3ca, var(--color-neutral-card)); color: #6b5c48; }
.face-assassin { background: linear-gradient(160deg, #3b3430, var(--color-assassin)); }

.pop-enter-active,
.pop-leave-active {
  transition: all 0.15s ease;
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translateY(4px) scale(0.95);
}

@media (prefers-reduced-motion: reduce) {
  .cn-inner { transition: none; }
  .is-revealed .cn-inner { transform: none; }
  .is-revealed .cn-front { visibility: hidden; }
  .cn-back { transform: none; visibility: hidden; }
  .is-revealed .cn-back { visibility: visible; }
}
</style>
