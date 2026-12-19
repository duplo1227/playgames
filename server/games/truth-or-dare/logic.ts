import { GameError, type GameContext, type GameModule, type GamePlayer } from '../../../shared/types/game'
import { truthOrDareMeta } from '../../../shared/games/truth-or-dare'
import {
  DEFAULT_TRUTH_OR_DARE_CONFIG,
  TOD_COUPLES_CHANCE,
  TOD_LEVELS,
  TOD_MODES,
  TOD_POINTS,
  TOD_ROUNDS,
  TOD_SKIPS,
  TOD_SPIN_MS,
  TOD_VOTE_SECONDS,
  type TodCard,
  type TodCardType,
  type TodCardView,
  type TodChoice,
  type TodLastTurn,
  type TodLevel,
  type TodMode,
  type TodPhase,
  type TodStats,
  type TodTitle,
  type TruthOrDareConfig,
  type TruthOrDareView,
} from '../../../shared/types/truth-or-dare'
import { addPoints, scoreRows } from '../meme-shared/scores'

/** A card on the table: the drawn card plus whom its text names. */
interface DrawnCard {
  id: string
  /** Partner on a couples card. */
  partnerId: string | null
  /** «Видеосвязь»: the player who stands in for «слева / справа». */
  neighbourId: string | null
}

export interface TruthOrDareState {
  config: TruthOrDareConfig
  phase: TodPhase
  round: number
  deadline: number | null
  spinNo: number
  activeId: string | null
  /** Who had the previous turn: the bottle never picks them twice in a row. */
  prevActiveId: string | null
  /** playerId → turns had. Newcomers start level with the fewest, so turns stay even. */
  turns: Record<string, number>
  choice: TodChoice | null
  card: DrawnCard | null
  penalty: DrawnCard | null
  /** Card ids drawn this game: never drawn again in it while the pool has any other card. */
  used: string[]
  /** Card ids shown in earlier games in this room: drawn again only once the rest of their pool is used. */
  seenBefore: string[]
  skipsUsed: Record<string, number>
  /** voterId → true (засчитано) / false. */
  votes: Record<string, boolean>
  scores: Record<string, number>
  stats: Record<string, TodStats>
  names: Record<string, string>
  last: TodLastTurn | null
}

// ---------- helpers ----------

function asAction(action: unknown): Record<string, unknown> & { type: string } {
  if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') {
    throw new GameError('Некорректное действие')
  }
  return action as Record<string, unknown> & { type: string }
}

const present = (ctx: GameContext, id: string) => ctx.players.some((p) => p.id === id)

export function partnerOf(couples: readonly [string, string][], playerId: string): string | null {
  for (const [a, b] of couples) {
    if (a === playerId) return b
    if (b === playerId) return a
  }
  return null
}

const inCouple = (config: TruthOrDareConfig, id: string) => partnerOf(config.couples, id) !== null

/** Cards allowed by the settings: level, mode and (when no couple exists) audience. */
export function cardsFor(
  cards: readonly TodCard[],
  opts: { level: TodLevel; mode: TodMode; couples: boolean },
): TodCard[] {
  return cards.filter(
    (c) =>
      (opts.level === 'hot' || c.level === 'light') &&
      (opts.mode === 'live' || !c.offline) &&
      (opts.couples || c.audience === 'all'),
  )
}

const PARTNER_WORD = /(партн[её]р[а-яё]*)/i
const SIDE_WORD = /\s(справа|слева)/i

/** Fill names into a card: «партнёру (Аня)», and «игрок (Борис)» for «справа/слева» over video. */
export function cardText(text: string, partnerName: string | null, neighbourName: string | null): string {
  let t = text
  if (partnerName) t = t.replace(PARTNER_WORD, `$1 (${partnerName})`)
  if (neighbourName) t = t.replace(SIDE_WORD, ` (${neighbourName})`)
  return t
}

// ---------- config ----------

