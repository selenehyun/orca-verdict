// What film.js draws at t, without a browser: every drawImage in canvas px. node trace.mjs <seconds>…
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
const film = join(import.meta.dirname, 'film'), calls = []
const el = (id) => ({ id, style: {}, textContent: '', offsetTop: 0, getBoundingClientRect() { return { width: this.id === '#root' ? 1920 : 300 } }, querySelectorAll: () => [], getContext: () => c })
const c = new Proxy({ drawImage: (i, ...a) => { calls.push([i.file, ...a.map((x) => typeof x === 'number' ? +x.toFixed(2) : x)]) }, getImageData: () => ({ data: [0, 0, 0, 0] }) }, { get: (o, k) => o[k] ?? (() => {}), set: () => true })
class Image { async decode() {} }
globalThis.window = { addEventListener() {} }
new Function('window', readFileSync(film + '/marks.js', 'utf8') + ';' + readFileSync(film + '/scenes.js', 'utf8'))(window)
const size = new Map(Object.values(window.MARKS).flatMap((m) => m.pics ?? [m]).map((p) => ['assets/' + p.file, p]))
globalThis.Image = Image; globalThis.createImageBitmap = async (i) => { const p = size.get(i.src); return { file: p.file, width: Math.round(p.w * p.s), height: Math.round(p.h * p.s) } }
globalThis.document = { querySelector: el, querySelectorAll: () => Array.from({ length: 7 }, el), createElement: el, fonts: { load: async () => 1 } }
new Function('window', readFileSync(film + '/film.js', 'utf8'))(window)
await window.__film.ready
for (let i = 0; i <= 2400; i++) { try { window.__film.draw(i / 60) } catch (e) { console.log('FAILS at', i / 60, e.message); process.exitCode = 1 } }
console.log('2401 frames drawn')
for (const t of process.argv.slice(2)) { calls.length = 0; window.__film.draw(+t); console.log(t, calls.length); for (const x of calls) console.log('  ', x.join(' ')) }
