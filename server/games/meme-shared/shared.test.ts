import { seeded } from './testing'
import { describe, expect, it } from 'vitest'
import type { GamePlayer } from '../../../shared/types/game'
import { EMPTY_LIBRARY_MESSAGE, roundName, type Entry, type LibraryItem } from '../../../shared/types/meme-shared'
import * as B from './bracket'
import { autoPick, createDeck, discardCards, drawCards, fillHand, redrawHand } from './deck'
import { filterLibrary, patchFilter, poolError, summarizeLibrary } from './library'

const ids = (n: number) => Array.from({ length: n }, (_, i) => `m${i}`)

describe('deck', () => {
  it('deals hands without duplicates', () => {
    const deck = createDeck(ids(40), seeded(1))
    const hands = [0, 1, 2, 3].map(() => fillHand(deck, [], 8, seeded(2)))
    const all = hands.flat()
    expect(all).toHaveLength(32)
    expect(new Set(all).size).toBe(32)
    expect(deck.draw).toHaveLength(8)
    for (const id of deck.draw) expect(all).not.toContain(id)
  })

  it('reshuffles the discard pile when the draw pile runs out', () => {
    const deck = createDeck(ids(10), seeded(1))
    const first = drawCards(deck, 10, seeded(1))
    expect(deck.draw).toHaveLength(0)
    discardCards(deck, first.slice(0, 4))
    const again = drawCards(deck, 6, seeded(3))
    expect(again.sort()).toEqual(first.slice(0, 4).sort()) // only the 4 discards are available
    expect(deck.discard).toHaveLength(0)
  })

  it('never hands out a card that is still in someone’s hand', () => {
    const rng = seeded(5)
    const deck = createDeck(ids(12), rng)
    let a = fillHand(deck, [], 6, rng)
    let b = fillHand(deck, [], 6, rng)
    for (let i = 0; i < 20; i++) {
      const played = a.slice(0, 2)
      a = a.slice(2)
      discardCards(deck, played)
      a = fillHand(deck, a, 6, rng)
      b = redrawHand(deck, b, rng)
      expect(new Set([...a, ...b]).size).toBe(a.length + b.length)
    }
  })

  it('redraw swaps the whole hand for different cards when possible', () => {
    const deck = createDeck(ids(30), seeded(9))
    const hand = fillHand(deck, [], 8, seeded(9))
    const next = redrawHand(deck, hand, seeded(9))
    expect(next).toHaveLength(8)
    for (const id of next) expect(hand).not.toContain(id)
    expect(deck.discard.sort()).toEqual(hand.sort())
  })

  it('auto-pick takes distinct cards from the hand', () => {
    const hand = ids(8)
    const picks = autoPick(hand, 2, seeded(4))
    expect(picks).toHaveLength(2)
    expect(new Set(picks).size).toBe(2)
    for (const p of picks) expect(hand).toContain(p)
    expect(autoPick(['x'], 2, seeded(4))).toEqual(['x'])
  })
})

describe('library filter', () => {
  const lib: LibraryItem[] = [
    { id: 'a1', kind: 'meme', category: 'работа', width: 1, height: 1 },
    { id: 'a2', kind: 'meme', category: 'котики', width: 1, height: 1 },
    { id: 'a3', kind: 'meme', category: null, width: 1, height: 1 },
    { id: 's1', kind: 'sticker', category: 'утки', width: 1, height: 1 },
  ]
  it('filters by source and categories', () => {
    expect(filterLibrary(lib, { source: 'all', categories: [] })).toHaveLength(4)
    expect(filterLibrary(lib, { source: 'stickers', categories: [] })).toEqual(['s1'])
    expect(filterLibrary(lib, { source: 'memes', categories: [] })).toEqual(['a1', 'a2', 'a3'])
    expect(filterLibrary(lib, { source: 'all', categories: ['meme:работа', 'sticker:утки'] })).toEqual(['a1', 's1'])
    expect(filterLibrary(lib, { source: 'stickers', categories: ['meme:работа'] })).toEqual([])
  })
  it('summarises categories', () => {
    const s = summarizeLibrary(lib)
    expect([s.total, s.memes, s.stickers]).toEqual([4, 3, 1])
    const keys = s.categories.map((c) => c.key)
    expect(new Set(keys)).toEqual(new Set(['meme:работа', 'meme:котики', 'meme:', 'sticker:утки']))
    expect(keys.at(-1)).toBe('sticker:утки') // memes first, then stickers
    expect(s.categories.find((c) => c.key === 'meme:')!.name).toBe('Без категории')
  })
  it('explains an empty or too small pool', () => {
    expect(poolError([], { source: 'all', categories: [] }, 1, 'x')).toBe(EMPTY_LIBRARY_MESSAGE)
    expect(poolError(lib, { source: 'all', categories: ['meme:нет'] }, 1, 'x')).toMatch(/нет мемов/)
    expect(poolError(lib, { source: 'all', categories: [] }, 10, 'игроки × рука')).toMatch(/4.*10/)
    expect(poolError(lib, { source: 'all', categories: [] }, 4, 'x')).toBeNull()
  })
  it('validates filter patches', () => {
    expect(patchFilter({ source: 'all', categories: [] }, { source: 'stickers', categories: ['a', 'a'] })).toEqual({
      source: 'stickers',
      categories: ['a'],
    })
    expect(() => patchFilter({ source: 'all', categories: [] }, { source: 'gifs' })).toThrow()
    expect(() => patchFilter({ source: 'all', categories: [] }, { categories: 'x' })).toThrow()
  })
})

