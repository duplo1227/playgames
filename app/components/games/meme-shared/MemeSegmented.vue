<script setup lang="ts" generic="T extends string | number">
/** Radio-style segmented buttons used in meme lobbies. */
defineProps<{ options: readonly T[]; modelValue: T; disabled?: boolean; label: string; format?: (v: T) => string; testid?: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: T] }>()
</script>

<template>
  <div>
    <p class="mb-2 text-sm font-extrabold text-muted">{{ label }}</p>
    <div class="flex flex-wrap gap-2" role="radiogroup" :aria-label="label">
      <button
        v-for="o in options"
        :key="o"
        role="radio"
        :aria-checked="modelValue === o"
        :disabled="disabled"
        class="seg"
        :class="modelValue === o && 'seg-on'"
        :data-testid="testid ? `${testid}-${o}` : undefined"
        @click="modelValue !== o && emit('update:modelValue', o)"
      >
        {{ format ? format(o) : o }}
      </button>
    </div>
  </div>
</template>

<style scoped>
@reference "~/assets/css/main.css";
.seg {
  @apply h-11 min-w-14 rounded-2xl bg-white px-4 font-black ring-2 ring-line transition disabled:cursor-default;
}
.seg:not(:disabled):hover {
  @apply ring-[var(--accent)]/50;
}
.seg-on {
  @apply bg-[var(--accent)] text-white ring-[var(--accent)];
}
</style>
