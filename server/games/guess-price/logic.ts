import { GameError, type GameContext, type GameModule, type GamePlayer } from '../../../shared/types/game'
import { guessPriceMeta } from '../../../shared/games/guess-price'
import { isBullseye, logDistance, roundPoints } from '../../../shared/games/guess-price/price'
import {
  DEFAULT_GUESS_PRICE_CONFIG,
  GP_GUESS_SECONDS,
  GP_MAX_GUESS,
  GP_MIN_GUESS,
  GP_REVEAL_SECONDS,
  GP_ROUNDS,
  PRICE_CATEGORIES,
  type GameEndReason,
  type GuessPriceConfig,
  type GuessPricePhase,
  type GuessPriceView,
  type GuessResult,
  type PriceCard,
  type PriceCategory,
  type PriceCredit,
  type PriceItem,
} from '../../../shared/types/guess-price'
import { shuffle } from '../meme-shared/deck'
import { addPoints, scoreRows } from '../meme-shared/scores'

export interface GuessPriceState {
  config: GuessPriceConfig
  phase: GuessPricePhase
  /** 1-based. */
  round: number
  deadline: number | null
  /** The item on the table (a copy: the game survives the manifest changing underneath). */
  item: PriceItem | null
  /** Item ids still to come, in play order (popped from the end). Never repeats. */
  queue: string[]
  totalRounds: number
  /** playerId → guess, USD. Hidden from everyone else until the reveal. */
  guesses: Record<string, number>
  /** Scored guesses of the last reveal. */
  results: GuessResult[]
  scores: Record<string, number>
  names: Record<string, string>
  endReason: GameEndReason | null
}

// ---------- helpers ----------

function asAction(action: unknown): Record<string, unknown> & { type: string } {
  if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') {
    throw new GameError('Некорректное действие')
  }
  return action as Record<string, unknown> & { type: string }
}

const present = (ctx: GameContext, id: string) => ctx.players.some((p) => p.id === id)

function rememberNames(s: GuessPriceState, ctx: GameContext) {
  for (const p of ctx.players) s.names[p.id] = p.name
}

export function itemsFor(items: readonly PriceItem[], categories: readonly PriceCategory[]): PriceItem[] {
  return items.filter((i) => categories.includes(i.category) && i.priceUsd > 0)
}

/** Credit line shown while guessing: never the page URL (its slug often names the price). */
function creditText(c: PriceCredit | null | undefined): string | null {
  if (!c) return null
  if (c.author || c.license) return [c.author, c.license].filter(Boolean).join(', ')
  return c.site ?? null
}

/**
 * Score a round: every guess gets 0…1000 by how close it is on a log scale (roundPoints).
 * Labels only: the closest guess (ties: all), «В яблочко!» within ±2%, «Промах года» for the furthest.
 */
export function scoreGuesses(
  guesses: Record<string, number>,
  price: number,
  names: Record<string, string> = {},
): GuessResult[] {
  const rows = Object.entries(guesses).map(([playerId, guess]) => ({
    playerId,
    name: names[playerId] ?? 'Игрок',
    guess,
    distance: logDistance(guess, price),
    bullseye: isBullseye(guess, price),
  }))
  if (!rows.length) return []
  const EPS = 1e-12
  const best = Math.min(...rows.map((r) => r.distance))
  const worst = Math.max(...rows.map((r) => r.distance))
  return rows
    .map((r) => {
      const closest = r.distance <= best + EPS
      return {
        ...r,
        closest,
        points: roundPoints(r.guess, price),
        // Only a real outlier: with one guess, or everyone equally far, nobody is the clown.
        worst: rows.length > 1 && worst - best > EPS && r.distance >= worst - EPS,
      }
    })
    .sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name, 'ru'))
}

// ---------- config ----------

