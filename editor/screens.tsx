/** @jsxImportSource ../vendor/react */
// Before and after pictures: of a changed picture file under its own header, and of a UI file's changed snapshots behind the button in
// its header (src/screens.ts). Both sides are read when the box comes near the screen; its height is fixed, so what arrives moves nothing.
import { fileStatus, type Review, type ReviewFile } from '../src/format'
import { locale, t } from '../src/i18n'
import { type Area, changedAreas, isPicture, pastRoom, type PictureChange, pictureChange, type Screen, screensOf, sizeChange } from '../src/screens'
import type { CSSProperties } from '../vendor/react/react.js'
import { closeWide, wideScreens } from './conversation'
import { Radios } from './cursor/settings'
import { h, sections } from './diff'
import { announce, decoded, lessMotion, LONG } from './github'
import { Icon } from './icons'
import { lookForStories, madeErrors, madeKeys, madeOf, MakeScreens, projectOf, unstable } from './make-screens'
import { diffEl, foldFile, keepScreenHighlight, keepScreens, openFileSection, prefs, render, review } from './main'
import { whole } from './pending'
import { touchTip } from './tip'
import { Btn, drawIn, Own } from './ui'
import { whereOf } from './walk'

const VIEWS = ['side', 'swipe'] as const
export type ScreensState = { open?: boolean; /** The path of the picture shown; a new head can put others before it. */ shot?: string; view?: (typeof VIEWS)[number] }
type Side = 'base' | 'head'
type Got = { img?: HTMLImageElement; /** What was read, where `img` is not just that. */ data?: string; /** It has more frames than the first. */ moves?: true; /** When its read began. */ since?: number; state: 'reading' | 'shown' | 'failed' | 'never' }
const dataOf = (x: Got) => x.data ?? x.img?.src

let known: { files: Review['files']; own: Set<string>; of: Map<string, Screen[]> } | undefined
function knownOf(r: Review) {
  if (known?.files !== r.files) {
    const of = screensOf(r.files)
    known = { files: r.files, own: new Set(r.files.filter(isPicture).map((f) => f.path)), of }
    for (const path of changes.keys()) if (!known.own.has(path)) changes.delete(path)
    lookForStories(r, r.files.filter((f) => !of.has(f.path)))
  }
  return known
}
/** The snapshot pictures of a UI file in the review, else those made for it. */
const screensFor = (r: Review, path: string) => knownOf(r).of.get(path) ?? madeOf(path)
const isOwn = (r: Review, path: string) => !!(r.repo || r.github) && knownOf(r).own.has(path)
/** Whether the file has its box open: a picture always, a UI file by its button. */
export const screensShown = (r: Review, path: string) => isOwn(r, path) || (!!prefs.screens?.[path]?.open && !!(screensFor(r, path) ?? projectOf(path)))

/** Both sides by where they are read, the last used 40. */
const pictures = new Map<string, Got>()
/** What a picture file's two sides were when its box read them, and the keys they were read by. Without `change`, one of them can't be read here. */
const changes = new Map<string, { pair: string; change?: PictureChange }>()
/** What the box of a picture file found: `never` when it can't tell, undefined for a file with no box. It reads nothing. */
export function pictureOf(r: Review, file: ReviewFile): PictureChange | 'reading' | 'never' | undefined {
  if (!isOwn(r, file.path)) return
  const keys = keysOf(r, file.path, file)
  if (changes.get(file.path)?.pair !== keys.join()) { // another head; what is kept of this one tells at once
    changes.delete(file.path)
    weigh(file.path, keys)
  }
  const got = changes.get(file.path)
  return got ? got.change ?? 'never' : 'reading'
}
function weigh(path: string, keys: (string | undefined)[]) {
  const sides = keys.map((key) => (key ? pictures.get(key) : undefined))
  const [before, after] = sides.map((x) => x && dataOf(x))
  const lost = sides.some((x) => x?.state === 'never' && !dataOf(x)) // whatever comes of the other side
  if (!lost && (keys[0] && !before || keys[1] && !after)) return
  changes.set(path, { pair: keys.join(), ...(lost ? {} : { change: pictureChange(before, after) }) })
}
/** What changed between two of them. */
type Compared = { n: number; areas?: (Area & { thin?: boolean })[]; first?: number; frames?: boolean }
type Painted = Compared & { paint?: Blob; shade?: Blob; size?: [number, number]; ms: number }
const compared = new Map<string, Compared | 'failed'>()
const masks = new Map<string, { paint: string; shade: string; size: [number, number] }>()
const failedMasks = new Set<string>()
const jobs = new Map<string, { pair: string; stop: AbortController; r: Review }>()
const orders = new Map<string, { key: string; list: Screen[]; first: string; settled?: string }>()
let turn = Promise.resolve()
/** Where the line of Swipe is, in per cent, by file. */
const splits = new Map<string, number>()
/** At most as many characters of pictures as comments keep (github.ts). */
const MOST_CHARS = 64 * 1024 * 1024
/** A read that is over sooner says nothing. */
const LATE_MS = 200
const late = (all: (Got | undefined)[]) => all.some((x) => x?.state === 'reading' && !!x.since && Date.now() - x.since >= LATE_MS)
/** The file whose button was pressed last: what arrives for it is said. */
let pressed = ''

