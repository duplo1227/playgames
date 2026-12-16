import { describe, expect, it } from 'vitest'
import { GameError, type GameContext, type GamePlayer } from '../../../shared/types/game'
import {
  DEFAULT_GUESS_PRICE_CONFIG,
  GP_REVEAL_SECONDS,
  PRICE_CATEGORIES,
  type GuessPriceConfig,
  type GuessPriceView,
  type PriceCategory,
  type PriceItem,
} from '../../../shared/types/guess-price'
import { seeded } from '../meme-shared/testing'
import { gameRegistry } from '../registry'
import { getPriceItems } from './items'
import { roundPoints } from '../../../shared/games/guess-price/price'
import { createGuessPrice, scoreGuesses, type GuessPriceState } from './logic'

const item = (id: string, priceUsd: number, category: PriceCategory = 'рекорды'): PriceItem => ({
  id,
  title: `Предмет ${id}`,
  hint: 'подсказка',
  priceUsd,
  category,
  year: 2020,
  source: `https://news.example/${id}-sold-for-${priceUsd}-dollars`,
  image: `/prices/${id}.webp`,
  credit: { site: 'news.example', page: `https://news.example/${id}-sold-for-${priceUsd}-dollars` },
})
const ITEMS: PriceItem[] = [
  ...Array.from({ length: 8 }, (_, i) => item(`rec${i}`, 1000 * (i + 1), 'рекорды')),
  ...Array.from({ length: 4 }, (_, i) => item(`lux${i}`, 5e6 * (i + 1), 'роскошь')),
  item('odd0', 13.37, 'дичь'),
  item('day0', 0.33, 'повседневное'),
]
const game = createGuessPrice(() => ITEMS)

const P = (id: string, connected = true): GamePlayer => ({ id, name: id[0]!.toUpperCase() + id.slice(1), connected })
const THREE = ['anna', 'boris', 'vera'].map((id) => P(id))
const clock = 1_000_000
const ctx = (over: Partial<GameContext> = {}): GameContext => ({ players: THREE, hostId: 'anna', rng: seeded(7), now: clock, ...over })
const config = (over: Partial<GuessPriceConfig> = {}): GuessPriceConfig => ({ ...DEFAULT_GUESS_PRICE_CONFIG, ...over })
const start = (over: Partial<GuessPriceConfig> = {}, c = ctx()) => game.init(c.players, config(over), c)
const act = (s: GuessPriceState, id: string, action: unknown, c = ctx()) => game.handleAction(s, id, action, c)
const view = (s: GuessPriceState, id: string, c = ctx()) => game.getPlayerView(s, id, c) as GuessPriceView
const expire = (s: GuessPriceState, c = ctx()) => game.tick!(s, { ...c, now: s.deadline! + 1 })
const price = (s: GuessPriceState) => s.item!.priceUsd

/** Every player in `guesses` answers (as a multiple of the price). */
function answer(s: GuessPriceState, factors: Record<string, number>, c = ctx()) {
  for (const [id, f] of Object.entries(factors)) s = act(s, id, { type: 'guess', value: price(s) * f }, c)
  return s
}

describe('scoring', () => {
  it('gives everyone 0…1000 by closeness on a log scale', () => {
    // 50 is ×2 too low, 300 is ×3 too high: on a log scale 50 is closer, though 300 is nearer in dollars.
    const r = scoreGuesses({ a: 50, b: 300, c: 1e6 }, 100)
    expect(r.map((x) => [x.playerId, x.points])).toEqual([['a', roundPoints(50, 100)], ['b', roundPoints(300, 100)], ['c', 0]])
    expect(r[0]!.points).toBeGreaterThan(r[1]!.points)
    expect(r[0]!.closest).toBe(true)
    expect(r[1]!.closest).toBe(false)
  })

  it('marks every tied closest guess, and they score the same', () => {
    const r = scoreGuesses({ a: 50, b: 200, c: 1000 }, 100)
    expect(r.filter((x) => x.closest).map((x) => x.playerId).sort()).toEqual(['a', 'b'])
    expect(r.find((x) => x.playerId === 'a')!.points).toBe(r.find((x) => x.playerId === 'b')!.points)
  })

  it('gives the full 1000 for a guess within ±2%', () => {
    const r = scoreGuesses({ a: 101.9, b: 98.5, c: 150 }, 100)
    expect(r.find((x) => x.playerId === 'a')).toMatchObject({ points: 1000, bullseye: true })
    expect(r.find((x) => x.playerId === 'b')).toMatchObject({ points: 1000, bullseye: true, closest: true })
    expect(r.find((x) => x.playerId === 'c')).toMatchObject({ bullseye: false })
    expect(scoreGuesses({ a: 102.5 }, 100)[0]!.points).toBeLessThan(1000)
  })

  it('marks the furthest guess as the miss of the year, but only a real outlier', () => {
    const r = scoreGuesses({ a: 90, b: 1e6, c: 120 }, 100)
    expect(r.filter((x) => x.worst).map((x) => x.playerId)).toEqual(['b'])
    expect(scoreGuesses({ a: 90 }, 100)[0]!.worst).toBe(false)
    expect(scoreGuesses({ a: 50, b: 200 }, 100).some((x) => x.worst)).toBe(false)
  })
})

