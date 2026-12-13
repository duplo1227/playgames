import type { Component } from 'vue'
import type { GameMeta } from '#shared/types/game'
import type { PublicPlayer, RoomView } from '#shared/types/hub'
import { GAME_METAS } from '#shared/games'
import CodenamesLobby from '~/components/games/codenames/CodenamesLobby.vue'
import CodenamesBoard from '~/components/games/codenames/CodenamesBoard.vue'

/** What the hub hands to a game's lobby-settings and board components. */
export interface GameApi {
  /** Lobby settings change (game-specific action). */
  config(action: unknown): Promise<boolean>
  /** In-game action. */
  action(action: unknown): Promise<boolean>
  restart(): Promise<boolean>
  toLobby(): Promise<boolean>
}

export interface GameComponentProps {
  room: RoomView
  me: PublicPlayer
  isHost: boolean
  api: GameApi
}

export interface ClientGame {
  meta: GameMeta
  Lobby: Component
  Board: Component
}

const COMPONENTS: Record<string, Pick<ClientGame, 'Lobby' | 'Board'>> = {
  codenames: { Lobby: CodenamesLobby, Board: CodenamesBoard },
}

export const CLIENT_GAMES: ClientGame[] = GAME_METAS.flatMap((meta) => {
  const c = COMPONENTS[meta.id]
  return c ? [{ meta, ...c }] : []
})

export const getClientGame = (id: string) => CLIENT_GAMES.find((g) => g.meta.id === id)
