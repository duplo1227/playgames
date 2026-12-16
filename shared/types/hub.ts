export const NAME_MIN = 2
export const NAME_MAX = 20
export const CODE_LENGTH = 5
/** No 0/O, 1/I/L to avoid confusion when reading a code aloud. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export interface PublicPlayer {
  id: string
  name: string
  /** Index into the avatar palette. */
  color: number
  connected: boolean
  isHost: boolean
}

export type RoomStatus = 'lobby' | 'playing'

/** Everything one client knows about its room. Built per player. */
export interface RoomView {
  code: string
  gameId: string
  hostId: string
  meId: string
  players: PublicPlayer[]
  status: RoomStatus
  /** Game-specific lobby settings (public). */
  config: unknown
  /** Why the game can't start yet, or null. */
  startError: string | null
  /** getPlayerView output for this player while playing. */
  game: unknown | null
  finished: boolean
  /** Server clock when this view was built, to correct client countdowns. */
  serverNow: number
}

export type Ack<T = unknown> = { ok: true; data: T } | { ok: false; error: string }

export type ToastKind = 'info' | 'success' | 'warning' | 'error'
export interface ToastMessage {
  text: string
  kind: ToastKind
}

export interface JoinResult {
  code: string
  token: string
  playerId: string
}

export function cleanName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const name = raw.replace(/\s+/g, ' ').trim()
  return name.length >= NAME_MIN && name.length <= NAME_MAX ? name : null
}

export function normalizeCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '') : ''
}
