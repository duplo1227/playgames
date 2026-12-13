<script setup lang="ts">
import QRCode from 'qrcode'

const props = defineProps<{ code: string }>()
const { push } = useToasts()
const link = computed(() => `${window.location.origin}/room/${props.code}`)
const qr = ref('')
watchEffect(async () => {
  qr.value = await QRCode.toDataURL(link.value, { margin: 1, width: 220, color: { dark: '#2d241c', light: '#ffffff' } })
})

async function copy(text: string, what: string) {
  push((await copyText(text)) ? `${what} скопирован${what === 'Код' ? '' : 'а'}` : 'Не удалось скопировать', 'success')
}
</script>

<template>
  <UiCard>
    <div class="flex flex-col gap-4 sm:flex-row sm:items-center">
      <div class="flex-1">
        <p class="text-sm font-extrabold text-muted">Код комнаты</p>
        <p class="font-mono text-4xl font-black tracking-[0.25em]" data-testid="room-code">{{ code }}</p>
        <div class="mt-3 flex flex-wrap gap-2">
          <UiButton size="sm" class="whitespace-nowrap" @click="copy(link, 'Ссылка')">🔗 Копировать ссылку</UiButton>
          <UiButton size="sm" variant="secondary" class="whitespace-nowrap" @click="copy(code, 'Код')">Копировать код</UiButton>
        </div>
      </div>
      <img
        v-if="qr"
        :src="qr"
        alt="QR-код со ссылкой на комнату"
        class="size-28 self-center rounded-xl ring-1 ring-line sm:size-32"
      />
    </div>
  </UiCard>
</template>