const place = (r: Review, side: Side, path: string, file?: ReviewFile) => {
  const status = file && fileStatus(file)
  if (status === (side === 'head' ? 'deleted' : 'added') || (side === 'base' && status === 'untracked')) return
  return whereOf(side, path, r, file).where
}
const keysOf = (r: Review, path: string, file = r.files.find((f) => f.path === path)) => madeKeys(path) ?? (['base', 'head'] as const).map((side) => {
  const where = place(r, side, path, file)
  return where && JSON.stringify(where)
})
let due = 0
const drawSoon = () => { due ||= requestAnimationFrame(() => ((due = 0), render())) }

function stopReading(path: string) {
  jobs.get(path)?.stop.abort()
  jobs.delete(path)
}
function inTurn(fn: () => Promise<void>) {
  const pending = turn.then(fn)
  turn = pending.catch((e) => console.warn('pictures not read', e))
  return turn
}
async function near(path: string, el: HTMLElement) {
  const r = review
  const shown = r && now(r, path)
  if (!r || !shown) return
  const keys = keysOf(r, shown.shot.path)
  const pair = keys.join()
  if (jobs.get(path)?.pair === pair) return
  stopReading(path)
  const stop = new AbortController()
  const { signal } = stop
  jobs.set(path, { pair, stop, r })
  const alive = () => !signal.aborted && r === review && [...boxes.values()].some((box) => box.path === path && box.pair === pair && withinReach(box.el))
  try {
    await inTurn(async () => {
      if (!alive()) return
      await Promise.all(keys.map((key) => key && read(key, true, signal)))
      if (!alive()) return
      weigh(shown.shot.path, keys)
      if (!unstable(shown.shot.path) && !madeErrors(shown.shot.path)) {
        const box = [...boxes.values()].find((box) => box.path === path && box.pair === pair && box.el.isConnected && !box.el.closest('[inert], [hidden]'))
        const current = box?.el ?? el
        const slot = current.querySelector('.screens-shot')
        await compare(keys, prefs.screens?.[path]?.view === 'swipe' ? undefined : [slot?.clientWidth || current.clientWidth / 2, current.closest('.wide') ? 0 : slot?.clientHeight || 300], signal)
      }
    })
    if (!alive()) return
    for (const shot of shown.list) {
      if (unstable(shot.path) || madeErrors(shot.path)) continue
      const other = keysOf(r, shot.path)
      if (other.some((key) => !key) || compared.has(other.join())) continue
      await inTurn(async () => {
        if (!alive() || compared.has(other.join())) return
        await Promise.all(other.map((key) => key && read(key, false, signal)))
        if (alive()) await compare(other, undefined, signal)
      })
      if (!alive()) return
    }
  } finally {
    if (jobs.get(path)?.stop === stop) jobs.delete(path)
  }
}
async function read(key: string, visible: boolean, signal: AbortSignal) {
  const was = pictures.get(key)
  if (was && (was.img || !visible || was.state !== 'shown')) {
    pictures.delete(key)
    pictures.set(key, was)
    return
  }
  const { ref, path, github, made, name } = JSON.parse(key) as NonNullable<ReturnType<typeof place>> & { made?: string; name: string }
  pictures.set(key, { state: 'reading', since: Date.now() })
  setTimeout(() => { if (pictures.get(key)?.state === 'reading') drawSoon() }, LATE_MS)
  const options = { ...LONG, signal }
  const { data, moves, never }: { data?: string; moves?: true; never?: true } = was ?? await (made ? whole('screens.picture', { key: made, name }, options) : whole('file.picture', { ref, path, ...(github ? { github } : {}) }, options)).catch(() => ({}))
  if (signal.aborted) { pictures.delete(key); return }
  let img = data && visible ? await decoded(data) : null
  if (img && moves && lessMotion()) { // its first frame
    const still = h('canvas', { width: String(img.naturalWidth), height: String(img.naturalHeight) })
    still.getContext('2d')!.drawImage(img, 0, 0)
    img = await decoded(still.toDataURL())
  }
  if (signal.aborted) { pictures.delete(key); return }
  const read = data && img?.src !== data ? { data } : {}
  pictures.set(key, img || (data && !visible) ? { state: 'shown', img: img ?? undefined, ...read, moves } : { state: data || never ? 'never' : 'failed', ...read })
  const newest = [...pictures].reverse()
  for (const i of pastRoom(newest.map(([, x]) => x), MOST_CHARS)) if (newest[i]![1].state !== 'reading') pictures.delete(newest[i]![0])
  drawSoon()
}

