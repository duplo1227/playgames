import { GP_BULLSEYE, GP_MAX_POINTS, GP_ZERO_AT } from '../../types/guess-price'

/** Multiplier buttons under the price input. */
export const MULTIPLIERS = [
  { label: '—', value: 1 },
  { label: 'тыс', value: 1e3 },
  { label: 'млн', value: 1e6 },
  { label: 'млрд', value: 1e9 },
] as const

const NBSP = ' '

/** Word suffixes a player may type themselves: «45 млн», «2,5к», «3b». */
const SUFFIXES: [RegExp, number][] = [
  [/^(трлн|трил+ион[а-я]*|t)$/, 1e12],
  [/^(млрд|миллиард[а-я]*|b|bn)$/, 1e9],
  [/^(млн|миллион[а-я]*|м|m|mln)$/, 1e6],
  [/^(тыс|тысяч[а-я]*|т|к|k)$/, 1e3],
]

/**
 * Parse what a player typed: digits with spaces, comma or dot as decimal separator,
 * optionally a word suffix. `multiplier` comes from the тыс/млн/млрд buttons and is
 * ignored when the text has its own suffix. Returns null for anything that isn't a
 * positive number.
 */
export function parsePriceInput(text: string, multiplier = 1): number | null {
  const t = text.trim().toLowerCase().replace(/[\s  $]/g, '').replace(/usd$/, '')
  const m = /^(\d+(?:[.,]\d+)?|[.,]\d+)([a-zа-яё.]*)$/.exec(t)
  if (!m) return null
  let value = Number(m[1]!.replace(',', '.'))
  const word = m[2]!.replace(/\.$/, '')
  if (word) {
    const hit = SUFFIXES.find(([re]) => re.test(word))
    if (!hit) return null
    value *= hit[1]
  } else {
    value *= multiplier
  }
  if (!Number.isFinite(value) || value <= 0) return null
  // 45,6 × 1e6 = 45599999.99999999 → 45600000
  return Math.round(value * 100) / 100
}

const group = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, NBSP)

/** «45,6» / «150» / «4,6»: up to 3 significant digits, at most one decimal. */
const roundShort = (n: number) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10)

const UNITS = [
  { size: 1e6, name: 'млн' },
  { size: 1e9, name: 'млрд' },
  { size: 1e12, name: 'трлн' },
]

/**
 * Russian price format: «0,33 $», «1 199 $», «45,6 млн $», «4,6 млрд $», «150 млрд $».
 * Spaces are non-breaking so a price never wraps.
 */
export function formatPrice(usd: number): string {
  if (!Number.isFinite(usd) || usd < 0) return '—'
  if (usd < 1e6) {
    if (usd >= 1000 || Number.isInteger(usd)) return `${group(Math.round(usd))}${NBSP}$`
    return `${usd.toFixed(2).replace('.', ',')}${NBSP}$`
  }
  let u = 0
  while (u < UNITS.length - 1 && usd >= UNITS[u + 1]!.size) u++
  let n = roundShort(usd / UNITS[u]!.size)
  // 999,96 млн rounds to «1000 млн» → «1 млрд»
  if (n >= 1000 && u < UNITS.length - 1) n = roundShort(usd / UNITS[++u]!.size)
  const digits = n >= 1000 ? group(Math.round(n)) : String(n).replace('.', ',')
  return `${digits}${NBSP}${UNITS[u]!.name}${NBSP}$`
}

/** How far a guess is from the price, in orders of magnitude (natural log). */
export const logDistance = (guess: number, price: number) => Math.abs(Math.log(guess) - Math.log(price))

/** Within ±2% of the price. */
export const isBullseye = (guess: number, price: number) => Math.abs(guess - price) <= price * GP_BULLSEYE + 1e-9

/**
 * Points for one guess, 0…1000: 1000 × (1 − d / ln 100)², d = |ln(guess / price)|.
 * Within ±2% → 1000; ×2 off → ~720; ×3 → ~580; ×10 → 250; ×100 or worse → 0.
 * Too high and too low by the same factor score the same.
 */
export function roundPoints(guess: number, price: number): number {
  if (isBullseye(guess, price)) return GP_MAX_POINTS
  const k = Math.max(0, 1 - logDistance(guess, price) / Math.log(GP_ZERO_AT))
  return Math.round(GP_MAX_POINTS * k * k)
}
