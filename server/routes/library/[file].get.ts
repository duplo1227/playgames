import { createReadStream, statSync } from 'node:fs'
import { join } from 'node:path'
import { createError, defineEventHandler, getRouterParam, setResponseHeaders, sendStream } from 'h3'
import { libraryDir } from '../../games/meme-shared/libraryStore'

/** Library images: /library/<content-hash>.webp — immutable, cached for a year. */
export default defineEventHandler((event) => {
  const file = getRouterParam(event, 'file') ?? ''
  if (!/^[a-f0-9]{6,64}\.webp$/.test(file)) throw createError({ statusCode: 404 })
  const path = join(libraryDir(), file)
  let size: number
  try {
    size = statSync(path).size
  } catch {
    throw createError({ statusCode: 404 })
  }
  setResponseHeaders(event, {
    'Content-Type': 'image/webp',
    'Content-Length': String(size),
    'Cache-Control': 'public, max-age=31536000, immutable',
  })
  return sendStream(event, createReadStream(path))
})
