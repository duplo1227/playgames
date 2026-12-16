import { GameError, type GameContext, type GameModule, type GamePlayer } from '../../../shared/types/game'
import { codenamesMeta } from '../../../shared/games/codenames'
import type {
  Card,
  CardType,
  ClueNumber,
  CodenamesConfig,
  CodenamesState,
  CodenamesView,
  LogEntry,
  Role,
  Seat,
  Team,
} from '../../../shared/types/codenames'
import { TEAM_LABEL_GEN } from '../../../shared/types/codenames'
import { WORDS } from './words'

export const BOARD_SIZE = 25
const TEAMS: Team[] = ['red', 'blue']
const MAX_CLUE_LENGTH = 30

export const other = (team: Team): Team => (team === 'red' ? 'blue' : 'red')

// ---------- helpers ----------

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

const normalizeWord = (w: string) => w.trim().toLocaleLowerCase('ru').replace(/ё/g, 'е')

const isTeam = (v: unknown): v is Team => v === 'red' || v === 'blue'
const isRole = (v: unknown): v is Role => v === 'spymaster' || v === 'operative'

function asAction(action: unknown): Record<string, unknown> & { type: string } {
  if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') {
    throw new GameError('Некорректное действие')
  }
  return action as Record<string, unknown> & { type: string }
}

export function remainingCards(cards: Card[], team: Team): number {
  return cards.filter((c) => c.type === team && !c.revealed).length
}

function spymasterOf(seats: Record<string, Seat>, team: Team): string | undefined {
  return Object.keys(seats).find((id) => seats[id]!.team === team && seats[id]!.role === 'spymaster')
}

/** Operatives may open exactly as many cards as the clue number (house rule: no bonus guess). 0 and ∞ = no limit. */
function guessLimit(n: ClueNumber): number | null {
  return n === 'inf' || n === 0 ? null : n
}

/** Validate a clue word. Returns the cleaned word or throws. */
export function validateClueWord(raw: unknown, cards: Card[]): string {
  if (typeof raw !== 'string') throw new GameError('Введите слово-подсказку')
  const word = raw.trim()
  if (!word) throw new GameError('Введите слово-подсказку')
  if (word.length > MAX_CLUE_LENGTH) throw new GameError('Слишком длинная подсказка')
  if (!/^[\p{L}\d]+(-[\p{L}\d]+)*$/u.test(word)) {
    throw new GameError('Подсказка должна быть одним словом')
  }
  const n = normalizeWord(word)
  if (cards.some((c) => !c.revealed && normalizeWord(c.word) === n)) {
    throw new GameError('Нельзя называть слово, которое лежит на столе')
  }
  return word
}

function validateClueNumber(raw: unknown): ClueNumber {
  if (raw === 'inf') return 'inf'
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0 && raw <= 9) return raw
  throw new GameError('Число должно быть от 0 до 9 или ∞')
}

// ---------- lobby config ----------

export function normalizeConfig(config: CodenamesConfig, ctx: GameContext): CodenamesConfig {
  const ids = new Set(ctx.players.map((p) => p.id))
  const seats: Record<string, Seat> = {}
  for (const [id, seat] of Object.entries(config.seats)) {
    if (ids.has(id)) seats[id] = { ...seat }
  }
  // Newcomers join the smaller team as operatives.
  for (const p of ctx.players) {
    if (seats[p.id]) continue
    const count = (t: Team) => Object.values(seats).filter((s) => s.team === t).length
    const team: Team = count('red') <= count('blue') ? 'red' : 'blue'
    seats[p.id] = { team, role: 'operative' }
  }
  return { seats }
}

export function handleConfigAction(
  config: CodenamesConfig,
  playerId: string,
  rawAction: unknown,
  ctx: GameContext,
): CodenamesConfig {
  const action = asAction(rawAction)
  const seats = { ...config.seats }
  switch (action.type) {
    case 'set-seat': {
      const { team, role } = action
      if (!isTeam(team) || !isRole(role)) throw new GameError('Некорректная команда или роль')
      if (role === 'spymaster') {
        const current = spymasterOf(seats, team)
        if (current && current !== playerId) {
          throw new GameError(`У ${TEAM_LABEL_GEN[team]} уже есть капитан`)
        }
      }
      seats[playerId] = { team, role }
      return { seats }
    }
    case 'shuffle': {
      if (playerId !== ctx.hostId) throw new GameError('Перемешать команды может только ведущий')
      const players = shuffle(ctx.players, ctx.rng)
      const result: Record<string, Seat> = {}
      players.forEach((p, i) => {
        const team = TEAMS[i % 2]!
        result[p.id] = { team, role: i < 2 ? 'spymaster' : 'operative' }
      })
      return { seats: result }
    }
    default:
      throw new GameError('Неизвестное действие')
  }
}