function maskSize(width: number, height: number, layout: [number, number]): [number, number] {
  const scale = Math.min(1, layout[0] / width, layout[1] && height <= width * 2 ? layout[1] / height : 1, Math.sqrt(2_000_000 / (width * height)))
  return [Math.max(1, Math.floor(width * scale)), Math.max(1, Math.floor(height * scale))]
}
/** The worker's whole text, with its helpers put in: it can import nothing. */
function serve(find: typeof changedAreas, sizeOf: typeof maskSize) {
  self.onmessage = async ({ data: [left, right, layout] }: MessageEvent<[string, string, [number, number]?]>) => {
    const start = performance.now()
    const opened: ImageBitmap[] = []
    const open = async (data: string) => {
      const image = await createImageBitmap(await (await fetch(data)).blob())
      opened.push(image)
      if (image.width * image.height > 50_000_000) throw new Error('image too large')
      return image
    }
    let areas: (Area & { thin?: boolean })[], first: number | undefined
    let mw = 0, mh = 0, width = 0, height = 0
    let flags: Uint8Array | undefined
    try {
      const a = await open(left), b = await open(right)
      width = Math.max(a.width, b.width)
      height = Math.max(a.height, b.height)
      const common = Math.min(a.width, b.width)
      const strip = Math.min(a.height, b.height, 260, Math.max(5, Math.floor(1_000_000 / common)))
      const rows = (image: ImageBitmap) => {
        const pen = new OffscreenCanvas(common, strip).getContext('2d', { willReadFrequently: true })!
        return (y: number, n: number) => (pen.clearRect(0, 0, common, strip), pen.drawImage(image, 0, -y), pen.getImageData(0, 0, common, n).data)
      }
      const [before, after] = [rows(a), rows(b)]
      if (layout) try {
        ;[mw, mh] = sizeOf(width, height, layout)
        flags = new Uint8Array(mw * mh)
      } catch {
        // The comparison can still run without paint.
      }
      areas = find([a.width, a.height], [b.width, b.height], (y, n) => [before(y, n), after(y, n)], (x, y) => {
        first ??= y
        if (flags) flags[Math.floor(y * mh / height) * mw + Math.floor(x * mw / width)] = 1
      })
    } catch {
      ;(self as unknown as Worker).postMessage(null)
      return
    } finally {
      opened.forEach((image) => image.close())
    }
    let paint: Blob | undefined, shade: Blob | undefined
    if (flags && areas.length) try {
      const canvas = new OffscreenCanvas(mw, mh)
      const pen = canvas.getContext('2d')!
      // The before image keeps its colors inside whole changed regions.
      pen.fillStyle = 'rgba(0,0,0,.65)'
      pen.fillRect(0, 0, mw, mh)
      const pixels = pen.createImageData(mw, mh)
      for (let i = 0; i < flags.length; i++) pixels.data[i * 4 + 3] = 166
      for (const area of areas) {
        const x1 = Math.floor(area.x * mw / width), x2 = Math.ceil((area.x + area.width) * mw / width)
        const y1 = Math.floor(area.y * mh / height), y2 = Math.ceil((area.y + area.height) * mh / height)
        pen.clearRect(x1, y1, x2 - x1, y2 - y1)
        const columns = new Uint32Array(x2 - x1)
        let widest = 0, tallest = 0
        for (let y = y1; y < y2; y++) {
          let across = 0
          for (let x = x1; x < x2; x++) if (flags[y * mw + x]) {
            across++
            const column = x - x1
            columns[column] = columns[column]! + 1
            tallest = Math.max(tallest, columns[column]!)
          }
          widest = Math.max(widest, across)
        }
        const thin = area.thin = Math.min(widest, tallest) <= 2
        for (let y = y1; y < y2; y++) for (let x = x1; x < x2; x++) {
          const p = y * mw + x, i = p * 4
          if (flags[p]) {
            pixels.data[i] = 60
            pixels.data[i + 1] = 255
            pixels.data[i + 2] = 110
            pixels.data[i + 3] = thin ? 255 : Math.min(46, pixels.data[i + 3]!)
          } else if (!thin) pixels.data[i + 3] = 24
        }
      }
      shade = await canvas.convertToBlob()
      pen.putImageData(pixels, 0, 0)
      paint = await canvas.convertToBlob()
    } catch {
      shade = undefined
    }
    ;(self as unknown as Worker).postMessage({ n: areas.length, ...(layout ? { areas, first, size: [mw, mh] } : {}), paint, shade, ms: performance.now() - start } satisfies Painted)
  }
}
function releaseMask(pair: string) {
  const mask = masks.get(pair)
  if (!mask) return
  URL.revokeObjectURL(mask.paint)
  URL.revokeObjectURL(mask.shade)
  masks.delete(pair)
  for (const { el, pair: current } of boxes.values()) if (current === pair)
    for (const node of el.querySelectorAll<HTMLElement>('.screens-paint')) node.style.removeProperty('--paint')
  drawSoon()
}
async function compare(keys: (string | undefined)[], layout: [number, number] | undefined, signal: AbortSignal) {
  if (keys.some((key) => !key) || signal.aborted) return
  const [a, b] = keys.map((key) => pictures.get(key!))
  const pair = keys.join()
  const known = compared.get(pair)
  const have = masks.get(pair)
  const want = layout && a?.img && b?.img && maskSize(Math.max(a.img.naturalWidth, b.img.naturalWidth), Math.max(a.img.naturalHeight, b.img.naturalHeight), layout)
  if (known === 'failed' || (known && (!known.n || !layout || failedMasks.has(pair) || (have && want?.every((n, i) => n === have.size[i]))))) return
  const [left, right] = [a && dataOf(a), b && dataOf(b)]
  let result: Compared | 'failed' = known ?? 'failed'
  if (a?.state === 'shown' && b?.state === 'shown' && left?.startsWith('data:image/') && right?.startsWith('data:image/')) {
    if (left === right) result = { n: 0, frames: a.moves || b.moves }
    else {
      // `__name`: what a compiler may put around a function in it.
      const url = URL.createObjectURL(new Blob([`const __name = (f) => f; (${serve})(${changedAreas},${maskSize})`], { type: 'text/javascript' }))
      let worker: Worker | undefined
      let cleanup: (() => void) | undefined
      try {
        const got = await new Promise<Painted | null>((ok, no) => {
          worker = new Worker(url)
          const cancel = () => ok(null)
          cleanup = () => signal.removeEventListener('abort', cancel)
          signal.addEventListener('abort', cancel, { once: true })
          worker.onmessage = (e) => ok(e.data as Painted | null)
          worker.onerror = no
          worker.postMessage([left, right, layout])
        })
        if (signal.aborted) return
        if (got) {
          const { n, areas, first, paint, shade, size } = got
          result = { n, areas, first, frames: a.moves || b.moves }
          if (paint && shade && size) {
            releaseMask(pair)
            masks.set(pair, { paint: URL.createObjectURL(paint), shade: URL.createObjectURL(shade), size })
          }
        }
      } catch (e) {
        console.warn('pictures not compared', e)
      } finally {
        cleanup?.()
        worker?.terminate()
        URL.revokeObjectURL(url)
      }
    }
  }
  if (signal.aborted) return
  if (layout && typeof result === 'object' && result.n && masks.get(pair) === have) {
    releaseMask(pair)
    failedMasks.add(pair)
  }
  compared.set(pair, result)
  if (compared.size > 512) compared.delete(compared.keys().next().value!)
  const shown = pressed && review ? now(review, pressed) : undefined
  if (shown && review && keysOf(review, shown.shot.path).join() === pair)
    announce([shown.title, positionOf(shown.at, shown.list.length), areasText(result), screenCount(shown.ranks)].filter(Boolean).join(', '))
  drawSoon()
}
const areasText = (got: ReturnType<typeof compared.get>) =>
  typeof got === 'object' ? (got.n ? t('screens.areas', { n: got.n }) : t(got.frames ? 'screens.same.frames' : 'screens.same')) : got === 'failed' ? t('screens.uncompared') : undefined
