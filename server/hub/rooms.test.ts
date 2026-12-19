import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { GameError } from '../../shared/types/game'
import type { CodenamesConfig } from '../../shared/types/codenames'
import type { MemeBattleView } from '../../shared/types/meme-battle'
import { RoomManager, type Player, type Room } from './rooms'

let rooms: RoomManager
let room: Room
let host: Player

/** Join a new player and mark them online with one socket. */
function joinOnline(name: string, socket = `s-${name}`): Player {
  const { player } = rooms.join(room.code, { name })
  rooms.connect(room, player, socket)
  return player
}

beforeEach(() => {
  rooms = new RoomManager(() => 0, () => 0.5)
  ;({ room, player: host } = rooms.create('codenames', 'Анна'))
  rooms.connect(room, host, 's-host')
})

describe('reclaiming a seat by nickname', () => {
  it('an offline player with the same name (other case/spaces) is taken over', () => {
    const boris = joinOnline('Борис')
    rooms.configAction(room, boris.id, { type: 'set-seat', team: 'blue', role: 'spymaster' })
    rooms.disconnect(room, boris, 's-Борис')
    const count = room.players.length

    const res = rooms.join(room.code, { name: '  бОРИС ' })
    expect(res.isNew).toBe(false)
    expect(res.player.id).toBe(boris.id)
    expect(res.player.token).toBe(boris.token)
    expect(room.players).toHaveLength(count)
    expect((room.config as CodenamesConfig).seats[boris.id]).toEqual({ team: 'blue', role: 'spymaster' })
  })

  it('works when a stale or unknown token is sent along with the name', () => {
    const boris = joinOnline('Борис')
    rooms.disconnect(room, boris, 's-Борис')
    const count = room.players.length

    const res = rooms.join(room.code, { token: 'stale-token-from-another-browser', name: 'борис' })
    expect(res.player.id).toBe(boris.id)
    expect(res.isNew).toBe(false)
    expect(room.players).toHaveLength(count)
  })

  it('refuses when the player with that name is online', () => {
    joinOnline('Борис')
    expect(() => rooms.join(room.code, { name: 'БОРИС' })).toThrow('Игрок с таким именем уже в комнате')
    expect(room.players).toHaveLength(2)
  })

  it('a valid token still reconnects to its own player', () => {
    const boris = joinOnline('Борис')
    expect(rooms.join(room.code, { token: boris.token }).player.id).toBe(boris.id)
  })

  it('a different name still creates a new player', () => {
    const res = rooms.join(room.code, { name: 'Вера' })
    expect(res.isNew).toBe(true)
    expect(room.players).toHaveLength(2)
  })
})

describe('rename', () => {
  it('rejects a name used by another player (case-insensitive)', () => {
    const boris = joinOnline('Борис')
    expect(() => rooms.rename(room, boris.id, 'анна')).toThrow('Это имя уже занято')
    expect(boris.name).toBe('Борис')
  })

  it('allows changing the case of your own name', () => {
    const boris = joinOnline('Борис')
    rooms.rename(room, boris.id, 'БОРИС')
    expect(boris.name).toBe('БОРИС')
  })
})

describe('kick', () => {
  it('host removes another player and their lobby seat', () => {
    const boris = joinOnline('Борис')
    const kicked = rooms.kick(room, host.id, boris.id)
    expect(kicked.id).toBe(boris.id)
    expect(room.players.map((p) => p.id)).toEqual([host.id])
    expect((room.config as CodenamesConfig).seats[boris.id]).toBeUndefined()
  })

  it('a non-host cannot kick', () => {
    const boris = joinOnline('Борис')
    const vera = joinOnline('Вера')
    expect(() => rooms.kick(room, boris.id, vera.id)).toThrow(GameError)
    expect(room.players).toHaveLength(3)
  })

  it('the host cannot kick themselves', () => {
    expect(() => rooms.kick(room, host.id, host.id)).toThrow('Нельзя удалить себя — нажмите «Выйти»')
  })

  it('an unknown player id is an error', () => {
    expect(() => rooms.kick(room, host.id, 'nobody')).toThrow('Игрок не найден')
    expect(() => rooms.kick(room, host.id, 42)).toThrow('Игрок не найден')
  })
})

