import { GameError } from '../../../shared/types/game'
import {
  categoryKey,
  EMPTY_LIBRARY_MESSAGE,
  type LibraryFilter,
  type LibraryItem,
  type LibrarySummary,
  type SourceFilter,
} from '../../../shared/types/meme-shared'

const SOURCES: SourceFilter[] = ['all', 'stickers', 'memes']
export const DEFAULT_FILTER: LibraryFilter = { source: 'all', categories: [] }

/** Ids of library items matching the lobby filter. */
export function filterLibrary(items: readonly LibraryItem[], filter: LibraryFilter): string[] {
  const keys = new Set(filter.categories)
  return items
    .filter((it) => filter.source === 'all' || (filter.source === 'stickers') === (it.kind === 'sticker'))
    .filter((it) => keys.size === 0 || keys.has(categoryKey(it.kind, it.category)))
    .map((it) => it.id)
}

export function summarizeLibrary(items: readonly LibraryItem[]): LibrarySummary {
  const cats = new Map<string, LibrarySummary['categories'][number]>()
  for (const it of items) {
    const key = categoryKey(it.kind, it.category)
    const c = cats.get(key) ?? { key, kind: it.kind, name: it.category ?? 'Без категории', count: 0 }
    c.count++
    cats.set(key, c)
  }
  return {
    total: items.length,
    memes: items.filter((i) => i.kind === 'meme').length,
    stickers: items.filter((i) => i.kind === 'sticker').length,
    categories: [...cats.values()].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name, 'ru')),
  }
}

/** Validate a lobby patch of the library filter (source / categories). */
export function patchFilter(current: LibraryFilter, patch: Record<string, unknown>): LibraryFilter {
  const next = { source: current.source, categories: [...current.categories] }
  if ('source' in patch) {
    if (!SOURCES.includes(patch.source as SourceFilter)) throw new GameError('Некорректный источник мемов')
    next.source = patch.source as SourceFilter
  }
  if ('categories' in patch) {
    const c = patch.categories
    if (!Array.isArray(c) || c.length > 200 || c.some((k) => typeof k !== 'string' || k.length > 120)) {
      throw new GameError('Некорректные категории')
    }
    next.categories = [...new Set(c as string[])]
  }
  return next
}

/** Error text if the filtered pool can't deal `needed` cards at once, else null. */
export function poolError(items: readonly LibraryItem[], filter: LibraryFilter, needed: number, what: string): string | null {
  if (items.length === 0) return EMPTY_LIBRARY_MESSAGE
  const n = filterLibrary(items, filter).length
  if (n === 0) return 'В выбранных категориях нет мемов — выберите другие'
  if (n < needed) return `Мемов в выбранных категориях: ${n}, а нужно хотя бы ${needed} (${what})`
  return null
}
