import { Server as Engine } from 'engine.io'
import { Server } from 'socket.io'
import { defineEventHandler } from 'h3'
import { registerHub } from '../hub/socket'

/**
 * Attach Socket.IO to Nitro's router. HTTP long-polling goes through the
 * regular handler, WebSocket upgrades through Nitro's (crossws) hooks.
 * Works in `nuxt dev` and in the built `node .output/server/index.mjs`.
 */
export default defineNitroPlugin((nitroApp) => {
  const engine = new Engine({ pingInterval: 10_000, pingTimeout: 8_000 })
  const io = new Server({ serveClient: false })
  io.bind(engine)
  registerHub(io)

  nitroApp.router.use(
    '/socket.io/',
    defineEventHandler({
      handler(event) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        engine.handleRequest(event.node.req as any, event.node.res)
        event._handled = true
      },
      websocket: {
        open(peer) {
          // crossws keeps the raw Node request and ws socket on the peer.
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const internal = (peer as any)._internal ?? {}
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const req = internal.nodeReq as any
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const ws = internal.ws ?? (peer as any).websocket
          if (!req || !ws) return
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ;(engine as any).prepare(req)
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ;(engine as any).onWebSocket(req, req.socket, ws)
        },
      },
    }),
  )
})