export function handleConfigAction(
  config: GuessPriceConfig,
  playerId: string,
  rawAction: unknown,
  ctx: GameContext,
): GuessPriceConfig {
  const action = asAction(rawAction)
  if (action.type !== 'set' && action.type !== 'toggle') throw new GameError('Неизвестное действие')
  if (playerId !== ctx.hostId) throw new GameError('Настройки меняет ведущий')
  if (action.type === 'toggle') {
    // Flips one category against the server's current list, so fast taps never overwrite each other.
    const cat = (action as { category?: unknown }).category
    if (!PRICE_CATEGORIES.includes(cat as PriceCategory)) throw new GameError('Некорректные категории')
    const has = config.categories.includes(cat as PriceCategory)
    if (has && config.categories.length === 1) throw new GameError('Выберите хотя бы одну категорию')
    const categories = PRICE_CATEGORIES.filter((x) => (x === cat ? !has : config.categories.includes(x)))
    return { ...config, categories }
  }
  const p = action.patch
  if (!p || typeof p !== 'object') throw new GameError('Некорректные настройки')
  const patch = p as Record<string, unknown>
  const next: GuessPriceConfig = { ...config, categories: [...config.categories] }
  if ('rounds' in patch) {
    if (!GP_ROUNDS.includes(patch.rounds as never)) throw new GameError(`Раундов: ${GP_ROUNDS.join(', ')}`)
    next.rounds = patch.rounds as number
  }
  if ('guessSeconds' in patch) {
    if (!GP_GUESS_SECONDS.includes(patch.guessSeconds as never)) throw new GameError(`Время на ответ: ${GP_GUESS_SECONDS.join(', ')} секунд`)
    next.guessSeconds = patch.guessSeconds as number
  }
  if ('categories' in patch) {
    const c = patch.categories
    if (!Array.isArray(c) || c.some((x) => !PRICE_CATEGORIES.includes(x as PriceCategory))) {
      throw new GameError('Некорректные категории')
    }
    if (c.length === 0) throw new GameError('Выберите хотя бы одну категорию')
    // Keep the canonical order so the lobby looks the same for everyone.
    next.categories = PRICE_CATEGORIES.filter((x) => c.includes(x))
  }
  return next
}

function normalizeConfig(config: GuessPriceConfig): GuessPriceConfig {
  // Rooms created before a settings change may carry old keys (e.g. pointsToWin): rebuild from known ones.
  const c = { ...DEFAULT_GUESS_PRICE_CONFIG, ...config }
  const categories = PRICE_CATEGORIES.filter((x) => (c.categories ?? []).includes(x))
  return {
    rounds: GP_ROUNDS.includes(c.rounds as never) ? c.rounds : DEFAULT_GUESS_PRICE_CONFIG.rounds,
    guessSeconds: GP_GUESS_SECONDS.includes(c.guessSeconds as never) ? c.guessSeconds : DEFAULT_GUESS_PRICE_CONFIG.guessSeconds,
    categories: categories.length ? categories : [...PRICE_CATEGORIES],
  }
}

// ---------- module ----------

