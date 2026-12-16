import { expect, test, type Browser, type Page } from '@playwright/test'

/** Every Socket.IO event payload a page received, over polling or WebSocket. */
function recordSocket(page: Page) {
  const events: { event: string; data: unknown }[] = []
  const parse = (raw: string) => {
    for (const packet of raw.split('\x1e')) {
      const m = /^42(\d*)(\[.*\])$/s.exec(packet)
      if (m) {
        const [event, data] = JSON.parse(m[2]!) as [string, unknown]
        events.push({ event, data })
      }
    }
  }
  page.on('websocket', (ws) => ws.on('framereceived', (f) => typeof f.payload === 'string' && parse(f.payload)))
  page.on('response', async (res) => {
    if (!res.url().includes('/socket.io/') || res.request().method() !== 'GET') return
    try {
      parse(await res.text())
    } catch {
      /* body unavailable */
    }
  })
  return events
}

async function newPlayer(browser: Browser) {
  const context = await browser.newContext()
  const page = await context.newPage()
  return { context, page, events: recordSocket(page) }
}

async function open(page: Page, path: string) {
  await page.goto(path)
  await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' })
}

interface State {
  status: string
  game: null | { phase: string; hand: string[] | null }
}

test('Мем-баттл: hands, bracket duels, round champion, game end; hands and authors stay hidden', async ({ browser }) => {
  const players = await Promise.all(['Анна', 'Борис', 'Вера', 'Глеб'].map(async (name) => ({ name, ...(await newPlayer(browser)) })))
  const [anna, boris, ...rest] = players

  // Library images are served with long caching.
  const lib = await anna!.page.request.get('/api/library')
  const summary = (await lib.json()) as { total: number; categories: { name: string }[] }
  expect(summary.total).toBeGreaterThanOrEqual(60) // fixture library, or a real one via BASE_URL

  await open(anna!.page, '/')
  await anna!.page.getByTestId('game-meme-battle').click()
  await anna!.page.getByLabel('Ваше имя').fill('Анна')
  await anna!.page.getByRole('dialog').getByRole('button', { name: 'Создать комнату' }).click()
  const code = (await anna!.page.getByTestId('room-code').textContent())!.trim()

  for (const p of [boris!, ...rest]) {
    await open(p.page, `/room/${code}`)
    await p.page.getByLabel('Ваше имя').fill(p.name)
    await p.page.getByRole('button', { name: 'Войти' }).click()
    await expect(p.page.getByTestId('room-code')).toHaveText(code)
  }

  // Lobby: library categories are listed; host picks 1 round and a 6-card hand.
  if (summary.categories.length > 1) {
    await expect(anna!.page.getByTestId('meme-library-filter')).toContainText(summary.categories[0]!.name)
  }
  await anna!.page.getByTestId('mb-rounds-1').click()
  await anna!.page.getByTestId('mb-hand-6').click()
  // Other players get a read-only summary instead of the controls.
  await expect(boris!.page.getByTestId('mb-hand-6')).toHaveCount(0)
  await expect(boris!.page.getByTestId('meme-settings-summary')).toContainText('1 раунд')
  await anna!.page.getByTestId('start-game').click()

  // Pick: everyone sees their own 6 cards, no theme banner (host left it empty).
  for (const p of players) {
    await expect(p.page.getByTestId('meme-hand-card')).toHaveCount(6)
    await expect(p.page.getByTestId('mb-theme-banner')).toHaveCount(0)
  }
  const img = await anna!.page.getByTestId('meme-hand-card').first().locator('img').getAttribute('src')
  const res = await anna!.page.request.get(img!)
  expect(res.headers()['content-type']).toBe('image/webp')
  expect(res.headers()['cache-control']).toContain('immutable')

  // «Сменить руку»: a fresh hand, one redraw left.
  const before = await boris!.page.getByTestId('meme-hand-card').locator('img').evaluateAll((els) => els.map((e) => e.getAttribute('src')))
  await boris!.page.getByTestId('meme-redraw').click()
  await expect(boris!.page.getByTestId('meme-redraw')).toContainText('(1)')
  const after = await boris!.page.getByTestId('meme-hand-card').locator('img').evaluateAll((els) => els.map((e) => e.getAttribute('src')))
  expect(after.some((src) => before.includes(src))).toBe(false)

  for (const p of players) {
    await p.page.getByTestId('meme-hand-card').first().click()
    await p.page.getByTestId('meme-pick-confirm').click()
  }

  // Four memes → semifinals and a final. Vote "a" whenever allowed.
  for (const p of players) await expect(p.page.getByTestId('mb-duel')).toBeVisible()
  const deadline = Date.now() + 90_000
  while (!(await anna!.page.getByTestId('mb-round-end').isVisible())) {
    expect(Date.now()).toBeLessThan(deadline)
    for (const p of players) {
      const btn = p.page.getByTestId('mb-vote-a')
      if ((await btn.isVisible()) && (await btn.getAttribute('aria-pressed')) === 'false') {
        await btn.click().catch(() => {})
      }
    }
    await anna!.page.waitForTimeout(250)
  }

  // Round end: champion with author, bracket credits every author, scores.
  for (const p of players) await expect(p.page.getByTestId('mb-champion-title')).toContainText('Мем-чемпион')
  await boris!.page.getByTestId('mb-show-bracket').click()
  await expect(boris!.page.getByTestId('mb-bracket')).toContainText('Финал')
  for (const p of players) await expect(boris!.page.getByTestId('mb-bracket')).toContainText(p.name)
  await expect(boris!.page.getByTestId('meme-scores')).toContainText('Анна')

  // Last round → game end.
  await anna!.page.getByTestId('mb-show-bracket').click()
  await anna!.page.getByTestId('mb-next-round').click()
  for (const p of players) await expect(p.page.getByTestId('mb-game-end')).toBeVisible()
  await expect(boris!.page.getByTestId('mb-meme-of-night')).toContainText('за игру')

  // Nobody ever received another player's hand, nor any author before the round end.
  const hands = new Map<string, Set<string>>()
  for (const p of players) {
    const states = p.events.filter((e) => e.event === 'room:state').map((e) => e.data as State)
    hands.set(p.name, new Set(states.flatMap((s) => s.game?.hand ?? [])))
    const end = states.findIndex((s) => s.game?.phase === 'round-end')
    expect(end).toBeGreaterThan(0)
    expect(JSON.stringify(states.slice(0, end))).not.toMatch(/author/i)
  }
  for (const p of players) {
    const json = JSON.stringify(
      p.events.filter((e) => e.event === 'room:state' && (e.data as State).game?.phase === 'pick'),
    )
    for (const [name, ids] of hands) {
      if (name === p.name) continue
      for (const id of ids) expect(json).not.toContain(id)
    }
  }

  // «Новый баттл»: back to picking with the same players.
  await anna!.page.getByTestId('mb-new-battle').click()
  for (const p of players) await expect(p.page.getByTestId('meme-hand-card')).toHaveCount(6)

  for (const p of players) await p.context.close()
})
