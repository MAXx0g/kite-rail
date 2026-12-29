import { isIP } from 'node:net'
import type { IncomingMessage } from 'node:http'
import { difficulties } from '../client/course.js'
import { validEmote } from '../client/profile.js'
import { dirs } from '../client/rules.js'

function bound(key: string, def: number) {
  const n = Number(process.env[key])
  return Number.isSafeInteger(n) && n > 0 ? Math.min(n, def) : def
}
export const MAX_ROOMS = bound('MAX_ROOMS', 48)
export const IDLE_MS = bound('ROOM_IDLE_MS', 15 * 60 * 1000)
export const MAX_PACKET = 8192
const MAX_IP = bound('MAX_CONNECTIONS_PER_IP', 16)
const MAX_PEERS = 192
const counts = new Map<string, number>()
let total = 0
// Trust only the final hop when explicitly behind a proxy which appends
// the client address. Direct deployments always use the transport address.
function clientIP(req: IncomingMessage) {
  const last =
    process.env.TRUST_PROXY === '1'
      ? req.headers['x-forwarded-for']?.toString().split(',').at(-1)?.trim()
      : ''
  return (last && isIP(last) ? last : req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '')
}
export function hasCapacity(req: IncomingMessage) {
  return total < MAX_PEERS && (counts.get(clientIP(req)) || 0) < MAX_IP
}
export function reserve(req: IncomingMessage) {
  const key = clientIP(req)
  if (!hasCapacity(req)) return
  counts.set(key, (counts.get(key) || 0) + 1)
  total++
  return () => {
    total--
    const left = counts.get(key)! - 1
    if (left) counts.set(key, left)
    else counts.delete(key)
  }
}
export const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const codePattern = new RegExp('^[' + alphabet + ']{6}$')
const identity = ['runnerId', 'name', 'gear', 'equippedEmote']
const config = ['capacity', 'fillBots', 'mode', 'difficulty']
const fields: Record<string, string[]> = {
  create: [...identity, ...config, 'vote'],
  join: [...identity, ...config, 'code', 'token'],
  ready: [...identity, 'loaded'],
  start: [...identity, 'loaded'],
  choose: identity,
  configure: config,
  vote: ['enabled'],
  input: ['dir', 'seq', 'estTick', 'timestamp', 'tickSeq', 'tickTime'],
  leave: [],
}
const object = (v: unknown) =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype
export function validPacket(m: any) {
  if (!object(m) || typeof m.type !== 'string' || !Object.hasOwn(fields, m.type)) return false
  // No client reports of distance, inventory, score or active powers.
  for (const key of Object.keys(m))
    if (key !== 'type' && key !== 'version' && !fields[m.type].includes(key)) return false
  if (m.capacity !== undefined && ![2, 3, 4].includes(m.capacity)) return false
  if (m.mode !== undefined && m.mode !== 'classic' && m.mode !== 'rush') return false
  if (m.difficulty !== undefined && !difficulties.includes(m.difficulty)) return false
  if (m.name !== undefined && (typeof m.name !== 'string' || m.name.length > 128)) return false
  if (m.equippedEmote !== undefined && !validEmote(m.equippedEmote)) return false
  if (m.runnerId !== undefined && typeof m.runnerId !== 'string') return false
  if (
    m.gear !== undefined &&
    (!object(m.gear) || Object.keys(m.gear).some((k) => !['outfit', 'trail', 'hat'].includes(k)))
  )
    return false
  for (const key of ['vote', 'fillBots', 'enabled', 'loaded'])
    if (m[key] !== undefined && typeof m[key] !== 'boolean') return false
  switch (m.type) {
    case 'join':
      return (
        typeof m.code === 'string' &&
        codePattern.test(m.code) &&
        (m.token === undefined || (typeof m.token === 'string' && /^[\da-f-]{36}$/.test(m.token)))
      )
    case 'start':
    case 'ready':
      return typeof m.loaded === 'boolean'
    case 'vote':
      return typeof m.enabled === 'boolean'
    case 'input':
      return (
        dirs.includes(m.dir) &&
        Number.isSafeInteger(m.seq) &&
        m.seq > 0 &&
        Number.isSafeInteger(m.estTick) &&
        m.estTick >= 0 &&
        ['timestamp', 'tickSeq', 'tickTime'].every(
          (k) => m[k] === undefined || (Number.isFinite(m[k]) && m[k] >= 0),
        )
      )
    default:
      return true
  }
}
