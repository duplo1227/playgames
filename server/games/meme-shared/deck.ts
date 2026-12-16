/**
 * A deck of meme ids. Every card is in exactly one place: the draw pile,
 * the discard pile, a player's hand, or on the table. Drawing from an empty
 * pile reshuffles the discards, so a meme never appears twice at once.
 * Helpers mutate the deck they get (callers work on a cloned state).
 */
export interface Deck {
  draw: string[]
  discard: string[]
}

export function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const a = items.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

export function createDeck(ids: readonly string[], rng: () => number): Deck {
  return { draw: shuffle([...new Set(ids)], rng), discard: [] }
}

/** Draw up to n cards (fewer if the whole deck is in hands / on the table). */
export function drawCards(deck: Deck, n: number, rng: () => number): string[] {
  const out: string[] = []
  while (out.length < n) {
    if (deck.draw.length === 0) {
      if (deck.discard.length === 0) break
      deck.draw = shuffle(deck.discard, rng)
      deck.discard = []
    }
    out.push(deck.draw.pop()!)
  }
  return out
}

export function discardCards(deck: Deck, ids: readonly string[]) {
  deck.discard.push(...ids)
}

/** Top a hand up to `size`. */
export function fillHand(deck: Deck, hand: readonly string[], size: number, rng: () => number): string[] {
  return [...hand, ...drawCards(deck, Math.max(0, size - hand.length), rng)]
}

/** Swap the whole hand for new cards. New cards are drawn before the old ones are discarded. */
export function redrawHand(deck: Deck, hand: readonly string[], rng: () => number): string[] {
  const fresh = drawCards(deck, hand.length, rng)
  discardCards(deck, hand)
  return fresh
}

/** Random picks for a player who ran out of time. */
export function autoPick(hand: readonly string[], count: number, rng: () => number): string[] {
  return shuffle(hand, rng).slice(0, Math.min(count, hand.length))
}
