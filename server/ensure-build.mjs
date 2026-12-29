import { stat, readdir } from 'node:fs/promises'

// Keep a clean checkout testable without paying the obfuscation cost at server boot.
const source = new URL('../client/', import.meta.url)
const targets = ['../dist/client/index.html', '../dist/client/app.min.js', '../KITE-RAIL.html']
const outputs = await Promise.all(
  targets.map((path) => stat(new URL(path, import.meta.url)).catch(() => null)),
)
const files = await readdir(source, { recursive: true })
const inputs = await Promise.all(
  [
    ...files.map((f) => new URL(f, source)),
    new URL('build.mjs', import.meta.url),
    new URL('package-lock.json', import.meta.url),
  ].map((path) => stat(path)),
)
if (outputs.some((file) => !file || inputs.some((input) => input.mtimeMs > file.mtimeMs)))
  await import('./build.mjs')
