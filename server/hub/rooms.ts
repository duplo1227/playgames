import { randomBytes, randomInt } from 'node:crypto'
import { GameError, type AnyGameModule, type GameContext } from '../../shared/types/game'
import {
  CODE_ALPHABET,
  CODE_LENGTH,
  cleanName,
  normalizeCode,
  type RoomView,
} from '../../shared/types/hub'
import { getGame } from '../games/registry'

export const AVATAR_COLORS = 10
export const MAX_PLAYERS = 30
/** Rooms without anyone online are deleted after this long. */
export const EMPTY_ROOM_TTL = 30 * 60_000
/** An offline host hands over rights after this long. */
export const HOST_GRACE = 20_000

export interface Player {
  id: string
  name: string
  color: number
  token: string
  sockets: Set<string>
  /** When the player last went offline (ms), null while online. */
  offlineSince: number | null
}

export interface Room {
  code: string
  gameId: string
  hostId: string
  players: Player[]
  config: unknown
  state: unknown | null
  /** What the current game kind remembers between games in this room (see GameModule.remember). */
  memory?: unknown
  emptySince: number | null
}

const id = () => randomBytes(9).toString('base64url')
/** Key for comparing nicknames: trimmed, single-spaced, case-insensitive. */
export const nameKey = (name: string) => name.replace(/\s+/g, ' ').trim().toLocaleLowerCase('ru')

export class RoomManager {
  rooms = new Map<string, Room>()
  constructor(
    private now: () => number = Date.now,
    private rng: () => number = Math.random,
  ) {}

  // ---------- lookup ----------

  get(code: unknown): Room {
    const room = this.rooms.get(normalizeCode(code))
    if (!room) throw new GameError('Комната не найдена')
    return room
  }

  player(room: Room, playerId: string): Player {
    const p = room.players.find((x) => x.id === playerId)
    if (!p) throw new GameError('Вы не в этой комнате')
    return p
  }

  game(room: Room): AnyGameModule {
    const g = getGame(room.gameId)
    if (!g) throw new GameError('Игра не найдена')
    return g
  }

  ctx(room: Room): GameContext {
    return {
      players: room.players.map((p) => ({ id: p.id, name: p.name, connected: p.sockets.size > 0 })),
      hostId: room.hostId,
      rng: this.rng,
      now: this.now(),
    }
  }

