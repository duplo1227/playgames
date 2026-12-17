import type { ScoreRow } from './meme-shared'

export type TodCardType = 'truth' | 'dare' | 'penalty'
export type TodAudience = 'all' | 'couples'
export type TodLevel = 'light' | 'hot'
/** «Вживую» / «По видеосвязи». */
export type TodMode = 'live' | 'video'
/** What the active player picks. */
export type TodChoice = 'truth' | 'dare'

/** One card of content/truth-or-dare/cards.json. */
export interface TodCard {
  id: string
  type: TodCardType
  audience: TodAudience
  level: TodLevel
  /** Needs the players in one room: left out «По видеосвязи». */
  offline: boolean
  text: string
  /** Score change when this penalty is drawn (e.g. «Минус 2 очка»). */
  points?: number
}

/** Round limits; 0 = без лимита (the host ends the game). */
export const TOD_ROUNDS = [10, 20, 30, 0] as const
export const TOD_SKIPS = [0, 1, 2] as const
export const TOD_MODES = ['live', 'video'] as const
/** 'light' = «Лайт», 'hot' = «Лайт + Огонь 🔥». */
export const TOD_LEVELS = ['light', 'hot'] as const
export const TOD_MIN_PLAYERS = 2
export const TOD_MAX_PLAYERS = 12
/** How long the bottle spins before the active player may choose. */
export const TOD_SPIN_MS = 3500
/** Time the others have to vote on «Сделал(а)». */
export const TOD_VOTE_SECONDS = 10
/** Chance that a player in a couple gets a couples card (when one is left). */
export const TOD_COUPLES_CHANCE = 0.3
export const TOD_POINTS: Record<TodChoice, number> = { truth: 1, dare: 2 }

export interface CoupleRequest {
  from: string
  to: string
}

export interface TruthOrDareConfig {
  mode: TodMode
  level: TodLevel
  rounds: number
  skips: number
  /** Confirmed couples (player ids). A player is in at most one. */
  couples: [string, string][]
  /** Pending «Мы пара» requests, waiting for `to` to confirm. One outgoing per player. */
  requests: CoupleRequest[]
}

export const DEFAULT_TRUTH_OR_DARE_CONFIG: TruthOrDareConfig = {
  mode: 'live',
  level: 'light',
  rounds: 20,
  skips: 1,
  couples: [],
  requests: [],
}

/**
 * spin → choose → card → (vote → [penalty]) | penalty → spin of the next round … → game-end.
 */
export type TodPhase = 'spin' | 'choose' | 'card' | 'vote' | 'penalty' | 'game-end'

/** A card as the table sees it: partner / neighbour names already filled in. */
export interface TodCardView {
  id: string
  type: TodCardType
  level: TodLevel
  text: string
  couples: boolean
  /** Name of the active player's partner on a couples card. */
  partnerName: string | null
  points: number | null
}

export type TodOutcome = 'done' | 'penalty' | 'skipped'

/** How the previous turn ended (shown while the bottle spins). */
export interface TodLastTurn {
  playerId: string
  name: string
  outcome: TodOutcome
  points: number
}

export interface TodStats {
  truths: number
  dares: number
  penalties: number
}

export interface TodTitle {
  key: 'brave' | 'honest' | 'refuser'
  title: string
  playerIds: string[]
  value: number
}

export interface TruthOrDareView {
  phase: TodPhase
  /** 1-based. */
  round: number
  /** 0 = без лимита. */
  totalRounds: number
  mode: TodMode
  level: TodLevel
  /** Seats around the bottle, in room order. */
  ring: { playerId: string; name: string }[]
  activeId: string | null
  /** Grows with every spin, so the client restarts the animation. */
  spinNo: number
  deadline: number | null
  choice: TodChoice | null
  card: TodCardView | null
  penalty: TodCardView | null
  skipsPerPlayer: number
  /** Skips the active player has left. */
  skipsLeft: number
  votes: { yes: number; no: number; voters: string[] } | null
  myVote: boolean | null
  last: TodLastTurn | null
  scores: ScoreRow[]
  stats: Record<string, TodStats>
  couples: [string, string][]
  /** Game end only. */
  titles: TodTitle[] | null
}
