import { GameError, type GamePlayer } from '../../../shared/types/game'
import {
  roundName,
  type BracketView,
  type DuelView,
  type Entry,
  type Match,
  type Side,
} from '../../../shared/types/meme-shared'
import { shuffle } from './deck'

/**
 * Knockout bracket with anonymous duels. Pure data + helpers that mutate the
 * bracket they get; the game decides phases and timers.
 */
export interface Bracket {
  entries: Entry[]
  rounds: Match[][]
  round: number
  match: number
  /** Current duel's votes: playerId → side. */
  votes: Record<string, Side>
  /** Players expected to vote in the current duel. */
  eligible: string[]
  revote: boolean
}

export const nextPowerOfTwo = (n: number) => {
  let p = 2
  while (p < n) p *= 2
  return p
}

const emptyResult = { votesA: 0, votesB: 0, revoted: false, coin: false }

/**
 * First round. Pads to a power of two with byes (one meme, no opponent,
 * advances automatically). Avoids pairing two memes by the same author when
 * possible: byes and pairs are always taken from the authors with the most
 * memes left.
 */
export function buildFirstRound(entries: readonly Entry[], rng: () => number): Match[] {
  let byes = nextPowerOfTwo(entries.length) - entries.length
  const groups = new Map<string, Entry[]>()
  for (const e of shuffle(entries, rng)) {
    const g = groups.get(e.authorId)
    if (g) g.push(e)
    else groups.set(e.authorId, [e])
  }
  const largest = () =>
    [...groups.entries()].filter(([, g]) => g.length > 0).sort((x, y) => y[1].length - x[1].length)

  const matches: Match[] = []
  while (byes-- > 0) {
    const e = largest()[0]![1].pop()!
    matches.push({ a: e.memeId, b: null, winner: e.memeId, bye: true, ...emptyResult })
  }
  for (let order = largest(); order.length > 0; order = largest()) {
    const first = order[0]![1].pop()!
    const second = (order[1] ?? order[0]!)[1].pop()!
    matches.push({ a: first.memeId, b: second.memeId, winner: null, bye: false, ...emptyResult })
  }
  return shuffle(matches, rng)
}

export function createBracket(entries: readonly Entry[], rng: () => number): Bracket {
  return {
    entries: entries.map((e) => ({ ...e })),
    rounds: [buildFirstRound(entries, rng)],
    round: 0,
    match: -1,
    votes: {},
    eligible: [],
    revote: false,
  }
}

export const hasByes = (b: Bracket) => b.rounds[0]!.some((m) => m.bye)
export const authorOf = (b: Bracket, memeId: string | null) =>
  memeId ? b.entries.find((e) => e.memeId === memeId)?.authorId : undefined
export const currentMatch = (b: Bracket) => b.rounds[b.round]![b.match]!

/** Move to the next undecided duel, building rounds as needed. False when the bracket is complete. */
export function advance(b: Bracket): boolean {
  for (;;) {
    const round = b.rounds[b.round]!
    const next = round.findIndex((m, i) => i > b.match && m.winner === null)
    if (next >= 0) {
      b.match = next
      return true
    }
    if (round.length === 1) return false
    const out: Match[] = []
    for (let i = 0; i < round.length; i += 2) {
      out.push({ a: round[i]!.winner, b: round[i + 1]!.winner, winner: null, bye: false, ...emptyResult })
    }
    b.rounds.push(out)
    b.round++
    b.match = -1
  }
}

export function champion(b: Bracket): string | null {
  const last = b.rounds.at(-1)!
  return last.length === 1 ? last[0]!.winner : null
}

/** Room members who may vote in the current duel: online, not an author of either meme. */
export function eligibleVoters(b: Bracket, players: readonly GamePlayer[]): string[] {
  const m = currentMatch(b)
  const authors = new Set([authorOf(b, m.a), authorOf(b, m.b)])
  return players.filter((p) => p.connected && !authors.has(p.id)).map((p) => p.id)
}

export function startVoting(b: Bracket, players: readonly GamePlayer[], revote: boolean) {
  b.revote = revote
  b.votes = {}
  b.eligible = eligibleVoters(b, players)
}

export function castVote(b: Bracket, playerId: string, side: unknown, players: readonly GamePlayer[]) {
  if (side !== 'a' && side !== 'b') throw new GameError('Некорректный голос')
  if (!players.some((p) => p.id === playerId)) throw new GameError('Вы не в этой комнате')
  const m = currentMatch(b)
  if (authorOf(b, m.a) === playerId || authorOf(b, m.b) === playerId) {
    throw new GameError('В дуэли с вашим мемом голосуют другие')
  }
  b.votes[playerId] = side
  if (!b.eligible.includes(playerId)) b.eligible.push(playerId)
}

export const everyoneVoted = (b: Bracket) => b.eligible.every((id) => b.votes[id])

/** Stop waiting for someone who left. */
export function dropVoter(b: Bracket, playerId: string) {
  if (!b.votes[playerId]) b.eligible = b.eligible.filter((id) => id !== playerId)
}

/**
 * Close the current vote. First tie → 'revote' (caller restarts voting);
 * second tie → coin flip. Returns the winning meme otherwise.
 */
export function resolveDuel(b: Bracket, rng: () => number): 'revote' | { winner: string; loser: string } {
  const m = currentMatch(b)
  const votes = Object.values(b.votes)
  const a = votes.filter((v) => v === 'a').length
  const bv = votes.length - a
  if (a === bv && !b.revote) {
    m.revoted = true
    return 'revote'
  }
  m.votesA = a
  m.votesB = bv
  if (a === bv) {
    m.coin = true
    m.winner = rng() < 0.5 ? m.a : m.b
  } else m.winner = a > bv ? m.a : m.b
  return { winner: m.winner!, loser: m.winner === m.a ? m.b! : m.a! }
}

/** Votes each meme received across the whole bracket. */
export function votesByMeme(b: Bracket): Map<string, number> {
  const out = new Map<string, number>()
  for (const round of b.rounds) {
    for (const m of round) {
      if (m.a) out.set(m.a, (out.get(m.a) ?? 0) + m.votesA)
      if (m.b) out.set(m.b, (out.get(m.b) ?? 0) + m.votesB)
    }
  }
  return out
}

/** Anonymous view: meme ids only; live counts hidden until a duel is decided. */
export function bracketView(b: Bracket): BracketView {
  const first = b.rounds[0]!.length
  return {
    rounds: b.rounds.map((round) =>
      round.map((m) => {
        const done = m.winner !== null
        return { ...m, votesA: done ? m.votesA : 0, votesB: done ? m.votesB : 0, done }
      }),
    ),
    roundNames: Array.from({ length: Math.log2(first) + 1 }, (_, i) => roundName(first / 2 ** i)),
    byes: b.rounds[0]!.filter((m) => m.bye).map((m) => m.a!),
  }
}

export function duelView(b: Bracket, playerId: string, open: boolean): DuelView {
  const m = currentMatch(b)
  const mine: Side | null = authorOf(b, m.a) === playerId ? 'a' : authorOf(b, m.b) === playerId ? 'b' : null
  return {
    round: b.round,
    match: b.match,
    roundName: roundName(b.rounds[b.round]!.length),
    a: m.a!,
    b: m.b!,
    revote: b.revote,
    voted: Object.keys(b.votes).length,
    eligible: b.eligible.length,
    myVote: b.votes[playerId] ?? null,
    canVote: open && mine === null,
    mine,
  }
}
