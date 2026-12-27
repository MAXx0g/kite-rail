import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
const source = (file) => new URL('../client/' + file, import.meta.url)
const text = (file) => readFile(source(file), 'utf8')
const uri = async (file, type) =>
  'data:' + type + ';base64,' + (await readFile(source(file))).toString('base64')
const { outputFiles } = await build({
  entryPoints: [fileURLToPath(source('main.js'))],
  bundle: true,
  write: false,
  format: 'iife',
  target: ['safari16', 'chrome110'],
  minify: true,
  legalComments: 'inline',
})
let css = (await text('style.css')).replace('sunset.png', await uri('sunset.png', 'image/png'))
for (const file of [
  'vendor/barlow-condensed-latin-800-italic.woff2',
  'vendor/barlow-latin-700-normal.woff2',
]) {
  css = css.replaceAll(file, await uri(file, 'font/woff2'))
}
const logo = await uri('logo.svg', 'image/svg+xml')
const html = (await text('index.html'))
  .replace(/<link[^>]+sunset\.png[^>]*>/, '')
  .replace(/<link[^>]+style\.css[^>]*>/, () => '<style>' + css + '</style>')
  .replaceAll('logo.svg', logo)
  .replace(
    /<script[^>]+main\.js[^>]*><\/script>/,
    () => '<script>' + outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>',
  )
const licenses = await Promise.all(
  ['three', 'barlow', 'socket-io'].map((name) => text('vendor/' + name + '-LICENSE.txt')),
)
await writeFile(
  new URL('../KITE-RAIL.html', import.meta.url),
  html +
    '\n<!--\n' +
    licenses.join('\n').replaceAll('--', '—') +
    '\n-->\n',
)
console.log('Built KITE-RAIL.html')
