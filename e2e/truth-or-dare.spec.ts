import { expect, test, type Browser, type Page } from '@playwright/test'

async function newPlayer(browser: Browser, name: string) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } })
  const page = await context.newPage()
  return { name, context, page }
}
type Player = Awaited<ReturnType<typeof newPlayer>>

async function open(page: Page, path: string) {
  await page.goto(path)
  await page.locator('html[data-ready="1"]').waitFor({ state: 'attached' })
}

/** Wait for the bottle to stop; return whoever got the «Правда / Действие» buttons. */
async function activePlayer(players: Player[]): Promise<Player> {
  await expect
    .poll(async () => {
      for (const p of players) if (await p.page.getByTestId('tod-truth').isVisible()) return p.name
      return null
    }, { timeout: 15_000 })
    .not.toBeNull()
  for (const p of players) if (await p.page.getByTestId('tod-truth').isVisible()) return p
  throw new Error('nobody is active')
}

test('Правда или действие: couples, spin, vote, penalty, titles', async ({ browser }) => {
  const players = await Promise.all(['Анна', 'Борис', 'Вера'].map((n) => newPlayer(browser, n)))
  const [anna, boris, vera] = players as [Player, Player, Player]

  await open(anna.page, '/')
  await anna.page.getByTestId('game-truth-or-dare').click()
  await anna.page.getByLabel('Ваше имя').fill('Анна')
  await anna.page.getByRole('dialog').getByRole('button', { name: 'Создать комнату' }).click()
  const code = (await anna.page.getByTestId('room-code').textContent())!.trim()
  for (const p of [boris, vera]) {
    await open(p.page, `/room/${code}`)
    await p.page.getByLabel('Ваше имя').fill(p.name)
    await p.page.getByRole('button', { name: 'Войти' }).click()
    await expect(p.page.getByTestId('room-code')).toHaveText(code)
  }

  // «Мы пара»: Борис asks, Вера confirms, everyone sees the couple.
  await boris.page.getByTestId('tod-we-are-couple').click()
  await boris.page.getByTestId('tod-couples').getByRole('button', { name: 'Вера' }).click()
  await expect(boris.page.getByTestId('tod-outgoing')).toContainText('Вера')
  await expect(vera.page.getByTestId('tod-incoming')).toContainText('Борис говорит, что вы пара')
  await vera.page.getByTestId('tod-accept').click()
  await expect(anna.page.getByTestId('tod-couple')).toContainText('💞 Борис и Вера')

  await anna.page.getByTestId('tod-mode-video').click()
  await anna.page.getByTestId('tod-rounds-10').click()
  await expect(boris.page.getByTestId('meme-settings-summary')).toContainText('По видеосвязи')
  await anna.page.getByTestId('start-game').click()

  // Turn 1: truth, done, everyone votes yes → +1.
  let active = await activePlayer(players)
  await active.page.getByTestId('tod-truth').click()
  await expect(active.page.getByTestId('tod-card-truth')).toBeVisible()
  for (const p of players) await expect(p.page.getByTestId('tod-card-text')).toHaveText(await active.page.getByTestId('tod-card-text').innerText())
  await active.page.getByTestId('tod-done').click()
  for (const p of players.filter((x) => x !== active)) await p.page.getByTestId('tod-vote-yes').click()
  await expect(anna.page.getByTestId('tod-last')).toContainText(`✅ ${active.name}: +1`)
  const first = active

  // Turn 2: never the same player; dare, refuse → penalty, «Выполнил(а)».
  active = await activePlayer(players)
  expect(active.name).not.toBe(first.name)
  await active.page.getByTestId('tod-dare').click()
  await expect(active.page.getByTestId('tod-card-dare')).toBeVisible()
  await active.page.getByTestId('tod-refuse').click()
  for (const p of players) await expect(p.page.getByTestId('tod-card-penalty')).toBeVisible()
  await active.page.getByTestId('tod-penalty-done').click()
  await expect(anna.page.getByTestId('tod-last')).toContainText(`🤡 ${active.name}: штраф`)

  // Scoreboard is collapsible on a phone.
  await boris.page.getByTestId('tod-scores-toggle').click()
  await expect(boris.page.getByTestId('tod-scores').first()).toBeVisible()
  await expect(boris.page.getByTestId('tod-scores').first()).toContainText(first.name)

  // The host ends the game: winner and titles.
  await activePlayer(players)
  await anna.page.getByTestId('tod-end').click()
  await anna.page.getByTestId('tod-end-confirm').click()
  for (const p of players) await expect(p.page.getByTestId('tod-winner')).toHaveText(`🏆 Побеждает ${first.name}!`)
  await expect(anna.page.getByTestId('tod-titles')).toContainText('Честный')
  await expect(anna.page.getByTestId('tod-titles')).toContainText('Король отказов 🤡')
  await anna.page.getByTestId('tod-to-lobby').click()
  await expect(vera.page.getByTestId('tod-couple')).toBeVisible()

  for (const p of players) await p.context.close()
})
