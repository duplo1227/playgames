<script setup lang="ts">
import type { PublicPlayer, RoomView } from '#shared/types/hub'
import { CLIENT_GAMES, getClientGame, type GameApi } from '~/games'

const props = defineProps<{ room: RoomView; me: PublicPlayer; isHost: boolean; api: GameApi }>()
const hub = useHub()
const game = computed(() => getClientGame(props.room.gameId))
const starting = ref(false)
const host = computed(() => props.room.players.find((p) => p.isHost))

async function start() {
  starting.value = true
  await hub.run('game:start')
  starting.value = false
}
</script>

<template>
  <div class="grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
    <div class="flex min-w-0 flex-col gap-4">
      <UiCard v-if="isHost && CLIENT_GAMES.length > 1">
        <h2 class="mb-3 text-lg font-black">Игра</h2>
        <div class="flex flex-wrap gap-2">
          <button
            v-for="g in CLIENT_GAMES"
            :key="g.meta.id"
            class="rounded-2xl px-4 py-2 font-extrabold ring-2 transition"
            :class="g.meta.id === room.gameId ? 'bg-[var(--accent)] text-white ring-transparent' : 'bg-white ring-line'"
            :style="{ '--accent': g.meta.accent }"
            @click="hub.run('lobby:select-game', { gameId: g.meta.id })"
          >
            {{ g.meta.icon }} {{ g.meta.name }}
          </button>
        </div>
      </UiCard>

      <component :is="game.Lobby" v-if="game" :room="room" :me="me" :is-host="isHost" :api="api" />

      <UiCard>
        <div class="flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
          <p class="flex-1 font-bold" :class="room.startError ? 'text-muted' : 'text-[#2f9e6e]'" data-testid="start-status">
            {{ room.startError ?? 'Все готовы — можно начинать!' }}
          </p>
          <UiButton
            v-if="isHost"
            size="lg"
            :disabled="!!room.startError"
            :loading="starting"
            data-testid="start-game"
            @click="start"
          >
            Начать игру
          </UiButton>
          <p v-else class="font-bold text-muted">Игру начнёт ведущий{{ host ? ` — ${host.name}` : '' }}</p>
        </div>
      </UiCard>
    </div>

    <div class="flex min-w-0 flex-col gap-4">
      <InviteBox :code="room.code" />
      <UiCard>
        <h2 class="mb-2 text-lg font-black">Игроки · {{ room.players.length }}</h2>
        <PlayerList :players="room.players" :me-id="room.meId" :can-kick="isHost" @kick="(playerId) => hub.run('player:kick', { playerId })" />
      </UiCard>
    </div>
  </div>
</template>
