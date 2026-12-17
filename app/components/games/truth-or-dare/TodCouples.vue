<script setup lang="ts">
import type { TruthOrDareConfig } from '#shared/types/truth-or-dare'
import type { GameComponentProps } from '~/games'

/** «Мы пара»: request → the other player confirms. Couples get couples cards. */
const props = defineProps<GameComponentProps>()
const config = computed(() => props.room.config as TruthOrDareConfig)
const nameOf = (id: string) => props.room.players.find((p) => p.id === id)?.name ?? 'Игрок'
const colorOf = (id: string) => props.room.players.find((p) => p.id === id)?.color ?? 0

const inCouple = (id: string) => config.value.couples.some(([a, b]) => a === id || b === id)
const myPartner = computed(() => {
  const c = config.value.couples.find(([a, b]) => a === props.me.id || b === props.me.id)
  return c ? (c[0] === props.me.id ? c[1] : c[0]) : null
})
const outgoing = computed(() => config.value.requests.find((r) => r.from === props.me.id) ?? null)
const incoming = computed(() => config.value.requests.filter((r) => r.to === props.me.id))
const candidates = computed(() => props.room.players.filter((p) => p.id !== props.me.id && !inCouple(p.id)))

const picking = ref(false)
const send = (action: Record<string, unknown>) => props.api.config(action)
async function request(playerId: string) {
  if (await send({ type: 'couple-request', playerId })) picking.value = false
}
</script>

<template>
  <UiCard data-testid="tod-couples">
    <h2 class="text-lg font-black">Пары 💞</h2>
    <p class="mb-3 text-sm font-semibold text-muted">
      Пары получают особые карточки — с именем партнёра. Нажмите «Мы пара» и выберите, с кем; второй игрок подтверждает.
    </p>

    <ul v-if="config.couples.length" class="mb-3 flex flex-col gap-1.5">
      <li
        v-for="[a, b] in config.couples"
        :key="a + b"
        class="flex items-center gap-2 rounded-2xl bg-[#fdf0fb] px-3 py-2 ring-1 ring-[#f3c6ee]"
        data-testid="tod-couple"
      >
        <PlayerAvatar :name="nameOf(a)" :color="colorOf(a)" :size="28" />
        <PlayerAvatar :name="nameOf(b)" :color="colorOf(b)" :size="28" class="-ml-3 ring-2 ring-white rounded-full" />
        <span class="min-w-0 flex-1 truncate font-extrabold">💞 {{ nameOf(a) }} и {{ nameOf(b) }}</span>
        <button
          v-if="isHost && a !== me.id && b !== me.id"
          class="h-8 w-8 rounded-xl text-sm font-extrabold text-muted hover:bg-ink/5 hover:text-team-red"
          :aria-label="`Разлучить ${nameOf(a)} и ${nameOf(b)}`"
          @click="send({ type: 'couple-unlink', playerId: a })"
        >
          ✕
        </button>
      </li>
    </ul>

    <div
      v-for="r in incoming"
      :key="r.from"
      class="mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-[#fff1d6] px-3 py-2"
      data-testid="tod-incoming"
    >
      <span class="min-w-0 flex-1 font-extrabold">{{ nameOf(r.from) }} говорит, что вы пара 💞</span>
      <UiButton size="sm" data-testid="tod-accept" @click="send({ type: 'couple-accept', playerId: r.from })">Подтвердить</UiButton>
      <UiButton size="sm" variant="secondary" @click="send({ type: 'couple-decline', playerId: r.from })">Нет</UiButton>
    </div>

    <div v-if="myPartner" class="flex flex-wrap items-center gap-2">
      <span class="flex-1 font-bold">Вы в паре с {{ nameOf(myPartner) }}</span>
      <UiButton size="sm" variant="secondary" data-testid="tod-unlink" @click="send({ type: 'couple-unlink' })">Мы не пара</UiButton>
    </div>
    <div v-else-if="outgoing" class="flex flex-wrap items-center gap-2" data-testid="tod-outgoing">
      <span class="flex-1 font-bold text-muted">Ждём, когда {{ nameOf(outgoing.to) }} подтвердит…</span>
      <UiButton size="sm" variant="secondary" @click="send({ type: 'couple-cancel' })">Отменить</UiButton>
    </div>
    <template v-else>
      <UiButton v-if="!picking" variant="secondary" :disabled="!candidates.length" data-testid="tod-we-are-couple" @click="picking = true">
        💞 Мы пара
      </UiButton>
      <div v-else>
        <p class="mb-2 text-sm font-extrabold text-muted">С кем вы пара?</p>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="p in candidates"
            :key="p.id"
            class="flex h-10 items-center gap-2 rounded-full bg-white pl-1 pr-3.5 font-extrabold ring-2 ring-line transition hover:ring-[var(--accent)]/50"
            :data-testid="`tod-pick-${p.id}`"
            @click="request(p.id)"
          >
            <PlayerAvatar :name="p.name" :color="p.color" :size="30" />
            {{ p.name }}
          </button>
          <UiButton size="sm" variant="ghost" @click="picking = false">Отмена</UiButton>
        </div>
      </div>
    </template>
  </UiCard>
</template>