const positionOf = (index: number, total: number) => t('screens.position', { n: index + 1, total })
function screenCount(ranks: number[]) {
  const count = (rank: number) => ranks.filter((item) => item === rank).length
  return [t('screens.countChanged', { n: count(0) }), t('screens.countSame', { n: count(3) }), count(2) && t('screens.countUnstable', { n: count(2) }), count(4) && t('screens.countFailed', { n: count(4) })].filter(Boolean).join(' · ')
}

/** The picture the box of `path` shows now. */
function now(r: Review, path: string) {
  const found = isOwn(r, path) ? [{ path, name: '' }] : screensFor(r, path)
  if (!found) return
  const rank = (x: Screen) => {
    if (madeErrors(x.path)) return 4 // its missing side is no new or deleted story
    const keys = keysOf(r, x.path)
    if (keys.some((key) => !key)) return 1
    if (unstable(x.path)) return 2
    const result = compared.get(keys.join())
    return typeof result === 'object' ? result.n ? 0 : 3 : result === 'failed' ? 4 : 5
  }
  const key = JSON.stringify(found.map((shot) => [shot, keysOf(r, shot.path)]))
  let order = orders.get(path)
  if (order?.key !== key) {
    orders.set(path, order = { key, list: found, first: found[0]!.path })
  }
  const ranksInCommit = found.map(rank)
  const settled = ranksInCommit.join()
  if (!ranksInCommit.includes(5) && settled !== order.settled) {
    order.list = [...found].sort((a, b) => rank(a) - rank(b))
    order.settled = settled
  }
  const list = order.list
  const ranks = list.map(rank)
  const chosen = list.findIndex((x) => x.path === prefs.screens?.[path]?.shot)
  const at = chosen < 0 ? Math.max(0, list.findIndex((x) => x.path === order.first)) : chosen
  const file = path.slice(path.lastIndexOf('/') + 1)
  const { name } = list[at]!
  return { list, at, ranks, shot: list[at]!, title: name ? `${file.replace(/\.\w+$/, '')} / ${name}` : file }
}

