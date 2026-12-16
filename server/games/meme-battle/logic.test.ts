import { describe, expect, it } from 'vitest'
import { GameError, type GameContext, type GamePlayer } from '../../../shared/types/game'
import {
  DEFAULT_BATTLE_CONFIG,
  POINTS_CHAMPION,
  POINTS_DUEL,
  type MemeBattleConfig,
  type MemeBattleView,
} from '../../../shared/types/meme-battle'
import { EMPTY_LIBRARY_MESSAGE, type LibraryItem } from '../../../shared/types/meme-shared'
import { gameRegistry } from '../registry'
import * as B from '../meme-shared/bracket'
import { seeded } from '../meme-shared/testing'
import { createMemeBattle, type MemeBattleState } from './logic'

const library = (n: number, kind: 'meme' | 'sticker' = 'meme'): LibraryItem[] =>
  Array.from({ length: n }, (_, i) => ({ id: `${kind[0]}${i}`, kind, category: i % 2 ? 'работа' : 'котики', width: 1, height: 1 }))

const LIB = [...library(60), ...library(20, 'sticker')]
const game = createMemeBattle(() => LIB)
const P = (id: string, connected = true): GamePlayer => ({ id, name: id[0]!.toUpperCase() + id.slice(1), connected })
const THREE = ['anna', 'boris', 'vera'].map((id) => P(id))
const FOUR = [...THREE, P('gleb')]

const clock = 1_000_000
const ctx = (over: Partial<GameContext> = {}): GameContext => ({ players: FOUR, hostId: 'anna', rng: seeded(3), now: clock, ...over })
const config = (over: Partial<MemeBattleConfig> = {}): MemeBattleConfig => ({ ...DEFAULT_BATTLE_CONFIG, ...over })
const start = (over: Partial<MemeBattleConfig> = {}, c = ctx()) => game.init(c.players, config(over), c)
const act = (s: MemeBattleState, id: string, action: unknown, c = ctx()) => game.handleAction(s, id, action, c)
const expire = (s: MemeBattleState, c: Partial<GameContext> = {}) => game.tick!(s, ctx({ now: s.deadline! + 1, ...c }))
const view = (s: MemeBattleState, id: string, c = ctx()) => game.getPlayerView(s, id, c) as MemeBattleView

/** Everyone picks the first card(s) of their hand. */
function pickAll(s: MemeBattleState, c = ctx()) {
  for (const p of c.players) {
    if (s.phase !== 'pick') break
    s = act(s, p.id, { type: 'pick', memeIds: s.hands[p.id]!.slice(0, s.config.picksPerRound) }, c)
  }
  return s
}

/** Eligible voters vote for side "a" until the round ends. */
function playRound(s: MemeBattleState, c = ctx()) {
  s = pickAll(s, c)
  while (s.phase !== 'round-end' && s.phase !== 'game-end') {
    if (s.phase === 'duel') {
      for (const id of [...s.bracket!.eligible]) if (s.phase === 'duel') s = act(s, id, { type: 'vote', side: 'a' }, c)
      if (s.phase === 'duel') s = expire(s, { players: c.players })
    } else s = expire(s, { players: c.players })
  }
  return s
}

