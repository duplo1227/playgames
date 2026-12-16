import type { ScoreRow } from '../../../shared/types/meme-shared'

/** Scoreboard rows, best first; includes everyone with a score or present. */
export function scoreRows(
  scores: Record<string, number>,
  names: Record<string, string>,
  present: readonly string[] = [],
): ScoreRow[] {
  const ids = new Set([...Object.keys(scores), ...present])
  return [...ids]
    .map((playerId) => ({ playerId, name: names[playerId] ?? 'Игрок', score: scores[playerId] ?? 0 }))
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'ru'))
}

export function addPoints(scores: Record<string, number>, playerId: string, points: number) {
  scores[playerId] = (scores[playerId] ?? 0) + points
}
