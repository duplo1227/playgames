import type { AnyGameModule } from '../../shared/types/game'
import { codenames } from './codenames/logic'
import { getPriceItems } from './guess-price/items'
import { createGuessPrice } from './guess-price/logic'
import { createMemeBattle } from './meme-battle/logic'
import { getLibrary } from './meme-shared/libraryStore'
import { createWhatMeme } from './what-meme/logic'

/**
 * Every game the hub can host. To add a game: write its module,
 * add its metadata to shared/games, its Vue components to
 * app/components/games, and list it here and in app/games.ts.
 */
const GAMES: AnyGameModule[] = [codenames, createMemeBattle(getLibrary), createWhatMeme(getLibrary), createGuessPrice(getPriceItems)]

export const gameRegistry = new Map<string, AnyGameModule>(GAMES.map((g) => [g.id, g]))

export function getGame(id: string): AnyGameModule | undefined {
  return gameRegistry.get(id)
}