describe('setup', () => {
  it('is registered as meme-battle', () => {
    expect(gameRegistry.get('meme-battle')?.name).toBe('Мем-баттл')
  })

  it('needs 3 players and enough memes in the library', () => {
    expect(game.validateStart(THREE.slice(0, 2), config())).toMatch(/минимум 3/)
    expect(game.validateStart(THREE, config())).toBeNull()
    expect(createMemeBattle(() => []).validateStart(THREE, config())).toBe(EMPTY_LIBRARY_MESSAGE)
    expect(game.validateStart(FOUR, config({ source: 'stickers', handSize: 8 }))).toMatch(/20.*32/)
    expect(game.validateStart(THREE, config({ categories: ['meme:нет'] }))).toMatch(/нет мемов/)
  })

  it('validates host settings', () => {
    const set = (patch: unknown, who = 'anna') => game.handleConfigAction(config(), who, { type: 'set', patch }, ctx())
    expect(set({ rounds: 5, handSize: 10, picksPerRound: 2, pickSeconds: 60, voteSeconds: 20, source: 'memes' })).toMatchObject({
      rounds: 5,
      handSize: 10,
      picksPerRound: 2,
      pickSeconds: 60,
      voteSeconds: 20,
      source: 'memes',
    })
    expect(() => set({ rounds: 2 }, 'boris')).toThrow(/ведущий/)
    for (const bad of [{ rounds: 2 }, { handSize: 5 }, { handSize: 11 }, { picksPerRound: 3 }, { pickSeconds: 40 }, { voteSeconds: 9 }, { voteSeconds: 21 }, { theme: 'x'.repeat(61) }]) {
      expect(() => set(bad)).toThrow(GameError)
    }
  })

  it('deals every player a hand from the filtered library, no duplicates', () => {
    const s = start({ source: 'stickers', handSize: 5 }, ctx({ players: THREE }))
    const all = Object.values(s.hands).flat()
    expect(all).toHaveLength(15)
    expect(new Set(all).size).toBe(15)
    expect(all.every((id) => id.startsWith('s'))).toBe(true)
    expect(s.phase).toBe('pick')
    expect(s.deadline).toBe(clock + 45_000)
  })
})

describe('picking', () => {
  it('accepts exactly the configured number of memes from your own hand', () => {
    const s = start({ picksPerRound: 2 })
    const hand = s.hands.boris!
    expect(() => act(s, 'boris', { type: 'pick', memeIds: [hand[0]] })).toThrow(/2 мема/)
    expect(() => act(s, 'boris', { type: 'pick', memeIds: [hand[0], hand[0]] })).toThrow(GameError)
    expect(() => act(s, 'boris', { type: 'pick', memeIds: [hand[0], s.hands.vera![0]] })).toThrow(/нет в вашей руке/)
    const next = act(s, 'boris', { type: 'pick', memeIds: hand.slice(0, 2) })
    expect(next.picks.boris).toEqual(hand.slice(0, 2))
  })

  it('«Сменить руку» works twice per game, only before picking', () => {
    let s = start()
    const before = s.hands.boris!
    s = act(s, 'boris', { type: 'redraw' })
    expect(s.hands.boris).toHaveLength(8)
    expect(s.hands.boris!.some((id) => before.includes(id))).toBe(false)
    s = act(s, 'boris', { type: 'redraw' })
    expect(() => act(s, 'boris', { type: 'redraw' })).toThrow(/дважды/)
    expect(view(s, 'boris').redrawsLeft).toBe(0)
    const picked = act(s, 'vera', { type: 'pick', memeIds: [s.hands.vera![0]] })
    expect(() => act(picked, 'vera', { type: 'redraw' })).toThrow(/уже выбрали/)
  })

  it('timeout auto-picks for players who did not choose', () => {
    let s = start()
    s = act(s, 'anna', { type: 'pick', memeIds: [s.hands.anna![0]] })
    s = expire(s)
    expect(s.phase === 'byes' || s.phase === 'duel').toBe(true)
    for (const p of FOUR) expect(s.picks[p.id]).toHaveLength(1)
    expect(s.bracket!.entries).toHaveLength(4)
  })

  it('does not wait for offline players', () => {
    const c = ctx({ players: FOUR.map((p) => (p.id === 'gleb' ? { ...p, connected: false } : p)) })
    let s = start({}, c)
    for (const id of ['anna', 'boris', 'vera']) s = act(s, id, { type: 'pick', memeIds: [s.hands[id]![0]] }, c)
    expect(s.phase).not.toBe('pick')
    expect(s.picks.gleb).toHaveLength(1) // auto-picked
  })

  it('3 players × 1 meme → bracket of 4 with one bye', () => {
    const s = pickAll(start({}, ctx({ players: THREE })), ctx({ players: THREE }))
    expect(s.phase).toBe('byes')
    expect(s.bracket!.rounds[0]!.filter((m) => m.bye)).toHaveLength(1)
  })

  it('3 players × 2 memes → 6 memes, 2 byes, no same-author first duel', () => {
    const c = ctx({ players: THREE })
    const s = pickAll(start({ picksPerRound: 2 }, c), c)
    const b = s.bracket!
    expect(b.entries).toHaveLength(6)
    expect(b.rounds[0]!.filter((m) => m.bye)).toHaveLength(2)
    for (const m of b.rounds[0]!.filter((x) => !x.bye)) expect(B.authorOf(b, m.a)).not.toBe(B.authorOf(b, m.b))
  })
})

