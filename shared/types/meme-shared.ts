/** Types shared by the meme games (Мем-баттл, Что за мем?). */

// ---------- library ----------

export type MemeKind = 'meme' | 'sticker'

/** One entry of public/memes/manifest.json (built by `npm run memes:import`). */
export interface LibraryItem {
  id: string
  kind: MemeKind
  category: string | null
  width: number
  height: number
}

export type SourceFilter = 'all' | 'stickers' | 'memes'
export const SOURCE_LABEL: Record<SourceFilter, string> = {
  all: 'Все',
  stickers: 'Только стикеры',
  memes: 'Только мемы',
}

/** Lobby filter. `categories` holds category keys; empty = every category. */
export interface LibraryFilter {
  source: SourceFilter
  categories: string[]
}

export interface LibraryCategory {
  key: string
  kind: MemeKind
  name: string
  count: number
}

export interface LibrarySummary {
  total: number
  memes: number
  stickers: number
  categories: LibraryCategory[]
}

/** `meme:работа`, `sticker:утки`; `meme:` for uncategorised. */
export const categoryKey = (kind: MemeKind, category: string | null) => `${kind}:${category ?? ''}`

/** Public URL of a library image. */
export const memeUrl = (id: string) => `/library/${id}.webp`

export const EMPTY_LIBRARY_MESSAGE =
  'Библиотека мемов пуста. Положите картинки в content/raw/ и запустите npm run memes:import'

// ---------- bracket & duels ----------

export type Side = 'a' | 'b'

/** A meme in a bracket and who played it. */
export interface Entry {
  memeId: string
  authorId: string
}

export interface Match {
  a: string | null
  b: string | null
  winner: string | null
  votesA: number
  votesB: number
  /** Advanced without a duel (no opponent). */
  bye: boolean
  revoted: boolean
  /** Still tied after the revote: decided at random. */
  coin: boolean
}

export interface MatchView extends Match {
  /** Whether the result is decided. */
  done: boolean
}

export interface DuelView {
  round: number
  match: number
  roundName: string
  a: string
  b: string
  revote: boolean
  voted: number
  eligible: number
  myVote: Side | null
  canVote: boolean
  /** One of the two memes is mine (so I can't vote). */
  mine: Side | null
}

/** Anonymous bracket for clients. */
export interface BracketView {
  rounds: MatchView[][]
  roundNames: string[]
  /** Memes advancing without a duel in the first round. */
  byes: string[]
}

export function roundName(matches: number): string {
  if (matches <= 1) return 'Финал'
  if (matches === 2) return 'Полуфинал'
  return `1/${matches} финала`
}

// ---------- scores ----------

export interface ScoreRow {
  playerId: string
  name: string
  score: number
}
