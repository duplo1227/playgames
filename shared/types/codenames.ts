export type Team = 'red' | 'blue'
export type Role = 'spymaster' | 'operative'
export type CardType = Team | 'neutral' | 'assassin'
/** 0–9, or 'inf' for ∞. */
export type ClueNumber = number | 'inf'

export interface Seat {
  team: Team
  role: Role
}

export interface CodenamesConfig {
  /** playerId → seat. Players without a seat are spectators. */
  seats: Record<string, Seat>
}

export type CodenamesConfigAction =
  | { type: 'set-seat'; team: Team; role: Role }
  | { type: 'leave-seat' }
  | { type: 'shuffle' }

export type CodenamesAction =
  | { type: 'clue'; word: string; number: ClueNumber }
  | { type: 'guess'; index: number }
  | { type: 'end-turn' }
  | { type: 'assign-spymaster'; team: Team; playerId: string }

export interface Clue {
  team: Team
  word: string
  number: ClueNumber
  playerId: string
  playerName: string
}

export type LogEntry =
  | ({ kind: 'clue' } & Clue)
  | {
      kind: 'guess'
      team: Team
      playerId: string
      playerName: string
      index: number
      word: string
      cardType: CardType
    }
  | { kind: 'end-turn'; team: Team; playerId: string; playerName: string; reason: 'manual' | 'limit' | 'miss' }
  | { kind: 'spymaster'; team: Team; playerId: string; playerName: string }
  | { kind: 'win'; team: Team; reason: WinReason }

export type WinReason = 'cards' | 'assassin'
export type Phase = 'clue' | 'guess' | 'finished'

export interface Card {
  word: string
  type: CardType
  revealed: boolean
}

export interface CodenamesState {
  cards: Card[]
  startingTeam: Team
  turn: Team
  phase: Phase
  clue: Clue | null
  /** Guesses left this turn; null = unlimited (clue 0 or ∞). */
  guessesLeft: number | null
  guessesMade: number
  winner: Team | null
  winReason: WinReason | null
  seats: Record<string, Seat>
  names: Record<string, string>
  log: LogEntry[]
}

/** A card as sent to a client. `type` is null when the player may not see it. */
export interface CardView {
  word: string
  type: CardType | null
  revealed: boolean
}

export interface CodenamesView {
  cards: CardView[]
  me: Seat | null
  startingTeam: Team
  turn: Team
  phase: Phase
  clue: Clue | null
  guessesLeft: number | null
  guessesMade: number
  remaining: Record<Team, number>
  winner: Team | null
  winReason: WinReason | null
  seats: Record<string, Seat>
  log: LogEntry[]
}

export const TEAM_LABEL: Record<Team, string> = { red: 'Красные', blue: 'Синие' }
export const TEAM_LABEL_GEN: Record<Team, string> = { red: 'красных', blue: 'синих' }
export const ROLE_LABEL: Record<Role, string> = { spymaster: 'Капитан', operative: 'Агент' }
