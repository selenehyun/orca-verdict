import { execFile } from 'node:child_process'
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { sleep, virtual } from '../../../../design/marketing/src/browser.mjs'
import { caption, page } from '../../../../design/marketing/src/boards.mjs'

const run = promisify(execFile)
const PANEL = { x: 72, y: 190, w: 1056, h: 557 }, FRAME = 40
const ease = (x) => (x < .5 ? 4 * x ** 3 : 1 - (2 - 2 * x) ** 3 / 2)
const POINTER = '<svg id="pointer" width="30" height="42" viewBox="0 0 20 28" style="position:absolute;left:0;top:0;filter:drop-shadow(0 2px 3px rgb(0 0 0/.45))"><path d="M1.5 1.5v20l4.8-4.5 3.2 7.6 3.6-1.5-3.2-7.4h6.6z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>'

/** What a film's steps use. Points are those of the page, in its own pixels. */
export async function record(p, t, f) {
  const [x, y, width, tall] = await f.view(p, t)
  const k = PANEL.w / width, clip = { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(Math.min(tall ?? 9999, f.tall ?? PANEL.h / k)) }
  // The camera: the middle of what it shows and how wide that is, in the page's pixels. It never leaves the page.
  const W = clip.width, H = clip.height
  const inside = ([x, y]) => x >= clip.x && x < clip.x + W && y >= clip.y && y < clip.y + H
  const frame = ([x, y], w = W) => { w = Math.min(w, W); const h = w * H / W; return [Math.min(Math.max(x, w / 2), W - w / 2), Math.min(Math.max(y, h / 2), H - h / 2), w] }
  let cam = frame([W / 2, H / 2])
  const pics = [], segs = []
  /** What the person reads stays where it is in the picture when the page puts something above it: the camera and the pointer go with it. */
  let was
  const steady = async () => {
    const y = f.anchor && await p.ev(`${f.anchor}?.getBoundingClientRect().y`)
    if (y === undefined || y === null) return
    if (was !== undefined && y !== was && cam[2] < W) { cam = frame([cam[0], cam[1] + y - was], cam[2]); at = [at[0], at[1] + y - was] }
    was = y
  }
  let at = f.start ? [clip.x + clip.width * f.start[0], clip.y + clip.height * f.start[1]] : [clip.x + clip.width * .8, clip.y + clip.height * .8]
  await t.mouse('mouseMoved', at)
  const add = (ms, { to = at, ...more } = {}) => segs.push({ pic: pics.length - 1, from: at, to, cam: [cam, cam], ms, ...more })
  const r = {
    /** The screen as it is now is what shows from here on. */
    snap: async (still = true) => {
      if (still) await p.still()
      if (await p.ev(`[...document.querySelectorAll('kbd, [data-anchor="bar.send"] > .inline-flex')].some((key) => key.checkVisibility())`)) {
        throw new Error('A keyboard shortcut is visible')
      }
      await steady()
      pics.push(await p.shot(clip))
    },
    /** `still`: what a person sees who wants no motion. */
    hold: (ms, still) => add(ms, { still }),
    /** The camera goes to that point and shows `w` pixels of the page around it; without a point, all of it. */
    look: (point, w, ms = 900) => { const next = point ? frame(point, w) : frame([W / 2, H / 2]); add(ms, { cam: [cam, next] }); cam = next },
    glide: async (to, ms = 640) => {
      to = to.slice(0, 2)
      if (!inside(to)) throw new Error(`Pointer target ${to} is outside the shot`)
      add(ms, { to })
      await t.mouse('mouseMoved', [(at[0] + to[0]) / 2, (at[1] + to[1]) / 2]); await t.mouse('mouseMoved', to)
      at = to
    },
    /** A press where the pointer is; `then` waits for what it brings. */
    tap: async (then, times = 1) => {
      add(120, { ring: [0, .4] })
      if (times === 2) { add(120, { ring: [.4, 1] }); add(120, { ring: [0, .4] }) }
      for (let n = 1; n <= times; n++) for (const type of ['mousePressed', 'mouseReleased']) await t.mouse(type, at, { clickCount: n })
      await then?.(); await r.snap()
      add(160, { ring: [.4, 1] })
    },
    /** From one point to another with the button down. */
    drag: async (to, steps, ms) => {
      const from = at
      for (let i = 1; i <= steps; i++) {
        const q = ease(i / steps), next = [from[0] + (to[0] - from[0]) * q, from[1] + (to[1] - from[1]) * q]
        await t.mouse('mouseMoved', next, { button: 'left', buttons: 1 }); await sleep(30)
        await r.snap(false); at = next; add(ms / steps)
      }
    },
  }
  await r.snap()
  const first = at
  await f.steps(p, t, r)
  // Monaco's own word for a reading it gave up as its box closed.
  const errors = p.errors.filter((e) => !e.startsWith('Canceled'))
  if (errors.length) throw new Error(errors.join('\n'))
  // Back to the start: the first picture comes over the last, and the pointer goes to its place.
  segs.push({ pic: pics.length - 1, over: 0, from: at, to: first, cam: [cam, cam], ms: Math.hypot(at[0] - first[0], at[1] - first[1]) > 4 ? 560 : 160 })
  return { pics, segs, clip, k }
}

