import type { GameMeta } from '../../types/game'
import { GP_MAX_PLAYERS, GP_MIN_PLAYERS } from '../../types/guess-price'

export const guessPriceMeta: GameMeta = {
  id: 'guess-price',
  name: 'Угадай цену',
  description: 'Сколько стоит кирпич Supreme или МКС? Назовите цену втайне — ближайший получает очко.',
  minPlayers: GP_MIN_PLAYERS,
  maxPlayers: GP_MAX_PLAYERS,
  accent: '#16a34a',
  icon: '💸',
}

/** Category emoji for chips and the item card. */
export const CATEGORY_ICON: Record<string, string> = {
  рекорды: '🏆',
  роскошь: '💎',
  дичь: '🤪',
  повседневное: '🛒',
}