describe('round flow', () => {
  it('is registered', () => {
    expect(gameRegistry.get('guess-price')).toBeDefined()
  })

  it('reveals when everyone has answered and scores the round', () => {
    let s = start()
    expect(s.phase).toBe('guess')
    s = answer(s, { anna: 1.5, boris: 4 })
    expect(s.phase).toBe('guess')
    s = answer(s, { vera: 0.1 })
    expect(s.phase).toBe('reveal')
    expect(s.scores).toEqual({ anna: roundPoints(1.5, 1), boris: roundPoints(4, 1), vera: roundPoints(0.1, 1) })
    expect(s.deadline).toBe(clock + GP_REVEAL_SECONDS * 1000)
  })

  it('reveals on timeout; whoever did not answer sits the round out', () => {
    let s = start()
    s = answer(s, { anna: 3, boris: 1.01 })
    s = expire(s)
    expect(s.phase).toBe('reveal')
    expect(s.scores).toEqual({ anna: roundPoints(3, 1), boris: 1000 })
    expect(s.scores.vera).toBeUndefined()
    const v = view(s, 'vera')
    expect(v.reveal!.guesses.map((g) => g.playerId)).toEqual(['boris', 'anna'])
  })

  it('reveals with no points when nobody answered', () => {
    const s = expire(start())
    expect(s.phase).toBe('reveal')
    expect(s.scores).toEqual({})
    expect(view(s, 'anna').reveal!.guesses).toEqual([])
  })

  it('does not wait for offline players', () => {
    const c = ctx({ players: [P('anna'), P('boris'), P('vera', false)] })
    const s = answer(start({}, c), { anna: 1, boris: 2 }, c)
    expect(s.phase).toBe('reveal')
  })

  it('lets a player change the answer before the reveal', () => {
    let s = start()
    s = answer(s, { anna: 10 })
    s = answer(s, { anna: 1 })
    s = expire(answer(s, { boris: 2 }))
    expect(s.scores.anna).toBe(1000)
  })

  it('moves on after the pause, and the host can skip it', () => {
    let s = expire(answer(start(), { anna: 1 }))
    const first = s.item!.id
    expect(() => act(s, 'boris', { type: 'next' })).toThrow('ведущий')
    s = act(s, 'anna', { type: 'next' })
    expect(s.phase).toBe('guess')
    expect(s.round).toBe(2)
    expect(s.item!.id).not.toBe(first)
    s = expire(expire(s))
    expect(s.round).toBe(3)
  })

  it('validates guesses', () => {
    const s = start()
    for (const value of [0, -1, Number.NaN, Infinity, '100', 1e16]) {
      expect(() => act(s, 'anna', { type: 'guess', value })).toThrow(GameError)
    }
    expect(() => act(s, 'stranger', { type: 'guess', value: 5 })).toThrow('не в этой комнате')
    const r = expire(s)
    expect(() => act(r, 'anna', { type: 'guess', value: 5 })).toThrow('нельзя')
  })
})