describe('duels and scoring', () => {
  it('authors of either meme cannot vote', () => {
    let s = pickAll(start())
    const m = B.currentMatch(s.bracket!)
    const authors = [B.authorOf(s.bracket!, m.a), B.authorOf(s.bracket!, m.b)]
    expect(s.bracket!.eligible.sort()).toEqual(FOUR.map((p) => p.id).filter((id) => !authors.includes(id)).sort())
    expect(() => act(s, authors[0]!, { type: 'vote', side: 'b' })).toThrow(/вашим мемом/)
    expect(view(s, authors[0]!).duel!.canVote).toBe(false)
    s = act(s, s.bracket!.eligible[0]!, { type: 'vote', side: 'a' })
    expect(view(s, 'anna').duel!.voted).toBe(1)
  })

  it('tie → one 10 s revote → coin', () => {
    let s = pickAll(start())
    const [x, y] = s.bracket!.eligible
    s = act(s, x!, { type: 'vote', side: 'a' })
    s = act(s, y!, { type: 'vote', side: 'b' })
    expect(s.phase).toBe('duel')
    expect(s.bracket!.revote).toBe(true)
    expect(s.deadline).toBe(clock + 10_000)
    s = expire(s, { rng: () => 0.9 })
    const m = s.bracket!.rounds[0]![s.bracket!.match]!
    expect(m.coin).toBe(true)
    expect(m.winner).toBe(m.b)
    expect(s.phase).toBe('result')
  })

  it('+1 per duel won, +3 for the round champion; scores are shown only after the round', () => {
    let s = pickAll(start())
    const shownDuring: number[] = []
    while (s.phase !== 'round-end') {
      if (s.phase === 'duel') {
        for (const id of [...s.bracket!.eligible]) if (s.phase === 'duel') s = act(s, id, { type: 'vote', side: 'a' })
      } else s = expire(s)
      shownDuring.push(view(s, 'anna').scores.reduce((t, r) => t + r.score, 0))
    }
    shownDuring.pop() // the round-end view itself
    expect(shownDuring.every((t) => t === 0)).toBe(true)

    const b = s.bracket!
    const wins: Record<string, number> = {}
    for (const round of b.rounds) for (const m of round) if (!m.bye) wins[B.authorOf(b, m.winner)!] = (wins[B.authorOf(b, m.winner)!] ?? 0) + 1
    const champion = B.authorOf(b, B.champion(b))!
    for (const p of FOUR) {
      const expected = (wins[p.id] ?? 0) * POINTS_DUEL + (p.id === champion ? POINTS_CHAMPION : 0)
      expect(s.scores[p.id] ?? 0).toBe(expected)
    }
    const v = view(s, 'boris')
    expect(v.reveal!.champion!.authorId).toBe(champion)
    expect(Object.keys(v.reveal!.authors)).toHaveLength(4)
    expect(v.scores[0]!.playerId).toBe(champion)
  })

  it('plays the configured rounds, then ends with «Мем вечера»', () => {
    let s = start({ rounds: 3 })
    for (let r = 1; r <= 3; r++) {
      expect(s.round).toBe(r)
      s = playRound(s)
      expect(s.phase).toBe('round-end')
      s = act(s, 'anna', { type: 'next-round' })
    }
    expect(s.phase).toBe('game-end')
    expect(game.isFinished(s)).toBe(true)
    const v = view(s, 'vera')
    expect(v.memeOfNight!.votes).toBeGreaterThan(0)
    expect(v.scores.reduce((t, r) => t + r.score, 0)).toBe(3 * (3 * POINTS_DUEL + POINTS_CHAMPION))
  })

  it('hands are topped up between rounds and played memes go back to the deck', () => {
    let s = playRound(start())
    s = act(s, 'anna', { type: 'next-round' })
    for (const p of FOUR) expect(s.hands[p.id]).toHaveLength(8)
    const inHands = Object.values(s.hands).flat()
    expect(new Set(inHands).size).toBe(inHands.length)
  })

  it('only the host skips the round result; the timer also moves on', () => {
    const s = playRound(start())
    expect(() => act(s, 'boris', { type: 'next-round' })).toThrow(/ведущий/)
    expect(expire(s).phase).toBe('pick')
  })
})

