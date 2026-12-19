import { describe, expect, it } from 'vitest'
import { GameError, type GameContext, type GamePlayer } from '../../../shared/types/game'
import {
  DEFAULT_TRUTH_OR_DARE_CONFIG,
  TOD_SPIN_MS,
  TOD_VOTE_SECONDS,
  type TodCard,
  type TruthOrDareConfig,
  type TruthOrDareView,
} from '../../../shared/types/truth-or-dare'
import { seeded } from '../meme-shared/testing'
import { gameRegistry } from '../registry'
import { getTodCards } from './cards'
import { cardText, cardsFor, createTruthOrDare, type TruthOrDareState } from './logic'

const card = (id: string, over: Partial<TodCard> = {}): TodCard => ({
  id,
  type: 'truth',
  audience: 'all',
  level: 'light',
  offline: false,
  text: `Карточка ${id}`,
  ...over,
})
const many = (prefix: string, n: number, over: Partial<TodCard> = {}) =>
  Array.from({ length: n }, (_, i) => card(`${prefix}${i}`, over))

const CARDS: TodCard[] = [
  ...many('t', 6),
  card('thot', { level: 'hot' }),
  ...many('tc', 4, { audience: 'couples', text: 'Что тебе нравится в партнёре?' }),
  ...many('d', 6, { type: 'dare' }),
  card('doff', { type: 'dare', offline: true }),
  card('dhot', { type: 'dare', level: 'hot' }),
  card('dside', { type: 'dare', text: 'Изобрази подкат на игроке слева' }),
  ...many('dc', 2, { type: 'dare', audience: 'couples' }),
  ...many('p', 3, { type: 'penalty' }),
  card('pminus', { type: 'penalty', points: -2, text: 'Минус 2 очка' }),
  card('pc', { type: 'penalty', audience: 'couples' }),
]
const game = createTruthOrDare(() => CARDS)

const P = (id: string, connected = true): GamePlayer => ({ id, name: id[0]!.toUpperCase() + id.slice(1), connected })
const FOUR = ['anna', 'boris', 'vera', 'gleb'].map((id) => P(id))
const ctx = (over: Partial<GameContext> = {}): GameContext => ({ players: FOUR, hostId: 'anna', rng: seeded(3), now: 1_000_000, ...over })
const config = (over: Partial<TruthOrDareConfig> = {}): TruthOrDareConfig => ({ ...DEFAULT_TRUTH_OR_DARE_CONFIG, ...over })
const start = (over: Partial<TruthOrDareConfig> = {}, c = ctx()) => game.init(c.players, config(over), c)
const act = (s: TruthOrDareState, id: string, action: unknown, c = ctx()) => game.handleAction(s, id, action, c)
const view = (s: TruthOrDareState, id: string, c = ctx()) => game.getPlayerView(s, id, c) as TruthOrDareView
const expire = (s: TruthOrDareState, c = ctx()) => game.tick!(s, { ...c, now: s.deadline! + 1 })
const cfgAct = (cfg: TruthOrDareConfig, id: string, action: unknown, c = ctx()) => game.handleConfigAction(cfg, id, action, c)
const others = (s: TruthOrDareState, c = ctx()) => c.players.filter((p) => p.id !== s.activeId).map((p) => p.id)

/** Spin → choose: the active player picks. */
function choose(s: TruthOrDareState, choice: 'truth' | 'dare', c = ctx()) {
  if (s.phase === 'spin') s = expire(s, c)
  return act(s, s.activeId!, { type: 'choose', choice }, c)
}
/** A whole turn: choose, «Сделал(а)», everyone votes `ok`. */
function turn(s: TruthOrDareState, choice: 'truth' | 'dare', ok = true, c = ctx()) {
  s = choose(s, choice, c)
  s = act(s, s.activeId!, { type: 'done' }, c)
  for (const id of others(s, c)) if (s.phase === 'vote') s = act(s, id, { type: 'vote', ok }, c)
  return s
}

