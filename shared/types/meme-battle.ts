import type { BracketView, DuelView, LibraryFilter, ScoreRow, SourceFilter } from './meme-shared'

export const ROUND_OPTIONS = [1, 3, 5] as const
export const HAND_MIN = 6
export const HAND_MAX = 10
export const PICK_SECONDS = [30, 45, 60] as const
export const VOTE_SECONDS_MIN = 10
export const VOTE_SECONDS_MAX = 20
export const THEME_MAX = 60
export const REDRAWS_PER_GAME = 2
export const REVOTE_SECONDS = 10
export const RESULT_SECONDS = 3
export const BYES_SECONDS = 5
export const ROUND_END_SECONDS = 20
export const POINTS_DUEL = 1
export const POINTS_CHAMPION = 3

export interface MemeBattleConfig extends LibraryFilter {
  rounds: number
  handSize: number
  /** Memes each player puts into the bracket per round (1 or 2). */
  picksPerRound: number
  pickSeconds: number
  voteSeconds: number
  /** Optional host theme; empty = no theme shown anywhere. */
  theme: string
}

export const DEFAULT_BATTLE_CONFIG: MemeBattleConfig = {
  rounds: 3,
  handSize: 8,
  picksPerRound: 1,
  pickSeconds: 45,
  voteSeconds: 15,
  theme: '',
  source: 'all' as SourceFilter,
  categories: [],
}

export type BattlePhase = 'pick' | 'byes' | 'duel' | 'result' | 'round-end' | 'game-end'

export interface RoundChampion {
  memeId: string
  authorId: string
  authorName: string
}

export interface MemeBattleView {
  phase: BattlePhase
  round: number
  rounds: number
  deadline: number | null
  /** Host theme, or null when none was set. */
  theme: string | null
  picksPerRound: number
  pickSeconds: number
  voteSeconds: number
  /** My hand (pick phase); never anyone else's. */
  hand: string[] | null
  myPicks: string[] | null
  redrawsLeft: number
  /** Who has picked already (no meme ids). */
  pickProgress: { playerId: string; done: boolean }[]
  bracket: BracketView | null
  duel: DuelView | null
  /** Revealed at round end: authors of this round's bracket and the champion. */
  reveal: { champion: RoundChampion | null; authors: Record<string, string> } | null
  /** Scores as of the last finished round (live scores would reveal authors). */
  scores: ScoreRow[]
  /** Game end: the meme with the most votes over the whole game. */
  memeOfNight: (RoundChampion & { votes: number }) | null
}