function cleanCouples(config: TruthOrDareConfig, ids: Set<string>): TruthOrDareConfig {
  const seen = new Set<string>()
  const couples: [string, string][] = []
  for (const [a, b] of config.couples ?? []) {
    if (a === b || !ids.has(a) || !ids.has(b) || seen.has(a) || seen.has(b)) continue
    seen.add(a)
    seen.add(b)
    couples.push([a, b])
  }
  const outgoing = new Set<string>()
  const requests = (config.requests ?? []).filter((r) => {
    if (r.from === r.to || !ids.has(r.from) || !ids.has(r.to) || seen.has(r.from) || seen.has(r.to)) return false
    if (outgoing.has(r.from)) return false
    outgoing.add(r.from)
    return true
  })
  return { ...config, couples, requests }
}

function normalizeConfig(config: TruthOrDareConfig, ctx: GameContext): TruthOrDareConfig {
  const c = { ...DEFAULT_TRUTH_OR_DARE_CONFIG, ...config }
  const d = DEFAULT_TRUTH_OR_DARE_CONFIG
  return cleanCouples(
    {
      mode: TOD_MODES.includes(c.mode) ? c.mode : d.mode,
      level: TOD_LEVELS.includes(c.level) ? c.level : d.level,
      rounds: TOD_ROUNDS.includes(c.rounds as never) ? c.rounds : d.rounds,
      skips: TOD_SKIPS.includes(c.skips as never) ? c.skips : d.skips,
      couples: c.couples.map(([a, b]) => [a, b] as [string, string]),
      requests: c.requests.map((r) => ({ ...r })),
    },
    new Set(ctx.players.map((p) => p.id)),
  )
}

function handleConfigAction(
  config: TruthOrDareConfig,
  playerId: string,
  rawAction: unknown,
  ctx: GameContext,
): TruthOrDareConfig {
  const action = asAction(rawAction)
  const next: TruthOrDareConfig = {
    ...config,
    couples: config.couples.map(([a, b]) => [a, b] as [string, string]),
    requests: config.requests.map((r) => ({ ...r })),
  }
  const target = typeof action.playerId === 'string' ? action.playerId : null
  switch (action.type) {
    case 'set': {
      if (playerId !== ctx.hostId) throw new GameError('Настройки меняет ведущий')
      const p = action.patch
      if (!p || typeof p !== 'object') throw new GameError('Некорректные настройки')
      const patch = p as Record<string, unknown>
      if ('mode' in patch) {
        if (!TOD_MODES.includes(patch.mode as TodMode)) throw new GameError('Некорректный режим')
        next.mode = patch.mode as TodMode
      }
      if ('level' in patch) {
        if (!TOD_LEVELS.includes(patch.level as TodLevel)) throw new GameError('Некорректный уровень')
        next.level = patch.level as TodLevel
      }
      if ('rounds' in patch) {
        if (!TOD_ROUNDS.includes(patch.rounds as never)) throw new GameError('Раундов: 10, 20, 30 или без лимита')
        next.rounds = patch.rounds as number
      }
      if ('skips' in patch) {
        if (!TOD_SKIPS.includes(patch.skips as never)) throw new GameError('Пропусков: 0, 1 или 2')
        next.skips = patch.skips as number
      }
      return next
    }
    case 'couple-request': {
      if (!target || !present(ctx, target)) throw new GameError('Игрок не найден')
      if (target === playerId) throw new GameError('Нельзя составить пару с самим собой')
      if (inCouple(config, playerId)) throw new GameError('Вы уже в паре')
      if (inCouple(config, target)) throw new GameError('Этот игрок уже в паре')
      // A request the other way round is a yes: link right away.
      if (next.requests.some((r) => r.from === target && r.to === playerId)) return link(next, playerId, target)
      next.requests = [...next.requests.filter((r) => r.from !== playerId), { from: playerId, to: target }]
      return next
    }
    case 'couple-accept': {
      if (!target || !next.requests.some((r) => r.from === target && r.to === playerId)) {
        throw new GameError('Запрос не найден')
      }
      if (inCouple(config, playerId) || inCouple(config, target)) throw new GameError('Кто-то из вас уже в паре')
      return link(next, playerId, target)
    }
    case 'couple-decline': {
      if (!target) throw new GameError('Запрос не найден')
      next.requests = next.requests.filter((r) => !(r.from === target && r.to === playerId))
      return next
    }
    case 'couple-cancel': {
      next.requests = next.requests.filter((r) => r.from !== playerId)
      return next
    }
    case 'couple-unlink': {
      // Either partner may break the pair; the host may too (e.g. a mistaken pair).
      const id = playerId === ctx.hostId && target ? target : playerId
      if (!inCouple(config, id)) throw new GameError('Пара не найдена')
      next.couples = next.couples.filter(([a, b]) => a !== id && b !== id)
      return next
    }
    default:
      throw new GameError('Неизвестное действие')
  }
}

