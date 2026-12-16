import { describe, expect, it } from 'vitest'
import { GameError, type GameContext, type GamePlayer } from '../../../shared/types/game'
import { SITUATIONS, situationIds } from '../../../shared/games/what-meme/situations'
import { EMPTY_LIBRARY_MESSAGE, type LibraryItem } from '../../../shared/types/meme-shared'
import {
  DEFAULT_WHAT_MEME_CONFIG,
  SITUATION_TAGS,
  type WhatMemeConfig,
  type WhatMemeView,
} from '../../../shared/types/what-meme'
import { gameRegistry } from '../registry'
import { seeded } from '../meme-shared/testing'
import { createWhatMeme, type WhatMemeState } from './logic'

const LIB: LibraryItem[] = Array.from({ length: 80 }, (_, i) => ({ id: `m${i}`, kind: 'meme', category: null, width: 1, height: 1 }))
const game = createWhatMeme(() => LIB)
const P = (id: string, connected = true): GamePlayer => ({ id, name: id[0]!.toUpperCase() + id.slice(1), connected })
const FOUR = ['anna', 'boris', 'vera', 'gleb'].map((id) => P(id))
const clock = 1_000_000
const ctx = (over: Partial<GameContext> = {}): GameContext => ({ players: FOUR, hostId: 'anna', rng: seeded(5), now: clock, ...over })
const config = (over: Partial<WhatMemeConfig> = {}): WhatMemeConfig => ({ ...DEFAULT_WHAT_MEME_CONFIG, ...over })
const start = (over: Partial<WhatMemeConfig> = {}, c = ctx()) => game.init(c.players, config(over), c)
const act = (s: WhatMemeState, id: string, action: unknown, c = ctx()) => game.handleAction(s, id, action, c)
const view = (s: WhatMemeState, id: string, c = ctx()) => game.getPlayerView(s, id, c) as WhatMemeView
const expire = (s: WhatMemeState, c = ctx()) => game.tick!(s, { ...c, now: s.deadline! + 1 })

function pickAll(s: WhatMemeState, c = ctx()) {
  for (const p of c.players) if (s.phase === 'pick' && !s.picks[p.id]) s = act(s, p.id, { type: 'pick', memeId: s.hands[p.id]![0] }, c)
  return s
}
const authorOf = (s: WhatMemeState, memeId: string) => s.entries.find((e) => e.memeId === memeId)!.authorId
const memeOf = (s: WhatMemeState, playerId: string) => s.entries.find((e) => e.authorId === playerId)!.memeId

/** Everyone votes for `target`'s meme (target votes for `fallback`'s). */
function voteFor(s: WhatMemeState, target: string, fallback: string, c = ctx()) {
  for (const p of c.players) {
    if (s.phase !== 'vote') break
    s = act(s, p.id, { type: 'vote', memeId: memeOf(s, p.id === target ? fallback : target) }, c)
  }
  return s
}

describe('situations', () => {
  it('has unique short cards, all tagged', () => {
    expect(SITUATIONS.length).toBeGreaterThanOrEqual(100)
    expect(new Set(SITUATIONS.map((s) => s.text)).size).toBe(SITUATIONS.length)
    for (const s of SITUATIONS) {
      expect(s.text.length).toBeLessThanOrEqual(90)
      expect(s.tags.length).toBeGreaterThan(0)
      for (const t of s.tags) expect(SITUATION_TAGS).toContain(t)
    }
    for (const t of SITUATION_TAGS) expect(situationIds([t]).length).toBeGreaterThanOrEqual(10)
  })

  it('uses only the chosen themes and does not repeat a card', () => {
    let s = start({ tags: ['учёба'] })
    const seen = new Set<number>()
    const total = situationIds(['учёба']).length
    for (let i = 0; i < total; i++) {
      expect(SITUATIONS[s.situation]!.tags).toContain('учёба')
      seen.add(s.situation)
      s = voteFor(pickAll(s), 'boris', 'anna')
      s = { ...s, scores: {} } // keep the game going
      s = act(s, 'anna', { type: 'next' })
    }
    expect(seen.size).toBe(total)
  })
})