describe('player views', () => {
  it('no theme is shown when the host left it empty', () => {
    expect(view(start(), 'boris').theme).toBeNull()
    expect(view(start({ theme: 'Мем про понедельник' }), 'boris').theme).toBe('Мем про понедельник')
  })

  it('never leak other hands or authors before the reveal', () => {
    let s = start()
    const check = () => {
      for (const p of FOUR) {
        const v = view(s, p.id)
        const json = JSON.stringify(v)
        for (const other of FOUR) {
          if (other.id === p.id) continue
          for (const id of s.hands[other.id] ?? []) {
            if (!(s.bracket?.entries.some((e) => e.memeId === id))) expect(json).not.toContain(`"${id}"`)
          }
        }
        if (s.phase !== 'round-end' && s.phase !== 'game-end') {
          expect(v.reveal).toBeNull()
          expect(json).not.toMatch(/author/i)
        }
      }
    }
    check()
    s = pickAll(s)
    check()
    while (s.phase !== 'round-end') {
      if (s.phase === 'duel') for (const id of [...s.bracket!.eligible]) if (s.phase === 'duel') s = act(s, id, { type: 'vote', side: 'b' })
      if (s.phase !== 'duel' && s.phase !== 'round-end') s = expire(s)
      check()
    }
  })

  it('my picks are visible to me only', () => {
    let s = start()
    const pick = s.hands.boris![0]!
    s = act(s, 'boris', { type: 'pick', memeIds: [pick] })
    expect(view(s, 'boris').myPicks).toEqual([pick])
    expect(view(s, 'vera').myPicks).toBeNull()
    expect(view(s, 'vera').pickProgress.find((p) => p.playerId === 'boris')!.done).toBe(true)
  })
})

describe('leaving', () => {
  it('a player leaving during the pick returns their hand and is not waited for', () => {
    let s = start()
    for (const id of ['anna', 'boris', 'vera']) s = act(s, id, { type: 'pick', memeIds: [s.hands[id]![0]] })
    expect(s.phase).toBe('pick')
    const rest = ctx({ players: FOUR.filter((p) => p.id !== 'gleb') })
    s = game.onPlayerLeave!(s, 'gleb', rest)
    expect(s.hands.gleb).toBeUndefined()
    expect(s.phase).not.toBe('pick')
    expect(s.bracket!.entries).toHaveLength(3)
  })

  it('memes of a player who left stay in the bracket', () => {
    let s = pickAll(start())
    const rest = ctx({ players: FOUR.filter((p) => p.id !== 'gleb') })
    s = game.onPlayerLeave!(s, 'gleb', rest)
    expect(s.bracket!.entries.some((e) => e.authorId === 'gleb')).toBe(true)
  })
})