  private newCode(): string {
    for (;;) {
      let code = ''
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]
      if (!this.rooms.has(code)) return code
    }
  }

  private requireHost(room: Room, playerId: string) {
    if (room.hostId !== playerId) throw new GameError('Это может сделать только ведущий')
  }

  /** Before a game state is replaced, let the game keep what it wants for the next one. */
  private keep(room: Room) {
    const game = this.game(room)
    if (room.state && game.remember) room.memory = game.remember(room.state, room.memory)
  }

  private newGame(room: Room) {
    this.keep(room)
    const ctx = this.ctx(room)
    room.state = this.game(room).init(ctx.players, room.config, { ...ctx, memory: room.memory })
  }

  private normalize(room: Room) {
    room.config = this.game(room).normalizeConfig(room.config, this.ctx(room))
  }

  // ---------- rooms & players ----------

  create(gameId: unknown, rawName: unknown): { room: Room; player: Player } {
    const game = typeof gameId === 'string' ? getGame(gameId) : undefined
    if (!game) throw new GameError('Такой игры нет')
    const name = cleanName(rawName)
    if (!name) throw new GameError('Имя должно быть от 2 до 20 символов')
    const room: Room = {
      code: this.newCode(),
      gameId: game.id,
      hostId: '',
      players: [],
      config: structuredClone(game.defaultConfig),
      state: null,
      emptySince: this.now(),
    }
    this.rooms.set(room.code, room)
    const player = this.addPlayer(room, name)
    room.hostId = player.id
    return { room, player }
  }

  private addPlayer(room: Room, name: string): Player {
    if (room.players.length >= MAX_PLAYERS) throw new GameError('Комната заполнена')
    const used = new Set(room.players.map((p) => p.color))
    let color = room.players.length % AVATAR_COLORS
    for (let c = 0; c < AVATAR_COLORS; c++) if (!used.has(c)) { color = c; break }
    const player: Player = { id: id(), name, color, token: id() + id(), sockets: new Set(), offlineSince: this.now() }
    room.players.push(player)
    this.normalize(room)
    return player
  }

  findByName(room: Room, name: string, exceptId?: string): Player | undefined {
    const key = nameKey(name)
    return room.players.find((p) => p.id !== exceptId && nameKey(p.name) === key)
  }

  /**
   * Join with a session token (reconnect) or a nickname.
   * A nickname that matches an offline player reclaims that player's seat
   * (lost session: another browser, private mode, cleared storage).
   * Returns the player and whether they are new to the room.
   */
  join(code: unknown, opts: { token?: unknown; name?: unknown }): { room: Room; player: Player; isNew: boolean } {
    const room = this.get(code)
    if (typeof opts.token === 'string') {
      const existing = room.players.find((p) => p.token === opts.token)
      if (existing) return { room, player: existing, isNew: false }
    }
    if (opts.name === undefined) throw new GameError('Нужно имя')
    const name = cleanName(opts.name)
    if (!name) throw new GameError('Имя должно быть от 2 до 20 символов')
    const namesake = this.findByName(room, name)
    if (namesake) {
      if (namesake.sockets.size > 0) throw new GameError('Игрок с таким именем уже в комнате')
      return { room, player: namesake, isNew: false }
    }
    return { room, player: this.addPlayer(room, name), isNew: true }
  }

  /** Returns true if the player just came online. */
  connect(room: Room, player: Player, socketId: string): boolean {
    const wasOffline = player.sockets.size === 0
    player.sockets.add(socketId)
    player.offlineSince = null
    room.emptySince = null
    return wasOffline
  }

  /** Returns true if the player just went offline. */
  disconnect(room: Room, player: Player, socketId: string): boolean {
    if (!player.sockets.delete(socketId) || player.sockets.size > 0) return false
    player.offlineSince = this.now()
    if (room.players.every((p) => p.sockets.size === 0)) room.emptySince = this.now()
    return true
  }

  leave(room: Room, playerId: string): Player {
    const player = this.player(room, playerId)
    room.players = room.players.filter((p) => p.id !== playerId)
    if (room.players.length === 0) {
      this.deleteRoom(room)
      return player
    }
    if (room.hostId === playerId) this.passHost(room)
    this.normalize(room)
    const game = this.game(room)
    if (room.state && game.onPlayerLeave) {
      room.state = game.onPlayerLeave(room.state, playerId, this.ctx(room))
    }
    if (room.players.every((p) => p.sockets.size === 0)) room.emptySince ??= this.now()
    return player
  }

  /** Give host rights to the next player, preferring someone online. */
  passHost(room: Room): Player | null {
    const idx = room.players.findIndex((p) => p.id === room.hostId)
    const ordered = [...room.players.slice(idx + 1), ...room.players.slice(0, Math.max(idx, 0))].filter(
      (p) => p.id !== room.hostId,
    )
    const next = ordered.find((p) => p.sockets.size > 0) ?? ordered[0]
    if (!next) return null
    room.hostId = next.id
    return next
  }

  rename(room: Room, playerId: string, rawName: unknown) {
    const name = cleanName(rawName)
    if (!name) throw new GameError('Имя должно быть от 2 до 20 символов')
    const player = this.player(room, playerId)
    if (this.findByName(room, name, playerId)) throw new GameError('Это имя уже занято')
    player.name = name
  }

  /** Host removes another player (e.g. an offline duplicate). */
  kick(room: Room, hostId: string, targetId: unknown): Player {
    this.requireHost(room, hostId)
    if (targetId === hostId) throw new GameError('Нельзя удалить себя — нажмите «Выйти»')
    if (typeof targetId !== 'string' || !room.players.some((p) => p.id === targetId)) {
      throw new GameError('Игрок не найден')
    }
    return this.leave(room, targetId)
  }

  // ---------- lobby & game ----------

  selectGame(room: Room, playerId: string, gameId: unknown) {
    this.requireHost(room, playerId)
    if (room.state) throw new GameError('Сначала вернитесь в лобби')
    const game = typeof gameId === 'string' ? getGame(gameId) : undefined
    if (!game) throw new GameError('Такой игры нет')
    if (game.id === room.gameId) return
    room.gameId = game.id
    room.memory = undefined
    room.config = structuredClone(game.defaultConfig)
    this.normalize(room)
  }

  configAction(room: Room, playerId: string, action: unknown) {
    this.player(room, playerId)
    if (room.state) throw new GameError('Настройки меняются только в лобби')
    room.config = this.game(room).handleConfigAction(room.config, playerId, action, this.ctx(room))
  }

  startError(room: Room): string | null {
    const game = this.game(room)
    const players = this.ctx(room).players
    if (players.length > game.maxPlayers) return `Максимум игроков: ${game.maxPlayers}`
    return game.validateStart(players, room.config)
  }

  start(room: Room, playerId: string) {
    this.requireHost(room, playerId)
    if (room.state && !this.game(room).isFinished(room.state)) throw new GameError('Игра уже идёт')
    const error = this.startError(room)
    if (error) throw new GameError(error)
    this.newGame(room)
  }

  /** "Новая игра": new board with the same teams. */
  restart(room: Room, playerId: string) {
    this.requireHost(room, playerId)
    if (!room.state) throw new GameError('Игра ещё не началась')
    const error = this.startError(room)
    if (error) {
      this.keep(room)
      room.state = null
      throw new GameError(`${error}. Возвращаемся в лобби`)
    }
    this.newGame(room)
  }

  toLobby(room: Room, playerId: string) {
    this.requireHost(room, playerId)
    this.keep(room)
    room.state = null
  }

  /** Returns a public description of the action, if the game provides one. */
  action(room: Room, playerId: string, action: unknown): string | null {
    this.player(room, playerId)
    if (!room.state) throw new GameError('Игра не идёт')
    const game = this.game(room)
    const prev = room.state
    room.state = game.handleAction(prev, playerId, action, this.ctx(room))
    return game.describeAction?.(prev, room.state, playerId) ?? null
  }


  // ---------- timers ----------

  /** When the game next needs a tick, or null. */
  deadline(room: Room): number | null {
    return room.state ? (this.game(room).nextDeadline?.(room.state) ?? null) : null
  }

  /** Run the game's timer step. Returns true if the state changed. */
  tick(room: Room): boolean {
    const game = this.game(room)
    if (!room.state || !game.tick) return false
    const prev = room.state
    room.state = game.tick(prev, this.ctx(room))
    return room.state !== prev
  }

  deleteRoom(room: Room) {
    this.rooms.delete(room.code)
  }

  view(room: Room, playerId: string): RoomView {
    const game = this.game(room)
    return {
      code: room.code,
      gameId: room.gameId,
      hostId: room.hostId,
      meId: playerId,
      players: room.players.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        connected: p.sockets.size > 0,
        isHost: p.id === room.hostId,
      })),
      status: room.state ? 'playing' : 'lobby',
      config: room.config,
      startError: this.startError(room),
      game: room.state ? game.getPlayerView(room.state, playerId, this.ctx(room)) : null,
      finished: room.state ? game.isFinished(room.state) : false,
      serverNow: this.now(),
    }
  }

  // ---------- housekeeping ----------

  /** Periodic cleanup. Returns rooms whose host changed, for notifications. */
  sweep(): { room: Room; host: Player }[] {
    const now = this.now()
    const changed: { room: Room; host: Player }[] = []
    for (const room of [...this.rooms.values()]) {
      if (room.emptySince !== null && now - room.emptySince >= EMPTY_ROOM_TTL) {
        this.deleteRoom(room)
        continue
      }
      const host = room.players.find((p) => p.id === room.hostId)
      if (host?.offlineSince != null && now - host.offlineSince >= HOST_GRACE) {
        if (room.players.some((p) => p.sockets.size > 0)) {
          const next = this.passHost(room)
          if (next) changed.push({ room, host: next })
        }
      }
    }
    return changed
  }
}