describe('game end', () => {
  it('ends after the chosen number of rounds; the highest total wins', () => {
    // Whole-dollar prices, so guesses aren't rounded to cents and totals are exact.
    let s = start({ rounds: 5, categories: ['рекорды'] })
    for (let round = 1; round <= 5; round++) {
      expect(s.phase).toBe('guess')
      expect(s.round).toBe(round)
      s = answer(s, { anna: 1, boris: 1.5, vera: 9 })
      expect(s.phase).toBe('reveal')
      s = expire(s)
    }
    expect(s.phase).toBe('game-end')
    expect(s.endReason).toBe('rounds')
    expect(game.isFinished(s)).toBe(true)
    expect(s.scores).toEqual({ anna: 5000, boris: 5 * roundPoints(1.5, 1), vera: 5 * roundPoints(9, 1) })
    expect(view(s, 'vera').winners).toEqual(['anna'])
  })

  it('declares a tie when totals are equal', () => {
    let s = start({ rounds: 5, categories: ['рекорды'] })
    while (s.phase !== 'game-end') s = expire(answer(s, { anna: 2, boris: 0.5, vera: 50 })) // all answered → reveal; expire → next
    expect(view(s, 'vera').winners!.sort()).toEqual(['anna', 'boris'])
  })

  it('never repeats an item; a small category gives a shorter game', () => {
    let s = start({ categories: ['роскошь'], rounds: 10 })
    expect(s.totalRounds).toBe(4)
    const seen = new Set<string>()
    while (s.phase !== 'game-end') {
      expect(seen.has(s.item!.id)).toBe(false)
      seen.add(s.item!.id)
      s = expire(expire(answer(s, seen.size === 1 ? { boris: 1 } : { boris: 3, vera: 1.5 })))
    }
    expect(seen.size).toBe(4)
    expect(s.scores).toEqual({ boris: 1000 + 3 * roundPoints(3, 1), vera: 3 * roundPoints(1.5, 1) })
    expect(view(s, 'anna').winners).toEqual(['boris'])
  })

  it('ends early if the items vanish from the manifest', () => {
    let items = ITEMS
    const g = createGuessPrice(() => items)
    const c = ctx()
    let s = g.init(c.players, config({ categories: ['дичь', 'повседневное'] }), c)
    items = ITEMS.filter((i) => i.id === s.item!.id)
    s = g.tick!(g.tick!(s, { ...c, now: s.deadline! + 1 }), { ...c, now: clock + 1e9 })
    expect(s.phase).toBe('game-end')
    expect(s.endReason).toBe('items')
  })

  it('has no winner when nobody scored', () => {
    let s = start({ categories: ['дичь'] })
    s = expire(expire(s))
    expect(s.phase).toBe('game-end')
    expect(view(s, 'anna').winners).toEqual([])
  })
})

describe('categories', () => {
  it('plays only items from the chosen categories', () => {
    let s = start({ categories: ['дичь', 'повседневное'] })
    const seen: string[] = []
    while (s.phase !== 'game-end') {
      seen.push(s.item!.category)
      s = expire(expire(s))
    }
    expect(seen.sort()).toEqual(['дичь', 'повседневное'])
    expect(s.totalRounds).toBe(2)
  })

  it('toggles one category against the current list, so fast taps never overwrite each other', () => {
    const c = ctx()
    const toggle = (cfg: GuessPriceConfig, category: unknown, who = 'anna') =>
      game.handleConfigAction(cfg, who, { type: 'toggle', category }, c)
    let cfg = config()
    for (const cat of ['рекорды', 'роскошь', 'дичь']) cfg = toggle(cfg, cat)
    expect(cfg.categories).toEqual(['повседневное'])
    expect(() => toggle(cfg, 'повседневное')).toThrow('хотя бы одну')
    expect(toggle(cfg, 'дичь').categories).toEqual(['дичь', 'повседневное'])
    expect(() => toggle(cfg, 'мебель')).toThrow(GameError)
    expect(() => toggle(cfg, 'дичь', 'boris')).toThrow('ведущий')
  })

  it('validates lobby settings', () => {
    const c = ctx()
    const set = (patch: unknown, who = 'anna') => game.handleConfigAction(config(), who, { type: 'set', patch }, c)
    expect(set({ rounds: 15, guessSeconds: 90 })).toMatchObject({ rounds: 15, guessSeconds: 90 })
    expect(set({ categories: ['повседневное', 'рекорды'] }).categories).toEqual(['рекорды', 'повседневное'])
    expect(() => set({ categories: [] })).toThrow('хотя бы одну')
    expect(() => set({ categories: ['мебель'] })).toThrow(GameError)
    expect(() => set({ rounds: 7 })).toThrow(GameError)
    expect(() => set({ guessSeconds: 30 })).toThrow(GameError)
    expect(() => set({ rounds: 5 }, 'boris')).toThrow('ведущий')
    expect(game.normalizeConfig({ ...config(), categories: ['мебель' as PriceCategory] }, c).categories).toEqual([...PRICE_CATEGORIES])
    // An old room config (first-to-N points) becomes the new default.
    expect(game.normalizeConfig({ pointsToWin: 7, guessSeconds: 90, categories: ['дичь'] } as never, c)).toEqual({ rounds: 10, guessSeconds: 90, categories: ['дичь'] })
    // A room still set to an old timer (30 s) moves to the new default (60 s).
    expect(game.normalizeConfig({ rounds: 5, guessSeconds: 30, categories: ['дичь'] }, c).guessSeconds).toBe(60)
  })

  it('needs 2+ players and items to start', () => {
    expect(game.validateStart([P('anna')], config())).toMatch(/минимум 2/)
    expect(game.validateStart(THREE, config())).toBeNull()
    const empty = createGuessPrice(() => ITEMS.filter((i) => i.category !== 'дичь'))
    expect(empty.validateStart(THREE, config({ categories: ['дичь'] }))).toMatch(/Нет предметов/)
  })
})