describe('content', () => {
  it('loads the real cards file and registers the game', () => {
    const cards = getTodCards()
    expect(cards.length).toBeGreaterThan(100)
    expect(new Set(cards.map((c) => c.id)).size).toBe(cards.length)
    expect(gameRegistry.get('truth-or-dare')?.name).toBe('Правда или действие')
  })

  it('every setting combination has truths, dares and penalties', () => {
    for (const level of ['light', 'hot'] as const) {
      for (const mode of ['live', 'video'] as const) {
        const pool = cardsFor(getTodCards(), { level, mode, couples: false })
        for (const t of ['truth', 'dare', 'penalty']) expect(pool.some((c) => c.type === t)).toBe(true)
      }
    }
  })
})

describe('card filtering', () => {
  it('«Лайт» leaves out hot cards, «Лайт + Огонь» keeps both', () => {
    expect(cardsFor(CARDS, { level: 'light', mode: 'live', couples: true }).some((c) => c.level === 'hot')).toBe(false)
    const hot = cardsFor(CARDS, { level: 'hot', mode: 'live', couples: true })
    expect(hot.some((c) => c.level === 'hot')).toBe(true)
    expect(hot.some((c) => c.level === 'light')).toBe(true)
  })

  it('«По видеосвязи» leaves out offline cards', () => {
    expect(cardsFor(CARDS, { level: 'light', mode: 'video', couples: false }).some((c) => c.offline)).toBe(false)
    expect(cardsFor(CARDS, { level: 'light', mode: 'live', couples: false }).some((c) => c.offline)).toBe(true)
  })

  it('couples cards only when the player has a partner', () => {
    expect(cardsFor(CARDS, { level: 'light', mode: 'live', couples: false }).some((c) => c.audience === 'couples')).toBe(false)
    expect(cardsFor(CARDS, { level: 'light', mode: 'live', couples: true }).some((c) => c.audience === 'couples')).toBe(true)
  })

  it('a game never draws a filtered-out card', () => {
    let s = start({ level: 'light', mode: 'video' })
    const seen = new Set<string>()
    for (let i = 0; i < 18; i++) {
      s = choose(s, i % 2 ? 'dare' : 'truth')
      const c = CARDS.find((x) => x.id === s.card!.id)!
      seen.add(c.id)
      expect(c.level).toBe('light')
      expect(c.offline).toBe(false)
      expect(c.audience).toBe('all')
      s = act(s, 'anna', { type: 'skip-turn' })
    }
    expect(seen.size).toBeGreaterThan(5)
  })
})

describe('card text', () => {
  it('names the partner after the first «партнёр» word', () => {
    expect(cardText('Сделай партнёру массаж', 'Аня', null)).toBe('Сделай партнёру (Аня) массаж')
    expect(cardText('Партнёр придумывает задание', 'Аня', null)).toBe('Партнёр (Аня) придумывает задание')
  })
  it('names a player instead of «слева / справа» over video', () => {
    expect(cardText('Изобрази подкат на игроке слева', null, 'Борис')).toBe('Изобрази подкат на игроке (Борис)')
    expect(cardText('Изобрази подкат на игроке слева', null, null)).toBe('Изобрази подкат на игроке слева')
  })
})

