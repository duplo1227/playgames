import type { GameMeta } from '../types/game'
import { codenamesMeta } from './codenames'
import { guessPriceMeta } from './guess-price'
import { truthOrDareMeta } from './truth-or-dare'
import { memeBattleMeta } from './meme-battle'
import { whatMemeMeta } from './what-meme'

/** Metadata of every playable game, in landing-page order. */
export const GAME_METAS: GameMeta[] = [codenamesMeta, memeBattleMeta, whatMemeMeta, guessPriceMeta, truthOrDareMeta]

export function getGameMeta(id: string): GameMeta | undefined {
  return GAME_METAS.find((g) => g.id === id)
}
