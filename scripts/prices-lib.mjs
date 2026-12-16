/** Pure helpers for scripts/import-prices.mjs (kept separate so tests can import them). */

const IMAGE_EXT = /\.(jpe?g|png|webp)$/i

/**
 * Parse a screenshot file name «<name>_<priceUsd>.<ext>»: dashes in the name become spaces,
 * the price accepts a dot or comma decimal and exponent notation (1.5e11). Null if it doesn't match.
 */
export function parseScreenshotName(fileName) {
  if (!IMAGE_EXT.test(fileName)) return null
  const base = fileName.replace(IMAGE_EXT, '')
  const m = /^(.+)_([0-9]+(?:[.,][0-9]+)?(?:e[0-9]+)?)$/i.exec(base)
  if (!m) return null
  const title = m[1].replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim()
  const priceUsd = Number(m[2].replace(',', '.'))
  if (!title || !Number.isFinite(priceUsd) || priceUsd <= 0) return null
  return { title, priceUsd }
}

/** URL-safe id for a screenshot item. */
export function slugify(text) {
  const map = { а:'a',б:'b',в:'v',г:'g',д:'d',е:'e',ё:'e',ж:'zh',з:'z',и:'i',й:'y',к:'k',л:'l',м:'m',н:'n',о:'o',п:'p',р:'r',с:'s',т:'t',у:'u',ф:'f',х:'h',ц:'ts',ч:'ch',ш:'sh',щ:'sch',ъ:'',ы:'y',ь:'',э:'e',ю:'yu',я:'ya' }
  return text.toLowerCase().split('').map((c) => map[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#x2F;/gi, '/').replace(/&#47;/g, '/').replace(/&quot;/g, '"').trim()

/** og:image (fallback twitter:image) from a page's HTML, resolved against the page URL. */
export function findPreviewImage(html, pageUrl) {
  const metas = html.match(/<meta\b[^>]*>/gi) ?? []
  const attr = (tag, name) => new RegExp(`\\b${name}\\s*=\\s*(["'])(.*?)\\1`, 'i').exec(tag)?.[2]
  const find = (keys) => {
    for (const tag of metas) {
      const key = (attr(tag, 'property') ?? attr(tag, 'name') ?? '').toLowerCase()
      const content = attr(tag, 'content')
      if (keys.includes(key) && content) return decode(content)
    }
    return null
  }
  const raw = find(['og:image', 'og:image:url', 'og:image:secure_url']) ?? find(['twitter:image', 'twitter:image:src'])
  if (!raw) return null
  try {
    return new URL(raw, pageUrl).href
  } catch {
    return null
  }
}

/** Image URLs that are site branding rather than a photo of the item. */
export function looksLikeLogo(url) {
  return /logo|favicon|icon|sprite|placeholder|default[-_]?(og|share|image)|og[-_]?default|share[-_]?default|\.svg(\?|$)|\.ico(\?|$)/i.test(url)
}
