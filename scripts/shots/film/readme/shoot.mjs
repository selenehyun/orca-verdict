// Shoot the approved README stories on the same editor bundle as the demo.
import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { captureInit, root, virtual } from '../../../../design/marketing/src/browser.mjs'
import { fonts, openFilm, tools } from '../capture.mjs'
import { REVIEW_EXT } from '../../../../src/build.mjs'
import { seeds } from './seeds.mjs'
import { tours } from './tours.mjs'
import { record, develop } from './render.mjs'

const name = process.argv[2], work = join(root, '.shots/film'), out = join(work, 'readme')
const names = name === 'all' ? Object.keys(tours) : [name]
if (names.some((name) => !Object.hasOwn(tours, name))) throw new Error(`Unknown film "${name}". Choose ${Object.keys(tours).join(', ')}, or all.`)
mkdirSync(out, { recursive: true })
virtual.set('/.shots/main.js', readFileSync(join(work, 'main.js')))

const stage = join(work, 'stage')
const init = captureInit('2026-12-18T09:00:00Z', 'kbd, [data-slot="keys"], [data-anchor="bar.send"] > .inline-flex { display: none !important }') + `{
  let handlers
  Object.defineProperty(window, '__handlers', { configurable: true, get: () => handlers, set: (v) => { handlers = Object.assign(v, window.__extra?.()) } })
}`

async function capture(browser, name, theme) {
  const f = { ...seeds[name], ...tours[name] }
  const file = `feature-${name}${REVIEW_EXT}`
  virtual.set(`/scripts/shots/${file}`, JSON.stringify(f.review()))
  if (f.rec) virtual.set(`/scripts/shots/feature-${name}.rec.json`, JSON.stringify(f.rec()))
  const extra = await f.prepare?.(browser, theme) ?? ''
  const p = await browser.page({ width: f.w, height: f.h, scale: 2, init: extra + (typeof f.init === 'function' ? f.init() : f.init ?? '') + init })
  try {
    await p.go(`/scripts/shots/index.html?file=${file}&level=${f.level ?? 'off'}&mode=unified&theme=${theme}&locale=en&color=purple&director=${f.director ?? 'off'}&gh=${f.rec ? 'remote' : ''}&rec=feature-${name}.rec.json${f.query ?? ''}`)
    await p.until(`document.querySelector('.view-line, .card, .file')`, name)
    await fonts(p)
    const tool = tools(p)
    await f.before(p, tool)
    await p.still()
    return await develop(browser, await record(p, tool, f), { ...f, name, theme, out: stage })
  } catch (error) {
    const failed = await p.shot().catch(() => null)
    if (failed) writeFileSync(join(work, 'pics', `failed-${name}-${theme}.png`), failed)
    throw new Error(`${name} (${theme}): ${error.message}`, { cause: error })
  } finally { await p.close() }
}

const browser = await openFilm(work)
try {
  const chrome = await browser.version()
  for (const name of names) {
    mkdirSync(stage)
    for (const theme of ['dark', 'light']) console.log(name, theme, await capture(browser, name, theme))
    writeFileSync(join(stage, 'chrome.txt'), chrome + '\n')
    for (const file of ['commit.txt', 'ffmpeg.txt']) if (existsSync(join(work, file))) copyFileSync(join(work, file), join(stage, file))
    renameSync(stage, join(out, name))
  }
} finally { browser.close() }