export function validateStart(players: GamePlayer[], config: CodenamesConfig): string | null {
  if (players.length < codenamesMeta.minPlayers) {
    return `Нужно минимум ${codenamesMeta.minPlayers} игрока`
  }
  const present = new Set(players.map((p) => p.id))
  for (const team of TEAMS) {
    const members = Object.entries(config.seats).filter(([id, s]) => present.has(id) && s.team === team)
    const spymasters = members.filter(([, s]) => s.role === 'spymaster').length
    const operatives = members.length - spymasters
    if (spymasters !== 1) return `Команде ${TEAM_LABEL_GEN[team]} нужен капитан`
    if (operatives < 1) return `Команде ${TEAM_LABEL_GEN[team]} нужен хотя бы один агент`
  }
  return null
}

// ---------- game ----------

export function init(
  players: GamePlayer[],
  config: CodenamesConfig,
  ctx: Pick<GameContext, 'rng'>,
  wordPool: readonly string[] = WORDS,
): CodenamesState {
  const words = shuffle(wordPool, ctx.rng).slice(0, BOARD_SIZE)
  if (words.length < BOARD_SIZE) throw new GameError('Недостаточно слов для игры')
  const startingTeam: Team = ctx.rng() < 0.5 ? 'red' : 'blue'
  const types: CardType[] = [
    ...Array<CardType>(9).fill(startingTeam),
    ...Array<CardType>(8).fill(other(startingTeam)),
    ...Array<CardType>(7).fill('neutral'),
    'assassin',
  ]
  const key = shuffle(types, ctx.rng)

  const seats: Record<string, Seat> = {}
  const names: Record<string, string> = {}
  for (const p of players) {
    names[p.id] = p.name
    const seat = config.seats[p.id]
    if (seat) seats[p.id] = { ...seat }
  }

  return {
    cards: words.map((word, i) => ({ word, type: key[i]!, revealed: false })),
    startingTeam,
    turn: startingTeam,
    phase: 'clue',
    clue: null,
    guessesLeft: null,
    guessesMade: 0,
    winner: null,
    winReason: null,
    seats,
    names,
    log: [],
  }
}

function passTurn(s: CodenamesState) {
  s.turn = other(s.turn)
  s.phase = 'clue'
  s.clue = null
  s.guessesLeft = null
  s.guessesMade = 0
}

function finish(s: CodenamesState, winner: Team, reason: 'cards' | 'assassin') {
  s.phase = 'finished'
  s.winner = winner
  s.winReason = reason
  s.guessesLeft = null
  s.log.push({ kind: 'win', team: winner, reason })
}

export function handleAction(
  state: CodenamesState,
  playerId: string,
  rawAction: unknown,
  ctx: GameContext,
): CodenamesState {
  const action = asAction(rawAction)
  if (state.phase === 'finished') throw new GameError('Игра уже окончена')

  const s: CodenamesState = structuredClone(state)
  const name = ctx.players.find((p) => p.id === playerId)?.name ?? s.names[playerId] ?? 'Игрок'
  s.names[playerId] = name
  const seat = s.seats[playerId]

  switch (action.type) {
    case 'clue': {
      if (!seat) throw new GameError('Вы наблюдатель в этой партии')
      if (seat.role !== 'spymaster') throw new GameError('Подсказки даёт только капитан')
      if (seat.team !== s.turn) throw new GameError('Сейчас не ваш ход')
      if (s.phase !== 'clue') throw new GameError('Подсказка уже дана')
      const word = validateClueWord(action.word, s.cards)
      const number = validateClueNumber(action.number)
      s.clue = { team: seat.team, word, number, playerId, playerName: name }
      s.phase = 'guess'
      s.guessesLeft = guessLimit(number)
      s.guessesMade = 0
      s.log.push({ kind: 'clue', ...s.clue })
      return s
    }

    case 'guess': {
      if (!seat) throw new GameError('Вы наблюдатель в этой партии')
      if (seat.role !== 'operative') throw new GameError('Капитан не может отгадывать')
      if (seat.team !== s.turn) throw new GameError('Сейчас не ваш ход')
      if (s.phase !== 'guess') throw new GameError('Дождитесь подсказки капитана')
      const index = action.index
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= s.cards.length) {
        throw new GameError('Некорректная карточка')
      }
      const card = s.cards[index]!
      if (card.revealed) throw new GameError('Эта карточка уже открыта')
      if (s.guessesLeft !== null && s.guessesLeft <= 0) throw new GameError('Попытки закончились')

      card.revealed = true
      s.guessesMade++
      const team = seat.team
      s.log.push({ kind: 'guess', team, playerId, playerName: name, index, word: card.word, cardType: card.type })

      if (card.type === 'assassin') {
        finish(s, other(team), 'assassin')
      } else if (card.type === team) {
        if (remainingCards(s.cards, team) === 0) finish(s, team, 'cards')
        else {
          if (s.guessesLeft !== null) s.guessesLeft--
          if (s.guessesLeft === 0) {
            s.log.push({ kind: 'end-turn', team, playerId, playerName: name, reason: 'limit' })
            passTurn(s)
          }
        }
      } else {
        if (card.type === other(team) && remainingCards(s.cards, other(team)) === 0) {
          finish(s, other(team), 'cards')
        } else {
          s.log.push({ kind: 'end-turn', team, playerId, playerName: name, reason: 'miss' })
          passTurn(s)
        }
      }
      return s
    }

    case 'end-turn': {
      if (!seat) throw new GameError('Вы наблюдатель в этой партии')
      if (seat.role !== 'operative') throw new GameError('Завершить ход могут только агенты')
      if (seat.team !== s.turn) throw new GameError('Сейчас не ваш ход')
      if (s.phase !== 'guess') throw new GameError('Дождитесь подсказки капитана')
      if (s.guessesMade < 1) throw new GameError('Сначала откройте хотя бы одну карточку')
      s.log.push({ kind: 'end-turn', team: seat.team, playerId, playerName: name, reason: 'manual' })
      passTurn(s)
      return s
    }

    case 'assign-spymaster': {
      if (playerId !== ctx.hostId) throw new GameError('Назначить капитана может только ведущий')
      const { team, playerId: targetId } = action
      if (!isTeam(team) || typeof targetId !== 'string') throw new GameError('Некорректное действие')
      const target = ctx.players.find((p) => p.id === targetId)
      if (!target) throw new GameError('Игрок не найден')
      if (!target.connected) throw new GameError('Игрок не в сети')
      const targetSeat = s.seats[targetId]
      if (targetSeat && targetSeat.team !== team) throw new GameError('Игрок играет за другую команду')
      if (targetSeat?.role === 'spymaster') throw new GameError('Игрок уже капитан')

      const currentId = spymasterOf(s.seats, team)
      if (currentId) {
        const current = ctx.players.find((p) => p.id === currentId)
        if (current?.connected) throw new GameError('Капитан команды в сети — замена не нужна')
        s.seats[currentId] = { team, role: 'operative' }
      }
      s.seats[targetId] = { team, role: 'spymaster' }
      s.names[targetId] = target.name
      s.log.push({ kind: 'spymaster', team, playerId: targetId, playerName: target.name })
      return s
    }

    default:
      throw new GameError('Неизвестное действие')
  }
}

