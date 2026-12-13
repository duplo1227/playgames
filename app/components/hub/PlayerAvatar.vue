<script setup lang="ts">
const props = withDefaults(defineProps<{ name: string; color: number; size?: number; offline?: boolean }>(), { size: 36 })
const style = computed(() => ({
  width: `${props.size}px`,
  height: `${props.size}px`,
  fontSize: `${Math.round(props.size * 0.4)}px`,
  background: avatarColor(props.color),
}))
</script>

<template>
  <span
    class="relative inline-grid shrink-0 place-items-center rounded-full font-black text-white shadow-[inset_0_-3px_0_rgb(0_0_0/0.15)]"
    :class="offline && 'opacity-40 grayscale'"
    :style="style"
    aria-hidden="true"
  >
    {{ initials(name) }}
  </span>
</template>
