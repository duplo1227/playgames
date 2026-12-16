import { existsSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { LibraryItem } from '../../../shared/types/meme-shared'

/**
 * Where the imported library lives: $MEME_LIBRARY, else public/memes
 * (dev and `node .output/server/index.mjs` from the project root),
 * else .output/public/memes.
 */
export function libraryDir(): string {
  if (process.env.MEME_LIBRARY) return resolve(process.env.MEME_LIBRARY)
  for (const dir of ['public/memes', '.output/public/memes']) {
    if (existsSync(join(dir, 'manifest.json'))) return resolve(dir)
  }
  return resolve('public/memes')
}

let cache: { path: string; mtime: number; items: LibraryItem[] } | null = null

/** The library's items; re-read when manifest.json changes (re-import needs no restart). */
export function getLibrary(): LibraryItem[] {
  const path = join(libraryDir(), 'manifest.json')
  try {
    const mtime = statSync(path).mtimeMs
    if (cache?.path === path && cache.mtime === mtime) return cache.items
    const items = (JSON.parse(readFileSync(path, 'utf8')).items ?? []) as LibraryItem[]
    cache = { path, mtime, items: items.filter((i) => /^[a-f0-9]{6,64}$/.test(i.id)) }
    return cache.items
  } catch {
    return []
  }
}