describe('couples', () => {
  const lobby = () => game.normalizeConfig(structuredClone(DEFAULT_TRUTH_OR_DARE_CONFIG), ctx())

  it('links after a request and a confirm', () => {
    let cfg = cfgAct(lobby(), 'boris', { type: 'couple-request', playerId: 'vera' })
    expect(cfg.requests).toEqual([{ from: 'boris', to: 'vera' }])
    expect(cfg.couples).toEqual([])
    cfg = cfgAct(cfg, 'vera', { type: 'couple-accept', playerId: 'boris' })
    expect(cfg.couples).toEqual([['boris', 'vera']])
    expect(cfg.requests).toEqual([])
  })

  it('only the asked player can confirm', () => {
    const cfg = cfgAct(lobby(), 'boris', { type: 'couple-request', playerId: 'vera' })
    expect(() => cfgAct(cfg, 'gleb', { type: 'couple-accept', playerId: 'boris' })).toThrow('Запрос не найден')
    expect(() => cfgAct(cfg, 'boris', { type: 'couple-accept', playerId: 'vera' })).toThrow('Запрос не найден')
  })

  it('declines and cancels', () => {
    let cfg = cfgAct(lobby(), 'boris', { type: 'couple-request', playerId: 'vera' })
    expect(cfgAct(cfg, 'vera', { type: 'couple-decline', playerId: 'boris' }).requests).toEqual([])
    expect(cfgAct(cfg, 'boris', { type: 'couple-cancel' }).requests).toEqual([])
    cfg = cfgAct(cfg, 'boris', { type: 'couple-request', playerId: 'gleb' })
    expect(cfg.requests).toEqual([{ from: 'boris', to: 'gleb' }])
  })

  it('mutual requests link right away', () => {
    let cfg = cfgAct(lobby(), 'boris', { type: 'couple-request', playerId: 'vera' })
    cfg = cfgAct(cfg, 'vera', { type: 'couple-request', playerId: 'boris' })
    expect(cfg.couples).toHaveLength(1)
  })

  it('refuses self, strangers and players already in a couple', () => {
    let cfg = cfgAct(lobby(), 'boris', { type: 'couple-request', playerId: 'vera' })
    cfg = cfgAct(cfg, 'vera', { type: 'couple-accept', playerId: 'boris' })
    expect(() => cfgAct(cfg, 'gleb', { type: 'couple-request', playerId: 'gleb' })).toThrow(GameError)
    expect(() => cfgAct(cfg, 'gleb', { type: 'couple-request', playerId: 'nobody' })).toThrow('Игрок не найден')
    expect(() => cfgAct(cfg, 'gleb', { type: 'couple-request', playerId: 'vera' })).toThrow('Этот игрок уже в паре')
    expect(() => cfgAct(cfg, 'boris', { type: 'couple-request', playerId: 'gleb' })).toThrow('Вы уже в паре')
  })

  it('either partner can unlink', () => {
    let cfg = cfgAct(lobby(), 'boris', { type: 'couple-request', playerId: 'vera' })
    cfg = cfgAct(cfg, 'vera', { type: 'couple-accept', playerId: 'boris' })
    expect(cfgAct(cfg, 'vera', { type: 'couple-unlink' }).couples).toEqual([])
    expect(cfgAct(cfg, 'boris', { type: 'couple-unlink' }).couples).toEqual([])
    expect(() => cfgAct(cfg, 'gleb', { type: 'couple-unlink' })).toThrow('Пара не найдена')
  })

  it('a couple falls apart when a partner leaves the room', () => {
    const cfg = config({ couples: [['boris', 'vera']], requests: [{ from: 'gleb', to: 'vera' }] })
    const three = ctx({ players: FOUR.filter((p) => p.id !== 'vera') })
    expect(game.normalizeConfig(cfg, three)).toMatchObject({ couples: [], requests: [] })
  })

  it('settings are host-only, couples are for everyone', () => {
    expect(() => cfgAct(lobby(), 'boris', { type: 'set', patch: { level: 'hot' } })).toThrow('Настройки меняет ведущий')
    expect(cfgAct(lobby(), 'anna', { type: 'set', patch: { level: 'hot', mode: 'video', rounds: 0, skips: 2 } })).toMatchObject({
      level: 'hot',
      mode: 'video',
      rounds: 0,
      skips: 2,
    })
    expect(() => cfgAct(lobby(), 'anna', { type: 'set', patch: { rounds: 15 } })).toThrow(GameError)
    expect(() => cfgAct(lobby(), 'anna', { type: 'set', patch: { skips: 3 } })).toThrow(GameError)
  })
})

