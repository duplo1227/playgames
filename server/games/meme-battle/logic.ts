import { GameError, type GameContext, type GameModule, type GamePlayer } from '../../../shared/types/game'
import { memeBattleMeta } from '../../../shared/games/meme-battle'
import {
  BYES_SECONDS,
  DEFAULT_BATTLE_CONFIG,
  HAND_MAX,
  HAND_MIN,
  PICK_SECONDS,
  POINTS_CHAMPION,
  POINTS_DUEL,
  REDRAWS_PER_GAME,
  RESULT_SECONDS,
  REVOTE_SECONDS,
  ROUND_END_SECONDS,
  ROUND_OPTIONS,
  THEME_MAX,
  VOTE_SECONDS_MAX,
  VOTE_SECONDS_MIN,
  type BattlePhase,
  type MemeBattleConfig,
  type MemeBattleView,
} from '../../../shared/types/meme-battle'
import type { Entry, LibraryItem } from '../../../shared/types/meme-shared'
import * as B from '../meme-shared/bracket'
import { autoPick, createDeck, discardCards, fillHand, redrawHand, type Deck } from '../meme-shared/deck'
import { filterLibrary, patchFilter, poolError } from '../meme-shared/library'
import { addPoints, scoreRows } from '../meme-shared/scores'

export interface MemeBattleState {
  config: MemeBattleConfig
  phase: BattlePhase
  /** 1-based. */
  round: number
  deadline: number | null
  deck: Deck
  hands: Record<string, string[]>
  picks: Record<string, string[]>
  redrawsUsed: Record<string, number>
  bracket: B.Bracket | null
  /** Live scores (hidden until the round ends). */
  scores: Record<string, number>
  /** Scores shown to players: frozen at the last round end. */
  shownScores: Record<string, number>
  /** Votes each played meme got over the game, for «Мем вечера». */
  memeVotes: Record<string, { authorId: string; votes: number }>
  champion: Entry | null
  names: Record<string, string>
}

// ---------- helpers ----------

function asAction(action: unknown): Record<string, unknown> & { type: string } {
  if (!action || typeof action !== 'object' || typeof (action as { type?: unknown }).type !== 'string') {
    throw new GameError('Некорректное действие')
  }
  return action as Record<string, unknown> & { type: string }
}

const isInt = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max

function rememberNames(s: MemeBattleState, ctx: GameContext) {
  for (const p of ctx.players) s.names[p.id] = p.name
}

const present = (ctx: GameContext, id: string) => ctx.players.some((p) => p.id === id)

// ---------- config ----------

export function handleConfigAction(
  config: MemeBattleConfig,
  playerId: string,
  rawAction: unknown,
  ctx: GameContext,
): MemeBattleConfig {
  const action = asAction(rawAction)
  if (action.type !== 'set') throw new GameError('Неизвестное действие')
  if (playerId !== ctx.hostId) throw new GameError('Настройки меняет ведущий')
  const patch = action.patch
  if (!patch || typeof patch !== 'object') throw new GameError('Некорректные настройки')
  const p = patch as Record<string, unknown>
  const next: MemeBattleConfig = { ...config, ...patchFilter(config, p) }
  if ('rounds' in p) {
    if (!ROUND_OPTIONS.includes(p.rounds as never)) throw new GameError('Раундов: 1, 3 или 5')
    next.rounds = p.rounds as number
  }
  if ('handSize' in p) {
    if (!isInt(p.handSize, HAND_MIN, HAND_MAX)) throw new GameError(`Размер руки: от ${HAND_MIN} до ${HAND_MAX}`)
    next.handSize = p.handSize
  }
  if ('picksPerRound' in p) {
    if (!isInt(p.picksPerRound, 1, 2)) throw new GameError('Мемов за раунд: 1 или 2')
    next.picksPerRound = p.picksPerRound
  }
  if ('pickSeconds' in p) {
    if (!PICK_SECONDS.includes(p.pickSeconds as never)) throw new GameError('Время на выбор: 30, 45 или 60 секунд')
    next.pickSeconds = p.pickSeconds as number
  }
  if ('voteSeconds' in p) {
    if (!isInt(p.voteSeconds, VOTE_SECONDS_MIN, VOTE_SECONDS_MAX)) {
      throw new GameError(`Время на голосование: от ${VOTE_SECONDS_MIN} до ${VOTE_SECONDS_MAX} секунд`)
    }
    next.voteSeconds = p.voteSeconds
  }
  if ('theme' in p) {
    if (typeof p.theme !== 'string') throw new GameError('Некорректная тема')
    const theme = p.theme.replace(/\s+/g, ' ').trim()
    if (theme.length > THEME_MAX) throw new GameError(`Тема — не длиннее ${THEME_MAX} символов`)
    next.theme = theme
  }
  return next
}