describe('bracket', () => {
  const entries = (authors: string[]): Entry[] => authors.map((authorId, i) => ({ memeId: `m${i}`, authorId }))
  const author = (list: Entry[], id: string | null) => list.find((e) => e.memeId === id)?.authorId

  it('pads to a power of two with byes; every meme appears once', () => {
    for (let n = 2; n <= 40; n++) {
      const list = entries(Array.from({ length: n }, (_, i) => `p${i % 5}`))
      const round = B.buildFirstRound(list, seeded(n))
      const size = B.nextPowerOfTwo(n)
      expect(round).toHaveLength(size / 2)
      expect(round.flatMap((m) => [m.a, m.b]).filter(Boolean).sort()).toEqual(list.map((e) => e.memeId).sort())
      expect(round.filter((m) => m.bye)).toHaveLength(size - n)
      for (const m of round.filter((x) => x.bye)) expect([m.b, m.winner]).toEqual([null, m.a])
    }
  })

  it('avoids same-author first duels whenever possible', () => {
    const cases = [
      ['a', 'a', 'b', 'b', 'c', 'c'], // 3 players × 2 memes
      ['a', 'b', 'c'], // 3 players × 1
      ['a', 'a', 'a', 'b', 'b', 'b', 'c', 'c'],
      ['a', 'a', 'a', 'b', 'c'],
    ]
    for (const authors of cases) {
      const list = entries(authors)
      for (let seed = 0; seed < 50; seed++) {
        const same = B.buildFirstRound(list, seeded(seed)).filter((m) => !m.bye && author(list, m.a) === author(list, m.b))
        expect(same, `${authors.join('')} / ${seed}`).toHaveLength(0)
      }
    }
  })

  it('pairs the same author only when unavoidable, and only once', () => {
    const list = entries(['a', 'a', 'a', 'b'])
    for (let seed = 0; seed < 30; seed++) {
      expect(B.buildFirstRound(list, seeded(seed)).filter((m) => author(list, m.a) === author(list, m.b))).toHaveLength(1)
    }
  })

  it('names rounds', () => {
    expect([1, 2, 4, 8].map(roundName)).toEqual(['Финал', 'Полуфинал', '1/4 финала', '1/8 финала'])
  })

  const P = (id: string, connected = true): GamePlayer => ({ id, name: id, connected })
  it('excludes both authors from voting; a same-author duel excludes only that author', () => {
    const players = ['a', 'b', 'c', 'd'].map((id) => P(id))
    const b = B.createBracket(entries(['a', 'b']), seeded(1))
    B.advance(b)
    B.startVoting(b, players, false)
    expect(b.eligible.sort()).toEqual(['c', 'd'])
    expect(() => B.castVote(b, 'a', 'a', players)).toThrow(/вашим мемом/)

    const same = B.createBracket(entries(['a', 'a']), seeded(1))
    B.advance(same)
    B.startVoting(same, players, false)
    expect(same.eligible.sort()).toEqual(['b', 'c', 'd'])
  })

  it('tie → revote → coin', () => {
    const players = ['a', 'b', 'c', 'd'].map((id) => P(id))
    const b = B.createBracket(entries(['a', 'b']), seeded(1))
    B.advance(b)
    B.startVoting(b, players, false)
    B.castVote(b, 'c', 'a', players)
    B.castVote(b, 'd', 'b', players)
    expect(B.resolveDuel(b, () => 0.1)).toBe('revote')
    B.startVoting(b, players, true)
    const res = B.resolveDuel(b, () => 0.1)
    expect(res).toEqual({ winner: B.currentMatch(b).a, loser: B.currentMatch(b).b })
    expect(B.currentMatch(b).coin).toBe(true)
  })
})
