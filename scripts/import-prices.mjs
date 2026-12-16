#!/usr/bin/env node
/**
 * Photos for «Угадай цену». Runs locally (npm run prices:import), never at runtime.
 *
 *  - photos picked by hand in content/price-images.json come first (Wikimedia Commons or
 *    a news/shop page about the exact item, each checked by eye)
 *  - other content/prices.json items: open `source`, take og:image (fallback twitter:image),
 *    download, convert to WebP (≤ 720 px) → public/prices/<id>.webp
 *  - own screenshots: content/raw/prices/<category>/<name>_<priceUsd>.(jpg|png|webp)
 *    → title = name with dashes as spaces, category = folder name
 *  - no image (failed, < 200 px, logo/icon, or a page shared by different items)
 *    → noImage: true; the game shows a 💸 placeholder card instead
 *
 * Writes content/prices-manifest.json: every item + image path / noImage. It holds the
 * prices, so it is NOT in public/ (anything there can be downloaded by players).
 * Idempotent: items whose photo exists are skipped; failures are retried next run.
 * Usage: npm run prices:import [-- --retry-all]
 */
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { copyFile, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join, relative } from 'node:path'
import sharp from 'sharp'
import { findPreviewImage, looksLikeLogo, parseScreenshotName, slugify } from './prices-lib.mjs'

const DATA = 'content/prices.json'
const RAW = 'content/raw/prices'
const OUT = 'public/prices'
const MANIFEST = 'content/prices-manifest.json'
/**
 * Photos picked by hand: { id: { url, page, author, license } (Wikimedia Commons, free licence)
 * | { url, page, site } (news / shop page about this exact item) | { sameAs: id } }.
 */
const PICKS = 'content/price-images.json'
const CATEGORIES = ['рекорды', 'роскошь', 'дичь', 'повседневное']
const MAX_SIDE = 720
const MIN_SIDE = 200
const TIMEOUT = 10_000
const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
const HEADERS = { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,image/avif,image/webp,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9,ru;q=0.8' }

/**
 * Items that share a source page but show the same object, so the page's photo fits both.
 * Any other shared page gets no image: its one preview photo can't match different items.
 */
const SAME_OBJECT = [
  ['supreme-brick', 'supreme-brick-resale'],
  ['mschf-big-red-boot', 'big-red-boot-resale'],
  ['pikachu-illustrator', 'pikachu-illustrator-2021'],
]

/**
 * Photos checked by eye and rejected: the page's preview image doesn't show the item.
 * They get the 💸 placeholder (or put your own screenshot in content/raw/prices/).
 */
const REJECTED = {
  'stegosaurus-apex': 'превью страницы — логотип NPR',
  'pikachu-grade-0': 'превью страницы — логотип телеканала',
  'oppenheimer-blue': 'на фото аукционный зал, а не бриллиант',
  'bentley-bacalar': 'общий коллаж марок, не эта машина',
  'scg-007s': 'общий коллаж марок, не эта машина',
  'paul-newman-daytona': 'на фото другие часы (Patek Philippe)',
  'rolex-the-king': 'на фото другой Rolex',
  'rolex-dragon': 'на фото другой Rolex',
  'nike-moon-shoe': 'на фото Nike Air Mag',
  'lebron-zoom-generation': 'общий коллаж кроссовок',
  'jordan-flu-game': 'на фото другие Air Jordan',
  'jordan-jersey-1998': 'на фото график про кроссовки',
  'balenciaga-lace-earrings': 'на фото сумка-чипсы',
  'de-kooning-interchange': 'на фото картины других художников',
  'supreme-weights': 'на фото другие вещи Supreme',
  'superbowl-ad-1967': 'на фото реклама 2026 года',
  'labubu-blind-box': 'на фото человек в костюме Лабубу, а не игрушка',
  'aj1-chicago': 'коллаж из разных кроссовок',
}

async function fetchWithTimeout(url) {
  const res = await fetch(url, { headers: HEADERS, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT) })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  return res
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Download with a polite pause and retries on rate limits (HTTP 429). Wikimedia asks scripts
 * to name themselves; news and shop CDNs often refuse anything but a browser.
 */
async function download(url) {
  const wiki = /(^|\.)wikimedia\.org$/.test(new URL(url).hostname)
  const headers = wiki ? { 'User-Agent': 'PlayGamesPriceImport/1.0 (local import script)' } : HEADERS
  for (let attempt = 1; ; attempt++) {
    await sleep(300)
    const res = await fetch(url, { headers, redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT) })
    if (res.ok) return Buffer.from(await res.arrayBuffer())
    if (res.status !== 429 || attempt === 4) throw new Error(`HTTP ${res.status}`)
    await sleep(3000 * attempt)
  }
}

