import { GameError, type GameContext, type GameModule, type GamePlayer } from '../../../shared/types/game'
import { whatMemeMeta } from '../../../shared/games/what-meme'
import { SITUATIONS, situationIds } from '../../../shared/games/what-meme/situations'
import type { Entry, LibraryItem } from '../../../shared/types/meme-shared'
import {
  DEFAULT_WHAT_MEME_CONFIG,
  POINTS_TO_WIN,
  ROUND_LIMITS,
  SITUATION_TAGS,
  WM_HAND_MAX,
  WM_HAND_MIN,
  WM_PICK_SECONDS,
  WM_REDRAWS_PER_GAME,
  WM_REVEAL_SECONDS,
  WM_VOTE_SECONDS,
  type SituationTag,
  type WhatMemeConfig,
  type WhatMemePhase,
  type WhatMemeView,
} from '../../../shared/types/what-meme'
import { autoPick, createDeck, discardCards, fillHand, redrawHand, shuffle, type Deck } from '../meme-shared/deck'
import { filterLibrary, patchFilter, poolError } from '../meme-shared/library'
import { addPoints, scoreRows } from '../meme-shared/scores'

export interface WhatMemeState {
  config: WhatMemeConfig
  phase: WhatMemePhase
  /** 1-based. */
  round: number
  deadline: number | null
  deck: Deck
  hands: Record<string, string[]>
  picks: Record<string, string>
  redrawsUsed: Record<string, number>
  /** Situation shown this round, and the shuffled ids still to come. */
  situation: number
  situationDraw: number[]
  /** Played memes, shuffled when voting starts. */
  entries: Entry[]
  /** Who may vote this round (fixed when voting starts; leavers removed). */
  voters: string[]
  /** voterId → memeId. */
  votes: Record<string, string>
  scores: Record<string, number>
  names: Record<string, string>
}

// ---------- helpers ----------

function asAction(action: unknown): Record<string, unknown> & { type: string } {
  if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') {
    throw new GameError('Некорректное действие')
  }
  return action as Record<string, unknown> & { type: string }
}

const present = (ctx: GameContext, id: string) => ctx.players.some((p) => p.id === id)
const online = (ctx: GameContext, id: string) => ctx.players.some((p) => p.id === id && p.connected)

function rememberNames(s: WhatMemeState, ctx: GameContext) {
  for (const p of ctx.players) s.names[p.id] = p.name
}

// ---------- config ----------

export function handleConfigAction(
  config: WhatMemeConfig,
  playerId: string,
  rawAction: unknown,
  ctx: GameContext,
): WhatMemeConfig {
  const action = asAction(rawAction)
  if (action.type !== 'set') throw new GameError('Неизвестное действие')
  if (playerId !== ctx.hostId) throw new GameError('Настройки меняет ведущий')
  const p = action.patch
  if (!p || typeof p !== 'object') throw new GameError('Некорректные настройки')
  const patch = p as Record<string, unknown>
  const next: WhatMemeConfig = { ...config, ...patchFilter(config, patch) }
  const oneOf = <T>(key: string, options: readonly T[], message: string): T | undefined => {
    if (!(key in patch)) return undefined
    if (!options.includes(patch[key] as T)) throw new GameError(message)
    return patch[key] as T
  }
  next.goal = oneOf('goal', ['points', 'rounds'] as const, 'Некорректное условие победы') ?? next.goal
  next.pointsToWin = oneOf('pointsToWin', POINTS_TO_WIN, 'Очков для победы: 5, 7 или 10') ?? next.pointsToWin
  next.roundLimit = oneOf('roundLimit', ROUND_LIMITS, `Раундов: ${ROUND_LIMITS.join(', ')}`) ?? next.roundLimit
  next.pickSeconds = oneOf('pickSeconds', WM_PICK_SECONDS, 'Время на выбор: 30, 45 или 60 секунд') ?? next.pickSeconds
  next.voteSeconds = oneOf('voteSeconds', WM_VOTE_SECONDS, 'Время на голосование: 20, 30 или 40 секунд') ?? next.voteSeconds
  if ('handSize' in patch) {
    const h = patch.handSize
    if (typeof h !== 'number' || !Number.isInteger(h) || h < WM_HAND_MIN || h > WM_HAND_MAX) {
      throw new GameError(`Размер руки: от ${WM_HAND_MIN} до ${WM_HAND_MAX}`)
    }
    next.handSize = h
  }
  if ('tags' in patch) {
    const t = patch.tags
    if (!Array.isArray(t) || t.some((x) => !SITUATION_TAGS.includes(x as SituationTag))) throw new GameError('Некорректные темы')
    next.tags = [...new Set(t as SituationTag[])]
  }
  return next
}

