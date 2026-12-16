import type { LibraryFilter, ScoreRow, SourceFilter } from './meme-shared'

export const SITUATION_TAGS = ['тусы', 'отношения', 'друзья', 'учёба', 'работа', 'деньги', 'интернет', 'быт', 'жиза'] as const
export type SituationTag = (typeof SITUATION_TAGS)[number]

export interface Situation {
  id: number
  text: string
  tags: SituationTag[]
}

export type WhatMemeGoal = 'points' | 'rounds'
export const POINTS_TO_WIN = [5, 7, 10] as const
export const ROUND_LIMITS = [5, 8, 12] as const
export const WM_HAND_MIN = 5
export const WM_HAND_MAX = 8
export const WM_PICK_SECONDS = [30, 45, 60] as const
export const WM_VOTE_SECONDS = [20, 30, 40] as const
export const WM_REDRAWS_PER_GAME = 1
export const WM_REVEAL_SECONDS = 15
export const WM_MIN_PLAYERS = 3

export interface WhatMemeConfig extends LibraryFilter {
  goal: WhatMemeGoal
  pointsToWin: number
  roundLimit: number
  handSize: number
  pickSeconds: number
  voteSeconds: number
  /** Situation themes; empty = all. */
  tags: SituationTag[]
}

export const DEFAULT_WHAT_MEME_CONFIG: WhatMemeConfig = {
  goal: 'points',
  pointsToWin: 7,
  roundLimit: 8,
  handSize: 7,
  pickSeconds: 45,
  voteSeconds: 30,
  tags: [],
  source: 'all' as SourceFilter,
  categories: [],
}

export type WhatMemePhase = 'pick' | 'vote' | 'reveal' | 'game-end'

/** A played meme during voting: anonymous; `mine` only marks the viewer's own. */
export interface WhatMemeEntry {
  memeId: string
  mine: boolean
}

/** A played meme after the reveal. */
export interface WhatMemeResult {
  memeId: string
  authorId: string
  authorName: string
  votes: number
  winner: boolean
}

export interface WhatMemeView {
  phase: WhatMemePhase
  round: number
  goal: WhatMemeGoal
  pointsToWin: number
  roundLimit: number
  deadline: number | null
  pickSeconds: number
  voteSeconds: number
  situation: string
  /** My hand during the pick; never anyone else's. */
  hand: string[] | null
  myPick: string | null
  redrawsLeft: number
  pickProgress: { playerId: string; done: boolean }[]
  /** Vote phase: shuffled, anonymous. */
  entries: WhatMemeEntry[] | null
  myVote: string | null
  canVote: boolean
  voted: number
  voters: number
  /** Reveal / game end: who played what and how many votes it got. */
  results: WhatMemeResult[] | null
  scores: ScoreRow[]
  /** Game end: player ids with the top score. */
  winners: string[] | null
}
