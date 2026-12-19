/**
 * Generic contract between the hub and an individual game.
 *
 * Every function here must be pure: no I/O, no timers, no global state.
 * Randomness (`ctx.rng`) and time (`ctx.now`) are injected so tests are deterministic.
 * Games with timers store deadlines in their state; the hub calls `tick` when
 * `nextDeadline` passes.
 * Invalid actions must throw `GameError` with a user-facing (Russian) message.
 */

/** A room member as the game sees it. */
export interface GamePlayer {
  id: string
  name: string
  connected: boolean
}

export interface GameContext {
  /** All current room members, in join order. */
  players: GamePlayer[]
  /** Id of the current room host. */
  hostId: string
  /** Random number generator in [0, 1). */
  rng: () => number
  /** Current time, ms since epoch. */
  now: number
  /** At `init`: what this game's `remember` kept from earlier games in the same room (undefined at first). */
  memory?: unknown
}

export class GameError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'GameError'
  }
}

/** Static info about a game, safe to ship to the client. */
export interface GameMeta {
  id: string
  name: string
  description: string
  minPlayers: number
  maxPlayers: number
  /** Accent color (CSS) used by the hub for this game's cards and buttons. */
  accent: string
  /** Short emoji/icon used on the landing page. */
  icon: string
}

export interface GameModule<State, Action, Config> extends GameMeta {
  /** Lobby settings a fresh room starts with. The hub clones it. Config is visible to everyone. */
  defaultConfig: Config

  /**
   * Bring the lobby config in line with the current player list:
   * drop players who left, give newcomers a sensible default seat.
   */
  normalizeConfig(config: Config, ctx: GameContext): Config

  /** Apply a lobby-settings change (team pick, shuffle, …). Throws on invalid. */
  handleConfigAction(config: Config, playerId: string, action: unknown, ctx: GameContext): Config

  /** Error text if the game cannot start yet, otherwise null. */
  validateStart(players: GamePlayer[], config: Config): string | null

  init(players: GamePlayer[], config: Config, ctx: GameContext): State

  /** Apply an in-game action. `action` is untrusted input. Throws on invalid. */
  handleAction(state: State, playerId: string, action: unknown, ctx: GameContext): State

  /** Everything this player is allowed to see. Must never leak hidden info. */
  getPlayerView(state: State, playerId: string, ctx: GameContext): unknown

  isFinished(state: State): boolean

  /** Optional short public text (toast) describing what an action did. */
  describeAction?(prev: State, next: State, playerId: string): string | null

  /** Earliest time (ms) at which `tick` should run, or null if nothing is pending. */
  nextDeadline?(state: State): number | null

  /** Advance timed phases whose deadline has passed (ctx.now). */
  tick?(state: State, ctx: GameContext): State

  /**
   * Optional: what the room should carry into its next game of this kind (e.g. cards already shown),
   * given the finished/abandoned state and the earlier memory. Handed back as `ctx.memory` at `init`.
   */
  remember?(state: State, memory: unknown): unknown

  /** A player left the room (left or was kicked) while the game was running. */
  onPlayerLeave?(state: State, playerId: string, ctx: GameContext): State
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyGameModule = GameModule<any, any, any>