export function getPlayerView(state: CodenamesState, playerId: string): CodenamesView {
  const me = state.seats[playerId] ?? null
  const showKey = state.phase === 'finished' || me?.role === 'spymaster'
  return {
    cards: state.cards.map((c) => ({
      word: c.word,
      revealed: c.revealed,
      type: showKey || c.revealed ? c.type : null,
    })),
    me: me ? { ...me } : null,
    startingTeam: state.startingTeam,
    turn: state.turn,
    phase: state.phase,
    clue: state.clue ? { ...state.clue } : null,
    guessesLeft: state.guessesLeft,
    guessesMade: state.guessesMade,
    remaining: { red: remainingCards(state.cards, 'red'), blue: remainingCards(state.cards, 'blue') },
    winner: state.winner,
    winReason: state.winReason,
    seats: structuredClone(state.seats),
    // Log entries only ever describe revealed cards, so they are safe to share.
    log: structuredClone(state.log) as LogEntry[],
  }
}

const CARD_LABEL: Record<CardType, string> = {
  red: 'карта красных',
  blue: 'карта синих',
  neutral: 'мирный житель',
  assassin: 'убийца!',
}

const formatNumber = (n: ClueNumber) => (n === 'inf' ? '∞' : String(n))

/** Short public description of the newest log entries, for toasts. */
export function describeAction(prev: CodenamesState, next: CodenamesState): string | null {
  const added = next.log.slice(prev.log.length)
  const parts: string[] = []
  for (const e of added) {
    if (e.kind === 'clue') parts.push(`Подсказка ${TEAM_LABEL_GEN[e.team]}: ${e.word.toUpperCase()} · ${formatNumber(e.number)}`)
    else if (e.kind === 'guess') parts.push(`${e.playerName}: «${e.word}» — ${CARD_LABEL[e.cardType]}`)
    else if (e.kind === 'end-turn' && e.reason === 'manual') parts.push(`${e.playerName} завершает ход`)
    else if (e.kind === 'spymaster') parts.push(`Новый капитан ${TEAM_LABEL_GEN[e.team]}: ${e.playerName}`)
    else if (e.kind === 'win') parts.push(`Победа ${TEAM_LABEL_GEN[e.team]}!`)
  }
  return parts.length ? parts.join('. ') : null
}

export const codenames: GameModule<CodenamesState, unknown, CodenamesConfig> = {
  ...codenamesMeta,
  defaultConfig: { seats: {} },
  normalizeConfig,
  handleConfigAction,
  validateStart,
  init: (players, config, ctx) => init(players, config, ctx),
  handleAction,
  getPlayerView,
  isFinished: (state) => state.phase === 'finished',
  describeAction,
}
