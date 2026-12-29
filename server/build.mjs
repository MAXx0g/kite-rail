import { fileURLToPath } from 'node:url'
import { build, transform } from 'esbuild'
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises'
import JavaScriptObfuscator from 'javascript-obfuscator'
import { minify } from 'html-minifier-terser'
import { compose } from '../client/music.js'

const source = (file) => new URL('../client/' + file, import.meta.url)
const text = (file) => readFile(source(file), 'utf8')
const uri = async (file, type) =>
  'data:' + type + ';base64,' + (await readFile(source(file))).toString('base64')
const dist = new URL('../dist/client/', import.meta.url)
const options = {
  target: ['safari16', 'chrome110'],
  minify: true,
  legalComments: 'none',
  sourcemap: false,
}
const protect = (code) =>
  JavaScriptObfuscator.obfuscate(code, {
    compact: true,
    identifierNamesGenerator: 'hexadecimal',
    stringArray: true,
    stringArrayEncoding: ['base64'],
    stringArrayThreshold: 0.75,
    renameGlobals: false,
    selfDefending: false,
    controlFlowFlattening: false,
    deadCodeInjection: false,
    debugProtection: false,
    sourceMap: false,
    seed: 7218,
    // Keep large GLSL literals out of the lookup table.
    reservedStrings: ['^[\\s\\S]{256}'],
  }).getObfuscatedCode()
const worker = await transform(
  'const pcm=(' + compose.toString() + ')();postMessage(pcm,Object.values(pcm).map(p=>p.buffer))',
  options,
)
const { outputFiles } = await build({
  ...options,
  entryPoints: [fileURLToPath(source('main.js'))],
  define: { __SCORE_WORKER__: JSON.stringify(protect(worker.code)) },
  bundle: true,
  write: false,
  format: 'iife',
})
const script = protect(outputFiles[0].text).replace(/<\/script/gi, '<\\/script')
if (/sourceMappingURL=/.test(script)) throw Error('Unexpected source map reference')
let css = (await transform(await text('style.css'), { ...options, loader: 'css' })).code
css = css.replaceAll('sunset.png', await uri('sunset.png', 'image/png'))
for (const file of [
  'vendor/barlow-condensed-latin-800-italic.woff2',
  'vendor/barlow-latin-700-normal.woff2',
])
  css = css.replaceAll(file, await uri(file, 'font/woff2'))
const logo = await uri('logo.svg', 'image/svg+xml')
const minified = await minify(
  (await text('index.html'))
    .replace(/<link[^>]+sunset\.png[^>]*>/, '')
    .replace(/<link[^>]+style\.css[^>]*>/, '<style></style>')
    .replace(/<script[^>]+main\.js[^>]*><\/script>/, '<script src="app.min.js" defer></script>'),
  {
    collapseWhitespace: true,
    conservativeCollapse: true,
    removeComments: true,
    keepClosingSlash: true,
    caseSensitive: true,
  },
)
const licenses = await Promise.all(
  ['three', 'barlow', 'socket-io'].map((name) => text('vendor/' + name + '-LICENSE.txt')),
)
const html =
  minified.replace('<style></style>', () => '<style>' + css + '</style>').replaceAll('logo.svg', logo) +
  '\n<!--\n' +
  licenses.join('\n').replaceAll('--', '—') +
  '\n-->\n'
const offline = html.replace(
  /<script[^>]+app\.min\.js[^>]*><\/script>/,
  () => '<script>' + script + '</script>',
)
if (offline === html || !html.includes(css) || html.includes('main.js'))
  throw Error('Invalid entry point')
await mkdir(dist, { recursive: true })
const stale = (await readdir(dist, { recursive: true })).filter(
  (name) => !['app.min.js', 'index.html'].includes(name),
)
if (stale.length) throw Error('Unexpected file in dist/client. Move it out before building: ' + stale[0])
const maps = (await readdir(new URL('../dist/', import.meta.url), { recursive: true })).filter((file) =>
  file.endsWith('.map'),
)
if (maps.length) throw Error('Remove stale maps from dist before publishing')
await writeFile(new URL('app.min.js', dist), script)
await writeFile(new URL('index.html', dist), html)
await writeFile(new URL('../KITE-RAIL.html', import.meta.url), offline)
console.log(
  'Built dist/client and KITE-RAIL.html with one shared bundle',
  Buffer.byteLength(script),
  'bytes. Peak RSS',
  Math.round(process.resourceUsage().maxRSS / 1024),
  'MiB',
)
