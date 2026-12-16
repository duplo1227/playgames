import { describe, expect, it } from 'vitest'
import { findPreviewImage, looksLikeLogo, parseScreenshotName, slugify } from './prices-lib.mjs'

describe('parseScreenshotName', () => {
  it('reads name and price from «<name>_<priceUsd>.<ext>»', () => {
    expect(parseScreenshotName('Кирпич-Supreme_30.jpg')).toEqual({ title: 'Кирпич Supreme', priceUsd: 30 })
    expect(parseScreenshotName('lowes-brick_0.33.png')).toEqual({ title: 'lowes brick', priceUsd: 0.33 })
    expect(parseScreenshotName('чипсы_1,99.webp')).toEqual({ title: 'чипсы', priceUsd: 1.99 })
    expect(parseScreenshotName('МКС_1.5e11.JPEG')).toEqual({ title: 'МКС', priceUsd: 1.5e11 })
    expect(parseScreenshotName('two_part_name_1200.jpg')).toEqual({ title: 'two part name', priceUsd: 1200 })
  })

  it('rejects files that do not follow the pattern', () => {
    expect(parseScreenshotName('no-price.jpg')).toBeNull()
    expect(parseScreenshotName('thing_abc.jpg')).toBeNull()
    expect(parseScreenshotName('thing_0.png')).toBeNull()
    expect(parseScreenshotName('_100.png')).toBeNull()
    expect(parseScreenshotName('thing_100.gif')).toBeNull()
    expect(parseScreenshotName('thing_100')).toBeNull()
  })
})

describe('import helpers', () => {
  it('slugifies Cyrillic titles', () => {
    expect(slugify('Тапки-лобстеры!')).toBe('tapki-lobstery')
    expect(slugify('  Air Jordan 1  ')).toBe('air-jordan-1')
  })

  it('finds og:image, falls back to twitter:image, resolves relative URLs', () => {
    const page = 'https://example.com/news/item'
    expect(findPreviewImage('<meta property="og:image" content="https://cdn.x/a.jpg?w=1&amp;h=2">', page)).toBe('https://cdn.x/a.jpg?w=1&h=2')
    expect(findPreviewImage('<meta content="/img/b.png" property="og:image">', page)).toBe('https://example.com/img/b.png')
    expect(findPreviewImage('<meta name="twitter:image" content="//cdn.y/c.webp">', page)).toBe('https://cdn.y/c.webp')
    expect(findPreviewImage('<title>none</title>', page)).toBeNull()
  })

  it('spots logos and placeholders', () => {
    expect(looksLikeLogo('https://site.com/static/logo-share.png')).toBe(true)
    expect(looksLikeLogo('https://site.com/favicon.ico')).toBe(true)
    expect(looksLikeLogo('https://site.com/uploads/2024/brick.jpg')).toBe(false)
  })
})