// ---------- round flow ----------

function startRound(s: MemeBattleState, ctx: GameContext) {
  s.phase = 'pick'
  s.picks = {}
  s.bracket = null
  s.champion = null
  for (const p of ctx.players) s.hands[p.id] = fillHand(s.deck, s.hands[p.id] ?? [], s.config.handSize, ctx.rng)
  s.deadline = ctx.now + s.config.pickSeconds * 1000
}

/** Players who take part in this round's picking: present and holding enough cards. */
function pickers(s: MemeBattleState, ctx: GameContext): GamePlayer[] {
  return ctx.players.filter((p) => (s.hands[p.id]?.length ?? 0) >= 1)
}

function maybeClosePicking(s: MemeBattleState, ctx: GameContext) {
  const waiting = pickers(s, ctx).filter((p) => p.connected && !s.picks[p.id])
  if (waiting.length === 0) closePicking(s, ctx)
}

function closePicking(s: MemeBattleState, ctx: GameContext) {
  const entries: Entry[] = []
  for (const p of pickers(s, ctx)) {
    const hand = s.hands[p.id]!
    const picks = s.picks[p.id] ?? autoPick(hand, s.config.picksPerRound, ctx.rng)
    s.picks[p.id] = picks
    s.hands[p.id] = hand.filter((id) => !picks.includes(id))
    for (const memeId of picks) entries.push({ memeId, authorId: p.id })
  }
  if (entries.length < 2) {
    finishRound(s, ctx, entries[0] ?? null)
    return
  }
  s.bracket = B.createBracket(entries, ctx.rng)
  if (B.hasByes(s.bracket)) {
    s.phase = 'byes'
    s.deadline = ctx.now + BYES_SECONDS * 1000
  } else nextDuel(s, ctx)
}

function nextDuel(s: MemeBattleState, ctx: GameContext) {
  const b = s.bracket!
  if (!B.advance(b)) {
    const memeId = B.champion(b)!
    finishRound(s, ctx, { memeId, authorId: B.authorOf(b, memeId)! })
    return
  }
  startVoting(s, ctx, false)
}

function startVoting(s: MemeBattleState, ctx: GameContext, revote: boolean) {
  B.startVoting(s.bracket!, ctx.players, revote)
  s.phase = 'duel'
  s.deadline = ctx.now + (revote ? REVOTE_SECONDS : s.config.voteSeconds) * 1000
  if (B.everyoneVoted(s.bracket!)) resolve(s, ctx)
}

function resolve(s: MemeBattleState, ctx: GameContext) {
  const b = s.bracket!
  const result = B.resolveDuel(b, ctx.rng)
  if (result === 'revote') {
    startVoting(s, ctx, true)
    return
  }
  const m = B.currentMatch(b)
  for (const [memeId, votes] of [[m.a!, m.votesA], [m.b!, m.votesB]] as const) {
    const rec = (s.memeVotes[memeId] ??= { authorId: B.authorOf(b, memeId)!, votes: 0 })
    rec.votes += votes
  }
  addPoints(s.scores, B.authorOf(b, result.winner)!, POINTS_DUEL)
  s.phase = 'result'
  s.deadline = ctx.now + RESULT_SECONDS * 1000
}

