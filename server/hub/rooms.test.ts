import { beforeEach, describe, expect, it } from 'vitest'
import { GameError } from '../../shared/types/game'
import type { CodenamesConfig } from '../../shared/types/codenames'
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
