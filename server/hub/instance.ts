import { RoomManager } from './rooms'

/** The single in-memory hub, shared by Socket.IO handlers and HTTP routes. */
export const rooms = new RoomManager()
