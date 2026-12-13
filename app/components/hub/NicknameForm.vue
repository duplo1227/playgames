<script setup lang="ts">
const props = defineProps<{ submitLabel: string; loading?: boolean; initial?: string }>()
const emit = defineEmits<{ submit: [name: string] }>()
const { saved, save, validate } = useNickname()
const name = ref(props.initial ?? saved())
const touched = ref(false)
const error = computed(() => (touched.value ? validate(name.value) : null))
const input = ref<HTMLInputElement>()
onMounted(() => input.value?.focus())

function submit() {
  touched.value = true
  if (validate(name.value)) return
  const clean = name.value.replace(/\s+/g, ' ').trim()
  save(clean)
  emit('submit', clean)
}
</script>

<template>
  <form class="flex flex-col gap-3" @submit.prevent="submit">
    <label class="flex flex-col gap-1.5">
      <span class="text-sm font-bold text-muted">Ваше имя</span>
      <input
        ref="input"
        v-model="name"
        name="nickname"
        maxlength="20"
        autocomplete="nickname"
        placeholder="Например, Аня"
        class="h-12 rounded-2xl border-2 border-line bg-paper/60 px-4 text-lg font-bold outline-none transition focus:border-brand focus:bg-white"
        :aria-invalid="!!error"
        @blur="touched = name.length > 0"
      />
      <span v-if="error" class="text-sm font-bold text-team-red">{{ error }}</span>
    </label>
    <UiButton type="submit" size="lg" :loading="loading" block>{{ submitLabel }}</UiButton>
  </form>
</template>