// ---------- round flow ----------

function drawSituation(s: WhatMemeState, ctx: GameContext) {
  if (s.situationDraw.length === 0) {
    const ids = situationIds(s.config.tags)
    // Don't repeat the card just shown when the deck runs out.
    s.situationDraw = shuffle(ids.length > 1 ? ids.filter((id) => id !== s.situation) : ids, ctx.rng)
  }
  s.situation = s.situationDraw.pop()!
}

function startRound(s: WhatMemeState, ctx: GameContext) {
  s.phase = 'pick'
  s.picks = {}
  s.entries = []
  s.voters = []
  s.votes = {}
  for (const p of ctx.players) s.hands[p.id] = fillHand(s.deck, s.hands[p.id] ?? [], s.config.handSize, ctx.rng)
  drawSituation(s, ctx)
  s.deadline = ctx.now + s.config.pickSeconds * 1000
}

/** Present players holding cards: they play this round. */
const pickers = (s: WhatMemeState, ctx: GameContext) => ctx.players.filter((p) => (s.hands[p.id]?.length ?? 0) > 0)

function maybeClosePicking(s: WhatMemeState, ctx: GameContext) {
  if (pickers(s, ctx).every((p) => !p.connected || s.picks[p.id])) closePicking(s, ctx)
}

function closePicking(s: WhatMemeState, ctx: GameContext) {
  const entries: Entry[] = []
  for (const p of pickers(s, ctx)) {
    const hand = s.hands[p.id]!
    const memeId = s.picks[p.id] ?? autoPick(hand, 1, ctx.rng)[0]!
    s.picks[p.id] = memeId
    s.hands[p.id] = hand.filter((id) => id !== memeId)
    entries.push({ memeId, authorId: p.id })
  }
  s.entries = shuffle(entries, ctx.rng)
  if (entries.length < 2) {
    reveal(s, ctx)
    return
  }
  // Everyone present votes, as long as there is a meme that isn't theirs.
  s.voters = ctx.players.filter((p) => s.entries.some((e) => e.authorId !== p.id)).map((p) => p.id)
  s.phase = 'vote'
  s.deadline = ctx.now + s.config.voteSeconds * 1000
  maybeReveal(s, ctx)
}

function maybeReveal(s: WhatMemeState, ctx: GameContext) {
  if (s.voters.every((id) => s.votes[id] || !online(ctx, id))) reveal(s, ctx)
}

/** Votes each played meme got. */
function tally(s: WhatMemeState): Map<string, number> {
  const counts = new Map(s.entries.map((e) => [e.memeId, 0]))
  for (const memeId of Object.values(s.votes)) counts.set(memeId, (counts.get(memeId) ?? 0) + 1)
  return counts
}

function reveal(s: WhatMemeState, ctx: GameContext) {
  for (const [memeId, votes] of tally(s)) {
    const author = s.entries.find((e) => e.memeId === memeId)!.authorId
    if (votes > 0) addPoints(s.scores, author, votes)
  }
  discardCards(s.deck, s.entries.map((e) => e.memeId))
  s.phase = 'reveal'
  s.deadline = ctx.now + WM_REVEAL_SECONDS * 1000
}

