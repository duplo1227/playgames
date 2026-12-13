<script setup lang="ts">
import type { ClueNumber } from '#shared/types/codenames'

const emit = defineEmits<{ submit: [word: string, number: ClueNumber] }>()
defineProps<{ busy: boolean }>()
const word = ref('')
const number = ref<ClueNumber | null>(null)
const numbers: ClueNumber[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 'inf']
const wordOk = computed(() => /^[\p{L}\d]+(-[\p{L}\d]+)*$/u.test(word.value.trim()))

function submit() {
  if (!wordOk.value || number.value === null) return
  emit('submit', word.value.trim(), number.value)
}
</script>

<template>
  <form class="flex flex-col gap-3" data-testid="clue-form" @submit.prevent="submit">
    <input
      v-model="word"
      name="clue"
      maxlength="30"
      autocomplete="off"
      autocapitalize="characters"
      placeholder="Подсказка — одно слово"
      class="h-12 rounded-2xl border-2 border-line bg-white px-4 text-lg font-black uppercase outline-none transition placeholder:normal-case placeholder:font-bold focus:border-ink"
    />
    <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Количество слов">
      <button
        v-for="n in numbers"
        :key="String(n)"
        type="button"
        role="radio"
        :aria-checked="number === n"
        class="h-10 min-w-10 flex-1 rounded-xl text-lg font-black ring-2 transition"
        :class="number === n ? 'bg-ink text-white ring-ink' : 'bg-white ring-line hover:ring-ink/40'"
        :data-testid="`clue-number-${n}`"
        @click="number = n"
      >
        {{ n === 'inf' ? '∞' : n }}
      </button>
    </div>
    <UiButton type="submit" size="lg" :disabled="!wordOk || number === null" :loading="busy" data-testid="clue-submit">
      Дать подсказку
    </UiButton>
  </form>
</template>