function finishRound(s: MemeBattleState, ctx: GameContext, champion: Entry | null) {
  s.champion = champion
  if (champion) addPoints(s.scores, champion.authorId, POINTS_CHAMPION)
  s.shownScores = { ...s.scores }
  discardCards(s.deck, Object.values(s.picks).flat())
  s.phase = 'round-end'
  s.deadline = ctx.now + ROUND_END_SECONDS * 1000
}

function afterRoundEnd(s: MemeBattleState, ctx: GameContext) {
  if (s.round >= s.config.rounds) {
    s.phase = 'game-end'
    s.deadline = null
    return
  }
  s.round++
  startRound(s, ctx)
}

// ---------- module ----------

export function createMemeBattle(getLibrary: () => readonly LibraryItem[]): GameModule<MemeBattleState, unknown, MemeBattleConfig> {
  function validateStart(players: GamePlayer[], config: MemeBattleConfig): string | null {
    if (players.length < memeBattleMeta.minPlayers) return `Нужно минимум ${memeBattleMeta.minPlayers} игрока`
    return poolError(getLibrary(), config, players.length * config.handSize, 'игроки × размер руки')
  }

  function init(players: GamePlayer[], config: MemeBattleConfig, ctx: GameContext): MemeBattleState {
    const s: MemeBattleState = {
      config: { ...config, categories: [...config.categories] },
      phase: 'pick',
      round: 1,
      deadline: null,
      deck: createDeck(filterLibrary(getLibrary(), config), ctx.rng),
      hands: {},
      picks: {},
      redrawsUsed: {},
      bracket: null,
      scores: {},
      shownScores: {},
      memeVotes: {},
      champion: null,
      names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    }
    startRound(s, ctx)
    return s
  }

  function handleAction(state: MemeBattleState, playerId: string, rawAction: unknown, ctx: GameContext): MemeBattleState {
    const action = asAction(rawAction)
    if (!present(ctx, playerId)) throw new GameError('Вы не в этой комнате')
    const s = structuredClone(state)
    rememberNames(s, ctx)
    switch (action.type) {
      case 'pick': {
        if (s.phase !== 'pick') throw new GameError('Сейчас не время выбирать мемы')
        const hand = s.hands[playerId]
        if (!hand?.length) throw new GameError('У вас нет карт в этом раунде')
        const ids = action.memeIds
        const need = Math.min(s.config.picksPerRound, hand.length)
        if (!Array.isArray(ids) || ids.length !== need || new Set(ids).size !== need) {
          throw new GameError(need === 1 ? 'Выберите один мем' : `Выберите ${need} мема`)
        }
        if (!ids.every((id) => typeof id === 'string' && hand.includes(id))) throw new GameError('Этого мема нет в вашей руке')
        s.picks[playerId] = ids as string[]
        maybeClosePicking(s, ctx)
        return s
      }
      case 'redraw': {
        if (s.phase !== 'pick') throw new GameError('Сменить руку можно только во время выбора')
        if (s.picks[playerId]) throw new GameError('Вы уже выбрали мем')
        const used = s.redrawsUsed[playerId] ?? 0
        if (used >= REDRAWS_PER_GAME) throw new GameError('Руку можно сменить только дважды за игру')
        const hand = s.hands[playerId] ?? []
        s.hands[playerId] = redrawHand(s.deck, hand, ctx.rng)
        s.redrawsUsed[playerId] = used + 1
        return s
      }
      case 'vote': {
        if (s.phase !== 'duel') throw new GameError('Сейчас нельзя голосовать')
        B.castVote(s.bracket!, playerId, action.side, ctx.players)
        if (B.everyoneVoted(s.bracket!)) resolve(s, ctx)
        return s
      }
      case 'next-round': {
        if (playerId !== ctx.hostId) throw new GameError('Дальше ведёт ведущий')
        if (s.phase !== 'round-end') throw new GameError('Раунд ещё не закончился')
        afterRoundEnd(s, ctx)
        return s
      }
      default:
        throw new GameError('Неизвестное действие')
    }
  }

  function tick(state: MemeBattleState, ctx: GameContext): MemeBattleState {
    if (state.deadline === null || ctx.now < state.deadline) return state
    const s = structuredClone(state)
    rememberNames(s, ctx)
    s.deadline = null
    switch (s.phase) {
      case 'pick':
        closePicking(s, ctx)
        break
      case 'byes':
      case 'result':
        nextDuel(s, ctx)
        break
      case 'duel':
        resolve(s, ctx)
        break
      case 'round-end':
        afterRoundEnd(s, ctx)
        break
    }
    return s
  }

  function onPlayerLeave(state: MemeBattleState, playerId: string, ctx: GameContext): MemeBattleState {
    const s = structuredClone(state)
    if (s.phase === 'pick') {
      // Their hand goes back to the deck; memes already in play stay.
      discardCards(s.deck, s.hands[playerId] ?? [])
      delete s.hands[playerId]
      delete s.picks[playerId]
      if (pickers(s, ctx).length > 0) maybeClosePicking(s, ctx)
    } else {
      discardCards(s.deck, s.hands[playerId] ?? [])
      delete s.hands[playerId]
      if (s.phase === 'duel' && s.bracket) {
        B.dropVoter(s.bracket, playerId)
        if (B.everyoneVoted(s.bracket)) resolve(s, ctx)
      }
    }
    return s
  }

  function getPlayerView(s: MemeBattleState, playerId: string, ctx: GameContext): MemeBattleView {
    const revealed = s.phase === 'round-end' || s.phase === 'game-end'
    const name = (id: string) => s.names[id] ?? 'Игрок'
    let reveal: MemeBattleView['reveal'] = null
    if (revealed) {
      reveal = {
        champion: s.champion ? { ...s.champion, authorName: name(s.champion.authorId) } : null,
        authors: Object.fromEntries((s.bracket?.entries ?? []).map((e) => [e.memeId, name(e.authorId)])),
      }
    }
    let memeOfNight: MemeBattleView['memeOfNight'] = null
    if (s.phase === 'game-end') {
      const best = Object.entries(s.memeVotes).sort((a, b) => b[1].votes - a[1].votes)[0]
      if (best && best[1].votes > 0) {
        memeOfNight = { memeId: best[0], authorId: best[1].authorId, authorName: name(best[1].authorId), votes: best[1].votes }
      } else if (s.champion) {
        memeOfNight = { ...s.champion, authorName: name(s.champion.authorId), votes: 0 }
      }
    }
    const inBracket = s.phase === 'duel' || s.phase === 'result'
    return {
      phase: s.phase,
      round: s.round,
      rounds: s.config.rounds,
      deadline: s.deadline,
      theme: s.config.theme || null,
      picksPerRound: s.config.picksPerRound,
      pickSeconds: s.config.pickSeconds,
      voteSeconds: s.config.voteSeconds,
      hand: s.phase === 'pick' ? [...(s.hands[playerId] ?? [])] : null,
      myPicks: s.picks[playerId] ? [...s.picks[playerId]!] : null,
      redrawsLeft: REDRAWS_PER_GAME - (s.redrawsUsed[playerId] ?? 0),
      pickProgress:
        s.phase === 'pick'
          ? pickers(s, ctx).map((p) => ({ playerId: p.id, done: !!s.picks[p.id] }))
          : [],
      bracket: s.bracket ? B.bracketView(s.bracket) : null,
      duel: inBracket && s.bracket ? B.duelView(s.bracket, playerId, s.phase === 'duel') : null,
      reveal,
      scores: scoreRows(s.shownScores, s.names, ctx.players.map((p) => p.id)),
      memeOfNight,
    }
  }

  return {
    ...memeBattleMeta,
    defaultConfig: DEFAULT_BATTLE_CONFIG,
    normalizeConfig: (config) => ({ ...DEFAULT_BATTLE_CONFIG, ...config }),
    handleConfigAction,
    validateStart,
    init,
    handleAction,
    getPlayerView,
    isFinished: (state) => state.phase === 'game-end',
    describeAction: (prev, next) => (prev.phase === 'pick' && next.phase !== 'pick' ? 'Все выбрали — начинаем дуэли! 🔥' : null),
    nextDeadline: (state) => state.deadline,
    tick,
    onPlayerLeave,
  }
}