export async function develop(browser, { pics, segs, clip, k }, { as, name, theme, title, out }) {
  const url = `/film-${name}-${theme}`
  pics.forEach((png, i) => virtual.set(`${url}/${i}.png`, png))
  const box = `left:${PANEL.x}px;top:${PANEL.y}px;width:${PANEL.w}px;height:${clip.height * k}px`
  virtual.set(`${url}.html`, page({ w: 1200, h: 800, html: `${caption(title)}<div class="frag panel" style="${box}"><div id="stage" style="position:absolute;inset:0;transform-origin:0 0">${pics.map((_, i) => `<img src="${url}/${i}.png" style="width:${PANEL.w}px;left:0;top:0;visibility:hidden">`).join('')}</div></div>
    <div style="position:absolute;${box};overflow:hidden"><i id="ring" style="position:absolute;box-sizing:border-box;border:3px solid #4c8dff;border-radius:50%"></i>${POINTER}</div>` }, theme))
  const tab = await browser.page({ width: 1200, height: 800 })
  const frames = []
  let stillAt, still
  try {
    await tab.go(`${url}.html`)
    await tab.until(`document.readyState === 'complete' && [...document.images].every((i) => i.naturalWidth)`, 'film')
    await tab.ev(`Promise.all([document.fonts.ready, ...[...document.images].map((i) => i.decode())]).then(() => {
      const pics = [...document.querySelectorAll('.panel img')], $ = (x) => document.getElementById(x)
      window.show = ({ pic, over, mix, at, ring, zoom: [z, x, y] }) => {
        $('stage').style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + z + ')'
        pics.forEach((e, i) => { e.style.visibility = i === pic || i === over ? 'visible' : 'hidden'; e.style.opacity = i === over && i !== pic ? mix : 1; e.style.zIndex = i === over ? 1 : 0 })
        $('pointer').style.transform = 'translate(' + (at[0] - 2) + 'px,' + (at[1] - 2) + 'px)'
        const s = 14 + 38 * (ring ?? 0)
        Object.assign($('ring').style, { visibility: ring === undefined ? 'hidden' : 'visible', opacity: 1 - (ring ?? 0) * .85, width: s + 'px', height: s + 'px', left: at[0] - s / 2 + 'px', top: at[1] - s / 2 + 'px' })
      }
    })`)
    /** Wider or narrower at an even pace, and the middle goes with it, so what the camera ends on stays the goal of the whole move. */
    const lens = ([a, b], q) => {
      const w = a[2] * (b[2] / a[2]) ** q, way = Math.abs(a[2] - b[2]) > 1 ? (w - a[2]) / (b[2] - a[2]) : q
      return [a[0] + (b[0] - a[0]) * way, a[1] + (b[1] - a[1]) * way, w]
    }
    const place = ([x, y], [cx, cy, w]) => [(x - clip.x - cx) * PANEL.w / w + PANEL.w / 2, (y - clip.y - cy) * PANEL.w / w + clip.height * k / 2]
    const take = async (state, ms, travels = false) => {
      await tab.ev(`show(${JSON.stringify(state)})`)
      const png = await tab.shot()
      if (frames.at(-1)?.png.equals(png)) frames.at(-1).ms += ms
      else frames.push({ png, ms, travels })
    }
    for (const s of segs) {
      const travels = s.cam[0] !== s.cam[1], moves = travels || s.ring || s.over !== undefined || s.from.some((v, i) => v !== s.to[i])
      if (s.still) stillAt = segs.indexOf(s)
      const count = moves ? Math.max(1, Math.round(s.ms / (travels ? 50 : FRAME))) : 1
      for (let i = 1; i <= count; i++) {
        const q = ease(i / count), c = lens(s.cam, q), z = clip.width / c[2]
        const at = place(s.from.map((v, j) => v + (s.to[j] - v) * q), c)
        await take({ pic: s.pic, at: at.map((v) => (travels ? v : Math.round(v))), zoom: [z, PANEL.w / 2 - c[0] * k * z, clip.height * k / 2 - c[1] * k * z], ...(s.ring ? { ring: s.ring[0] + (s.ring[1] - s.ring[0]) * i / count } : {}), ...(s.over !== undefined ? { over: s.over, mix: Math.min(1, i / 4) } : {}) }, s.ms / count, travels || (s.over !== undefined && i < 4))
        if (stillAt === segs.indexOf(s)) still = frames.at(-1).png
      }
    }
  } finally { await tab.close() }
  for (const x of frames) x.ms = Math.round(x.ms / 10) * 10
  const at = (kind) => join(out, `${as}${kind}-${theme}`), file = at('')
  writeFileSync(`${at('-still')}.png`, still ?? frames[0].png)
  await Promise.all([pack(frames, `${file}.webp`), gif(frames, `${file}.gif`)])
  const seconds = frames.reduce((sum, x) => sum + x.ms, 0) / 1000
  return `${seconds.toFixed(1)} s, ${frames.length} frames, webp ${Math.round(statSync(`${file}.webp`).size / 1000)} KB, gif ${Math.round(statSync(`${file}.gif`).size / 1000)} KB`
}
/** What rests is lossless. While the camera travels nothing can be read, so those frames are lossy. */
async function pack(frames, file) {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-webp-'))
  try {
    const args = frames.flatMap(({ png, ms, travels }, i) => { const f = join(dir, `${i}.png`); writeFileSync(f, png); return ['-d', String(ms), ...(travels ? ['-lossy', '-q', '28'] : ['-lossless']), '-m', '4', f] })
    await run('img2webp', ['-loop', '0', '-min_size', ...args, '-o', file])
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
/** One palette for all frames, so only what moves is written again. The pointer goes at half the frames. In a process of its own: the other tabs go on. */
async function gif(frames, file) {
  const dir = mkdtempSync(join(tmpdir(), 'verdict-gif-')), env = { ...process.env, MAGICK_THREAD_LIMIT: '2' }
  try {
    const few = []
    // A little smaller than the webp, and the camera at half its frames: a gif keeps every one of those whole.
    const size = ['-resize', '900x']
    for (const x of frames) few.length && few.at(-1).ms < 80 && x.ms <= 50 ? Object.assign(few.at(-1), { png: x.png, ms: few.at(-1).ms + x.ms }) : few.push({ ...x })
    const files = few.map(({ png }, i) => { const f = join(dir, `${i}.png`); writeFileSync(f, png); return f }), palette = join(dir, 'palette.png')
    await run('convert', [...files.filter((_, i) => few[i].ms > 200 || i % 8 === 0), '-append', ...size, '+dither', '-colors', '128', '-unique-colors', palette], { env })
    await run('convert', ['-loop', '0', ...files.flatMap((f, i) => ['-delay', String(few[i].ms / 10), f]), ...size, '+dither', '-remap', palette, '-layers', 'OptimizeFrame', '-layers', 'OptimizeTransparency', file], { env })
  } finally { rmSync(dir, { recursive: true, force: true }) }
}