/** Convert and save; returns a reason string when the image is unusable. */
async function saveImage(input, target) {
  const meta = await sharp(input, { animated: false }).metadata()
  if (!meta.width || !meta.height) return 'не картинка'
  if (Math.max(meta.width, meta.height) < MIN_SIDE) return `картинка слишком маленькая (${meta.width}×${meta.height})`
  const data = await sharp(input, { animated: false })
    .rotate()
    .resize({ width: MAX_SIDE, height: MAX_SIDE, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 80 })
    .toBuffer()
  await writeFile(target, data)
  return null
}

async function fromSource(item, target) {
  let page
  try {
    page = await (await fetchWithTimeout(item.source)).text()
  } catch (err) {
    return { error: `страница: ${err.name === 'TimeoutError' ? 'таймаут 10 с' : err.message}` }
  }
  const imageUrl = findPreviewImage(page, item.source)
  if (!imageUrl) return { noImage: 'на странице нет og:image / twitter:image' }
  if (looksLikeLogo(imageUrl)) return { noImage: `похоже на логотип сайта (${imageUrl})` }
  let buf
  try {
    buf = Buffer.from(await (await fetchWithTimeout(imageUrl)).arrayBuffer())
  } catch (err) {
    return { error: `картинка: ${err.name === 'TimeoutError' ? 'таймаут 10 с' : err.message}` }
  }
  try {
    const reason = await saveImage(buf, target)
    return reason ? { noImage: reason } : { ok: true, imageUrl }
  } catch (err) {
    return { error: `конвертация: ${err.message}` }
  }
}

async function screenshots() {
  const items = []
  const skipped = []
  if (!existsSync(RAW)) return { items, skipped }
  for (const category of await readdir(RAW)) {
    if (category.startsWith('.')) continue
    if (!CATEGORIES.includes(category)) {
      skipped.push(`${RAW}/${category}/ — неизвестная категория (нужна одна из: ${CATEGORIES.join(', ')})`)
      continue
    }
    for (const file of await readdir(join(RAW, category))) {
      if (file.startsWith('.')) continue
      const parsed = parseScreenshotName(file)
      if (!parsed) {
        skipped.push(`${RAW}/${category}/${file} — имя должно быть «название_цена.jpg», например «Кирпич-Supreme_30.png»`)
        continue
      }
      items.push({
        id: `my-${slugify(parsed.title)}`,
        title: parsed.title,
        hint: '',
        priceUsd: parsed.priceUsd,
        category,
        year: null,
        source: null,
        file: join(RAW, category, file),
      })
    }
  }
  return { items, skipped }
}