describe('couples cards', () => {
  const couplesOf = (s: TruthOrDareState) => CARDS.find((c) => c.id === s.card!.id)!.audience === 'couples'

  it('never go to players without a partner', () => {
    let s = start({ couples: [['boris', 'vera']], rounds: 0 })
    for (let i = 0; i < 40; i++) {
      s = choose(s, i % 2 ? 'dare' : 'truth')
      if (!['boris', 'vera'].includes(s.activeId!)) expect(couplesOf(s)).toBe(false)
      s = act(s, 'anna', { type: 'skip-turn' })
    }
  })

  it('come up for players in a couple about 30% of the time, naming the partner', () => {
    let s = start({ couples: [['anna', 'boris']], rounds: 0 }, ctx({ players: [P('anna'), P('boris')] }))
    const two = ctx({ players: [P('anna'), P('boris')] })
    let couples = 0
    const N = 300
    for (let i = 0; i < N; i++) {
      s = choose(s, 'truth', two)
      if (couplesOf(s)) {
        couples++
        const v = view(s, 'anna', two)
        const partner = s.activeId === 'anna' ? 'Boris' : 'Anna'
        expect(v.card!.partnerName).toBe(partner)
        expect(v.card!.text).toContain(`партнёре (${partner})`)
      }
      s = act(s, 'anna', { type: 'skip-turn' }, two)
    }
    expect(couples / N).toBeGreaterThan(0.2)
    expect(couples / N).toBeLessThan(0.4)
  })

  it('stop when the partner has left the room', () => {
    let s = start({ couples: [['anna', 'boris']], rounds: 0 })
    const noBoris = ctx({ players: FOUR.filter((p) => p.id !== 'boris') })
    s = game.onPlayerLeave!(s, 'boris', noBoris)
    for (let i = 0; i < 30; i++) {
      s = choose(s, 'truth', noBoris)
      expect(couplesOf(s)).toBe(false)
      s = act(s, 'anna', { type: 'skip-turn' }, noBoris)
    }
  })
})

describe('drawing', () => {
  it('no card repeats until its pool is used up', () => {
    let s = start({ rounds: 0 })
    const drawn: string[] = []
    for (let i = 0; i < 6; i++) {
      s = choose(s, 'truth')
      drawn.push(s.card!.id)
      s = act(s, 'anna', { type: 'skip-turn' })
    }
    expect(new Set(drawn).size).toBe(6)
    // The light, non-couples truth pool has 6 cards: the 7th draw starts it over.
    s = choose(s, 'truth')
    expect(drawn).toContain(s.card!.id)
  })

  it('remembers shown cards for the next game in the room', () => {
    let s = start({ rounds: 0 })
    const first: string[] = []
    for (let i = 0; i < 4; i++) {
      s = choose(s, 'truth')
      first.push(s.card!.id)
      s = act(s, 'anna', { type: 'skip-turn' })
    }
    const memory = game.remember!(s, undefined)
    expect((memory as { seen: string[] }).seen.sort()).toEqual([...first].sort())

    // Next game: the 2 cards not shown last time come first, then old ones, never this game's twice.
    let n = game.init(FOUR, config({ rounds: 0 }), ctx({ memory, rng: seeded(11) }))
    const second: string[] = []
    for (let i = 0; i < 6; i++) {
      n = choose(n, 'truth')
      second.push(n.card!.id)
      n = act(n, 'anna', { type: 'skip-turn' })
    }
    expect(second.slice(0, 2).every((id) => !first.includes(id))).toBe(true)
    expect(new Set(second).size).toBe(6)
  })

  it('ignores malformed or stale memory', () => {
    const s = game.init(FOUR, config(), ctx({ memory: { seen: ['nope', 42, 't0'] } }))
    expect(s.seenBefore).toEqual(['t0'])
    expect(game.init(FOUR, config(), ctx({ memory: 'junk' })).seenBefore).toEqual([])
  })

  it('a skip draws another card of the same type, without penalty', () => {
    let s = choose(start({ skips: 1 }), 'dare')
    const first = s.card!.id
    const who = s.activeId!
    s = act(s, who, { type: 'skip' })
    expect(s.phase).toBe('card')
    expect(s.card!.id).not.toBe(first)
    expect(CARDS.find((c) => c.id === s.card!.id)!.type).toBe('dare')
    expect(s.stats[who]!.penalties).toBe(0)
    expect(view(s, who).skipsLeft).toBe(0)
  })

  it('skips are limited per player for the whole game', () => {
    let s = choose(start({ skips: 2 }), 'truth')
    const who = s.activeId!
    s = act(s, who, { type: 'skip' })
    s = act(s, who, { type: 'skip' })
    expect(() => act(s, who, { type: 'skip' })).toThrow('Пропуски закончились')
    expect(() => act(choose(start({ skips: 0 }), 'truth'), start({ skips: 0 }).activeId!, { type: 'skip' })).toThrow(GameError)
  })

  it('over video, «слева / справа» becomes another player’s name', () => {
    const dareOnly = createTruthOrDare(() => [card('dside', { type: 'dare', text: 'Изобрази подкат на игроке слева' }), card('t'), card('p', { type: 'penalty' })])
    let s = dareOnly.init(FOUR, config({ mode: 'video' }), ctx())
    s = dareOnly.tick!(s, { ...ctx(), now: s.deadline! })
    s = dareOnly.handleAction(s, s.activeId!, { type: 'choose', choice: 'dare' }, ctx())
    const v = dareOnly.getPlayerView(s, 'anna', ctx()) as TruthOrDareView
    expect(v.card!.text).toMatch(/^Изобрази подкат на игроке \((Anna|Boris|Vera|Gleb)\)$/)
    expect(v.card!.text).not.toContain(s.names[s.activeId!])
  })
})