describe('hidden information', () => {
  it('never sends the price, source or other guesses before the reveal', () => {
    let s = start()
    s = answer(s, { anna: 1.5 })
    const secret = String(price(s))
    for (const id of ['anna', 'boris', 'vera']) {
      const v = view(s, id)
      const json = JSON.stringify(v)
      expect(v.reveal).toBeNull()
      expect(json).not.toContain('priceUsd')
      expect(json).not.toContain(secret)
      expect(json).not.toContain('news.example/')
      expect(v.item).toMatchObject({ title: s.item!.title, credit: 'news.example', image: s.item!.image })
    }
    // Only my own guess; others see that I answered, not what.
    expect(view(s, 'anna').myGuess).toBe(price(s) * 1.5)
    expect(view(s, 'boris').myGuess).toBeNull()
    expect(view(s, 'boris').progress).toEqual([
      { playerId: 'anna', done: true },
      { playerId: 'boris', done: false },
      { playerId: 'vera', done: false },
    ])
    const r = view(expire(s), 'boris')
    expect(r.reveal!.priceUsd).toBe(price(s))
    expect(r.reveal!.source).toContain('news.example/')
  })
})

describe('players coming and going', () => {
  it('keeps score and the current guess across a reconnect', () => {
    let s = expire(answer(start(), { anna: 1 }))
    s = expire(s)
    s = answer(s, { anna: 2 })
    const away = ctx({ players: [P('anna', false), P('boris'), P('vera')] })
    expect(view(s, 'anna', away).scores.find((r) => r.playerId === 'anna')!.score).toBe(1000)
    const back = ctx()
    expect(view(s, 'anna', back).myGuess).toBe(price(s) * 2)
    expect(s.scores.anna).toBe(1000)
  })

  it('lets a mid-game joiner play from 0', () => {
    let s = expire(expire(answer(start(), { anna: 1 })))
    const c = ctx({ players: [...THREE, P('dima')] })
    expect(view(s, 'dima', c).scores.find((r) => r.playerId === 'dima')!.score).toBe(0)
    s = answer(s, { dima: 1.01 }, c)
    s = expire(s, c)
    expect(s.scores.dima).toBe(1000)
  })

  it('drops the guess of a player who leaves and reveals if the rest have answered', () => {
    let s = answer(start(), { anna: 1, boris: 2 })
    const c = ctx({ players: [P('anna'), P('boris')] })
    s = game.onPlayerLeave!(s, 'vera', c)
    expect(s.phase).toBe('reveal')
  })
})

describe('real data', () => {
  it('the imported manifest is well formed', () => {
    const items = getPriceItems()
    expect(items.length).toBeGreaterThanOrEqual(100)
    expect(new Set(items.map((i) => i.id)).size).toBe(items.length)
    for (const i of items) {
      expect(PRICE_CATEGORIES).toContain(i.category)
      expect(i.priceUsd).toBeGreaterThan(0)
      expect(i.title.length).toBeGreaterThan(0)
      if (i.image) expect(i.image).toBe(`/prices/${i.id}.webp`)
    }
    for (const c of PRICE_CATEGORIES) expect(items.some((i) => i.category === c)).toBe(true)
  })
})

describe('timers', () => {
  it('gives 60 s to answer by default and a 12 s results pause', () => {
    let s = start()
    expect(s.deadline).toBe(clock + 60_000)
    s = answer(s, { anna: 1, boris: 1, vera: 1 })
    expect(s.phase).toBe('reveal')
    expect(s.deadline).toBe(clock + 12_000)
    expect(start({ guessSeconds: 90 }).deadline).toBe(clock + 90_000)
  })
})
