import { spawnSync } from 'node:child_process'
import { writeFileSync, mkdirSync, appendFileSync } from 'node:fs'
const out = new URL('../test-output/', import.meta.url)
mkdirSync(out, { recursive: true })
const status = new URL('browser-suite.log', out)
const checks = [
  'socket-io-test',
  'solid-wire',
  'smoke',
  'room-ux',
  'squad-test',
  'control-test',
  'v2-check',
  'festival-test',
  'modes-test',
  'offline-test',
  'v2-check --offline',
  'festival-test --offline',
  'modes-test --offline',
  'squad-test --offline',
  'ux-test',
  'render-test',
  'mobile-audit',
  'intro-test',
  'intro-profile',
  'latency-test',
  'stack-test',
  'solid-preview',
  'render-budget',
  'draw-audit --ultra',
  'aura-test',
  'scenery-test',
  'visual-check',
  'profile',
  'endurance',
]
const selected = process.argv.slice(2)
if (!selected.length) writeFileSync(status, '')
for (const test of checks) {
  if (selected.length && !selected.includes(test)) continue
  const [name, ...args] = test.split(' ')
  const log = new URL('qa-' + test.replaceAll(' ', '') + '.log', out)
  const start = Date.now()
  const run = spawnSync(process.execPath, [name + '.mjs', ...args], {
    cwd: new URL('./', import.meta.url),
    env: {
      ...process.env,
      BASE_URL:
        checks.indexOf(test) >= checks.indexOf('latency-test')
          ? 'http://127.0.0.1:8080'
          : process.env.BASE_URL || 'http://127.0.0.1:8091',
    },
    timeout: 240000,
    encoding: 'utf8',
    maxBuffer: 2e6,
  })
  writeFileSync(log, (run.stdout || '') + (run.stderr || '') + (run.error?.message || ''))
  const summary =
    (run.status === 0 ? 'PASS ' : 'FAIL ') + test + ' ' + Math.round((Date.now() - start) / 1000) + 's'
  appendFileSync(status, summary + '\n')
  console.log(summary)
  if (run.status !== 0) process.exitCode = 1
}