describe('turn flow and voting', () => {
  it('spins, then lets only the active player choose', () => {
    let s = start()
    expect(s.phase).toBe('spin')
    expect(game.nextDeadline!(s)).toBe(1_000_000 + TOD_SPIN_MS)
    expect(() => act(s, s.activeId!, { type: 'choose', choice: 'truth' })).toThrow(GameError)
    s = expire(s)
    expect(s.phase).toBe('choose')
    expect(() => act(s, others(s)[0]!, { type: 'choose', choice: 'truth' })).toThrow('Сейчас ход другого игрока')
    s = act(s, s.activeId!, { type: 'choose', choice: 'truth' })
    expect(s.phase).toBe('card')
  })

  it('truth +1 and dare +2 when the majority says засчитано', () => {
    let s = start()
    const a = s.activeId!
    s = turn(s, 'truth')
    expect(s.scores[a]).toBe(1)
    expect(s.stats[a]!.truths).toBe(1)
    expect(s.round).toBe(2)
    const b = s.activeId!
    s = turn(s, 'dare')
    expect(s.scores[b]).toBe(2)
    expect(s.stats[b]!.dares).toBe(1)
  })

  it('the active player cannot vote; a majority of «не засчитано» → penalty, 0 points', () => {
    let s = choose(start(), 'dare')
    const a = s.activeId!
    s = act(s, a, { type: 'done' })
    expect(() => act(s, a, { type: 'vote', ok: true })).toThrow('За себя голосовать нельзя')
    const [x, y, z] = others(s)
    s = act(s, x!, { type: 'vote', ok: false })
    s = act(s, y!, { type: 'vote', ok: false })
    s = act(s, z!, { type: 'vote', ok: true })
    expect(s.phase).toBe('penalty')
    expect(s.scores[a] ?? 0).toBe(0)
    expect(s.stats[a]!.penalties).toBe(1)
  })

  it('a tie counts', () => {
    let s = choose(start(), 'truth')
    const a = s.activeId!
    s = act(s, a, { type: 'done' })
    const [x, y] = others(s)
    s = act(s, x!, { type: 'vote', ok: false })
    s = act(s, y!, { type: 'vote', ok: true })
    s = expire(s)
    expect(s.scores[a]).toBe(1)
  })

  it('the vote closes after 10 s; no votes = засчитано', () => {
    let s = choose(start(), 'dare')
    const a = s.activeId!
    s = act(s, a, { type: 'done' })
    expect(s.deadline).toBe(1_000_000 + TOD_VOTE_SECONDS * 1000)
    expect(game.tick!(s, ctx({ now: s.deadline! - 1 }))).toBe(s)
    s = expire(s)
    expect(s.scores[a]).toBe(2)
    expect(s.phase).toBe('spin')
    expect(s.last).toMatchObject({ playerId: a, outcome: 'done', points: 2 })
  })

  it('offline players do not hold up the vote', () => {
    const c = ctx({ players: [P('anna'), P('boris'), P('vera', false)] })
    let s = choose(start({}, c), 'truth', c)
    s = act(s, s.activeId!, { type: 'done' }, c)
    const voter = others(s, c).find((id) => id !== 'vera')!
    if (s.activeId !== 'vera') s = act(s, voter, { type: 'vote', ok: true }, c)
    expect(s.phase).toBe('spin')
  })

  it('«Отказываюсь» → penalty card; «Выполнил(а)» ends the turn with no points', () => {
    let s = choose(start(), 'dare')
    const a = s.activeId!
    s = act(s, a, { type: 'refuse' })
    expect(s.phase).toBe('penalty')
    expect(CARDS.find((c) => c.id === s.penalty!.id)!.type).toBe('penalty')
    expect(view(s, 'boris').penalty).not.toBeNull()
    expect(() => act(s, others(s)[0] === 'anna' ? others(s)[1]! : others(s)[0]!, { type: 'penalty-done' })).toThrow(GameError)
    s = act(s, a, { type: 'penalty-done' })
    expect(s.phase).toBe('spin')
    expect(s.scores[a] ?? 0).toBe(0)
    expect(s.last).toMatchObject({ playerId: a, outcome: 'penalty', points: 0 })
  })

  it('couples penalties only for players in a couple', () => {
    let s = start({ rounds: 0 })
    for (let i = 0; i < 30; i++) {
      s = act(choose(s, 'truth'), s.activeId!, { type: 'refuse' })
      expect(s.penalty!.id).not.toBe('pc')
      s = act(s, s.activeId!, { type: 'penalty-done' })
    }
  })

  it('«Минус 2 очка» takes 2 points, never below 0', () => {
    const minus = createTruthOrDare(() => [card('t'), card('d', { type: 'dare' }), card('pminus', { type: 'penalty', points: -2 })])
    const c = ctx({ players: [P('anna'), P('boris')] })
    let s = minus.init(c.players, config({ rounds: 0 }), c)
    const run = (x: TruthOrDareState, a: unknown) => minus.handleAction(x, x.activeId!, a, c)
    s = minus.tick!(s, { ...c, now: s.deadline! })
    const a = s.activeId!
    s = run(s, { type: 'choose', choice: 'dare' })
    s = run(s, { type: 'done' })
    s = minus.handleAction(s, a === 'anna' ? 'boris' : 'anna', { type: 'vote', ok: true }, c)
    expect(s.scores[a]).toBe(2)
    // a's next turn: refuse → «Минус 2 очка».
    for (let i = 0; i < 2; i++) {
      s = minus.tick!(s, { ...c, now: s.deadline! })
      if (s.activeId === a) {
        s = run(s, { type: 'choose', choice: 'truth' })
        s = run(s, { type: 'refuse' })
        expect(s.scores[a]).toBe(0)
        s = run(s, { type: 'penalty-done' })
        s = minus.tick!(s, { ...c, now: s.deadline! })
        s = run(s, { type: 'choose', choice: 'truth' })
        s = run(s, { type: 'refuse' })
        expect(s.scores[a]).toBe(0)
        return
      }
      s = minus.handleAction(s, 'anna', { type: 'skip-turn' }, c)
    }
    throw new Error('a never got a turn')
  })

  it('the host can skip a stuck turn and end an unlimited game', () => {
    let s = choose(start({ rounds: 0 }), 'truth')
    expect(() => act(s, 'boris', { type: 'skip-turn' })).toThrow(GameError)
    const a = s.activeId!
    s = act(s, 'anna', { type: 'skip-turn' })
    expect(s.last).toMatchObject({ playerId: a, outcome: 'skipped', points: 0 })
    expect(s.round).toBe(2)
    expect(() => act(s, 'boris', { type: 'end' })).toThrow(GameError)
    s = act(s, 'anna', { type: 'end' })
    expect(game.isFinished(s)).toBe(true)
  })
})

