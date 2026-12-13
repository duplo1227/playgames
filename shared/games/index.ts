import type { GameMeta } from '../types/game'
import { codenamesMeta } from './codenames'

/** Metadata of every playable game, in landing-page order. */
export const GAME_METAS: GameMeta[] = [codenamesMeta]

export function getGameMeta(id: string): GameMeta | undefined {
  return GAME_METAS.find((g) => g.id === id)
}
