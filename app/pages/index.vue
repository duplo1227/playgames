<script setup lang="ts">
import { CODE_LENGTH, normalizeCode } from '#shared/types/hub'
import type { GameMeta } from '#shared/types/game'
import { CLIENT_GAMES } from '~/games'

useHead({ title: 'PlayGames — игры для компании' })

const hub = useHub()
const creating = ref<GameMeta | null>(null)
const busy = ref(false)
const modalOpen = computed({
  get: () => creating.value !== null,
  set: (v) => {
    if (!v) creating.value = null
  },
})

const soon = [
  { name: 'Ассоциации', icon: '💡', description: 'Объясни слово, не называя его' },
  { name: 'Детектор лжи', icon: '🤥', description: 'Два факта правдивы, один — нет' },
]

async function create(name: string) {
  if (!creating.value) return
  busy.value = true
  const code = await hub.create(creating.value.id, name)
  busy.value = false
  if (code) await navigateTo(`/room/${code}`)
}

const code = ref('')
const codeValid = computed(() => normalizeCode(code.value).length === CODE_LENGTH)
function joinByCode() {
  if (codeValid.value) navigateTo(`/room/${normalizeCode(code.value)}`)
}
</script>

<template>
  <main class="mx-auto flex max-w-5xl flex-col gap-10 px-4 pb-16 pt-6 sm:pt-10">
    <header class="flex items-center justify-between">
      <AppLogo />
    </header>

    <section class="grid items-center gap-8 md:grid-cols-[1.2fr_1fr]">
      <div>
        <h1 class="text-4xl font-black leading-[1.05] tracking-tight sm:text-5xl">
          Игры для компании<br /><span class="text-brand">прямо в браузере</span>
        </h1>
        <p class="mt-4 max-w-md text-lg font-semibold text-muted">
          Создайте комнату, отправьте друзьям ссылку и играйте с любых устройств. Без регистрации.
        </p>
      </div>

      <UiCard>
        <form class="flex flex-col gap-3" @submit.prevent="joinByCode">
          <label for="join-code" class="text-sm font-extrabold text-muted">Есть код комнаты?</label>
          <div class="flex gap-2">
            <input
              id="join-code"
              v-model="code"
              :maxlength="CODE_LENGTH"
              autocapitalize="characters"
              autocomplete="off"
              spellcheck="false"
              placeholder="ABCDE"
              class="h-12 w-full min-w-0 rounded-2xl border-2 border-line bg-paper/60 px-4 text-center font-mono text-2xl font-black uppercase tracking-[0.3em] outline-none transition focus:border-brand focus:bg-white"
            />
            <UiButton type="submit" size="lg" :disabled="!codeValid">Войти</UiButton>
          </div>
        </form>
      </UiCard>
    </section>

    <section>
      <h2 class="mb-4 text-2xl font-black">Выберите игру</h2>
      <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <button
          v-for="g in CLIENT_GAMES"
          :key="g.meta.id"
          class="group relative flex flex-col overflow-hidden rounded-[22px] bg-white text-left shadow-soft ring-1 ring-line/70 transition hover:-translate-y-1 hover:shadow-pop"
          :style="{ '--accent': g.meta.accent }"
          :data-testid="`game-${g.meta.id}`"
          @click="creating = g.meta"
        >
          <div class="relative grid h-36 place-items-center overflow-hidden bg-[var(--accent)]">
            <div class="absolute inset-0 grid grid-cols-5 gap-1.5 p-3 opacity-25">
              <span v-for="i in 15" :key="i" class="rounded-md" :class="i % 3 === 0 ? 'bg-[#2f74e0]' : i % 4 === 0 ? 'bg-ink' : 'bg-white'" />
            </div>
            <span class="relative text-6xl drop-shadow transition group-hover:scale-110">{{ g.meta.icon }}</span>
          </div>
          <div class="flex flex-1 flex-col gap-2 p-5">
            <h3 class="text-xl font-black">{{ g.meta.name }}</h3>
            <p class="flex-1 font-semibold text-muted">{{ g.meta.description }}</p>
            <div class="mt-2 flex items-center justify-between">
              <span class="text-sm font-bold text-muted">👥 {{ g.meta.minPlayers }}–{{ g.meta.maxPlayers }} игроков</span>
              <span class="rounded-xl bg-[var(--accent)] px-3 py-1.5 text-sm font-extrabold text-white">Создать комнату</span>
            </div>
          </div>
        </button>

        <div
          v-for="s in soon"
          :key="s.name"
          class="flex flex-col overflow-hidden rounded-[22px] bg-white/50 ring-1 ring-line/70"
          aria-disabled="true"
        >
          <div class="grid h-36 place-items-center bg-paper-2/70 text-5xl opacity-50 grayscale">{{ s.icon }}</div>
          <div class="flex flex-1 flex-col gap-2 p-5 opacity-60">
            <h3 class="text-xl font-black">{{ s.name }}</h3>
            <p class="flex-1 font-semibold text-muted">{{ s.description }}</p>
            <span class="mt-2 self-start rounded-xl bg-ink/10 px-3 py-1.5 text-sm font-extrabold text-muted">Скоро</span>
          </div>
        </div>
      </div>
    </section>

    <UiModal v-model="modalOpen" :title="creating ? `Новая комната: ${creating.name}` : ''">
      <div v-if="creating" :style="{ '--accent': creating.accent }">
        <NicknameForm submit-label="Создать комнату" :loading="busy" @submit="create" />
      </div>
    </UiModal>
  </main>
</template>