function isOver(s: WhatMemeState): boolean {
  if (s.config.goal === 'rounds') return s.round >= s.config.roundLimit
  return Object.values(s.scores).some((n) => n >= s.config.pointsToWin)
}

function afterReveal(s: WhatMemeState, ctx: GameContext) {
  if (isOver(s)) {
    s.phase = 'game-end'
    s.deadline = null
    return
  }
  s.round++
  startRound(s, ctx)
}

// ---------- module ----------

export function createWhatMeme(getLibrary: () => readonly LibraryItem[]): GameModule<WhatMemeState, unknown, WhatMemeConfig> {
  function validateStart(players: GamePlayer[], config: WhatMemeConfig): string | null {
    if (players.length < whatMemeMeta.minPlayers) return `Нужно минимум ${whatMemeMeta.minPlayers} игрока`
    if (situationIds(config.tags).length === 0) return 'Нет ситуаций с выбранными темами'
    return poolError(getLibrary(), config, players.length * config.handSize, 'игроки × размер руки')
  }

  function init(players: GamePlayer[], config: WhatMemeConfig, ctx: GameContext): WhatMemeState {
    const s: WhatMemeState = {
      config: { ...config, categories: [...config.categories], tags: [...config.tags] },
      phase: 'pick',
      round: 1,
      deadline: null,
      deck: createDeck(filterLibrary(getLibrary(), config), ctx.rng),
      hands: {},
      picks: {},
      redrawsUsed: {},
      situation: -1,
      situationDraw: [],
      entries: [],
      voters: [],
      votes: {},
      scores: {},
      names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    }
    startRound(s, ctx)
    return s
  }

  function handleAction(state: WhatMemeState, playerId: string, rawAction: unknown, ctx: GameContext): WhatMemeState {
    const action = asAction(rawAction)
    if (!present(ctx, playerId)) throw new GameError('Вы не в этой комнате')
    const s = structuredClone(state)
    rememberNames(s, ctx)
    switch (action.type) {
      case 'pick': {
        if (s.phase !== 'pick') throw new GameError('Сейчас не время выбирать мем')
        if (s.picks[playerId]) throw new GameError('Вы уже выбрали мем')
        const hand = s.hands[playerId]
        if (!hand?.length) throw new GameError('У вас нет карт в этом раунде')
        if (typeof action.memeId !== 'string' || !hand.includes(action.memeId)) throw new GameError('Этого мема нет в вашей руке')
        s.picks[playerId] = action.memeId
        maybeClosePicking(s, ctx)
        return s
      }
      case 'redraw': {
        if (s.phase !== 'pick') throw new GameError('Сменить руку можно только во время выбора')
        if (s.picks[playerId]) throw new GameError('Вы уже выбрали мем')
        const used = s.redrawsUsed[playerId] ?? 0
        if (used >= WM_REDRAWS_PER_GAME) throw new GameError('Руку можно сменить только один раз за игру')
        s.hands[playerId] = redrawHand(s.deck, s.hands[playerId] ?? [], ctx.rng)
        s.redrawsUsed[playerId] = used + 1
        return s
      }
      case 'vote': {
        if (s.phase !== 'vote') throw new GameError('Сейчас нельзя голосовать')
        if (!s.voters.includes(playerId)) throw new GameError('Вы не голосуете в этом раунде')
        const entry = s.entries.find((e) => e.memeId === action.memeId)
        if (!entry) throw new GameError('Некорректный голос')
        if (entry.authorId === playerId) throw new GameError('За свой мем голосовать нельзя')
        s.votes[playerId] = entry.memeId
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

  function tick(state: WhatMemeState, ctx: GameContext): WhatMemeState {
    if (state.deadline === null || ctx.now < state.deadline) return state
    const s = structuredClone(state)
    rememberNames(s, ctx)
    s.deadline = null
    if (s.phase === 'pick') closePicking(s, ctx)
    else if (s.phase === 'vote') reveal(s, ctx)
    else if (s.phase === 'reveal') afterReveal(s, ctx)
    return s
  }

  function onPlayerLeave(state: WhatMemeState, playerId: string, ctx: GameContext): WhatMemeState {
    const s = structuredClone(state)
    // Their hand goes back to the deck; a meme they already played stays in the round.
    discardCards(s.deck, s.hands[playerId] ?? [])
    delete s.hands[playerId]
    if (s.phase === 'pick') {
      delete s.picks[playerId]
      if (pickers(s, ctx).length > 0) maybeClosePicking(s, ctx)
    } else if (s.phase === 'vote') {
      s.voters = s.voters.filter((id) => id !== playerId)
      delete s.votes[playerId]
      maybeReveal(s, ctx)
    }
    return s
  }

  function getPlayerView(s: WhatMemeState, playerId: string, ctx: GameContext): WhatMemeView {
    const name = (id: string) => s.names[id] ?? 'Игрок'
    const revealed = s.phase === 'reveal' || s.phase === 'game-end'
    let results: WhatMemeView['results'] = null
    if (revealed && s.entries.length) {
      const counts = tally(s)
      const best = Math.max(...counts.values())
      results = s.entries
        .map((e) => ({
          memeId: e.memeId,
          authorId: e.authorId,
          authorName: name(e.authorId),
          votes: counts.get(e.memeId) ?? 0,
          winner: best > 0 && counts.get(e.memeId) === best,
        }))
        .sort((a, b) => b.votes - a.votes)
    }
    const scores = scoreRows(s.scores, s.names, ctx.players.map((p) => p.id))
    const top = scores[0]?.score ?? 0
    return {
      phase: s.phase,
      round: s.round,
      goal: s.config.goal,
      pointsToWin: s.config.pointsToWin,
      roundLimit: s.config.roundLimit,
      deadline: s.deadline,
      pickSeconds: s.config.pickSeconds,
      voteSeconds: s.config.voteSeconds,
      situation: SITUATIONS[s.situation]?.text ?? '',
      hand: s.phase === 'pick' ? [...(s.hands[playerId] ?? [])] : null,
      myPick: s.picks[playerId] ?? null,
      redrawsLeft: WM_REDRAWS_PER_GAME - (s.redrawsUsed[playerId] ?? 0),
      pickProgress: s.phase === 'pick' ? pickers(s, ctx).map((p) => ({ playerId: p.id, done: !!s.picks[p.id] })) : [],
      entries: s.phase === 'vote' ? s.entries.map((e) => ({ memeId: e.memeId, mine: e.authorId === playerId })) : null,
      myVote: s.votes[playerId] ?? null,
      canVote: s.phase === 'vote' && s.voters.includes(playerId),
      voted: Object.keys(s.votes).length,
      voters: s.voters.length,
      results,
      scores,
      winners: s.phase === 'game-end' ? scores.filter((r) => r.score === top).map((r) => r.playerId) : null,
    }
  }

  return {
    ...whatMemeMeta,
    defaultConfig: DEFAULT_WHAT_MEME_CONFIG,
    // Drops themes that no longer exist (e.g. after the situation list changed).
    normalizeConfig: (config) => {
      const c = { ...DEFAULT_WHAT_MEME_CONFIG, ...config }
      return { ...c, tags: c.tags.filter((t) => SITUATION_TAGS.includes(t)) }
    },
    handleConfigAction,
    validateStart,
    init,
    handleAction,
    getPlayerView,
    isFinished: (state) => state.phase === 'game-end',
    describeAction: (prev, next) => (prev.phase === 'pick' && next.phase === 'vote' ? 'Все выбрали — голосуем! 🗳️' : null),
    nextDeadline: (state) => state.deadline,
    tick,
    onPlayerLeave,
  }
}
