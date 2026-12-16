import { expect, test, type Browser, type Page } from '@playwright/test'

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

async function newPlayer(browser: Browser, name: string) {
  const context = await browser.newContext()
  const page = await context.newPage()
  return { name, context, page, events: recordSocket(page) }
}

async function open(page: Page, path: string) {
  await page.goto(path)
  await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' })
}

interface State {
  game: null | { phase: string; hand: string[] | null }
}

test('Что за мем?: situation, pick, anonymous vote, reveal, win by points', async ({ browser }) => {
  const players = await Promise.all(['Анна', 'Борис', 'Вера', 'Глеб'].map((n) => newPlayer(browser, n)))
  const [anna, boris] = players

  await open(anna!.page, '/')
  await anna!.page.getByTestId('game-what-meme').click()
  await anna!.page.getByLabel('Ваше имя').fill('Анна')
  await anna!.page.getByRole('dialog').getByRole('button', { name: 'Создать комнату' }).click()
  const code = (await anna!.page.getByTestId('room-code').textContent())!.trim()
  for (const p of players.slice(1)) {
    await open(p.page, `/room/${code}`)
    await p.page.getByLabel('Ваше имя').fill(p.name)
    await p.page.getByRole('button', { name: 'Войти' }).click()
    await expect(p.page.getByTestId('room-code')).toHaveText(code)
  }

  await anna!.page.getByTestId('wm-points-5').click()
  await anna!.page.getByTestId('wm-tag-учёба').click()
  await expect(boris!.page.getByTestId('wm-points-5')).toHaveCount(0)
  await expect(boris!.page.getByTestId('meme-settings-summary')).toContainText('до 5 очков')
  await expect(boris!.page.getByTestId('meme-settings-summary')).toContainText('учёба')
  await anna!.page.getByTestId('start-game').click()

  let rounds = 0
  while (!(await anna!.page.getByTestId('wm-game-end').isVisible())) {
    rounds++
    expect(rounds).toBeLessThan(5)
    // Same situation for everyone.
    await expect(anna!.page.getByTestId('wm-pick')).toBeVisible() // not the previous round's reveal
    const situation = (await anna!.page.getByTestId('wm-situation').textContent())!.trim()
    for (const p of players) {
      await expect(p.page.getByTestId('wm-situation')).toHaveText(situation)
      await expect(p.page.getByTestId('meme-hand-card')).toHaveCount(7)
    }
    for (const p of players) {
      await p.page.getByTestId('meme-hand-card').first().click()
      await p.page.getByTestId('meme-pick-confirm').click()
    }
    // Voting: 4 anonymous memes; your own has no vote button. Everyone backs Борис (Борис backs the first other).
    for (const p of players) await expect(p.page.getByTestId('wm-entry')).toHaveCount(4)
    const borisMeme = await boris!.page
      .getByTestId('wm-entry')
      .filter({ hasText: 'Ваш мем' })
      .locator('img')
      .getAttribute('src')
    for (const p of players) {
      await expect(p.page.getByTestId('wm-vote-btn')).toHaveCount(3)
      const entry =
        p === boris
          ? p.page.getByTestId('wm-entry').filter({ has: p.page.getByTestId('wm-vote-btn') }).first()
          : p.page.getByTestId('wm-entry').filter({ has: p.page.locator(`img[src="${borisMeme}"]`) })
      await entry.getByTestId('wm-vote-btn').click()
    }
    for (const p of players) await expect(p.page.getByTestId('wm-reveal')).toBeVisible()
    await expect(boris!.page.getByTestId('wm-round-winner')).toContainText('Лучший ответ')
    await expect(anna!.page.getByTestId('wm-result').first()).toContainText('Борис')
    await anna!.page.getByTestId('wm-next').click()
    // Wait until the next round or the final screen is up before re-checking the loop condition.
    await expect(anna!.page.getByTestId('wm-pick').or(anna!.page.getByTestId('wm-game-end'))).toBeVisible()
  }

  expect(rounds).toBe(2) // 3 votes a round → 6 ≥ 5
  for (const p of players) await expect(p.page.getByTestId('wm-winner')).toContainText('Борис')

  // Nobody received another player's hand, or any author before a reveal.
  const hands = new Map<string, Set<string>>()
  for (const p of players) {
    const states = p.events.filter((e) => e.event === 'room:state').map((e) => e.data as State)
    hands.set(p.name, new Set(states.flatMap((s) => s.game?.hand ?? [])))
    const hidden = states.filter((s) => s.game && (s.game.phase === 'pick' || s.game.phase === 'vote'))
    expect(hidden.length).toBeGreaterThan(0)
    expect(JSON.stringify(hidden)).not.toMatch(/author/i)
  }
  for (const p of players) {
    const json = JSON.stringify(p.events.filter((e) => e.event === 'room:state' && (e.data as State).game?.phase === 'pick'))
    for (const [name, ids] of hands) if (name !== p.name) for (const id of ids) expect(json).not.toContain(`"${id}"`)
  }

  await anna!.page.getByTestId('wm-again').click()
  for (const p of players) await expect(p.page.getByTestId('meme-hand-card')).toHaveCount(7)
  for (const p of players) await p.context.close()
})