function link(config: TruthOrDareConfig, a: string, b: string): TruthOrDareConfig {
  const involved = (r: { from: string; to: string }) => [a, b].includes(r.from) || [a, b].includes(r.to)
  return { ...config, couples: [...config.couples, [b, a]], requests: config.requests.filter((r) => !involved(r)) }
}

// ---------- module ----------

export function createTruthOrDare(getCards: () => readonly TodCard[]): GameModule<TruthOrDareState, unknown, TruthOrDareConfig> {
  const byId = (id: string) => getCards().find((c) => c.id === id)

  function rememberNames(s: TruthOrDareState, ctx: GameContext) {
    for (const p of ctx.players) {
      s.names[p.id] = p.name
      s.stats[p.id] ??= { truths: 0, dares: 0, penalties: 0 }
    }
  }

  /** The partner, if they are still in the room. */
  function partnerHere(s: TruthOrDareState, id: string, ctx: GameContext): string | null {
    const p = partnerOf(s.config.couples, id)
    return p && present(ctx, p) ? p : null
  }

  /**
   * Draw an unused card of `type` for `playerId`. A player with a partner in the room gets a couples card
   * ~30% of the time. When a pool is used up it starts over (a card repeats only after all others came up).
   */
  function draw(s: TruthOrDareState, type: TodCardType, playerId: string, ctx: GameContext, except?: string): DrawnCard {
    const partner = partnerHere(s, playerId, ctx)
    const allowed = cardsFor(getCards(), { level: s.config.level, mode: s.config.mode, couples: !!partner }).filter(
      (c) => c.type === type && c.id !== except,
    )
    const common = allowed.filter((c) => c.audience === 'all')
    const couples = allowed.filter((c) => c.audience === 'couples')
    let pool: TodCard[]
    if (couples.length && (ctx.rng() < TOD_COUPLES_CHANCE || !common.length)) pool = couples
    else pool = common
    if (!pool.length) throw new GameError('Карточки этого типа закончились')
    const ids = new Set(pool.map((c) => c.id))
    let options = pool.filter((c) => !s.used.includes(c.id) && !s.seenBefore.includes(c.id))
    if (!options.length) {
      // Everything here was shown in earlier games: those may come back, this game's cards still may not.
      s.seenBefore = s.seenBefore.filter((id) => !ids.has(id))
      options = pool.filter((c) => !s.used.includes(c.id))
    }
    if (!options.length) {
      // A very long game used the whole pool: only now start it over.
      s.used = s.used.filter((id) => !ids.has(id))
      options = pool
    }
    const card = options[Math.floor(ctx.rng() * options.length)]!
    s.used.push(card.id)
    let neighbourId: string | null = null
    if (s.config.mode === 'video' && SIDE_WORD.test(card.text)) {
      const others = ctx.players.filter((p) => p.id !== playerId)
      neighbourId = others.length ? others[Math.floor(ctx.rng() * others.length)]!.id : null
    }
    return { id: card.id, partnerId: card.audience === 'couples' ? partner : null, neighbourId }
  }

  /** The bottle: fewest turns first, never the previous player (unless they are alone), online players first. */
  function pickActive(s: TruthOrDareState, ctx: GameContext): string | null {
    const ids = ctx.players.map((p) => p.id)
    if (!ids.length) return null
    const known = ids.filter((id) => s.turns[id] !== undefined)
    const floor = known.length ? Math.min(...known.map((id) => s.turns[id]!)) : 0
    for (const id of ids) s.turns[id] ??= floor
    const online = ctx.players.filter((p) => p.connected).map((p) => p.id)
    let candidates = online.length ? online : ids
    if (candidates.length > 1) candidates = candidates.filter((id) => id !== s.prevActiveId)
    else if (candidates[0] === s.prevActiveId && ids.length > 1) candidates = ids.filter((id) => id !== s.prevActiveId)
    const min = Math.min(...candidates.map((id) => s.turns[id]!))
    const lowest = candidates.filter((id) => s.turns[id] === min)
    return lowest[Math.floor(ctx.rng() * lowest.length)]!
  }

  function spin(s: TruthOrDareState, ctx: GameContext) {
    const active = pickActive(s, ctx)
    s.phase = 'spin'
    s.spinNo++
    s.activeId = active
    s.choice = null
    s.card = null
    s.penalty = null
    s.votes = {}
    s.deadline = ctx.now + TOD_SPIN_MS
    if (active) s.turns[active] = (s.turns[active] ?? 0) + 1
  }

  function endGame(s: TruthOrDareState) {
    s.phase = 'game-end'
    s.deadline = null
    s.choice = null
    s.card = null
    s.penalty = null
    s.votes = {}
    s.activeId = null
  }

  /** Close the turn and spin for the next round (or end the game). */
  function finishTurn(s: TruthOrDareState, outcome: TodLastTurn['outcome'], points: number, ctx: GameContext) {
    const id = s.activeId!
    s.last = { playerId: id, name: s.names[id] ?? 'Игрок', outcome, points }
    s.prevActiveId = id
    if (s.config.rounds && s.round >= s.config.rounds) return endGame(s)
    s.round++
    spin(s, ctx)
  }

  function givePenalty(s: TruthOrDareState, ctx: GameContext) {
    const id = s.activeId!
    s.stats[id]!.penalties++
    s.penalty = draw(s, 'penalty', id, ctx)
    const pts = byId(s.penalty.id)?.points
    if (pts) s.scores[id] = Math.max(0, (s.scores[id] ?? 0) + pts)
    s.phase = 'penalty'
    s.deadline = null
  }

  function closeVote(s: TruthOrDareState, ctx: GameContext) {
    const v = Object.values(s.votes)
    const no = v.filter((x) => !x).length
    // Counted unless a majority of those who voted says no (no votes, or a tie → counted).
    if (no * 2 > v.length) return givePenalty(s, ctx)
    const id = s.activeId!
    const pts = TOD_POINTS[s.choice!]
    addPoints(s.scores, id, pts)
    if (s.choice === 'truth') s.stats[id]!.truths++
    else s.stats[id]!.dares++
    finishTurn(s, 'done', pts, ctx)
  }

  /** Everyone online except the active player has voted → close early. */
  function maybeCloseVote(s: TruthOrDareState, ctx: GameContext) {
    const voters = ctx.players.filter((p) => p.connected && p.id !== s.activeId)
    if (voters.every((p) => s.votes[p.id] !== undefined)) closeVote(s, ctx)
  }

  function validateStart(players: GamePlayer[], config: TruthOrDareConfig): string | null {
    if (players.length < truthOrDareMeta.minPlayers) return `Нужно минимум ${truthOrDareMeta.minPlayers} игрока`
    if (players.length > truthOrDareMeta.maxPlayers) return `Максимум ${truthOrDareMeta.maxPlayers} игроков`
    const pool = cardsFor(getCards(), { level: config.level, mode: config.mode, couples: false })
    for (const t of ['truth', 'dare', 'penalty'] as const) {
      if (!pool.some((c) => c.type === t)) return 'Нет карточек для этих настроек'
    }
    return null
  }

  function init(players: GamePlayer[], config: TruthOrDareConfig, ctx: GameContext): TruthOrDareState {
    const c = normalizeConfig(config, { ...ctx, players })
    const s: TruthOrDareState = {
      config: { ...c, requests: [] },
      phase: 'spin',
      round: 1,
      deadline: null,
      spinNo: 0,
      activeId: null,
      prevActiveId: null,
      turns: {},
      choice: null,
      card: null,
      penalty: null,
      used: [],
      seenBefore: seenFrom(ctx.memory, getCards()),
      skipsUsed: {},
      votes: {},
      scores: {},
      stats: {},
      names: {},
      last: null,
    }
    rememberNames(s, { ...ctx, players })
    spin(s, { ...ctx, players })
    return s
  }

  function requireActive(s: TruthOrDareState, playerId: string, phase: TodPhase) {
    if (s.phase !== phase) throw new GameError('Сейчас этого сделать нельзя')
    if (playerId !== s.activeId) throw new GameError('Сейчас ход другого игрока')
  }

  function handleAction(state: TruthOrDareState, playerId: string, rawAction: unknown, ctx: GameContext): TruthOrDareState {
    const action = asAction(rawAction)
    if (!present(ctx, playerId)) throw new GameError('Вы не в этой комнате')
    if (state.phase === 'game-end') throw new GameError('Игра окончена')
    const s = structuredClone(state)
    rememberNames(s, ctx)
    switch (action.type) {
      case 'choose': {
        requireActive(s, playerId, 'choose')
        if (action.choice !== 'truth' && action.choice !== 'dare') throw new GameError('Выберите правду или действие')
        s.choice = action.choice
        s.card = draw(s, action.choice, playerId, ctx)
        s.phase = 'card'
        return s
      }
      case 'skip': {
        requireActive(s, playerId, 'card')
        if ((s.skipsUsed[playerId] ?? 0) >= s.config.skips) throw new GameError('Пропуски закончились')
        s.skipsUsed[playerId] = (s.skipsUsed[playerId] ?? 0) + 1
        s.card = draw(s, s.choice!, playerId, ctx, s.card!.id)
        return s
      }
      case 'done': {
        requireActive(s, playerId, 'card')
        s.phase = 'vote'
        s.votes = {}
        s.deadline = ctx.now + TOD_VOTE_SECONDS * 1000
        maybeCloseVote(s, ctx)
        return s
      }
      case 'refuse': {
        requireActive(s, playerId, 'card')
        givePenalty(s, ctx)
        return s
      }
      case 'vote': {
        if (s.phase !== 'vote') throw new GameError('Голосование уже закончилось')
        if (playerId === s.activeId) throw new GameError('За себя голосовать нельзя')
        if (typeof action.ok !== 'boolean') throw new GameError('Некорректный голос')
        s.votes[playerId] = action.ok
        maybeCloseVote(s, ctx)
        return s
      }
      case 'penalty-done': {
        if (s.phase !== 'penalty') throw new GameError('Сейчас этого сделать нельзя')
        if (playerId !== s.activeId && playerId !== ctx.hostId) throw new GameError('Сейчас ход другого игрока')
        finishTurn(s, 'penalty', 0, ctx)
        return s
      }
      case 'skip-turn': {
        if (playerId !== ctx.hostId) throw new GameError('Пропустить ход может только ведущий')
        if (s.phase === 'spin') throw new GameError('Бутылочка ещё крутится')
        if (s.phase === 'penalty') finishTurn(s, 'penalty', 0, ctx)
        else finishTurn(s, 'skipped', 0, ctx)
        return s
      }
      case 'end': {
        if (playerId !== ctx.hostId) throw new GameError('Закончить игру может только ведущий')
        endGame(s)
        return s
      }
      default:
        throw new GameError('Неизвестное действие')
    }
  }

  function tick(state: TruthOrDareState, ctx: GameContext): TruthOrDareState {
    if (state.deadline === null || ctx.now < state.deadline) return state
    const s = structuredClone(state)
    rememberNames(s, ctx)
    s.deadline = null
    if (s.phase === 'spin') s.phase = 'choose'
    else if (s.phase === 'vote') closeVote(s, ctx)
    return s
  }

  function onPlayerLeave(state: TruthOrDareState, playerId: string, ctx: GameContext): TruthOrDareState {
    if (state.phase === 'game-end') return state
    const s = structuredClone(state)
    delete s.votes[playerId]
    if (s.activeId === playerId) {
      // Their turn is void: spin again for the same round.
      s.prevActiveId = playerId
      spin(s, ctx)
      if (!s.activeId) endGame(s)
    } else if (s.phase === 'vote') {
      maybeCloseVote(s, ctx)
    }
    return s
  }

  function cardView(s: TruthOrDareState, d: DrawnCard | null): TodCardView | null {
    const c = d && byId(d.id)
    if (!d || !c) return null
    const partnerName = d.partnerId ? (s.names[d.partnerId] ?? null) : null
    const neighbourName = d.neighbourId ? (s.names[d.neighbourId] ?? null) : null
    return {
      id: c.id,
      type: c.type,
      level: c.level,
      text: cardText(c.text, partnerName, neighbourName),
      couples: c.audience === 'couples',
      partnerName,
      points: c.points ?? null,
    }
  }

  function titles(s: TruthOrDareState): TodTitle[] {
    const ids = Object.keys(s.stats)
    const make = (key: TodTitle['key'], title: string, stat: keyof TodStats): TodTitle | null => {
      const best = Math.max(0, ...ids.map((id) => s.stats[id]![stat]))
      if (!best) return null
      return { key, title, value: best, playerIds: ids.filter((id) => s.stats[id]![stat] === best) }
    }
    return [
      make('brave', 'Бесстрашный', 'dares'),
      make('honest', 'Честный', 'truths'),
      make('refuser', 'Король отказов 🤡', 'penalties'),
    ].filter((t): t is TodTitle => t !== null)
  }

  function getPlayerView(s: TruthOrDareState, playerId: string, ctx: GameContext): TruthOrDareView {
    const votes = Object.values(s.votes)
    return {
      phase: s.phase,
      round: s.round,
      totalRounds: s.config.rounds,
      mode: s.config.mode,
      level: s.config.level,
      ring: ctx.players.map((p) => ({ playerId: p.id, name: p.name })),
      activeId: s.activeId,
      spinNo: s.spinNo,
      deadline: s.deadline,
      choice: s.choice,
      card: cardView(s, s.card),
      penalty: cardView(s, s.penalty),
      skipsPerPlayer: s.config.skips,
      skipsLeft: s.activeId ? Math.max(0, s.config.skips - (s.skipsUsed[s.activeId] ?? 0)) : 0,
      votes: s.phase === 'vote' ? { yes: votes.filter(Boolean).length, no: votes.filter((v) => !v).length, voters: Object.keys(s.votes) } : null,
      myVote: s.phase === 'vote' ? (s.votes[playerId] ?? null) : null,
      last: s.last ? { ...s.last, name: s.names[s.last.playerId] ?? s.last.name } : null,
      scores: scoreRows(s.scores, s.names, ctx.players.map((p) => p.id)),
      stats: s.stats,
      couples: s.config.couples,
      titles: s.phase === 'game-end' ? titles(s) : null,
    }
  }

  function describeAction(prev: TruthOrDareState, next: TruthOrDareState, playerId: string): string | null {
    const name = next.names[playerId] ?? 'Игрок'
    if (prev.phase === 'card' && next.phase === 'penalty') return `${name} отказывается — штраф! 🤡`
    if (prev.phase === 'card' && next.phase === 'card') return `${name} пропускает карточку`
    if (prev.phase === 'vote' && next.phase === 'penalty') return 'Не засчитано ❌ — штраф!'
    if (prev.phase === 'vote' && next.last?.outcome === 'done' && next.last !== prev.last) {
      return `Засчитано ✅ ${next.last.name} +${next.last.points}`
    }
    return null
  }

  return {
    ...truthOrDareMeta,
    defaultConfig: DEFAULT_TRUTH_OR_DARE_CONFIG,
    normalizeConfig,
    handleConfigAction,
    validateStart,
    init,
    handleAction,
    getPlayerView,
    isFinished: (state) => state.phase === 'game-end',
    describeAction,
    nextDeadline: (state) => state.deadline,
    tick,
    onPlayerLeave,
    remember: (state) => ({ seen: [...new Set([...state.seenBefore, ...state.used])] }),
  }
}

/** Card ids remembered from earlier games in the room (ignores anything malformed or no longer in the deck). */
function seenFrom(memory: unknown, cards: readonly TodCard[]): string[] {
  const seen = (memory as { seen?: unknown } | undefined)?.seen
  if (!Array.isArray(seen)) return []
  const ids = new Set(cards.map((c) => c.id))
  return [...new Set(seen.filter((id): id is string => typeof id === 'string' && ids.has(id)))]
}