describe('game hooks: timers and leaving (Мем-баттл)', () => {
  let dir: string
  let clock: number
  const prevEnv = process.env.MEME_LIBRARY

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'memes-'))
    const items = Array.from({ length: 60 }, (_, i) => ({ id: `abcdef${String(i).padStart(4, '0')}`, kind: 'meme', category: null, width: 1, height: 1 }))
    writeFileSync(join(dir, 'manifest.json'), JSON.stringify({ version: 1, items }))
    process.env.MEME_LIBRARY = dir
  })
  afterAll(() => {
    if (prevEnv === undefined) delete process.env.MEME_LIBRARY
    else process.env.MEME_LIBRARY = prevEnv
    rmSync(dir, { recursive: true, force: true })
  })
  beforeEach(() => {
    clock = 1000
    rooms = new RoomManager(() => clock, () => 0.5)
    ;({ room, player: host } = rooms.create('meme-battle', 'Анна'))
    rooms.connect(room, host, 's-host')
  })

  it('exposes the pick deadline and auto-picks on tick', () => {
    joinOnline('Борис')
    joinOnline('Вера')
    rooms.start(room, host.id)
    const deadline = rooms.deadline(room)!
    expect(deadline).toBe(1000 + 45_000)
    expect(rooms.tick(room)).toBe(false)
    clock = deadline
    expect(rooms.tick(room)).toBe(true)
    expect((rooms.view(room, host.id).game as MemeBattleView).phase).toBe('byes')
  })

  it('a player leaving mid-pick is not waited for', () => {
    const boris = joinOnline('Борис')
    joinOnline('Вера')
    joinOnline('Глеб')
    rooms.start(room, host.id)
    for (const p of room.players.filter((p) => p.name !== 'Глеб')) {
      const hand = (rooms.view(room, p.id).game as MemeBattleView).hand!
      rooms.action(room, p.id, { type: 'pick', memeIds: [hand[0]] })
    }
    expect((rooms.view(room, boris.id).game as MemeBattleView).phase).toBe('pick')
    rooms.leave(room, room.players.find((p) => p.name === 'Глеб')!.id)
    expect((rooms.view(room, boris.id).game as MemeBattleView).phase).not.toBe('pick')
  })
})

describe('game memory between games in a room (Правда или действие)', () => {
  it('cards shown in one game are remembered for the next; switching games forgets them', () => {
    let clock = 0
    const mgr = new RoomManager(() => clock, () => 0.5)
    const { room: r, player: anna } = mgr.create('truth-or-dare', 'Анна')
    mgr.connect(r, anna, 's-a')
    const { player: boris } = mgr.join(r.code, { name: 'Борис' })
    mgr.connect(r, boris, 's-b')

    const shown: string[] = []
    const play = () => {
      mgr.start(r, anna.id)
      clock += 10_000
      mgr.tick(r)
      const s = r.state as { activeId: string; card: { id: string } | null }
      mgr.action(r, s.activeId, { type: 'choose', choice: 'truth' })
      return (r.state as { card: { id: string } }).card.id
    }
    shown.push(play())
    mgr.toLobby(r, anna.id)
    expect((r.memory as { seen: string[] }).seen).toEqual(shown)

    // rng is constant here, so without the memory the same card would come up again.
    shown.push(play())
    expect(shown[1]).not.toBe(shown[0])
    mgr.restart(r, anna.id)
    expect((r.memory as { seen: string[] }).seen.sort()).toEqual([...shown].sort())

    mgr.toLobby(r, anna.id)
    mgr.selectGame(r, anna.id, 'codenames')
    expect(r.memory).toBeUndefined()
  })
})