async function main() {
  const retryAll = process.argv.includes('--retry-all')
  await mkdir(OUT, { recursive: true })
  const data = JSON.parse(await readFile(DATA, 'utf8'))
  const own = await screenshots()

  const picks = existsSync(PICKS) ? JSON.parse(await readFile(PICKS, 'utf8')) : {}
  const previous = new Map()
  if (existsSync(MANIFEST)) {
    for (const it of JSON.parse(await readFile(MANIFEST, 'utf8')).items ?? []) previous.set(it.id, it)
  }

  // Which source pages are shared by different objects.
  const bySource = new Map()
  for (const it of data) bySource.set(it.source, [...(bySource.get(it.source) ?? []), it.id])
  const root = (id) => picks[id]?.sameAs ?? id
  const sameObject = (ids) =>
    ids.every((id) => root(id) === root(ids[0])) || SAME_OBJECT.some((group) => ids.every((id) => group.includes(id)))

  const out = []
  const summary = { ok: [], cached: [], noImage: [], errors: [] }
  const all = [...data, ...own.items]

  const record = (item, image, { reason, from, credit } = {}) => {
    const entry = { ...item }
    delete entry.file
    out.push({
      ...entry,
      image: image ? `/prices/${item.id}.webp` : null,
      noImage: !image,
      ...(image ? { imageFrom: from, credit: credit ?? null } : { noImageReason: reason }),
    })
  }
  const noImage = (item, reason, list = summary.noImage) => {
    list.push(`${item.id}: ${reason}`)
    record(item, false, { reason })
  }

  // Pass 1: everything except «same photo as …» items.
  for (const item of all) {
    const pick = picks[item.id]
    if (pick?.sameAs) continue
    const target = join(OUT, `${item.id}.webp`)
    const from = pick?.url ?? (item.file ? `file:${item.file}` : 'og')
    const credit = pick?.license
      ? { author: pick.author, license: pick.license, page: pick.page }
      : pick?.url
        ? { site: pick.site, page: pick.page }
        : item.source
        ? { site: new URL(item.source).hostname.replace(/^www\./, ''), page: item.source }
        : null

    if (!pick && REJECTED[item.id]) {
      noImage(item, REJECTED[item.id])
      continue
    }
    if (existsSync(target) && !retryAll && (previous.get(item.id)?.imageFrom ?? 'og') === from) {
      summary.cached.push(item.id)
      record(item, true, { from, credit })
      continue
    }

    process.stdout.write(`… ${item.id}                \r`)
    if (pick?.url) {
      try {
        const reason = await saveImage(await download(pick.url), target)
        if (reason) noImage(item, reason)
        else {
          summary.ok.push(`${item.id} (Wikimedia)`)
          record(item, true, { from, credit })
        }
      } catch (err) {
        noImage(item, `Wikimedia: ${err.message}`, summary.errors)
      }
      continue
    }

    if (item.file) {
      try {
        const reason = await saveImage(await readFile(item.file), target)
        if (reason) noImage(item, reason)
        else {
          summary.ok.push(`${item.id} (скриншот)`)
          record(item, true, { from, credit: null })
        }
      } catch (err) {
        noImage(item, err.message, summary.errors)
      }
      continue
    }

    const sharers = bySource.get(item.source)
    if (sharers.length > 1 && !sameObject(sharers)) {
      noImage(item, `страница общая для ${sharers.length} разных предметов`)
      continue
    }
    const res = await fromSource(item, target)
    if (res.ok) {
      summary.ok.push(item.id)
      record(item, true, { from, credit })
    } else if (res.noImage) noImage(item, res.noImage)
    else noImage(item, res.error, summary.errors)
  }

  // Pass 2: «same photo as …» items copy the photo of the item they point to.
  for (const item of all) {
    const pick = picks[item.id]
    if (!pick?.sameAs) continue
    const src = out.find((i) => i.id === pick.sameAs)
    if (!src?.image) {
      noImage(item, `у «${pick.sameAs}» нет фото`)
      continue
    }
    await copyFile(join(OUT, `${src.id}.webp`), join(OUT, `${item.id}.webp`))
    summary.cached.push(item.id)
    record(item, true, { from: `same:${src.id}`, credit: src.credit })
  }
  out.sort((a, b) => all.findIndex((i) => i.id === a.id) - all.findIndex((i) => i.id === b.id))

  // One photo must not stand for two different items (e.g. a site-wide banner).
  const byHash = new Map()
  for (const it of out.filter((i) => i.image)) {
    const hash = createHash('sha1').update(await readFile(join(OUT, `${it.id}.webp`))).digest('hex')
    byHash.set(hash, [...(byHash.get(hash) ?? []), it])
  }
  for (const group of byHash.values()) {
    if (group.length < 2 || sameObject(group.map((i) => i.id))) continue
    for (const it of group) {
      const reason = `та же картинка, что у: ${group.filter((g) => g !== it).map((g) => g.id).join(', ')}`
      Object.assign(it, { image: null, noImage: true, noImageReason: reason })
      summary.noImage.push(`${it.id}: ${reason}`)
    }
  }

  // Remove photos of items that no longer exist.
  const keep = new Set(out.filter((i) => i.image).map((i) => `${i.id}.webp`))
  let removed = 0
  for (const name of await readdir(OUT)) {
    if (name.endsWith('.webp') && !keep.has(name)) {
      await rm(join(OUT, name))
      removed++
    }
  }

  await writeFile(MANIFEST, JSON.stringify({ version: 1, generatedAt: new Date().toISOString(), count: out.length, items: out }, null, 2) + '\n')

  const withImage = out.filter((i) => i.image).length
  console.log(`\nПредметов: ${out.length} (из ${DATA}: ${data.length}, скриншотов: ${own.items.length})`)
  console.log(`С фото: ${withImage} (новых: ${summary.ok.length}, уже были: ${summary.cached.length}) · без фото: ${out.length - withImage} · удалено старых фото: ${removed}`)
  const list = (title, rows) => {
    if (!rows.length) return
    console.log(`\n${title}: ${rows.length}`)
    for (const r of rows) console.log(`  - ${r}`)
  }
  list('Без фото (покажем 💸)', summary.noImage)
  list('Ошибки (тоже 💸, повторим при следующем запуске)', summary.errors)
  list('Пропущенные файлы', own.skipped)
  console.log(`\nМанифест: ${relative(process.cwd(), MANIFEST)}`)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
