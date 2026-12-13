import { expect, test, type Browser, type Page } from '@playwright/test'

/** Every Socket.IO event payload a page received, over polling or WebSocket. */
function recordSocket(page: Page) {
  const events: { event: string; data: unknown }[] = []
  const parse = (raw: string) => {
    for (const packet of raw.split('\x1e')) {
      const m = /^42(\d*)(\[.*\])$/s.exec(packet)
      if (!m) continue
      const [event, data] = JSON.parse(m[2]!) as [string, unknown]
      events.push({ event, data })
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

interface CardSnapshot {
  type: string | null
  revealed: boolean
}
interface StateEvent {
  status: string
  finished: boolean
  game: { cards: CardSnapshot[]; me: { role: string } | null } | null
}

async function newPlayer(browser: Browser) {
  const context = await browser.newContext()
  const page = await context.newPage()
  const events = recordSocket(page)
  return { context, page, events }
}

async function open(page: Page, path: string) {
  await page.goto(path)
  await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' })
}

async function joinRoom(page: Page, code: string, name: string) {
  await open(page, `/room/${code}`)
  await page.getByLabel('Ваше имя').fill(name)
  await page.getByRole('button', { name: 'Войти' }).click()
  await expect(page.getByTestId('room-code')).toHaveText(code)
}

const cardButton = (page: Page, i: number) => page.getByTestId(`card-${i}`).locator('button').first()

async function readKey(spymaster: Page): Promise<string[]> {
  const cards = spymaster.locator('[data-testid^="card-"]')
  await expect(cards).toHaveCount(25)
  return cards.evaluateAll((els) => els.map((e) => e.getAttribute('data-type') ?? ''))
}

async function giveClue(page: Page, word: string, number: string) {
  const form = page.getByTestId('clue-form')
  await form.getByPlaceholder('Подсказка — одно слово').fill(word)
  await form.getByTestId(`clue-number-${number}`).click()
  await form.getByTestId('clue-submit').click()
  await expect(page.getByTestId('current-clue')).toContainText(new RegExp(word, 'i'))
}

async function guess(page: Page, i: number) {
  await cardButton(page, i).click()
  await page.getByTestId(`card-${i}`).getByTestId('confirm-guess').click()
  await expect(page.getByTestId(`card-${i}`)).toHaveAttribute('data-revealed', 'true')
}

test('four players play a full Codenames match; operatives never see the key', async ({ browser }) => {
  const [anna, boris, vera, gleb] = await Promise.all([1, 2, 3, 4].map(() => newPlayer(browser)))

  // Host creates a room from the landing page.
  await open(anna!.page, '/')
  await anna!.page.getByTestId('game-codenames').click()
  await anna!.page.getByLabel('Ваше имя').fill('Анна')
  await anna!.page.getByRole('dialog').getByRole('button', { name: 'Создать комнату' }).click()
  await expect(anna!.page.getByTestId('room-code')).toHaveText(/^[A-Z2-9]{5}$/)
  const code = (await anna!.page.getByTestId('room-code').textContent())!.trim()

  // Others join by link. Seats are auto-assigned: Анна red, Борис blue, Вера red, Глеб blue.
  await joinRoom(boris!.page, code, 'Борис')
  await joinRoom(vera!.page, code, 'Вера')
  await joinRoom(gleb!.page, code, 'Глеб')
  await expect(anna!.page.getByTestId('player')).toHaveCount(4)

  await expect(anna!.page.getByTestId('start-game')).toBeDisabled()
  await anna!.page.getByTestId('seat-red-spymaster').click()
  await expect(anna!.page.getByTestId('seat-blue-spymaster')).toBeVisible()
  await boris!.page.getByTestId('seat-blue-spymaster').click()
  await expect(anna!.page.getByTestId('start-game')).toBeEnabled()
  await anna!.page.getByTestId('start-game').click()

  const spymaster = { red: anna!.page, blue: boris!.page }
  const operative = { red: vera!.page, blue: gleb!.page }
  for (const p of [anna, boris, vera, gleb]) await expect(p!.page.getByTestId('board')).toBeVisible()

  // Spymasters see the full key; operatives see none of it.
  const key = await readKey(anna!.page)
  expect(key.filter((t) => t === 'assassin')).toHaveLength(1)
  expect(await readKey(vera!.page)).toEqual(Array(25).fill(''))

  const starting = key.filter((t) => t === 'red').length === 9 ? 'red' : 'blue'
  const second = starting === 'red' ? 'blue' : 'red'
  const cardsOf = (t: string) => key.flatMap((k, i) => (k === t ? [i] : []))

  // Turn 1: starting team guesses one card correctly, then ends the turn.
  await giveClue(spymaster[starting], 'Альфа', '2')
  await expect(operative[starting].getByTestId('end-turn')).toBeDisabled()
  await guess(operative[starting], cardsOf(starting)[0]!)
  await expect(operative[starting].getByTestId('guesses-left')).toContainText('2')
  await operative[starting].getByTestId('end-turn').click()

  // Turn 2: the other team hits a neutral card; the turn passes back.
  await expect(spymaster[second].getByTestId('clue-form')).toBeVisible()
  await giveClue(spymaster[second], 'Бета', '1')
  await guess(operative[second], cardsOf('neutral')[0]!)
  await expect(spymaster[starting].getByTestId('clue-form')).toBeVisible()

  // Turn 3: unlimited clue; the starting team reveals all its remaining cards and wins.
  await giveClue(spymaster[starting], 'Гамма', 'inf')
  for (const i of cardsOf(starting).slice(1)) await guess(operative[starting], i)

  for (const p of [anna, boris, vera, gleb]) {
    await expect(p!.page.getByTestId('victory')).toContainText(starting === 'red' ? 'Красные' : 'Синие')
  }
  // Full key is revealed to operatives after the game.
  expect(await readKey(gleb!.page)).toEqual(key)

  // Operatives never received the colour of an unrevealed card before the end.
  for (const op of [vera!, gleb!]) {
    const states = op.events.filter((e) => e.event === 'room:state').map((e) => e.data as StateEvent)
    const inGame = states.filter((s) => s.game && !s.finished)
    expect(inGame.length).toBeGreaterThan(5)
    for (const s of inGame) {
      expect(s.game!.me?.role).toBe('operative')
      for (const c of s.game!.cards) if (!c.revealed) expect(c.type).toBeNull()
    }
    // And no other event carried an 'assassin' before the game ended.
    const endIdx = op.events.findIndex((e) => e.event === 'room:state' && (e.data as StateEvent).finished)
    expect(JSON.stringify(op.events.slice(0, endIdx))).not.toContain('assassin')
  }

  // Host starts a new game with the same teams, then returns to the lobby.
  await anna!.page.getByTestId('new-game').click()
  await expect(anna!.page.getByTestId('victory')).toBeHidden()
  await expect(vera!.page.locator('[data-revealed="true"]')).toHaveCount(0)
  await expect(vera!.page.getByTestId('turn')).toBeVisible()
  await anna!.page.getByTestId('room-menu').click()
  await anna!.page.getByRole('menuitem', { name: /лобби/ }).click()
  await expect(gleb!.page.getByTestId('start-status')).toBeVisible()

  // Reconnect: a reload puts the player back in the same seat.
  await gleb!.page.reload()
  await gleb!.page.locator('html[data-ready="1"]').waitFor({ state: 'attached' })
  await expect(gleb!.page.getByTestId('room-code')).toHaveText(code)
  await expect(gleb!.page.getByTestId('team-blue')).toContainText('Глеб')

  for (const p of [anna, boris, vera, gleb]) await p!.context.close()
})

test('a player who lost their session reclaims the seat by name; host can kick', async ({ browser }) => {
  const [anna, boris, borisSafari, vera] = await Promise.all([1, 2, 3, 4].map(() => newPlayer(browser)))

  await open(anna!.page, '/')
  await anna!.page.getByTestId('game-codenames').click()
  await anna!.page.getByLabel('Ваше имя').fill('Анна')
  await anna!.page.getByRole('dialog').getByRole('button', { name: 'Создать комнату' }).click()
  const code = (await anna!.page.getByTestId('room-code').textContent())!.trim()

  await joinRoom(boris!.page, code, 'Борис')
  await boris!.page.getByTestId('seat-blue-spymaster').click()
  await expect(anna!.page.getByTestId('team-blue')).toContainText('Борис')

  // Same name while Борис is online: refused, the form stays open.
  await open(borisSafari!.page, `/room/${code}`)
  await borisSafari!.page.getByLabel('Ваше имя').fill('борис')
  await borisSafari!.page.getByRole('button', { name: 'Войти' }).click()
  await expect(borisSafari!.page.getByTestId('toast').filter({ hasText: 'уже в комнате' })).toBeVisible()
  await expect(borisSafari!.page.getByLabel('Ваше имя')).toBeVisible()

  // Борис's original browser goes away; a new browser takes over his seat.
  await boris!.context.close()
  await expect(anna!.page.getByText('не в сети')).toBeVisible()
  await borisSafari!.page.getByRole('button', { name: 'Войти' }).click()
  await expect(borisSafari!.page.getByTestId('room-code')).toHaveText(code)
  await expect(anna!.page.getByTestId('player')).toHaveCount(2)
  await expect(borisSafari!.page.getByTestId('team-blue')).toContainText('Борис (вы)')

  // Host kicks Вера with a two-tap confirm.
  await joinRoom(vera!.page, code, 'Вера')
  await expect(anna!.page.getByTestId('player')).toHaveCount(3)
  const veraRow = anna!.page.getByTestId('player').filter({ hasText: 'Вера' })
  await veraRow.getByRole('button', { name: /Удалить Вера/ }).click()
  await veraRow.getByRole('button', { name: 'Подтвердить удаление: Вера' }).click()
  await expect(anna!.page.getByTestId('player')).toHaveCount(2)
  await expect(vera!.page).toHaveURL(/\/$/)
  await expect(vera!.page.getByTestId('toast').filter({ hasText: 'Ведущий удалил вас' })).toBeVisible()
  // Non-hosts don't get kick buttons.
  await expect(borisSafari!.page.getByRole('button', { name: /Удалить/ })).toHaveCount(0)

  for (const p of [anna, borisSafari, vera]) await p!.context.close()
})
