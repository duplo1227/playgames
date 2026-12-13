import type { Server, Socket } from 'socket.io'
import { GameError } from '../../shared/types/game'
import type { Ack, JoinResult, ToastKind } from '../../shared/types/hub'
import { RoomManager, type Room } from './rooms'

/** Delay before announcing that someone went offline (hides quick page refreshes). */
const OFFLINE_NOTICE_DELAY = 5_000

interface SocketData {
  code?: string
  playerId?: string
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type HubSocket = Socket<any, any, any, SocketData>
type AckFn = (res: Ack) => void

const channel = (code: string) => `room:${code}`

export function registerHub(io: Server, rooms = new RoomManager()) {
  /** Players we told everyone are offline, so we can say they're back. */
  const announcedOffline = new Set<string>()

  function broadcast(room: Room) {
    const ids = io.sockets.adapter.rooms.get(channel(room.code))
    if (!ids) return
    for (const sid of ids) {
      const s = io.sockets.sockets.get(sid) as HubSocket | undefined
      const pid = s?.data.playerId
      if (!s || !pid || s.data.code !== room.code) continue
      if (!room.players.some((p) => p.id === pid)) continue
      s.emit('room:state', rooms.view(room, pid))
    }
  }

  function toast(room: Room, text: string, kind: ToastKind = 'info', exceptSocket?: string) {
    let target = io.to(channel(room.code))
    if (exceptSocket) target = target.except(exceptSocket)
    target.emit('toast', { text, kind })
  }

  /** Leave whatever room this socket was attached to. */
  function detach(socket: HubSocket) {
    const { code, playerId } = socket.data
    socket.data.code = undefined
    socket.data.playerId = undefined
    if (!code || !playerId) return
    socket.leave(channel(code))
    const room = rooms.rooms.get(code)
    const player = room?.players.find((p) => p.id === playerId)
    if (!room || !player) return
    if (rooms.disconnect(room, player, socket.id)) {
      setTimeout(() => {
        const r = rooms.rooms.get(code)
        const p = r?.players.find((x) => x.id === playerId)
        if (!r || !p || p.sockets.size > 0) return
        announcedOffline.add(playerId)
        toast(r, `${p.name} не в сети`, 'warning')
        broadcast(r)
      }, OFFLINE_NOTICE_DELAY)
    }
    broadcast(room)
  }

  /** Wrap a handler: catch user errors and always answer the ack. */
  function handle<T>(socket: HubSocket, fn: (payload: Record<string, unknown>) => T) {
    return (payload: unknown, ack?: unknown) => {
      const reply: AckFn = typeof ack === 'function' ? (ack as AckFn) : () => {}
      try {
        const data = fn(payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {})
        reply({ ok: true, data })
      } catch (err) {
        if (err instanceof GameError) reply({ ok: false, error: err.message })
        else {
          console.error('[hub]', err)
          reply({ ok: false, error: 'Что-то пошло не так' })
        }
      }
    }
  }

  /** Current room + player of this socket, or throw. */
  function current(socket: HubSocket) {
    const { code, playerId } = socket.data
    if (!code || !playerId) throw new GameError('Вы не в комнате')
    const room = rooms.get(code)
    rooms.player(room, playerId)
    return { room, playerId }
  }

  function attach(socket: HubSocket, room: Room, playerId: string, isNew: boolean): JoinResult {
    if (socket.data.code !== room.code || socket.data.playerId !== playerId) detach(socket)
    const player = rooms.player(room, playerId)
    socket.data.code = room.code
    socket.data.playerId = playerId
    socket.join(channel(room.code))
    const cameOnline = rooms.connect(room, player, socket.id)
    if (isNew) toast(room, `${player.name} в комнате`, 'success', socket.id)
    else if (cameOnline && announcedOffline.delete(playerId)) toast(room, `${player.name} снова в сети`, 'info', socket.id)
    broadcast(room)
    return { code: room.code, token: player.token, playerId }
  }

  io.on('connection', (raw) => {
    const socket = raw as HubSocket

    socket.on('room:create', handle(socket, (p) => {
      const { room, player } = rooms.create(p.gameId, p.name)
      return attach(socket, room, player.id, false)
    }))

    socket.on('room:join', handle(socket, (p) => {
      const { room, player, isNew } = rooms.join(p.code, { token: p.token, name: p.name })
      return attach(socket, room, player.id, isNew)
    }))

    socket.on('room:leave', handle(socket, () => {
      const { room, playerId } = current(socket)
      const wasHost = room.hostId === playerId
      const sockets = [...rooms.player(room, playerId).sockets]
      const player = rooms.leave(room, playerId)
      for (const sid of sockets) {
        const s = io.sockets.sockets.get(sid) as HubSocket | undefined
        if (!s) continue
        s.leave(channel(room.code))
        s.data.code = undefined
        s.data.playerId = undefined
        if (sid !== socket.id) s.emit('room:left')
      }
      announcedOffline.delete(playerId)
      if (rooms.rooms.has(room.code)) {
        toast(room, `${player.name} покидает комнату`, 'warning')
        if (wasHost) {
          const host = room.players.find((x) => x.id === room.hostId)
          if (host) toast(room, `Новый ведущий: ${host.name}`, 'info')
        }
        broadcast(room)
      }
      return null
    }))

    socket.on('player:rename', handle(socket, (p) => {
      const { room, playerId } = current(socket)
      const before = rooms.player(room, playerId).name
      rooms.rename(room, playerId, p.name)
      const after = rooms.player(room, playerId).name
      if (before !== after) toast(room, `${before} теперь ${after}`, 'info', socket.id)
      broadcast(room)
      return null
    }))

    socket.on('lobby:select-game', handle(socket, (p) => {
      const { room, playerId } = current(socket)
      rooms.selectGame(room, playerId, p.gameId)
      broadcast(room)
      return null
    }))

    socket.on('lobby:config', handle(socket, (p) => {
      const { room, playerId } = current(socket)
      rooms.configAction(room, playerId, p.action)
      broadcast(room)
      return null
    }))

    socket.on('game:start', handle(socket, () => {
      const { room, playerId } = current(socket)
      rooms.start(room, playerId)
      toast(room, 'Игра началась!', 'success')
      broadcast(room)
      return null
    }))

    socket.on('game:restart', handle(socket, () => {
      const { room, playerId } = current(socket)
      try {
        rooms.restart(room, playerId)
        toast(room, 'Новая партия!', 'success')
      } finally {
        broadcast(room)
      }
      return null
    }))

    socket.on('game:to-lobby', handle(socket, () => {
      const { room, playerId } = current(socket)
      rooms.toLobby(room, playerId)
      broadcast(room)
      return null
    }))

    socket.on('game:action', handle(socket, (p) => {
      const { room, playerId } = current(socket)
      const text = rooms.action(room, playerId, p.action)
      if (text) toast(room, text, 'info')
      broadcast(room)
      return null
    }))

    socket.on('disconnect', () => detach(socket))
  })

  const timer = setInterval(() => {
    for (const { room, host } of rooms.sweep()) {
      toast(room, `Новый ведущий: ${host.name}`, 'info')
      broadcast(room)
    }
  }, 5_000)
  timer.unref?.()

  return rooms
}
