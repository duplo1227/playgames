import type { GameMeta } from '../../types/game'
import { TOD_MAX_PLAYERS, TOD_MIN_PLAYERS } from '../../types/truth-or-dare'

export const truthOrDareMeta: GameMeta = {
  id: 'truth-or-dare',
  name: 'Правда или действие',
  description: 'Бутылочка выбирает игрока, игрок — правду или действие. Для друзей и пар, вживую или по видеосвязи.',
  minPlayers: TOD_MIN_PLAYERS,
  maxPlayers: TOD_MAX_PLAYERS,
  accent: '#c026d3',
  icon: '🍾',
}
