import type { TodCard } from '../../../shared/types/truth-or-dare'
import cards from '../../../content/truth-or-dare/cards.json'

const CARDS: readonly TodCard[] = (cards as TodCard[]).filter((c) => c.id && c.text)

/** Cards for «Правда или действие» (content/truth-or-dare/cards.json). */
export const getTodCards = (): readonly TodCard[] => CARDS