const nearby = new Set<Element>()
function withinReach(el: HTMLElement) {
  if (!nearby.has(el) || !el.isConnected || el.closest('[inert], [hidden]')) return false
  const { top, bottom } = el.getBoundingClientRect()
  return bottom >= -400 && top <= innerHeight + 400
}
const seen = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (isIntersecting && target.isConnected) nearby.add(target)
    else nearby.delete(target)
  }
  syncScreens()
}, { rootMargin: '400px', scrollMargin: '400px' })
const resized = new ResizeObserver(syncScreens)
document.addEventListener('scroll', syncScreens, true)
const boxes = new Map<string, { el: HTMLElement; sig: string; pair?: string; path?: string }>()
let checking = 0
export function syncScreens() {
  checking ||= requestAnimationFrame(() => {
    checking = 0
    const active = new Map<string, { el: HTMLElement; pair?: string }>()
    for (const [id, box] of boxes) {
      if (!box.el.isConnected) {
        seen.unobserve(box.el)
        resized.unobserve(box.el)
        nearby.delete(box.el)
        boxes.delete(id)
      } else if (box.path && withinReach(box.el)) active.set(box.path, box)
    }
    for (const [path, job] of jobs) if (active.get(path)?.pair !== job.pair || job.r !== review) stopReading(path)
    const showing = new Set([...active].flatMap(([path, box]) => prefs.screens?.[path]?.view !== 'swipe' ? [box.pair] : []))
    for (const pair of masks.keys()) if (!showing.has(pair)) releaseMask(pair)
    for (const pair of failedMasks) if (!showing.has(pair)) failedMasks.delete(pair)
    for (const [path, { el }] of active) void near(path, el)
  })
}
/** The box while there are no pictures yet. */
function makeEl(path: string) {
  const el = boxes.get(path)?.el.classList.contains('making') ? boxes.get(path)!.el : h('div', { class: 'screens making', role: 'group', 'aria-label': t('make.title') })
  boxes.set(path, { el, sig: 'making' })
  drawIn(el, <MakeScreens path={path} />)
  return el
}
/** The box of a file, one element for as long as it shows the same; `wide`: the one at full width. */
export function screensEl(path: string, wide = false): HTMLElement | undefined {
  const r = review
  const shown = r && now(r, path)
  if (!shown && projectOf(path)) return makeEl(path)
  if (!shown) return
  const keys = keysOf(r, shown.shot.path)
  const pair = keys.join()
  const id = `${wide ? 'wide.' : ''}${path}`
  const sig = JSON.stringify([keys, keys.map((key) => key && [pictures.get(key)?.state, !!pictures.get(key)?.img, late([pictures.get(key)])]), madeErrors(shown.shot.path), changes.get(shown.shot.path), locale(), compared.get(pair), masks.get(pair), shown.list, shown.ranks, shown.at, prefs.screens?.[path], r.github?.baseRef ?? r.repo?.base])
  const old = boxes.get(id)
  if (old?.sig === sig) return old.el
  const el = h('div', { class: 'screens', role: 'group', 'aria-label': [shown.title, unstable(shown.shot.path) ? t('make.unstable') : areasText(compared.get(pair))].filter(Boolean).join(', '), 'data-shot': shown.shot.path, 'data-owner': path })
  const scroll = old?.pair === pair ? old?.el.querySelector('.screens-crop')?.scrollTop : undefined
  drawIn(el, <Screens r={r} path={path} {...shown} keys={keys} wide={wide} scroll={scroll} />)
  boxes.set(id, { el, sig, pair, path })
  if (old) {
    seen.unobserve(old.el)
    resized.unobserve(old.el)
    if (nearby.delete(old.el)) nearby.add(el)
  }
  seen.observe(el)
  resized.observe(el)
  return el
}

