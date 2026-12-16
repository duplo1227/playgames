import { describe, expect, it } from 'vitest'
import { GameError, type GameContext, type GamePlayer } from '../../../shared/types/game'
import type { CodenamesConfig, CodenamesState, Team } from '../../../shared/types/codenames'
import { GAME_METAS } from '../../../shared/games'
import { gameRegistry } from '../registry'
import {
  codenames,
  getPlayerView,
  handleAction,
  handleConfigAction,
  init,
  normalizeConfig,
  other,
  validateClueWord,
  validateStart,
} from './logic'
import { WORDS } from './words'

function seeded(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const P = (id: string, connected = true): GamePlayer => ({ id, name: id.toUpperCase(), connected })
const players = [P('rs'), P('ro'), P('bs'), P('bo'), P('ro2')]
const config: CodenamesConfig = {
  seats: {
    rs: { team: 'red', role: 'spymaster' },
    ro: { team: 'red', role: 'operative' },
    ro2: { team: 'red', role: 'operative' },
    bs: { team: 'blue', role: 'spymaster' },
    bo: { team: 'blue', role: 'operative' },
  },
}
const ctx = (over: Partial<GameContext> = {}): GameContext => ({
  players,
  hostId: 'rs',
  rng: seeded(42),
  now: 0,
  ...over,
})

const spy = (t: Team) => (t === 'red' ? 'rs' : 'bs')
const op = (t: Team) => (t === 'red' ? 'ro' : 'bo')

function newGame(seed = 1): CodenamesState {
  return init(players, config, { rng: seeded(seed) })
}
const act = (s: CodenamesState, id: string, a: unknown, c = ctx()) => handleAction(s, id, a, c)
const indexOf = (s: CodenamesState, type: string) => s.cards.findIndex((c) => !c.revealed && c.type === type)
const clue = (s: CodenamesState, number: number | 'inf' = 1, word = 'Подсказка') =>
  act(s, spy(s.turn), { type: 'clue', word, number })

describe('word list', () => {
  it('has at least 400 unique capitalised Russian nouns', () => {
    expect(WORDS.length).toBeGreaterThanOrEqual(400)
    const norm = WORDS.map((w) => w.toLowerCase().replace(/ё/g, 'е'))
    expect(new Set(norm).size).toBe(WORDS.length)
    for (const w of WORDS) expect(w).toMatch(/^[А-ЯЁ][а-яё]+$/)
  })
})

describe('registry', () => {
  it('registers codenames with matching shared metadata', () => {
    expect(gameRegistry.get('codenames')).toBe(codenames)
    expect(GAME_METAS.map((m) => m.id)).toEqual([...gameRegistry.keys()])
  })
})

describe('init', () => {
  it('deals 25 unique words with a 9/8/7/1 key', () => {
    const s = newGame()
    expect(s.cards).toHaveLength(25)
    expect(new Set(s.cards.map((c) => c.word)).size).toBe(25)
    const count = (t: string) => s.cards.filter((c) => c.type === t).length
    expect(count(s.startingTeam)).toBe(9)
    expect(count(other(s.startingTeam))).toBe(8)
    expect(count('neutral')).toBe(7)
    expect(count('assassin')).toBe(1)
    expect(s.turn).toBe(s.startingTeam)
    expect(s.phase).toBe('clue')
    expect(s.cards.every((c) => !c.revealed)).toBe(true)
  })

  it('picks the starting team randomly', () => {
    const starts = new Set(Array.from({ length: 20 }, (_, i) => newGame(i).startingTeam))
    expect(starts).toEqual(new Set(['red', 'blue']))
  })

  it('is deterministic for a given rng and does not mutate config', () => {
    const before = structuredClone(config)
    expect(newGame(7)).toEqual(newGame(7))
    expect(config).toEqual(before)
  })
})

describe('lobby config', () => {
  it('validateStart requires one spymaster and an operative per team', () => {
    expect(validateStart(players, config)).toBeNull()
    expect(validateStart(players.slice(0, 3), config)).toMatch(/минимум/)
    const noBlueOp = structuredClone(config)
    noBlueOp.seats.bo = { team: 'red', role: 'operative' }
    expect(validateStart(players, noBlueOp)).toMatch(/синих.*агент/)
    const noRedSpy = structuredClone(config)
    noRedSpy.seats.rs = { team: 'red', role: 'operative' }
    expect(validateStart(players, noRedSpy)).toMatch(/красных.*капитан/)
  })

  it('normalizeConfig drops leavers and seats newcomers in the smaller team', () => {
    const c = normalizeConfig(config, ctx({ players: [...players.filter((p) => p.id !== 'bo'), P('new')] }))
    expect(c.seats.bo).toBeUndefined()
    expect(c.seats.new).toEqual({ team: 'blue', role: 'operative' })
    expect(c.seats.rs).toEqual(config.seats.rs)
  })

  it('set-seat allows changing team and role but not a second spymaster', () => {
    const c = handleConfigAction(config, 'ro', { type: 'set-seat', team: 'blue', role: 'operative' }, ctx())
    expect(c.seats.ro).toEqual({ team: 'blue', role: 'operative' })
    expect(() =>
      handleConfigAction(config, 'ro', { type: 'set-seat', team: 'red', role: 'spymaster' }, ctx()),
    ).toThrow(/уже есть капитан/)
    expect(() => handleConfigAction(config, 'ro', { type: 'set-seat', team: 'green', role: 'x' }, ctx())).toThrow(
      GameError,
    )
    // The spymaster may re-pick their own seat.
    expect(
      handleConfigAction(config, 'rs', { type: 'set-seat', team: 'red', role: 'spymaster' }, ctx()).seats.rs,
    ).toEqual({ team: 'red', role: 'spymaster' })
  })

  it('shuffle is host-only and produces a startable split', () => {
    expect(() => handleConfigAction(config, 'ro', { type: 'shuffle' }, ctx())).toThrow(/ведущий/)
    const c = handleConfigAction(config, 'rs', { type: 'shuffle' }, ctx())
    expect(Object.keys(c.seats).sort()).toEqual(players.map((p) => p.id).sort())
    expect(validateStart(players, c)).toBeNull()
  })

  it('rejects malformed actions', () => {
    for (const bad of [null, 5, 'x', {}, { type: 'nope' }]) {
      expect(() => handleConfigAction(config, 'ro', bad, ctx())).toThrow(GameError)
    }
  })
})

describe('clues', () => {
  it('only the current spymaster can give a clue', () => {
    const s = newGame()
    const t = s.turn
    expect(() => act(s, spy(other(t)), { type: 'clue', word: 'Море', number: 1 })).toThrow(/не ваш ход/)
    expect(() => act(s, op(t), { type: 'clue', word: 'Море', number: 1 })).toThrow(/только капитан/)
    expect(() => act(s, 'stranger', { type: 'clue', word: 'Море', number: 1 })).toThrow(/наблюдатель/)
    const s2 = act(s, spy(t), { type: 'clue', word: ' Море ', number: 2 })
    expect(s2.phase).toBe('guess')
    expect(s2.clue).toMatchObject({ word: 'Море', number: 2, team: t })
    expect(s2.guessesLeft).toBe(2)
    expect(s2.log.at(-1)).toMatchObject({ kind: 'clue', word: 'Море' })
    expect(() => act(s2, spy(t), { type: 'clue', word: 'Ещё', number: 1 })).toThrow(/уже дана/)
  })

  it('validates word and number', () => {
    const s = newGame()
    const sp = spy(s.turn)
    for (const word of ['', '  ', 'два слова', 'x'.repeat(31), 42, 'a_b']) {
      expect(() => act(s, sp, { type: 'clue', word, number: 1 })).toThrow(GameError)
    }
    for (const number of [-1, 10, 1.5, '3', null]) {
      expect(() => act(s, sp, { type: 'clue', word: 'Море', number })).toThrow(/от 0 до 9/)
    }
    expect(act(s, sp, { type: 'clue', word: 'Сине-зелёный', number: 'inf' }).guessesLeft).toBeNull()
    expect(act(s, sp, { type: 'clue', word: 'Море', number: 0 }).guessesLeft).toBeNull()
  })

  it('rejects a clue equal to an unrevealed board word (case and ё-insensitive)', () => {
    const s = newGame()
    const word = s.cards[0]!.word.toUpperCase()
    expect(() => validateClueWord(word, s.cards)).toThrow(/на столе/)
    expect(() => validateClueWord(word.replace(/Е/g, 'Ё'), s.cards)).toThrow(/на столе/)
  })
})

describe('guessing', () => {
  it('own card keeps the turn and spends a guess; limit is exactly the clue number', () => {
    let s = clue(newGame(), 2)
    const t = s.turn
    expect(s.guessesLeft).toBe(2)
    s = act(s, op(t), { type: 'guess', index: indexOf(s, t) })
    expect(s.turn).toBe(t)
    expect(s.guessesLeft).toBe(1)
    expect(s.guessesMade).toBe(1)
    s = act(s, op(t), { type: 'guess', index: indexOf(s, t) })
    expect(s.turn).toBe(other(t))
    expect(s.phase).toBe('clue')
    expect(s.log.at(-1)).toMatchObject({ kind: 'end-turn', reason: 'limit' })
    expect(s.guessesMade).toBe(0)
  })

  it('clue 1 allows exactly one guess', () => {
    let s = clue(newGame(), 1)
    const t = s.turn
    s = act(s, op(t), { type: 'guess', index: indexOf(s, t) })
    expect(s.turn).toBe(other(t))
    expect(s.log.filter((e) => e.kind === 'guess')).toHaveLength(1)
  })

  it('neutral passes the turn', () => {
    let s = clue(newGame(), 3)
    const t = s.turn
    s = act(s, op(t), { type: 'guess', index: indexOf(s, 'neutral') })
    expect(s.turn).toBe(other(t))
    expect(s.clue).toBeNull()
  })

  it('opponent card is revealed for them and passes the turn', () => {
    let s = clue(newGame(), 3)
    const t = s.turn
    const before = s.cards.filter((c) => c.type === other(t) && !c.revealed).length
    const idx = indexOf(s, other(t))
    s = act(s, op(t), { type: 'guess', index: idx })
    expect(s.cards[idx]!.revealed).toBe(true)
    expect(s.cards.filter((c) => c.type === other(t) && !c.revealed).length).toBe(before - 1)
    expect(s.turn).toBe(other(t))
  })

  it('assassin loses immediately', () => {
    let s = clue(newGame(), 3)
    const t = s.turn
    s = act(s, op(t), { type: 'guess', index: indexOf(s, 'assassin') })
    expect(s.phase).toBe('finished')
    expect(s.winner).toBe(other(t))
    expect(s.winReason).toBe('assassin')
    expect(codenames.isFinished(s)).toBe(true)
    expect(() => act(s, op(other(t)), { type: 'end-turn' })).toThrow(/окончена/)
  })

  it('unlimited guesses for 0 and ∞', () => {
    for (const n of [0, 'inf'] as const) {
      let s = clue(newGame(), n)
      const t = s.turn
      for (let i = 0; i < 5; i++) s = act(s, op(t), { type: 'guess', index: indexOf(s, t) })
      expect(s.turn).toBe(t)
      expect(s.guessesLeft).toBeNull()
    }
  })

  it('revealing all own cards wins', () => {
    let s = clue(newGame(), 'inf')
    const t = s.turn
    while (s.phase !== 'finished') s = act(s, op(t), { type: 'guess', index: indexOf(s, t) })
    expect(s.winner).toBe(t)
    expect(s.winReason).toBe('cards')
    expect(s.log.at(-1)).toEqual({ kind: 'win', team: t, reason: 'cards' })
  })

  it('revealing the last opponent card makes the opponent win', () => {
    let s = newGame()
    const t = s.turn
    const o = other(t)
    // Reveal all but one of the opponent's cards directly.
    const theirs = s.cards.flatMap((c, i) => (c.type === o ? [i] : []))
    for (const i of theirs.slice(1)) s.cards[i]!.revealed = true
    s = clue(s, 1)
    s = act(s, op(t), { type: 'guess', index: theirs[0]! })
    expect(s.winner).toBe(o)
  })

  it('enforces role, turn, phase and card state', () => {
    const s0 = newGame()
    const t = s0.turn
    expect(() => act(s0, op(t), { type: 'guess', index: 0 })).toThrow(/подсказки/)
    const s = clue(s0, 2)
    expect(() => act(s, spy(t), { type: 'guess', index: 0 })).toThrow(/Капитан не может/)
    expect(() => act(s, op(other(t)), { type: 'guess', index: 0 })).toThrow(/не ваш ход/)
    expect(() => act(s, 'stranger', { type: 'guess', index: 0 })).toThrow(/наблюдатель/)
    for (const index of [-1, 25, 1.5, '1', undefined]) {
      expect(() => act(s, op(t), { type: 'guess', index })).toThrow(/Некорректная/)
    }
    const idx = indexOf(s, t)
    const s2 = act(s, op(t), { type: 'guess', index: idx })
    expect(() => act(s2, 'ro2', { type: 'guess', index: idx })).toThrow(/уже открыта/)
  })

  it('does not mutate the input state', () => {
    const s = clue(newGame(), 2)
    const snapshot = structuredClone(s)
    act(s, op(s.turn), { type: 'guess', index: 0 })
    expect(s).toEqual(snapshot)
  })
})

describe('end turn', () => {
  it('is allowed only for current operatives after the first guess', () => {
    let s = clue(newGame(), 2)
    const t = s.turn
    expect(() => act(s, op(t), { type: 'end-turn' })).toThrow(/хотя бы одну/)
    s = act(s, op(t), { type: 'guess', index: indexOf(s, t) })
    expect(() => act(s, spy(t), { type: 'end-turn' })).toThrow(/только агенты/)
    expect(() => act(s, op(other(t)), { type: 'end-turn' })).toThrow(/не ваш ход/)
    s = act(s, t === 'red' ? 'ro2' : 'bo', { type: 'end-turn' }) // any operative of the team may end the turn
    expect(s.turn).toBe(other(t))
    expect(s.phase).toBe('clue')
    expect(s.guessesMade).toBe(0)
  })
})

describe('assign spymaster', () => {
  it('lets the host replace a disconnected spymaster', () => {
    const s = newGame()
    const offline = players.map((p) => (p.id === 'bs' ? { ...p, connected: false } : p))
    const c = ctx({ players: offline })
    expect(() => act(s, 'ro', { type: 'assign-spymaster', team: 'blue', playerId: 'bo' }, c)).toThrow(/ведущий/)
    const s2 = act(s, 'rs', { type: 'assign-spymaster', team: 'blue', playerId: 'bo' }, c)
    expect(s2.seats.bo).toEqual({ team: 'blue', role: 'spymaster' })
    expect(s2.seats.bs).toEqual({ team: 'blue', role: 'operative' })
    expect(getPlayerView(s2, 'bo').cards.every((c) => c.type !== null)).toBe(true)
    expect(getPlayerView(s2, 'bs').cards.every((c) => c.type === null)).toBe(true)
  })

  it('refuses when the spymaster is online or the target is invalid', () => {
    const s = newGame()
    expect(() => act(s, 'rs', { type: 'assign-spymaster', team: 'blue', playerId: 'bo' })).toThrow(/в сети/)
    const offline = ctx({ players: players.map((p) => (p.id === 'bs' ? { ...p, connected: false } : p)) })
    expect(() => act(s, 'rs', { type: 'assign-spymaster', team: 'blue', playerId: 'ro' }, offline)).toThrow(
      /другую команду/,
    )
    expect(() => act(s, 'rs', { type: 'assign-spymaster', team: 'blue', playerId: 'ghost' }, offline)).toThrow(
      /не найден/,
    )
    expect(() => act(s, 'rs', { type: 'assign-spymaster', team: 'blue', playerId: 'bs' }, offline)).toThrow(
      /не в сети/,
    )
  })
})

describe('player view', () => {
  it('operatives and spectators never see unrevealed colours', () => {
    let s = clue(newGame(), 'inf')
    const t = s.turn
    s = act(s, op(t), { type: 'guess', index: indexOf(s, t) })
    for (const id of ['ro', 'bo', 'ro2', 'stranger']) {
      const v = getPlayerView(s, id)
      for (const [i, c] of v.cards.entries()) {
        expect(c.type).toBe(s.cards[i]!.revealed ? s.cards[i]!.type : null)
      }
      // No colour of an unrevealed card anywhere in the serialized payload.
      const json = JSON.stringify(v)
      expect(json).not.toContain('assassin')
    }
    expect(getPlayerView(s, 'stranger').me).toBeNull()
  })

  it('spymasters see the full key', () => {
    const s = newGame()
    for (const id of ['rs', 'bs']) {
      expect(getPlayerView(s, id).cards.map((c) => c.type)).toEqual(s.cards.map((c) => c.type))
    }
  })

  it('reveals the full key to everyone when the game ends', () => {
    let s = clue(newGame(), 3)
    s = act(s, op(s.turn), { type: 'guess', index: indexOf(s, 'assassin') })
    expect(getPlayerView(s, 'ro').cards.map((c) => c.type)).toEqual(s.cards.map((c) => c.type))
  })

  it('reports remaining counts', () => {
    const s = newGame()
    const v = getPlayerView(s, 'ro')
    expect(v.remaining[s.startingTeam]).toBe(9)
    expect(v.remaining[other(s.startingTeam)]).toBe(8)
  })
})
