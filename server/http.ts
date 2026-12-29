import type { IncomingMessage, ServerResponse } from 'node:http'
import { readFile } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'

export const development = process.env.NODE_ENV !== 'production' && process.argv.includes('--dev')
const types: Record<string, string> = {
  html: 'text/html',
  css: 'text/css',
  js: 'text/javascript',
  png: 'image/png',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
}
const assets = new Map<string, { bytes: Buffer; gzip: Buffer }>()
if (!development) {
  for (const name of ['index.html', 'app.min.js']) {
    const path = new URL('../dist/client/' + name, import.meta.url)
    const bytes = await readFile(path).catch(() => {
      throw Error('Missing production ' + name + '. Run npm run build in server/ first.')
    })
    assets.set('/' + name, { bytes, gzip: gzipSync(bytes) })
  }
}

function validHost(req: IncomingMessage) {
  const host = req.headers.host
  return host && /^(?:[a-zA-Z0-9.-]+|\[[a-fA-F0-9:]+\])(?::\d{1,5})?$/.test(host) ? host : ''
}
export function allowedOrigin(req: IncomingMessage) {
  const origin = req.headers.origin
  if (!origin) return true // Native clients and same-origin polling GETs.
  if (process.env.ORIGIN) return origin === process.env.ORIGIN
  const host = validHost(req)
  return !!host && (origin === 'https://' + host || (origin === 'http://' + host && !process.env.RENDER))
}
export function securityHeaders(req: IncomingMessage) {
  const host = validHost(req)
  const ws = host ? ' wss://' + host + (process.env.RENDER ? '' : ' ws://' + host) : ''
  return {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    'Content-Security-Policy':
      "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; object-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self'" +
      ws,
  }
}
export async function serve(req: IncomingMessage, res: ServerResponse) {
  const path = req.url?.split('?', 1)[0]
  const name = path === '/' ? '/index.html' : path || ''
  if (req.method !== 'GET' && req.method !== 'HEAD')
    return res.writeHead(405, { Allow: 'GET, HEAD' }).end()
  const asset = assets.get(name)
  const type = types[name.split('.').pop()!]
  let data: Buffer | undefined
  if (asset) {
    const gzip = /\bgzip\b/i.test(req.headers['accept-encoding'] || '')
    if (gzip) res.setHeader('Content-Encoding', 'gzip')
    res.setHeader('Vary', 'Accept-Encoding')
    data = gzip ? asset.gzip : asset.bytes
  } else if (
    development &&
    type &&
    /^\/(vendor\/)?[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/.test(name) &&
    !name.includes('..')
  ) {
    data = await readFile(new URL('../client' + name, import.meta.url)).catch(() => undefined)
  }
  if (!data) return res.writeHead(404).end()
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': data.length,
    'Cache-Control': 'no-cache',
  })
  res.end(req.method === 'HEAD' ? undefined : data)
}
