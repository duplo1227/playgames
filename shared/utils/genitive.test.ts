import { describe, expect, it } from 'vitest'
import { genitive } from './genitive'

describe('genitive', () => {
  it('declines common names', () => {
    const cases: Record<string, string> = {
      Аня: 'Ани', Анна: 'Анны', Вера: 'Веры', Ольга: 'Ольги', Саша: 'Саши', Маша: 'Маши',
      Борис: 'Бориса', Глеб: 'Глеба', Игорь: 'Игоря', Андрей: 'Андрея', Мария: 'Марии', Дима: 'Димы',
    }
    for (const [n, g] of Object.entries(cases)) expect(genitive(n)).toBe(g)
  })
  it('gives up on names it cannot decline', () => {
    for (const n of ['Max', 'Котик2000', 'Анна Ли', 'Флоренс Найт', 'Пьеро', 'Ю']) expect(genitive(n)).toBeNull()
  })
})
