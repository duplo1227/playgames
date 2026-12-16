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
  game: null | { phase: string; reveal: unknown; myGuess: number | null }
}

const nb = (s: string) => s.replace(/ /g, ' ')

async function guess(page: Page, text: string, mult?: string) {
  await page.getByTestId('gp-input').fill(text)
  if (mult) await page.getByTestId(`gp-mult-${mult}`).click()
  await page.getByTestId('gp-send').click()
}

test('Угадай цену: secret guesses, multipliers, 0–1000 points, tie after 5 rounds', async ({ browser }) => {
  const players = await Promise.all(['Анна', 'Борис', 'Вера'].map((n) => newPlayer(browser, n)))
  const [anna, boris, vera] = players as [(typeof players)[0], (typeof players)[0], (typeof players)[0]]

  await open(anna.page, '/')
  await anna.page.getByTestId('game-guess-price').click()
  await anna.page.getByLabel('Ваше имя').fill('Анна')
  await anna.page.getByRole('dialog').getByRole('button', { name: 'Создать комнату' }).click()
  const code = (await anna.page.getByTestId('room-code').textContent())!.trim()
  for (const p of [boris, vera]) {
    await open(p.page, `/room/${code}`)
    await p.page.getByLabel('Ваше имя').fill(p.name)
    await p.page.getByRole('button', { name: 'Войти' }).click()
    await expect(p.page.getByTestId('room-code')).toHaveText(code)
  }

  // Only cheap everyday things (≤ ~6000 $): 100 $ always beats 50 млрд $ on a log scale.
  await anna.page.getByTestId('gp-rounds-5').click()
  for (const c of ['рекорды', 'роскошь', 'дичь']) await anna.page.getByTestId(`gp-cat-${c}`).click()
  // The last category can't be switched off.
  await anna.page.getByTestId('gp-cat-повседневное').click()
  await expect(anna.page.getByTestId('gp-cat-повседневное')).toHaveAttribute('aria-pressed', 'true')
  await expect(boris.page.getByTestId('gp-rounds-5')).toHaveCount(0)
  await expect(boris.page.getByTestId('meme-settings-summary')).toContainText('Раундов5')
  // Exactly one category: the summary says «повседневное», not «все».
  await expect(boris.page.getByTestId('meme-settings-summary')).toContainText('Категорииповседневное')
  await anna.page.getByTestId('start-game').click()

  const titles = new Set<string>()
  let rounds = 0
  while (!(await anna.page.getByTestId('gp-game-end').isVisible())) {
    rounds++
    expect(rounds).toBeLessThan(7)
    await expect(anna.page.getByTestId('gp-guess')).toBeVisible()
    const title = (await anna.page.getByTestId('gp-title').textContent())!.trim()
    expect(titles.has(title)).toBe(false) // never repeats
    titles.add(title)
    for (const p of players) await expect(p.page.getByTestId('gp-title')).toHaveText(title)
    await expect(anna.page.locator('[data-testid="gp-photo"], [data-testid="gp-placeholder"]')).toHaveCount(1)

    if (rounds === 1) {
      // Live preview of the parsed value, and a changed answer.
      await anna.page.getByTestId('gp-input').fill('45,6')
      await anna.page.getByTestId('gp-mult-млн').click()
      await expect(anna.page.getByTestId('gp-preview')).toHaveText(nb('= 45,6 млн $'))
      await anna.page.getByTestId('gp-send').click()
      await expect(anna.page.getByTestId('gp-my-guess')).toHaveText(nb('45,6 млн $'))
      await expect(boris.page.getByTestId('gp-progress')).toHaveText('Ответили 1/3')
      await anna.page.getByTestId('gp-change').click()
      await guess(anna.page, '100', '—')
    } else {
      await guess(anna.page, '100')
    }
    await expect(anna.page.getByTestId('gp-my-guess')).toHaveText(nb('100 $'))
    await guess(boris.page, '0,1', 'тыс') // = 100 $
    await guess(vera.page, '50', 'млрд')

    for (const p of players) await expect(p.page.getByTestId('gp-reveal')).toBeVisible()
    await expect(anna.page.getByTestId('gp-answer')).toHaveCount(3)
    await expect(anna.page.getByTestId('gp-answer').last()).toContainText('Вера')
    await expect(anna.page.getByTestId('gp-answer').last()).toContainText('Промах года')
    await expect(vera.page.getByTestId('gp-headline')).toContainText(/Анна|В яблочко/)
    // 50 млрд $ for an everyday thing is ×100+ off: 0 points.
    await expect(anna.page.getByTestId('gp-answer').last().getByTestId('gp-points')).toHaveText('0')
    await anna.page.getByTestId('gp-next').click()
    await expect(anna.page.locator('[data-testid="gp-guess"], [data-testid="gp-game-end"]')).toBeVisible()
  }

  expect(rounds).toBe(5) // Анна and Борис guess the same every round → tie
  for (const p of players) await expect(p.page.getByTestId('gp-winner')).toContainText('Анна и Борис')

  // The price, and other players' guesses, never reached a browser before the reveal.
  for (const p of players) {
    const states = p.events.filter((e) => e.event === 'room:state').map((e) => e.data as State)
    const guessing = states.filter((s) => s.game?.phase === 'guess')
    expect(guessing.length).toBeGreaterThan(0)
    const json = JSON.stringify(guessing)
    expect(json).not.toContain('priceUsd')
    expect(json).not.toContain('"guesses"')
    expect(json).not.toContain('"source"')
    if (p !== anna) expect(json).not.toContain('45600000')
  }

  await anna.page.getByTestId('gp-again').click()
  for (const p of players) await expect(p.page.getByTestId('gp-guess')).toBeVisible()
  for (const p of players) await p.context.close()
})
