<script setup lang="ts">
const props = withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger'
    size?: 'sm' | 'md' | 'lg'
    loading?: boolean
    disabled?: boolean
    type?: 'button' | 'submit'
    block?: boolean
  }>(),
  { variant: 'primary', size: 'md', type: 'button' },
)

const classes = computed(() => [
  'inline-flex items-center justify-center gap-2 rounded-2xl font-extrabold select-none',
  'transition duration-150 active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0',
  props.block && 'w-full',
  {
    sm: 'h-9 px-3 text-sm',
    md: 'h-11 px-5 text-base',
    lg: 'h-14 px-7 text-lg',
  }[props.size],
  {
    primary:
      'bg-[var(--accent,var(--color-brand))] text-white shadow-[0_3px_0_rgb(0_0_0/0.18)] hover:brightness-105',
    secondary: 'bg-white text-ink shadow-soft ring-1 ring-line hover:bg-paper-2/40',
    ghost: 'text-ink hover:bg-ink/5',
    danger: 'bg-team-red text-white shadow-[0_3px_0_rgb(0_0_0/0.18)] hover:brightness-105',
  }[props.variant],
])
</script>

<template>
  <button :type="type" :class="classes" :disabled="disabled || loading" :aria-busy="loading || undefined">
    <span
      v-if="loading"
      class="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
      aria-hidden="true"
    />
    <slot />
  </button>
</template>
