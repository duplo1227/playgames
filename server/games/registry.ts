import type { AnyGameModule } from '../../shared/types/game'
import { codenames } from './codenames/logic'

/**
 * Every game the hub can host. To add a game: write its module,
 * add its metadata to shared/games, its Vue components to
 * app/components/games, and list it here and in app/games.ts.
 */
const GAMES: AnyGameModule[] = [codenames]

export const gameRegistry = new Map<string, AnyGameModule>(GAMES.map((g) => [g.id, g]))

export function getGame(id: string): AnyGameModule | undefined {
  return gameRegistry.get(id)
}
