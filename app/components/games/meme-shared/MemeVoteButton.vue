<script setup lang="ts">
defineProps<{ selected: boolean; disabled?: boolean; loading?: boolean }>()
const emit = defineEmits<{ vote: [] }>()
</script>

<template>
  <UiButton
    size="md"
    block
    :variant="selected ? 'primary' : 'secondary'"
    :disabled="disabled"
    :loading="loading"
    :aria-pressed="selected"
    @click="emit('vote')"
  >
    {{ selected ? '✓ Ваш голос' : 'Голосую' }}
  </UiButton>
</template>
