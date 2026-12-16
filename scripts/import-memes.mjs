#!/usr/bin/env node
/**
 * Build the meme library from raw images.
 *
 *   content/raw/stickers/<pack>/…     → kind "sticker", category = <pack>
 *   content/raw/memes/<folder>/…      → kind "meme",    category = <folder>
 *   content/raw/memes/*.jpg, content/raw/*.jpg → kind "meme", no category
 *
 * Every image becomes public/memes/<id>.webp (static, longest side ≤ 720 px
 * for memes / 512 px for stickers) and is listed in public/memes/manifest.json.
 * Videos (.webm, .mp4, .mov) become animated, silent, looping WebP: at most
 * VIDEO_MAX_SECONDS long, VIDEO_FPS frames a second, transparency kept.
 * <id> is a hash of the source file, so re-running only converts new files.
 * Usage: npm run memes:import [-- --src <dir> --out <dir>]
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { tmpdir } from 'node:os'
import { extname, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import ffmpegPath from 'ffmpeg-static'
import sharp from 'sharp'

const args = process.argv.slice(2)
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const SRC = resolve(arg('src', 'content/raw'))
const OUT = resolve(arg('out', 'public/memes'))
const IMAGE_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif', '.avif', '.tif', '.tiff', '.bmp'])
const VIDEO_EXT = new Set(['.webm', '.mp4', '.mov'])
const MAX_SIDE = { meme: 720, sticker: 512 }
/** Animated memes: smaller frames keep the files light on phones. */
const VIDEO_MAX_SIDE = { meme: 480, sticker: 384 }
const VIDEO_MAX_SECONDS = 8
const VIDEO_FPS = 15
const run = promisify(execFile)

/** Video → animated WebP via ffmpeg. Returns the frame size. */
async function convertVideo(file, target, kind) {
  const side = VIDEO_MAX_SIDE[kind]
  const tmp = join(tmpdir(), `meme-${process.pid}-${Date.now()}.webp`)
  const output = [
    '-t', String(VIDEO_MAX_SECONDS),
    '-an',
    '-vf', `fps=${VIDEO_FPS},scale=w='min(${side},iw)':h='min(${side},ih)':force_original_aspect_ratio=decrease,format=yuva420p`,
    '-c:v', 'libwebp_anim', '-quality', '65', '-compression_level', '5', '-loop', '0',
    '-y', tmp,
  ]
  try {
    // libvpx decodes VP9/VP8 with transparency (e.g. Telegram video stickers); fall back for other codecs.
    try {
      await run(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-c:v', 'libvpx-vp9', '-i', file, ...output])
    } catch {
      await run(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-i', file, ...output])
    }
    const data = await readFile(tmp)
    const meta = await sharp(data).metadata()
    await writeFile(target, data)
    return { width: meta.width, height: meta.pageHeight ?? meta.height }
  } finally {
    await rm(tmp, { force: true })
  }
}

async function walk(dir) {
  if (!existsSync(dir)) return []
  const out = []
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...(await walk(path)))
    else out.push(path)
  }
  return out
}

/** kind + category from the path relative to SRC. */
function classify(file) {
  const parts = relative(SRC, file).split(sep)
  const top = parts[0]
  if (top === 'stickers' || top === 'memes') {
    const kind = top === 'stickers' ? 'sticker' : 'meme'
    return { kind, category: parts.length > 2 ? parts[1] : null }
  }
  return { kind: 'meme', category: parts.length > 1 ? parts[0] : null }
}

async function main() {
  await mkdir(OUT, { recursive: true })
  const manifestPath = join(OUT, 'manifest.json')
  const previous = new Map()
  if (existsSync(manifestPath)) {
    try {
      for (const item of JSON.parse(await readFile(manifestPath, 'utf8')).items ?? []) previous.set(item.id, item)
    } catch {
      // rebuild from scratch
    }
  }

  const files = (await walk(SRC)).sort()
  const items = new Map()
  let converted = 0
  const skipped = []
  for (const file of files) {
    const ext = extname(file).toLowerCase()
    const isVideo = VIDEO_EXT.has(ext)
    if (!IMAGE_EXT.has(ext) && !isVideo) {
      if (ext !== '.md' && ext !== '.txt') skipped.push(`${relative(SRC, file)} (не картинка или формат не поддерживается)`)
      continue
    }
    const { kind, category } = classify(file)
    const input = await readFile(file)
    const id = createHash('sha1').update(input).digest('hex').slice(0, 12)
    if (items.has(id)) continue // exact duplicate
    const target = join(OUT, `${id}.webp`)
    const old = previous.get(id)
    if (old && existsSync(target)) {
      items.set(id, { ...old, kind, category })
      continue
    }
    if (isVideo) {
      try {
        const size = await convertVideo(file, target, kind)
        items.set(id, { id, kind, category, ...size })
        converted++
      } catch (err) {
        skipped.push(`${relative(SRC, file)} (не удалось конвертировать видео: ${String(err.stderr || err.message).trim().split('\n').at(-1)})`)
      }
      continue
    }
    try {
      // animated:false → first frame of GIF/animated WebP; rotate() applies EXIF orientation.
      const { data, info } = await sharp(input, { animated: false })
        .rotate()
        .resize({ width: MAX_SIDE[kind], height: MAX_SIDE[kind], fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 80, alphaQuality: 90 })
        .toBuffer({ resolveWithObject: true })
      await writeFile(target, data)
      items.set(id, { id, kind, category, width: info.width, height: info.height })
      converted++
    } catch (err) {
      skipped.push(`${relative(SRC, file)} (${err.message})`)
    }
  }

  // Remove images that are no longer in the source folder.
  let removed = 0
  for (const name of await readdir(OUT)) {
    if (name.endsWith('.webp') && !items.has(name.slice(0, -5))) {
      await rm(join(OUT, name))
      removed++
    }
  }

  const list = [...items.values()].sort((a, b) => a.id.localeCompare(b.id))
  await writeFile(
    manifestPath,
    JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), count: list.length, items: list }, null, 2) + '\n',
  )

  const byCategory = new Map()
  for (const it of list) {
    const key = `${it.kind === 'sticker' ? 'стикеры' : 'мемы'} / ${it.category ?? 'без категории'}`
    byCategory.set(key, (byCategory.get(key) ?? 0) + 1)
  }
  console.log(`Библиотека: ${list.length} (новых: ${converted}, удалено: ${removed})`)
  for (const [k, n] of [...byCategory].sort()) console.log(`  ${k}: ${n}`)
  if (skipped.length) {
    console.warn(`Пропущено: ${skipped.length}`)
    for (const s of skipped) console.warn(`  - ${s}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
