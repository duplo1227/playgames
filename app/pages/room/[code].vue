<script setup lang="ts">
import { normalizeCode } from '#shared/types/hub'
import { getClientGame, type GameApi } from '~/games'

const route = useRoute()
const code = computed(() => normalizeCode(route.params.code))
const hub = useHub()
const { push } = useToasts()
const { room, connected } = hub

type Stage = 'connecting' | 'need-name' | 'error' | 'in-room'
const stage = ref<Stage>('connecting')
const error = ref('')
const joining = ref(false)

const game = computed(() => (room.value ? getClientGame(room.value.gameId) : undefined))
const me = computed(() => room.value?.players.find((p) => p.id === room.value!.meId))
const isHost = computed(() => !!room.value && room.value.hostId === room.value.meId)

useHead({ title: () => (game.value ? `${game.value.meta.name} · ${code.value}` : `Комната ${code.value}`) })

async function enter(name?: string) {
  joining.value = true
  const res = await hub.join(code.value, name)
  joining.value = false
  if (res === 'ok') stage.value = 'in-room'
  else if (res === 'need-name') stage.value = 'need-name'
  else if (name && res !== 'Комната не найдена') {
    // e.g. the nickname is taken by an online player: let them pick another.
    push(res, 'error')
    stage.value = 'need-name'
  } else {
    error.value = res
    stage.value = 'error'
  }
}
onMounted(() => enter())
onBeforeUnmount(() => hub.forget())

watch(hub.lostRoom, (msg) => {
  if (msg) {
    error.value = msg
    stage.value = 'error'
  }
})

const api: GameApi = {
  config: (action) => hub.run('lobby:config', { action }),
  action: (action) => hub.run('game:action', { action }),
  restart: () => hub.run('game:restart'),
  toLobby: () => hub.run('game:to-lobby'),
}

// Header menu actions
const renameOpen = ref(false)
const leaveOpen = ref(false)
async function rename(name: string) {
  if (await hub.run('player:rename', { name })) renameOpen.value = false
}
</script>

<template>
  <main class="mx-auto flex max-w-6xl flex-col gap-4 px-3 pb-10 pt-3 sm:px-4 sm:pt-5" :style="game ? { '--accent': game.meta.accent } : {}">
    <template v-if="stage === 'in-room' && room && me">
      <RoomHeader
        :room="room"
        :game-name="game?.meta.name ?? ''"
        :is-host="isHost"
        @rename="renameOpen = true"
        @leave="leaveOpen = true"
        @restart="api.restart()"
        @lobby="api.toLobby()"
      />

      <div v-if="!connected" class="rounded-2xl bg-[#f4b740] px-4 py-2 text-center font-bold" role="status">
        Связь потеряна — переподключаемся…
      </div>

      <LobbyView v-if="room.status === 'lobby'" :room="room" :me="me" :is-host="isHost" :api="api" />
      <component :is="game.Board" v-else-if="game" :room="room" :me="me" :is-host="isHost" :api="api" />

      <UiModal v-model="renameOpen" title="Сменить имя">
        <NicknameForm :initial="me.name" submit-label="Сохранить" @submit="rename" />
      </UiModal>
      <UiModal v-model="leaveOpen" title="Выйти из комнаты?">
        <p class="mb-5 font-semibold text-muted">
          Ваше место освободится.<template v-if="isHost"> Права ведущего перейдут следующему игроку.</template>
        </p>
        <div class="flex gap-2">
          <UiButton variant="secondary" block @click="leaveOpen = false">Остаться</UiButton>
          <UiButton variant="danger" block data-testid="confirm-leave" @click="hub.leave()">Выйти</UiButton>
        </div>
      </UiModal>
    </template>

    <div v-else class="mx-auto mt-8 w-full max-w-md sm:mt-16">
      <div class="mb-6 text-center"><AppLogo /></div>
      <UiCard v-if="stage === 'need-name'">
        <h1 class="mb-1 text-2xl font-black">Вход в комнату</h1>
        <p class="mb-4 font-semibold text-muted">
          Код <span class="font-mono font-black tracking-widest text-ink">{{ code }}</span>
        </p>
        <NicknameForm submit-label="Войти" :loading="joining" @submit="enter" />
      </UiCard>
      <UiCard v-else-if="stage === 'error'">
        <h1 class="mb-2 text-2xl font-black">{{ error }}</h1>
        <p class="mb-4 font-semibold text-muted">Возможно, комната закрылась или код набран с ошибкой.</p>
        <UiButton block @click="navigateTo('/')">На главную</UiButton>
      </UiCard>
      <div v-else class="flex justify-center py-10" role="status" aria-label="Подключение">
        <span class="size-10 animate-spin rounded-full border-4 border-brand border-t-transparent" />
      </div>
    </div>
  </main>
</template>