describe('setup', () => {
  it('is registered as what-meme', () => {
    expect(gameRegistry.get('what-meme')?.name).toBe('Что за мем?')
  })

  it('needs 3 players, situations and enough memes', () => {
    expect(game.validateStart(FOUR.slice(0, 2), config())).toMatch(/минимум 3/)
    expect(game.validateStart(FOUR.slice(0, 3), config())).toBeNull()
    expect(createWhatMeme(() => []).validateStart(FOUR, config())).toBe(EMPTY_LIBRARY_MESSAGE)
    expect(createWhatMeme(() => LIB.slice(0, 20)).validateStart(FOUR, config())).toMatch(/20.*28/)
  })

  it('drops themes that no longer exist', () => {
    const c = game.normalizeConfig({ ...config(), tags: ['семья' as never, 'тусы'] }, ctx())
    expect(c.tags).toEqual(['тусы'])
  })

  it('validates host settings', () => {
    const set = (patch: unknown, who = 'anna') => game.handleConfigAction(config(), who, { type: 'set', patch }, ctx())
    expect(set({ goal: 'rounds', roundLimit: 12, pointsToWin: 10, handSize: 5, pickSeconds: 30, voteSeconds: 40, tags: ['быт'] })).toMatchObject({
      goal: 'rounds',
      roundLimit: 12,
      pointsToWin: 10,
      handSize: 5,
      pickSeconds: 30,
      voteSeconds: 40,
      tags: ['быт'],
    })
    expect(() => set({ handSize: 6 }, 'boris')).toThrow(/ведущий/)
    for (const bad of [{ goal: 'x' }, { pointsToWin: 6 }, { roundLimit: 3 }, { handSize: 4 }, { handSize: 9 }, { pickSeconds: 10 }, { voteSeconds: 25 }, { tags: ['политика'] }]) {
      expect(() => set(bad)).toThrow(GameError)
    }
  })

  it('deals hands without duplicates and shows a situation', () => {
    const s = start()
    const all = Object.values(s.hands).flat()
    expect(all).toHaveLength(28)
    expect(new Set(all).size).toBe(28)
    expect(view(s, 'vera').situation.length).toBeGreaterThan(5)
    expect(s.deadline).toBe(clock + 45_000)
  })
})

describe('a round', () => {
  it('picking: own hand only, once; one «Сменить руку» per game', () => {
    let s = start()
    expect(() => act(s, 'anna', { type: 'pick', memeId: s.hands.boris![0] })).toThrow(/нет в вашей руке/)
    const before = s.hands.anna!
    s = act(s, 'anna', { type: 'redraw' })
    expect(s.hands.anna!.some((id) => before.includes(id))).toBe(false)
    expect(() => act(s, 'anna', { type: 'redraw' })).toThrow(/один раз/)
    s = act(s, 'anna', { type: 'pick', memeId: s.hands.anna![0] })
    expect(() => act(s, 'anna', { type: 'pick', memeId: s.hands.anna![1] })).toThrow(/уже выбрали/)
    expect(view(s, 'boris').pickProgress.find((p) => p.playerId === 'anna')!.done).toBe(true)
  })

  it('timeout auto-picks for everyone who did not choose', () => {
    let s = start()
    s = act(s, 'anna', { type: 'pick', memeId: s.hands.anna![0] })
    s = expire(s)
    expect(s.phase).toBe('vote')
    expect(s.entries).toHaveLength(4)
    for (const p of FOUR) expect(s.hands[p.id]).toHaveLength(6)
  })

  it('you cannot vote for your own meme', () => {
    const s = pickAll(start())
    expect(() => act(s, 'boris', { type: 'vote', memeId: memeOf(s, 'boris') })).toThrow(/свой мем/)
    expect(() => act(s, 'boris', { type: 'vote', memeId: 'nope' })).toThrow(GameError)
    expect(view(s, 'boris').entries!.filter((e) => e.mine).map((e) => e.memeId)).toEqual([memeOf(s, 'boris')])
  })

  it('+1 per vote; the round winner is revealed with the author', () => {
    let s = pickAll(start())
    s = voteFor(s, 'vera', 'anna')
    expect(s.phase).toBe('reveal')
    expect(s.scores).toEqual({ vera: 3, anna: 1 })
    const v = view(s, 'gleb')
    expect(v.results![0]).toMatchObject({ authorId: 'vera', authorName: 'Vera', votes: 3, winner: true })
    expect(v.results!.filter((r) => r.winner)).toHaveLength(1)
    expect(v.scores[0]).toMatchObject({ playerId: 'vera', score: 3 })
  })

  it('voting ends on the timer too; offline players are not waited for', () => {
    const c = ctx({ players: FOUR.map((p) => (p.id === 'gleb' ? { ...p, connected: false } : p)) })
    let s = pickAll(start({}, c), c)
    expect(s.phase).toBe('vote') // gleb auto-picked
    s = act(s, 'anna', { type: 'vote', memeId: memeOf(s, 'boris') }, c)
    s = act(s, 'boris', { type: 'vote', memeId: memeOf(s, 'anna') }, c)
    expect(s.phase).toBe('vote')
    s = act(s, 'vera', { type: 'vote', memeId: memeOf(s, 'gleb') }, c)
    expect(s.phase).toBe('reveal')
    expect(s.scores).toEqual({ anna: 1, boris: 1, gleb: 1 })

    let t = pickAll(start())
    t = act(t, 'anna', { type: 'vote', memeId: memeOf(t, 'boris') })
    t = expire(t)
    expect(t.phase).toBe('reveal')
    expect(t.scores).toEqual({ boris: 1 })
  })

  it('played cards are replaced from the deck; hands never share a card', () => {
    let s = voteFor(pickAll(start()), 'vera', 'anna')
    s = act(s, 'anna', { type: 'next' })
    expect(s.round).toBe(2)
    for (const p of FOUR) expect(s.hands[p.id]).toHaveLength(7)
    const all = Object.values(s.hands).flat()
    expect(new Set(all).size).toBe(all.length)
  })

  it('only the host moves on; the timer also does', () => {
    const s = voteFor(pickAll(start()), 'vera', 'anna')
    expect(() => act(s, 'boris', { type: 'next' })).toThrow(/ведущий/)
    expect(expire(s).phase).toBe('pick')
  })
})

