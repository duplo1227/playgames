import type { Component } from 'vue'
import type { GameMeta } from '#shared/types/game'
import type { PublicPlayer, RoomView } from '#shared/types/hub'
import { GAME_METAS } from '#shared/games'
import CodenamesLobby from '~/components/games/codenames/CodenamesLobby.vue'
import CodenamesBoard from '~/components/games/codenames/CodenamesBoard.vue'
import MemeBattleLobby from '~/components/games/meme-battle/MemeBattleLobby.vue'
import MemeBattleBoard from '~/components/games/meme-battle/MemeBattleBoard.vue'
import WhatMemeLobby from '~/components/games/what-meme/WhatMemeLobby.vue'
import WhatMemeBoard from '~/components/games/what-meme/WhatMemeBoard.vue'
import GuessPriceLobby from '~/components/games/guess-price/GuessPriceLobby.vue'
import GuessPriceBoard from '~/components/games/guess-price/GuessPriceBoard.vue'
import TruthOrDareLobby from '~/components/games/truth-or-dare/TruthOrDareLobby.vue'
import TruthOrDareBoard from '~/components/games/truth-or-dare/TruthOrDareBoard.vue'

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
  'meme-battle': { Lobby: MemeBattleLobby, Board: MemeBattleBoard },
  'what-meme': { Lobby: WhatMemeLobby, Board: WhatMemeBoard },
  'guess-price': { Lobby: GuessPriceLobby, Board: GuessPriceBoard },
  'truth-or-dare': { Lobby: TruthOrDareLobby, Board: TruthOrDareBoard },
}

export const CLIENT_GAMES: ClientGame[] = GAME_METAS.flatMap((meta) => {
  const c = COMPONENTS[meta.id]
  return c ? [{ meta, ...c }] : []
})

export const getClientGame = (id: string) => CLIENT_GAMES.find((g) => g.meta.id === id)