function Screens({ r, path, list, at, ranks, title, keys, wide, scroll }: NonNullable<ReturnType<typeof now>> & { r: Review; path: string; keys: (string | undefined)[]; wide: boolean; scroll?: number }) {
  const id = (name: string) => `screens.${wide ? 'full.' : ''}${name}:${path}`
  const [before, after] = keys.map((key) => {
    if (!key) return
    const got = pictures.get(key)
    return got && (got.state !== 'shown' || got.img) ? got : { state: 'reading' as const }
  })
  const shaky = unstable(list[at]!.path)
  const errors = madeErrors(list[at]!.path)
  const both = !!before && !!after && !shaky && !errors
  const canChoose = both && [before, after].every((x) => x?.img || x?.state === 'reading')
  const view = both && prefs.screens?.[path]?.view === 'swipe' ? 'swipe' : 'side'
  const areas = compared.get(keys.join())
  const paint = masks.get(keys.join())
  const on = (side: Side) => prefs.screenHighlight?.[side] !== false
  const count = screenCount(ranks)
  const position = (index: number) => positionOf(index, list.length)
  const [W, H] = [Math.max(1, before?.img?.naturalWidth ?? 0, after?.img?.naturalWidth ?? 0), Math.max(1, before?.img?.naturalHeight ?? 0, after?.img?.naturalHeight ?? 0)]
  const put = (next: ScreensState) => {
    pressed = path
    keepScreens(path, next)
    render()
  }
  const go = (to: number) => {
    stopReading(path)
    failedMasks.delete(keys.join())
    put({ shot: list[to]!.path })
    announce([now(r, path)!.title, position(to), areasText(compared.get(keysOf(r, list[to]!.path).join())), count].filter(Boolean).join(', '))
  }
  const base = r.github?.baseRef ?? r.repo?.base
  const change = list[at]!.path === path ? changes.get(path)?.change : undefined
  const sideName = (side: Side) => side === 'base' ? t('screens.before') : t('screens.after')
  const size = (x?: Got) => x?.img && <span className="gh-hint">{`${x.img.naturalWidth} × ${x.img.naturalHeight}`}</span>
  const image = (x: Got, side: Side) => <Own el={Object.assign(x.img!.cloneNode() as HTMLImageElement, { alt: `${title}, ${sideName(side)}`, style: `width: ${(x.img!.naturalWidth / W) * 100}%; height: ${(x.img!.naturalHeight / H) * 100}%` })} />
  /** What stands where a picture is not there yet, or never will be. */
  const without = (all: (Got | undefined)[]) => {
    const bad = all.find((x) => x && x.state !== 'shown' && x.state !== 'reading')
    if (bad?.state === 'never') return <p className="gh-hint">{t('screens.never')}</p>
    if (bad) return <p role="alert">{t('screens.failed')}{' '}<Btn className="btn sm" data-anchor={id('retry')} onClick={() => {
      for (const key of keys) if (key && pictures.get(key)?.state === 'failed') pictures.delete(key)
      compared.delete(keys.join())
      stopReading(path)
      put({ shot: list[at]!.path })
    }}>{t('gh.retry')}</Btn></p>
    if (all.some((x) => x?.state === 'reading')) return <p className="gh-hint">{late(all) && t('screens.reading')}</p>
  }
  const frame = { '--w': `${W}px`, '--ratio': W / H } as CSSProperties
  const first = typeof areas === 'object' ? areas.first : undefined
  const crop = view === 'side' && first != null && H > W * 2
  const moveToFirst = (el: HTMLDivElement | null) => {
    if (el && crop) requestAnimationFrame(() => {
      if (el.isConnected) el.scrollTop = scroll ?? first * el.clientWidth / W - el.clientHeight / 4
    })
  }
  const drawFrame = (x: Got, side: Side) => {
    const mask = side === 'base' ? paint?.shade : paint?.paint
    return <div className="screens-frame" data-emphasis={String(on(side))} style={frame}>
      {image(x, side)}
      {mask && <span className="screens-paint" aria-hidden="true" style={{ '--paint': `url(${mask})` } as CSSProperties} />}
      {mask && side === 'head' && typeof areas === 'object' && areas.areas?.filter((area) => area.thin).map((area) => <i key={area.y * W + area.x} className="screens-pixel-guide" aria-hidden="true" style={{ top: `${area.y / H * 100}%` }} />)}
    </div>
  }
  const one = (x: Got | undefined, side: Side) => (x || errors?.[side]) && <figure data-picture-side={side}>
    <figcaption className="screens-caption"><span>{sideName(side)}{side === 'base' && base ? ` · ${base}` : ''}</span><span className="screens-caption-tools">{size(x)}
      {both && paint && <Btn className="btn sm screens-switch" type="button" role="switch" aria-label={t(`screens.highlight.${side}`)} aria-checked={on(side)} data-anchor={id(`highlight.${side}`)} onClick={() => {
        const next = !on(side)
        keepScreenHighlight(side, next)
        for (const { el } of boxes.values()) for (const figure of el.querySelectorAll(`[data-picture-side="${side}"]`)) {
          figure.querySelector('[role="switch"]')?.setAttribute('aria-checked', String(next))
          figure.querySelector('.screens-frame')?.setAttribute('data-emphasis', String(next))
        }
      }}>{t('screens.emphasis')}<i aria-hidden="true" /></Btn>}
    </span></figcaption>
    <div className={`screens-shot${crop ? ' screens-crop' : ''}`} ref={moveToFirst} tabIndex={crop ? 0 : undefined} aria-label={crop ? sideName(side) : undefined} onScroll={crop ? (e) => {
      const other = e.currentTarget.closest('.screens-pair')?.querySelector<HTMLDivElement>(`figure:${side === 'base' ? 'last' : 'first'}-child .screens-crop`)
      if (other && other.scrollTop !== e.currentTarget.scrollTop) other.scrollTop = e.currentTarget.scrollTop
    } : undefined}>
      {errors?.[side] && <p role="alert">{t('screens.failed')}</p>}
      {x && (without([x]) ?? drawFrame(x, side))}
    </div>
  </figure>
  const split = splits.get(path) ?? 50
  return <>
    <div className="screens-head screens-compare">
      <span className="screens-name"><b title={title} tabIndex={0} onPointerUp={touchTip}>{title}</b>{change && !change.same && <span className="gh-hint screens-size">{sizeChange(change)}</span>}<span className="gh-hint" title={shaky ? t('make.unstableTitle') : areasText(areas)}>{shaky ? t('make.unstable') : areasText(areas)}</span></span>
      {canChoose && <Radios className="segmented" label={t('screens.views')} values={VIEWS} chosen={() => view} choose={(v) => put({ view: v })} item={(v) => ({ className: 'seg', children: t(`screens.view.${v}`), ...{ 'data-anchor': id(v) } })} />}
      {list.length > 1 && <span className="screens-step">
        <Btn className="btn icon" aria-label={t('screens.previous')} aria-description={`${position(at)} · ${count}`} title={t('screens.previous')} data-anchor={id('previous')} onClick={() => go((at + list.length - 1) % list.length)}><Icon name="left" size={14} /></Btn>
        <span className="screens-position gh-hint" title={count}>{at + 1} / {list.length}</span>
        <Btn className="btn icon" aria-label={t('screens.next')} aria-description={`${position(at)} · ${count}`} title={t('screens.next')} data-anchor={id('next')} onClick={() => go((at + 1) % list.length)}><Icon name="right" size={14} /></Btn>
      </span>}
      {wide ? <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), render())}><kbd>Esc</kbd>{` ${t('gh.backToCode')}`}</Btn>
        : <Btn className="btn" aria-label={`${t('gh.wide')}, ${title}`} data-anchor={`screens.wide:${path}`} onClick={() => (wideScreens(path), render())}>{t('gh.wide')}</Btn>}
    </div>
    {view === 'side' ? <div className={`screens-pair${(before || errors?.base) && (after || errors?.head) ? '' : ' alone'}`}>
      {one(before, 'base')}{one(after, 'head')}
      {!errors && !(before && after) && <p className="gh-hint">{t(after ? 'screens.added' : 'screens.deleted')}</p>}
    </div> : <figure>
      <figcaption><span>{sideName('base')} {size(before)}</span><span>{sideName('head')} {size(after)}</span></figcaption>
      <div className="screens-shot">{without([before, after]) ?? <div className="screens-frame swipe" style={{ ...frame, '--split': split / 100 } as CSSProperties}>
          <div>{image(before!, 'base')}</div><div>{image(after!, 'head')}</div>
          <span className="swipe-ornament" aria-hidden="true">
            <span className="swipe-grip">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M6.3 3.3a.75.75 0 0 1 0 1.1L2.7 8l3.6 3.6a.75.75 0 1 1-1.1 1.1L1.1 8.5a.75.75 0 0 1 0-1l4.1-4.2a.75.75 0 0 1 1.1 0Zm3.4 0a.75.75 0 0 1 1.1 0l4.1 4.2a.75.75 0 0 1 0 1l-4.1 4.2a.75.75 0 1 1-1.1-1.1L13.3 8 9.7 4.4a.75.75 0 0 1 0-1.1Z" /></svg>
            </span>
            <span className="swipe-label">{sideName('base')}</span>
            <span className="swipe-label">{sideName('head')}</span>
          </span>
          <input type="range" aria-label={t('screens.split')} data-anchor={id('split')} defaultValue={split} onInput={(e) => {
            const to = e.currentTarget.valueAsNumber
            splits.set(path, to)
            e.currentTarget.parentElement!.style.setProperty('--split', String(to / 100))
          }} />
        </div>}</div>
    </figure>}
  </>
}

