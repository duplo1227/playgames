import { describe, expect, it } from 'vitest'
import { formatPrice, isBullseye, logDistance, parsePriceInput, roundPoints } from './price'

const nb = (s: string) => s.replace(/ /g, ' ')

describe('formatPrice', () => {
  it('matches the spec examples', () => {
    expect(formatPrice(0.33)).toBe(nb('0,33 $'))
    expect(formatPrice(1199)).toBe(nb('1 199 $'))
    expect(formatPrice(45_600_000)).toBe(nb('45,6 млн $'))
    expect(formatPrice(4_600_000_000)).toBe(nb('4,6 млрд $'))
    expect(formatPrice(150_000_000_000)).toBe(nb('150 млрд $'))
  })

  it('handles the edges', () => {
    expect(formatPrice(5)).toBe(nb('5 $'))
    expect(formatPrice(4.5)).toBe(nb('4,50 $'))
    expect(formatPrice(1234.56)).toBe(nb('1 235 $'))
    expect(formatPrice(999_999)).toBe(nb('999 999 $'))
    expect(formatPrice(1_000_000)).toBe(nb('1 млн $'))
    expect(formatPrice(999_960_000)).toBe(nb('1 млрд $'))
    expect(formatPrice(2.5e12)).toBe(nb('2,5 трлн $'))
    expect(formatPrice(3e15)).toBe(nb('3 000 трлн $'))
  })
})

describe('parsePriceInput', () => {
  it('reads plain numbers with comma or dot and spaces', () => {
    expect(parsePriceInput('1199')).toBe(1199)
    expect(parsePriceInput('1 199')).toBe(1199)
    expect(parsePriceInput('0,33')).toBe(0.33)
    expect(parsePriceInput('0.33')).toBe(0.33)
    expect(parsePriceInput('$ 250')).toBe(250)
  })

  it('applies the тыс / млн / млрд buttons', () => {
    expect(parsePriceInput('45,6', 1e6)).toBe(45_600_000)
    expect(parsePriceInput('4.6', 1e9)).toBe(4_600_000_000)
    expect(parsePriceInput('150', 1e9)).toBe(150_000_000_000)
    expect(parsePriceInput('2,5', 1e3)).toBe(2500)
  })

  it('reads typed suffixes, which win over the button', () => {
    expect(parsePriceInput('45,6 млн')).toBe(45_600_000)
    expect(parsePriceInput('3 млрд')).toBe(3e9)
    expect(parsePriceInput('2,5к')).toBe(2500)
    expect(parsePriceInput('10 тыс', 1e9)).toBe(10_000)
    expect(parsePriceInput('7 миллионов')).toBe(7e6)
  })

  it('rejects garbage, zero and negatives', () => {
    for (const bad of ['', 'abc', '0', '-5', '1,2,3', '5 штук', '1e5']) expect(parsePriceInput(bad)).toBeNull()
  })
})

describe('distance', () => {
  it('is symmetric in orders of magnitude', () => {
    expect(logDistance(10, 100)).toBeCloseTo(logDistance(1000, 100))
    expect(logDistance(100, 100)).toBe(0)
  })

  it('counts ±2% as a bullseye', () => {
    expect(isBullseye(102, 100)).toBe(true)
    expect(isBullseye(98, 100)).toBe(true)
    expect(isBullseye(102.1, 100)).toBe(false)
  })
})

describe('roundPoints', () => {
  it('follows the 0…1000 curve', () => {
    expect(roundPoints(100, 100)).toBe(1000)
    expect(roundPoints(102, 100)).toBe(1000) // bullseye
    expect(roundPoints(98, 100)).toBe(1000)
    expect(roundPoints(120, 100)).toBe(922)
    expect(roundPoints(200, 100)).toBe(722)
    expect(roundPoints(300, 100)).toBe(580)
    expect(roundPoints(1000, 100)).toBe(250)
    expect(roundPoints(10_000, 100)).toBe(0)
    expect(roundPoints(1e9, 100)).toBe(0)
  })

  it('scores ×N too high and ×N too low the same, at any price', () => {
    expect(roundPoints(50, 100)).toBe(roundPoints(200, 100))
    expect(roundPoints(0.033, 0.33)).toBe(roundPoints(1.5e12, 1.5e11))
  })

  it('never goes down as a guess gets closer', () => {
    let last = -1
    for (let f = 200; f >= 1; f *= 0.9) {
      const p = roundPoints(100 * f, 100)
      expect(p).toBeGreaterThanOrEqual(last)
      last = p
    }
  })
})