describe('turn order', () => {
  it('never the same player twice in a row, and turns stay even', () => {
    let s = start({ rounds: 0 })
    const order: string[] = []
    for (let i = 0; i < 40; i++) {
      order.push(s.activeId!)
      s = act(choose(s, 'truth'), 'anna', { type: 'skip-turn' })
    }
    for (let i = 1; i < order.length; i++) expect(order[i]).not.toBe(order[i - 1])
    const counts = FOUR.map((p) => order.filter((id) => id === p.id).length)
    expect(counts).toEqual([10, 10, 10, 10])
  })

  it('with two players they alternate', () => {
    const c = ctx({ players: [P('anna'), P('boris')] })
    let s = start({ rounds: 0 }, c)
    const order: string[] = []
    for (let i = 0; i < 6; i++) {
      order.push(s.activeId!)
      s = act(choose(s, 'truth', c), 'anna', { type: 'skip-turn' }, c)
    }
    expect(new Set([order[0], order[1]]).size).toBe(2)
    for (let i = 2; i < 6; i++) expect(order[i]).toBe(order[i - 2])
  })

  it('a mid-game joiner enters the rotation next round, level with the others', () => {
    let s = start({ rounds: 0 })
    for (let i = 0; i < 8; i++) s = act(choose(s, 'truth'), 'anna', { type: 'skip-turn' })
    const five = ctx({ players: [...FOUR, P('dima')] })
    const order: string[] = []
    for (let i = 0; i < 10; i++) {
      s = act(choose(s, 'truth', five), 'anna', { type: 'skip-turn' }, five)
      order.push(s.activeId!)
    }
    const dima = order.filter((id) => id === 'dima').length
    expect(dima).toBeGreaterThanOrEqual(1)
    expect(dima).toBeLessThanOrEqual(3)
  })

  it('when the active player leaves, the bottle spins again for the same round', () => {
    let s = choose(start(), 'truth')
    const a = s.activeId!
    const round = s.round
    const rest = ctx({ players: FOUR.filter((p) => p.id !== a) })
    s = game.onPlayerLeave!(s, a, rest)
    expect(s.phase).toBe('spin')
    expect(s.round).toBe(round)
    expect(s.activeId).not.toBe(a)
  })

  it('reconnect keeps score and the current turn', () => {
    let s = turn(start(), 'dare')
    s = choose(s, 'truth')
    const offline = ctx({ players: FOUR.map((p) => (p.id === s.activeId ? P(p.id, false) : p)) })
    const v = view(s, s.activeId!, offline)
    expect(v.phase).toBe('card')
    expect(v.activeId).toBe(s.activeId)
    expect(v.scores.some((r) => r.score === 2)).toBe(true)
  })
})