export function createGuessPrice(getItems: () => readonly PriceItem[]): GameModule<GuessPriceState, unknown, GuessPriceConfig> {
  const byId = (id: string) => getItems().find((i) => i.id === id)

  /** Next item from the queue (skipping any that vanished from the manifest); false when out. */
  function startRound(s: GuessPriceState, ctx: GameContext): boolean {
    let item: PriceItem | undefined
    while (!item && s.queue.length) item = byId(s.queue.pop()!)
    if (!item) return false
    s.item = structuredClone(item)
    s.phase = 'guess'
    s.guesses = {}
    s.results = []
    s.deadline = ctx.now + s.config.guessSeconds * 1000
    return true
  }

  function endGame(s: GuessPriceState, reason: GameEndReason) {
    s.phase = 'game-end'
    s.deadline = null
    s.endReason = reason
  }

  function reveal(s: GuessPriceState, ctx: GameContext) {
    s.results = scoreGuesses(s.guesses, s.item!.priceUsd, s.names)
    for (const r of s.results) if (r.points) addPoints(s.scores, r.playerId, r.points)
    s.phase = 'reveal'
    s.deadline = ctx.now + GP_REVEAL_SECONDS * 1000
  }

  /** Everyone online has answered → reveal now. Offline players don't hold the round up. */
  function maybeReveal(s: GuessPriceState, ctx: GameContext) {
    const online = ctx.players.filter((p) => p.connected)
    if (online.length && online.every((p) => s.guesses[p.id] !== undefined)) reveal(s, ctx)
  }

  function afterReveal(s: GuessPriceState, ctx: GameContext) {
    if (s.round >= s.totalRounds) return endGame(s, 'rounds')
    s.round++
    if (!startRound(s, ctx)) {
      s.round--
      endGame(s, 'items')
    }
  }

  function validateStart(players: GamePlayer[], config: GuessPriceConfig): string | null {
    if (players.length < guessPriceMeta.minPlayers) return `Нужно минимум ${guessPriceMeta.minPlayers} игрока`
    if (players.length > guessPriceMeta.maxPlayers) return `Максимум ${guessPriceMeta.maxPlayers} игроков`
    if (!config.categories.length) return 'Выберите хотя бы одну категорию'
    if (!itemsFor(getItems(), config.categories).length) return 'Нет предметов в выбранных категориях (запустите npm run prices:import)'
    return null
  }

  function init(players: GamePlayer[], config: GuessPriceConfig, ctx: GameContext): GuessPriceState {
    const pool = itemsFor(getItems(), config.categories)
    const s: GuessPriceState = {
      config: { ...config, categories: [...config.categories] },
      phase: 'guess',
      round: 1,
      deadline: null,
      item: null,
      queue: shuffle(pool.map((i) => i.id), ctx.rng),
      totalRounds: Math.min(config.rounds, pool.length),
      guesses: {},
      results: [],
      scores: {},
      names: Object.fromEntries(players.map((p) => [p.id, p.name])),
      endReason: null,
    }
    if (!startRound(s, ctx)) endGame(s, 'items')
    return s
  }

  function handleAction(state: GuessPriceState, playerId: string, rawAction: unknown, ctx: GameContext): GuessPriceState {
    const action = asAction(rawAction)
    if (!present(ctx, playerId)) throw new GameError('Вы не в этой комнате')
    const s = structuredClone(state)
    rememberNames(s, ctx)
    switch (action.type) {
      case 'guess': {
        if (s.phase !== 'guess') throw new GameError('Сейчас нельзя отвечать')
        const v = action.value
        if (typeof v !== 'number' || !Number.isFinite(v)) throw new GameError('Введите цену числом')
        if (v < GP_MIN_GUESS) throw new GameError('Цена должна быть больше нуля')
        if (v > GP_MAX_GUESS) throw new GameError('Это слишком дорого даже для этой игры')
        // A player may change their answer until the reveal.
        s.guesses[playerId] = Math.round(v * 100) / 100
        maybeReveal(s, ctx)
        return s
      }
      case 'next': {
        if (playerId !== ctx.hostId) throw new GameError('Дальше ведёт ведущий')
        if (s.phase !== 'reveal') throw new GameError('Раунд ещё не закончился')
        afterReveal(s, ctx)
        return s
      }
      default:
        throw new GameError('Неизвестное действие')
    }
  }

  function tick(state: GuessPriceState, ctx: GameContext): GuessPriceState {
    if (state.deadline === null || ctx.now < state.deadline) return state
    const s = structuredClone(state)
    rememberNames(s, ctx)
    s.deadline = null
    if (s.phase === 'guess') reveal(s, ctx)
    else if (s.phase === 'reveal') afterReveal(s, ctx)
    return s
  }

  function onPlayerLeave(state: GuessPriceState, playerId: string, ctx: GameContext): GuessPriceState {
    if (state.phase !== 'guess') return state
    const s = structuredClone(state)
    // Their score stays on the board; an unrevealed guess leaves with them.
    delete s.guesses[playerId]
    maybeReveal(s, ctx)
    return s
  }

  function card(item: PriceItem): PriceCard {
    return {
      id: item.id,
      title: item.title,
      hint: item.hint,
      category: item.category,
      year: item.year ?? null,
      image: item.image,
      credit: creditText(item.credit),
    }
  }

  function getPlayerView(s: GuessPriceState, playerId: string, ctx: GameContext): GuessPriceView {
    const revealed = s.phase !== 'guess'
    const scores = scoreRows(s.scores, s.names, ctx.players.map((p) => p.id))
    const top = scores[0]?.score ?? 0
    return {
      phase: s.phase,
      round: s.round,
      totalRounds: s.totalRounds,
      guessSeconds: s.config.guessSeconds,
      deadline: s.deadline,
      item: s.item ? card(s.item) : null,
      myGuess: s.guesses[playerId] ?? null,
      progress: s.phase === 'guess' ? ctx.players.map((p) => ({ playerId: p.id, done: s.guesses[p.id] !== undefined })) : [],
      // The price, the source link and everyone's guesses exist in the view only after the reveal.
      reveal:
        revealed && s.item
          ? {
              priceUsd: s.item.priceUsd,
              source: s.item.source ?? null,
              creditPage: s.item.credit?.page ?? null,
              guesses: s.results.map((r) => ({ ...r, name: s.names[r.playerId] ?? r.name })),
            }
          : null,
      scores,
      // Nobody scored at all (every guess skipped) → no winner.
      winners: s.phase !== 'game-end' ? null : top > 0 ? scores.filter((r) => r.score === top).map((r) => r.playerId) : [],
      endReason: s.endReason,
    }
  }

  return {
    ...guessPriceMeta,
    defaultConfig: DEFAULT_GUESS_PRICE_CONFIG,
    normalizeConfig,
    handleConfigAction,
    validateStart,
    init,
    handleAction,
    getPlayerView,
    isFinished: (state) => state.phase === 'game-end',
    describeAction: (prev, next) => (prev.phase === 'guess' && next.phase === 'reveal' ? 'Все ответили — смотрим цену! 💸' : null),
    nextDeadline: (state) => state.deadline,
    tick,
    onPlayerLeave,
  }
}
