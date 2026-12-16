import type { ScoreRow } from './meme-shared'

export const PRICE_CATEGORIES = ['рекорды', 'роскошь', 'дичь', 'повседневное'] as const
export type PriceCategory = (typeof PRICE_CATEGORIES)[number]

/** Items per game; the highest total after the last one wins. */
export const GP_ROUNDS = [5, 10, 15] as const
export const GP_GUESS_SECONDS = [40, 60, 90] as const
/** Pause on the reveal screen before the next item (the host can skip it). */
export const GP_REVEAL_SECONDS = 12
/** A guess within ±2% of the price is a bullseye: full points. */
export const GP_BULLSEYE = 0.02
/** Points for a perfect guess. */
export const GP_MAX_POINTS = 1000
/** A guess this many times off (either way) scores 0. */
export const GP_ZERO_AT = 100
export const GP_MIN_PLAYERS = 2
export const GP_MAX_PLAYERS = 12
/** Accepted guess range, USD. */
export const GP_MIN_GUESS = 0.01
export const GP_MAX_GUESS = 1e15

/** Where a photo came from: a free-licence author or the site of an article / shop page. */
export type PriceCredit = { author?: string; license?: string; site?: string; page?: string }

/** One item of content/prices-manifest.json (server only: it holds the price). */
export interface PriceItem {
  id: string
  title: string
  hint: string
  priceUsd: number
  category: PriceCategory
  year?: number | null
  source?: string | null
  /** Public URL (/prices/<id>.webp) or null → 💸 placeholder. */
  image: string | null
  credit?: PriceCredit | null
}

export interface GuessPriceConfig {
  rounds: number
  guessSeconds: number
  /** Never empty: at least one category is always on. */
  categories: PriceCategory[]
}

export const DEFAULT_GUESS_PRICE_CONFIG: GuessPriceConfig = {
  rounds: 10,
  guessSeconds: 60,
  categories: [...PRICE_CATEGORIES],
}

export type GuessPricePhase = 'guess' | 'reveal' | 'game-end'

/** The item as players see it while guessing: no price, no source link. */
export interface PriceCard {
  id: string
  title: string
  hint: string
  category: PriceCategory
  year: number | null
  image: string | null
  /** Author / licence / site only; the page URL waits for the reveal (it often names the price). */
  credit: string | null
}

export interface GuessResult {
  playerId: string
  name: string
  guess: number
  /** |ln(guess) − ln(price)|. */
  distance: number
  /** 0…1000 for this round. */
  points: number
  bullseye: boolean
  /** Closest of the round (a label, no bonus). */
  closest: boolean
  /** Furthest guess of the round («Промах года 🤡»). */
  worst: boolean
}

export interface PriceReveal {
  priceUsd: number
  source: string | null
  creditPage: string | null
  /** Closest first. */
  guesses: GuessResult[]
}

/** All rounds played, or the chosen categories ran out of items first. */
export type GameEndReason = 'rounds' | 'items'

export interface GuessPriceView {
  phase: GuessPricePhase
  round: number
  /** Rounds this game will have: the setting, or fewer if the categories have fewer items. */
  totalRounds: number
  guessSeconds: number
  deadline: number | null
  item: PriceCard | null
  myGuess: number | null
  /** Who has answered (never what). */
  progress: { playerId: string; done: boolean }[]
  /** Reveal / game end only. */
  reveal: PriceReveal | null
  scores: ScoreRow[]
  winners: string[] | null
  endReason: GameEndReason | null
}
