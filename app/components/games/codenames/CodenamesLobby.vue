<script setup lang="ts">
import type { CodenamesConfig, Role, Team } from '#shared/types/codenames'
import { TEAM_LABEL } from '#shared/types/codenames'
import type { GameComponentProps } from '~/games'

const props = defineProps<GameComponentProps>()
const config = computed(() => props.room.config as CodenamesConfig)
const mySeat = computed(() => config.value.seats[props.me.id])
const busy = ref(false)

const TEAMS: Team[] = ['red', 'blue']
function members(team: Team, role: Role) {
  return props.room.players.filter((p) => {
    const s = config.value.seats[p.id]
    return s?.team === team && s.role === role
  })
}

async function sit(team: Team, role: Role) {
  if (busy.value) return
  busy.value = true
  await props.api.config({ type: 'set-seat', team, role })
  busy.value = false
}
</script>

<template>
  <UiCard>
    <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h2 class="text-lg font-black">Команды</h2>
        <p class="text-sm font-semibold text-muted">В каждой команде — один капитан и хотя бы один агент.</p>
      </div>
      <UiButton v-if="isHost" variant="secondary" size="sm" :disabled="busy" @click="api.config({ type: 'shuffle' })">
        🔀 Перемешать команды
      </UiButton>
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      <div
        v-for="team in TEAMS"
        :key="team"
        class="rounded-2xl p-3 ring-2"
        :class="team === 'red' ? 'bg-team-red/8 ring-team-red/25' : 'bg-team-blue/8 ring-team-blue/25'"
        :data-testid="`team-${team}`"
      >
        <h3 class="mb-3 flex items-center gap-2 text-lg font-black" :class="team === 'red' ? 'text-team-red' : 'text-team-blue'">
          <span aria-hidden="true">{{ team === 'red' ? '★' : '◆' }}</span> {{ TEAM_LABEL[team] }}
        </h3>

        <p class="mb-1 text-xs font-extrabold uppercase tracking-wide text-muted">Капитан</p>
        <div class="mb-3 min-h-12">
          <div v-for="p in members(team, 'spymaster')" :key="p.id" class="flex items-center gap-2 rounded-xl bg-white px-2 py-1.5 shadow-soft">
            <PlayerAvatar :name="p.name" :color="p.color" :size="30" :offline="!p.connected" />
            <span class="truncate font-bold">{{ p.name }}<span v-if="p.id === me.id" class="text-muted"> (вы)</span></span>
            <span class="ml-auto" aria-hidden="true">🎩</span>
          </div>
          <button
            v-if="members(team, 'spymaster').length === 0"
            class="flex h-12 w-full items-center justify-center rounded-xl border-2 border-dashed font-extrabold transition disabled:opacity-50"
            :class="team === 'red' ? 'border-team-red/40 text-team-red hover:bg-team-red/10' : 'border-team-blue/40 text-team-blue hover:bg-team-blue/10'"
            :disabled="busy"
            :data-testid="`seat-${team}-spymaster`"
            @click="sit(team, 'spymaster')"
          >
            Стать капитаном
          </button>
        </div>

        <p class="mb-1 text-xs font-extrabold uppercase tracking-wide text-muted">Агенты</p>
        <ul class="mb-3 flex flex-col gap-1.5">
          <li v-for="p in members(team, 'operative')" :key="p.id" class="flex items-center gap-2 rounded-xl bg-white/70 px-2 py-1.5">
            <PlayerAvatar :name="p.name" :color="p.color" :size="30" :offline="!p.connected" />
            <span class="truncate font-bold">{{ p.name }}<span v-if="p.id === me.id" class="text-muted"> (вы)</span></span>
          </li>
          <li v-if="members(team, 'operative').length === 0" class="px-2 py-1.5 text-sm font-semibold text-muted">Пока никого</li>
        </ul>

        <UiButton
          v-if="!(mySeat?.team === team && mySeat.role === 'operative')"
          size="sm"
          block
          :variant="team === 'red' ? 'danger' : 'primary'"
          :style="team === 'blue' ? { '--accent': 'var(--color-team-blue)' } : {}"
          :disabled="busy"
          :data-testid="`seat-${team}-operative`"
          @click="sit(team, 'operative')"
        >
          Играть агентом за {{ team === 'red' ? 'красных' : 'синих' }}
        </UiButton>
      </div>
    </div>
  </UiCard>
</template>
