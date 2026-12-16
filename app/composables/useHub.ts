import { io, type Socket } from 'socket.io-client'
import type { Ack, JoinResult, RoomView, ToastMessage } from '#shared/types/hub'

const TIMEOUT = 10_000
const tokenKey = (code: string) => `pg:session:${code}`

let socket: Socket | null = null
const room = shallowRef<RoomView | null>(null)
const connected = ref(false)
/** Room this tab wants to be in; used to rejoin after reconnects. */
const activeCode = ref<string | null>(null)
const lostRoom = ref<string | null>(null)
/** serverTime ≈ Date.now() + clockOffset. */
const clockOffset = ref(0)

function getSocket(): Socket {
  if (socket) return socket
  socket = io({ reconnectionDelayMax: 3000 })
  const { push } = useToasts()

  socket.on('connect', async () => {
    connected.value = true
    const code = activeCode.value
    const token = code ? getToken(code) : null
    if (code && token) {
      const res = await call<JoinResult>('room:join', { code, token })
      if (!res.ok) {
        room.value = null
        lostRoom.value = res.error
      }
    }
  })
  socket.on('disconnect', () => (connected.value = false))
  socket.on('room:state', (view: RoomView) => {
    clockOffset.value = view.serverNow - Date.now()
    if (view.code === activeCode.value) room.value = view
  })
  socket.on('toast', (t: ToastMessage) => push(t.text, t.kind))
  socket.on('room:left', () => {
    if (activeCode.value) clearToken(activeCode.value)
    activeCode.value = null
    room.value = null
    navigateTo('/')
  })
  return socket
}

function call<T = unknown>(event: string, payload: unknown = {}): Promise<Ack<T>> {
  const s = getSocket()
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve({ ok: false, error: 'Нет связи с сервером' }), TIMEOUT)
    s.emit(event, payload, (res: Ack<T>) => {
      clearTimeout(timer)
      resolve(res)
    })
  })
}

function getToken(code: string) {
  return localStorage.getItem(tokenKey(code))
}
function clearToken(code: string) {
  localStorage.removeItem(tokenKey(code))
}

export function useHub() {
  const { push } = useToasts()

  /** Run a call and toast its error. Returns success. */
  async function run(event: string, payload: unknown = {}): Promise<boolean> {
    const res = await call(event, payload)
    if (!res.ok) push(res.error, 'error')
    return res.ok
  }

  async function create(gameId: string, name: string): Promise<string | null> {
    const res = await call<JoinResult>('room:create', { gameId, name })
    if (!res.ok) {
      push(res.error, 'error')
      return null
    }
    localStorage.setItem(tokenKey(res.data.code), res.data.token)
    activeCode.value = res.data.code
    return res.data.code
  }

  /**
   * Enter a room: with the stored session token if there is one,
   * otherwise with a nickname. Returns 'need-name' if a nickname is required.
   */
  async function join(code: string, name?: string): Promise<'ok' | 'need-name' | string> {
    activeCode.value = code
    lostRoom.value = null
    const token = getToken(code)
    if (!token && !name) return 'need-name'
    const res = await call<JoinResult>('room:join', { code, token: token ?? undefined, name })
    if (res.ok) {
      localStorage.setItem(tokenKey(res.data.code), res.data.token)
      return 'ok'
    }
    if (res.error === 'Нужно имя') {
      clearToken(code)
      return 'need-name'
    }
    return res.error
  }

  async function leave() {
    const code = activeCode.value
    await call('room:leave')
    if (code) clearToken(code)
    activeCode.value = null
    room.value = null
    await navigateTo('/')
  }

  /** Forget the room locally without leaving it (e.g. navigating away). */
  function forget() {
    activeCode.value = null
    room.value = null
  }

  if (import.meta.client) getSocket()

  const serverNow = () => Date.now() + clockOffset.value

  return { room, connected, lostRoom, call, run, create, join, leave, forget, serverNow }
}
