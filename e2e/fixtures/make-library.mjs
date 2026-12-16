#!/usr/bin/env node
/**
 * Generate a placeholder meme library for tests and local tries:
 *   node e2e/fixtures/make-library.mjs <outDir> [count]
 * Draws numbered images into a temp raw folder (memes in two folders,
 * stickers in one pack, a few uncategorised) and runs the real import.
 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

const out = resolve(process.argv[2] ?? 'test-results/library')
const count = Number(process.argv[3] ?? 60)
const raw = mkdtempSync(join(tmpdir(), 'pg-raw-'))
const folders = ['memes/работа', 'memes/котики', 'stickers/утки', 'memes']

for (let i = 0; i < count; i++) {
  const folder = folders[i % folders.length]
  const dir = join(raw, folder)
  mkdirSync(dir, { recursive: true })
  const hue = (i * 47) % 360
  const [w, h] = [[900, 700], [600, 900], [800, 800]][i % 3]
  const label = `${folder.split('/').pop()} ${i + 1}`
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="100%" height="100%" fill="hsl(${hue},70%,62%)"/>
    <text x="50%" y="50%" font-family="sans-serif" font-size="${Math.round(w / 9)}" font-weight="bold"
      text-anchor="middle" dominant-baseline="middle" fill="#1d1511">${label}</text></svg>`
  await sharp(Buffer.from(svg)).png().toFile(join(dir, `img-${i}.png`))
}
rmSync(out, { recursive: true, force: true })
execFileSync(process.execPath, [resolve('scripts/import-memes.mjs'), '--src', raw, '--out', out], { stdio: 'inherit' })
rmSync(raw, { recursive: true, force: true })