describe('game end', () => {
  it('ends after the chosen number of rounds, with titles', () => {
    let s = start({ rounds: 10 })
    for (let i = 0; i < 10; i++) {
      if (i % 3 === 0) s = turn(s, 'dare')
      else if (i % 3 === 1) s = turn(s, 'truth')
      else {
        s = act(choose(s, 'truth'), s.activeId!, { type: 'refuse' })
        s = act(s, s.activeId!, { type: 'penalty-done' })
      }
    }
    expect(game.isFinished(s)).toBe(true)
    const v = view(s, 'anna')
    expect(v.titles!.map((t) => t.title)).toEqual(['Бесстрашный', 'Честный', 'Король отказов 🤡'])
    expect(v.titles!.find((t) => t.key === 'brave')!.value).toBeGreaterThan(0)
    expect(v.scores.reduce((a, r) => a + r.score, 0)).toBe(4 * 2 + 3 * 1)
  })

  it('leaves out a title nobody earned', () => {
    let s = start({ rounds: 10 })
    for (let i = 0; i < 10; i++) s = turn(s, 'truth')
    expect(view(s, 'anna').titles!.map((t) => t.key)).toEqual(['honest'])
  })

  it('validates the player count', () => {
    expect(game.validateStart([P('anna')], config())).toMatch(/минимум/)
    expect(game.validateStart(Array.from({ length: 13 }, (_, i) => P(`p${i}`)), config())).toMatch(/Максимум/)
    expect(game.validateStart(FOUR, config())).toBeNull()
  })
})