/** In the header of a UI file whose snapshots changed, or that has a story to make them from. */
export function ScreensButton({ r, path, collapsed }: { r: Review; path: string; collapsed: boolean }) {
  const n = screensFor(r, path)?.length
  const making = n ? undefined : projectOf(path)?.making.state
  const open = !collapsed && screensShown(r, path)
  return (!!n || !!making) && <button type="button" className="btn" aria-expanded={open} title={t(n ? 'screens.title' : 'make.title')} data-anchor={`screens:${path}`} onClick={() => {
    const s = sections.get(path)!
    const edge = () => s.head.getBoundingClientRect().bottom
    const [code, start, stuck] = [s.track.getBoundingClientRect().top, s.section.getBoundingClientRect().top, s.top.getBoundingClientRect().top < edge() - 1]
    pressed = open ? '' : path
    if (open) stopReading(path)
    keepScreens(path, { open: !open })
    if (collapsed) (foldFile(path, false), openFileSection(path))
    render()
    // The header sticks while the code under it is read. The box opens above that code: go there. Closed, the code stays. The browser by itself
    // would keep the code in both, and open the box where nobody sees it.
    if (open && code < edge()) diffEl.scrollTop += s.track.getBoundingClientRect().top - code
    else if (!open) diffEl.scrollTop += s.section.getBoundingClientRect().top - (stuck ? diffEl.getBoundingClientRect().top : start)
    s.head.querySelector<HTMLElement>('[data-anchor^="screens:"]')?.focus({ preventScroll: true })
  }}>
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M16 13.25A1.75 1.75 0 0 1 14.25 15H1.75A1.75 1.75 0 0 1 0 13.25V2.75C0 1.784.784 1 1.75 1h12.5c.966 0 1.75.784 1.75 1.75ZM1.75 2.5a.25.25 0 0 0-.25.25v10.5c0 .138.112.25.25.25h.94l.03-.03 6.077-6.078a1.75 1.75 0 0 1 2.412-.06L14.5 10.31V2.75a.25.25 0 0 0-.25-.25Zm12.5 11a.25.25 0 0 0 .25-.25v-.917l-4.298-3.889a.25.25 0 0 0-.344.009L4.81 13.5ZM7 6a2 2 0 1 1-3.999.001A2 2 0 0 1 7 6ZM5.5 6a.5.5 0 1 0-1 0 .5.5 0 0 0 1 0Z" /></svg>
    {n ? t('screens.button', { n }) : t(making === 'running' ? 'make.making' : 'make.button')}
  </button>
}