describe('winning', () => {
  it('first to the points target wins', () => {
    let s = start({ pointsToWin: 5 })
    s = voteFor(pickAll(s), 'vera', 'anna') // vera 3
    s = act(s, 'anna', { type: 'next' })
    s = voteFor(pickAll(s), 'vera', 'anna') // vera 6
    expect(view(s, 'anna').phase).toBe('reveal')
    s = act(s, 'anna', { type: 'next' })
    expect(s.phase).toBe('game-end')
    expect(game.isFinished(s)).toBe(true)
    expect(view(s, 'boris').winners).toEqual(['vera'])
  })

  it('round limit: most points after N rounds wins (ties share the win)', () => {
    let s = start({ goal: 'rounds', roundLimit: 5, pointsToWin: 5 })
    for (let r = 1; r <= 5; r++) {
      s = voteFor(pickAll(s), r % 2 ? 'vera' : 'boris', 'anna')
      s = act(s, 'anna', { type: 'next' })
      if (r < 5) expect(s.phase).toBe('pick') // the points target doesn't end a rounds game
    }
    expect(s.phase).toBe('game-end')
    expect(view(s, 'gleb').winners).toEqual(['vera'])
    expect(s.scores.vera).toBe(9)
  })
})

describe('views and leaving', () => {
  it('never leak other hands or authors before the reveal', () => {
    let s = start()
    const check = () => {
      for (const p of FOUR) {
        const v = view(s, p.id)
        const json = JSON.stringify(v)
        for (const other of FOUR) {
          if (other.id === p.id) continue
          for (const id of s.hands[other.id] ?? []) expect(json).not.toContain(`"${id}"`)
        }
        if (s.phase === 'pick' || s.phase === 'vote') {
          expect(v.results).toBeNull()
          expect(json).not.toMatch(/author/i)
          if (v.entries) expect(v.entries.filter((e) => e.mine)).toHaveLength(1)
        }
        if (s.phase === 'pick') expect(v.myPick === null || s.hands[p.id]!.includes(v.myPick)).toBe(true)
      }
    }
    check()
    s = act(s, 'boris', { type: 'pick', memeId: s.hands.boris![0] })
    check()
    expect(JSON.stringify(view(s, 'anna'))).not.toContain(s.picks.boris!)
    s = pickAll(s)
    check()
    s = act(s, 'anna', { type: 'vote', memeId: memeOf(s, 'vera') })
    check()
    expect(view(s, 'boris').myVote).toBeNull()
    expect(view(s, 'boris').voted).toBe(1)
  })

  it('a player leaving mid-pick or mid-vote is not waited for; their meme stays', () => {
    let s = start()
    for (const id of ['anna', 'boris', 'vera']) s = act(s, id, { type: 'pick', memeId: s.hands[id]![0] })
    const rest = ctx({ players: FOUR.filter((p) => p.id !== 'gleb') })
    s = game.onPlayerLeave!(s, 'gleb', rest)
    expect(s.phase).toBe('vote')
    expect(s.entries).toHaveLength(3)

    let t = pickAll(start())
    for (const id of ['anna', 'boris', 'vera']) t = act(t, id, { type: 'vote', memeId: memeOf(t, id === 'gleb' ? 'anna' : 'gleb') })
    t = game.onPlayerLeave!(t, 'gleb', rest)
    expect(t.phase).toBe('reveal')
    expect(t.scores.gleb).toBe(3)
    expect(authorOf(t, memeOf(t, 'gleb'))).toBe('gleb')
  })
})
