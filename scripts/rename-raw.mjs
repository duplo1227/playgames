#!/usr/bin/env node
/**
 * Give downloaded files unique names so the next pack (also 0.webp, 1.webp…) doesn't overwrite them.
 * Every file whose name is only digits (e.g. 17.webm) is renamed to a hash of its content
 * (e.g. m3f9a1c0b7e.webm). An exact duplicate of a file already there is deleted.
 * Usage: npm run memes:rename [-- <dir>]   (default content/raw)
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readdir, readFile, rename, rm } from 'node:fs/promises'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'

const ROOT = resolve(process.argv[2] ?? 'content/raw')

async function walk(dir) {
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(path)))
    else out.push(path)
  }
  return out
}

let renamed = 0
let duplicates = 0
for (const file of await walk(ROOT)) {
  const ext = extname(file)
  if (!/^\d+$/.test(basename(file, ext))) continue
  const hash = createHash('sha1').update(await readFile(file)).digest('hex').slice(0, 10)
  const target = join(dirname(file), `m${hash}${ext.toLowerCase()}`)
  if (existsSync(target)) {
    await rm(file)
    duplicates++
  } else {
    await rename(file, target)
    renamed++
  }
}
console.log(`Переименовано: ${renamed}, удалено дубликатов: ${duplicates} (${relative(process.cwd(), ROOT) || '.'})`)
