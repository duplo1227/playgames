import type { GameMeta } from '../../types/game'
import { WM_MIN_PLAYERS } from '../../types/what-meme'

export const whatMemeMeta: GameMeta = {
  id: 'what-meme',
  name: 'Что за мем?',
  description: 'Ситуация на столе — подберите к ней мем из своей руки. Самый смешной ответ получает голоса!',
  minPlayers: WM_MIN_PLAYERS,
  maxPlayers: 12,
  accent: '#7c5cff',
  icon: '🤔',
}
