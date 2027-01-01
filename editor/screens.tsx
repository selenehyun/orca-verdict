/** @jsxImportSource ../vendor/react */
// Before and after pictures: of a changed picture file under its own header, and of a UI file's changed snapshots behind the button in
// its header (src/screens.ts). Both sides are read when the box comes near the screen; its height is fixed, so what arrives moves nothing.
import { fileStatus, type Review, type ReviewFile } from '../src/format'
import { locale, t } from '../src/i18n'
import { type Area, changedAreas, type Found, isPicture, leftOut, pastRoom, type PictureChange, pictureChange, roundOf, type Screen, screensOf, seek, sizeChange } from '../src/screens'
import type { CSSProperties, ReactElement } from '../vendor/react/react.js'
import { closeWide, wideScreens, wideTo } from './conversation'
import { Radios } from './cursor/settings'
import { filesShown, h, sections } from './diff'
import { announce, decoded, lessMotion, LONG } from './github'
import { Icon } from './icons'
import { lookForStories, madeErrors, madeKeys, madeOf, madeSame, MakeScreens, projectOf, unstable } from './make-screens'
import { diffEl, foldFile, keepScreenChoice, keepScreenHighlight, keepScreens, openFileSection, prefs, render, review } from './main'
import { whole } from './pending'
import { drawAnew, drawSlot, drawTogether, dropSlot } from './review-root'
import { touchTip } from './tip'
import { Btn, Own } from './ui'
import { whereOf } from './walk'

const VIEWS = ['side', 'swipe'] as const
export type ScreensState = { open?: boolean; /** The path of the picture shown; a new head can put others before it. */ shot?: string; view?: (typeof VIEWS)[number] }
const CHOICES = ['changed', 'all'] as const
export type ScreenChoice = (typeof CHOICES)[number]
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
type Compared = { n: number; first?: number; frames?: boolean; /** The bytes differ, but not the first frames: the change can be in another one. */ unseen?: boolean }
type Painted = Compared & { paint?: Blob; shade?: Blob; size?: [number, number]; ms: number }
const compared = new Map<string, Compared | 'failed'>()
const masks = new Map<string, { paint: string; shade: string; size: [number, number] }>()
const failedMasks = new Set<string>()
const jobs = new Map<string, { pair: string; stop: AbortController; r: Review }>()
/** The picture each box shows, by file. It stays there whatever is found of it, until the person goes on. */
const held = new Map<string, string>()
/** The pictures at full width, which go on over the files: `owner` is the file of the one shown (`shot`), `opener` the file they were opened from. */
let full: { owner: string; opener: string; shot?: string; stop: AbortController; lanes: number } | undefined
/** How many pictures full width reads and compares at once, for its counts. */
const LANES = 3
/** Above so many pixels its lanes compare one pair at a time: open, each pixel takes four bytes. */
const LARGE = 5_000_000
let large = Promise.resolve()
/** A comparison that takes longer has failed: its worker is ended. */
const COMPARE_MS = 30_000
/** The pairs those are at, with their keys. */
const taken = new Map<string, (string | undefined)[]>()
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
/** What was last said of them. */
let told = ''
const tell = (text: string) => announce(told = text)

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
async function near({ path, pair, wide, el }: Box) {
  const r = review
  const shown = r && path && pair && now(r, path, wide)
  if (!shown || jobs.get(path)?.pair === pair) return
  stopReading(path)
  if (shown.at < 0) return
  const stop = new AbortController()
  const { signal } = stop
  jobs.set(path, { pair, stop, r })
  const alive = () => !signal.aborted && r === review && [...boxes.values()].some((box) => box.path === path && box.pair === pair && withinReach(box.el))
  try {
    if (!shown.looking) {
      const { shot } = shown.list[shown.at]!
      const keys = keysOf(r, shot.path)
      await inTurn(async () => {
        if (!alive()) return
        await Promise.all(keys.map((key) => key && read(key, true, signal)))
        if (!alive()) return
        weigh(shot.path, keys)
        if (!unstable(shot.path) && !madeErrors(shot.path)) {
          const slot = el.querySelector('.screens-shot')
          await compare(keys, prefs.screens?.[path]?.view === 'swipe' ? undefined : [slot?.clientWidth || el.clientWidth / 2, wide ? 0 : slot?.clientHeight || 300], signal)
        }
      })
    }
    if (wide) return // compareAll does the others
    for (let i = 0; i < shown.list.length; i++) {
      const { shot } = shown.list[(shown.at + i) % shown.list.length]!
      if (!alive()) return
      if (foundOf(r, shot.path) !== 'waiting') continue
      await inTurn(async () => {
        const keys = keysOf(r, shot.path)
        if (!alive() || compared.has(keys.join())) return
        await Promise.all(keys.map((key) => key && read(key, false, signal)))
        if (alive()) await compare(keys, undefined, signal)
      })
      if (shown.looking && !now(r, path)?.looking) return // found: the next draw reads it for its box
    }
  } finally {
    if (jobs.get(path)?.stop === stop) jobs.delete(path)
  }
}
/** At full width: compares every picture of the review, from the one shown on. What is the same is not kept. */
function compareAll() {
  const at = full
  const shown = at && review && now(review, at.owner, true)
  if (!at || !shown) return
  for (let i = 0; i < shown.list.length && at.lanes < LANES; i++) {
    const { shot } = shown.list[(Math.max(0, shown.at) + i) % shown.list.length]!
    const keys = keysOf(review!, shot.path)
    const pair = keys.join()
    if (!i && shown.at >= 0 && !shown.looking) continue // near has it
    if (foundOf(review!, shot.path) !== 'waiting' || taken.has(pair)) continue
    at.lanes++
    taken.set(pair, keys)
    void (async () => {
      try {
        await Promise.all(keys.map((key) => read(key!, false, at.stop.signal)))
        const run = () => compare(keys, undefined, at.stop.signal)
        await (await isLarge(keys) ? (large = large.then(run, run)) : run())
        const result = compared.get(pair)
        if (typeof result === 'object' && !result.n) for (const key of keys) if (pictures.get(key!)?.state === 'shown' && !pictures.get(key!)!.img) pictures.delete(key!)
      } finally {
        at.lanes--
        taken.delete(pair)
        if (full === at) compareAll()
      }
    })().catch((e) => console.warn('pictures not read', e))
  }
}
/** By the size in the file's head: nothing is opened for it. */
async function isLarge(keys: (string | undefined)[]) {
  const sizes = keys.map(async (key) => {
    const img = new Image()
    const got = key && pictures.get(key)
    img.src = (got && dataOf(got)) || ''
    if (!img.complete) await new Promise((ok) => { img.onload = img.onerror = ok })
    return img.naturalWidth * img.naturalHeight
  })
  return (await Promise.all(sizes)).some((n) => n > LARGE)
}
/** The reads going on, by key: another one that wants the same waits for it. */
const reads = new Map<string, Promise<void>>()
async function read(key: string, visible: boolean, signal: AbortSignal) {
  while (reads.has(key)) await reads.get(key)
  if (signal.aborted) return
  const reading = readNow(key, visible, signal).finally(() => reads.delete(key))
  reads.set(key, reading)
  await reading
}
async function readNow(key: string, visible: boolean, signal: AbortSignal) {
  const was = pictures.get(key)
  if (was && (was.img || !visible || was.state !== 'shown')) {
    pictures.delete(key)
    pictures.set(key, was)
    return
  }
  const { ref, path, github, made, name } = JSON.parse(key) as NonNullable<ReturnType<typeof place>> & { made?: string; name: string }
  // The count can still use the bytes while the visible image is being decoded.
  pictures.set(key, { ...was, state: 'reading', since: Date.now() })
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
  if (signal.aborted) {
    if (was) pictures.set(key, was)
    else pictures.delete(key)
    return
  }
  const read = data && img?.src !== data ? { data } : {}
  pictures.set(key, img || (data && !visible) ? { state: 'shown', img: img ?? undefined, ...read, moves } : { state: data || never ? 'never' : 'failed', ...read })
  // What shows and what is being compared are the newest: the others go first.
  const inUse = [...boxes.values()].flatMap(({ el, keys }) => keys && nearby.has(el) && !el.closest('[inert], [hidden]') ? keys : [])
  for (const key of [...inUse, ...[...taken.values()].flat()]) {
    const shown = key && pictures.get(key)
    if (shown) (pictures.delete(key), pictures.set(key, shown))
  }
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
    let areas: Area[], first: number | undefined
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
        const thin = Math.min(widest, tallest) <= 2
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
    ;(self as unknown as Worker).postMessage({ n: areas.length, ...(layout ? { first, size: [mw, mh] } : {}), paint, shade, ms: performance.now() - start } satisfies Painted)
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
  const [a, b] = keys.map((key) => {
    const got = pictures.get(key!)
    return got?.state === 'shown' || got?.state === 'reading' ? got : undefined
  })
  const pair = keys.join()
  const known = compared.get(pair)
  const have = masks.get(pair)
  const want = layout && a?.img && b?.img && maskSize(Math.max(a.img.naturalWidth, b.img.naturalWidth), Math.max(a.img.naturalHeight, b.img.naturalHeight), layout)
  if (known === 'failed' || (known && (!known.n || !layout || failedMasks.has(pair) || (have && want?.every((n, i) => n === have.size[i]))))) return
  const [left, right] = [a && dataOf(a), b && dataOf(b)]
  let result: Compared | 'failed' = known ?? 'failed'
  if (a && b && left?.startsWith('data:image/') && right?.startsWith('data:image/')) {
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
          const limit = setTimeout(cancel, COMPARE_MS)
          cleanup = () => (clearTimeout(limit), signal.removeEventListener('abort', cancel))
          signal.addEventListener('abort', cancel, { once: true })
          worker.onmessage = (e) => ok(e.data as Painted | null)
          worker.onerror = no
          worker.postMessage([left, right, layout])
        })
        if (signal.aborted) return
        if (got) {
          const { n, first, paint, shade, size } = got
          const frames = a.moves || b.moves
          result = { n, first, frames, unseen: frames && !n }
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
  if (result === 'failed') result = compared.get(pair) ?? result // the one for the counts can have ended meanwhile
  if (layout && typeof result === 'object' && result.n && masks.get(pair) === have) {
    releaseMask(pair)
    failedMasks.add(pair)
  }
  const status = () => {
    const shown = pressed && review ? now(review, full?.owner ?? pressed, !!full) : undefined
    const has = (x?: Entry) => !!x && keysOf(review!, x.shot.path).join() === pair
    if (shown && !shown.looking && (shown.at < 0 ? shown.list.some(has) : has(shown.list[shown.at]))) return said(shown)
  }
  const before = status()
  if (layout || !compared.has(pair)) compared.set(pair, result) // one for the counts can end after the one that shows, and knows no first change
  // More than a pull request has files: full width would compare a forgotten one again without end.
  if (compared.size > 4096) compared.delete(compared.keys().next().value!)
  const after = status()
  if (after && (after !== before || after !== told)) tell(after)
  drawSoon()
}
const areasText = (got: ReturnType<typeof compared.get>) =>
  typeof got === 'object' ? (got.n ? t('screens.areas', { n: got.n }) : t(got.frames ? 'screens.same.frames' : 'screens.same')) : got === 'failed' ? t('screens.uncompared') : undefined
type Entry = { owner: string; shot: Screen }
type Shown = NonNullable<ReturnType<typeof now>>
/** Where the one shown stands among those chosen; `spoken`: as a sentence, and nothing while that is not known. */
function positionOf({ all, waiting, at, found, list, changed, wide }: Shown, spoken = false) {
  if (!all && waiting) return t('screens.comparing', { n: list.length - waiting, total: list.length })
  const inside = at >= 0 && (all || !leftOut(found[at]!))
  const n = all ? at + 1 : found.slice(0, at + 1).filter((x) => !leftOut(x)).length
  const total = all ? list.length : changed
  if (spoken) return inside ? t('screens.position', { n, total }) : ''
  return ofAll(wide, inside ? n : at < 0 ? 0 : '–', total)
}
const ofAll = (wide: boolean, n: number | string, total: number) => wide ? t('screens.throughout', { pr: review?.github ? 'yes' : 'no', n, total }) : `${n} / ${total}`
function screenCount(found: Found[]) {
  const count = (...some: Found[]) => found.filter((x) => some.includes(x)).length
  const failed = count('failed')
  // The same number as beside the choice, which holds them too.
  const changed = t('screens.countChanged', { n: count('changed', 'alone', 'failed') })
  return [failed ? t('screens.countWithFailed', { changed, failed: t('screens.countFailed', { n: failed }) }) : changed, t('screens.countSame', { n: count('same') }), count('unstable') && t('screens.countUnstable', { n: count('unstable') })].filter(Boolean).join(' · ')
}
/** What a screen reader hears of it. */
function said(x: Shown) {
  const shot = x.list[x.at]?.shot.path
  return [x.title, x.wide && x.owner, positionOf(x, true), shot ? unstable(shot) ? t('make.unstable') : areasText(compared.get(keysOf(review!, shot).join())) : t('screens.none'), !x.waiting && screenCount(x.found)].filter(Boolean).join(', ')
}

function foundOf(r: Review, path: string): Found {
  if (madeErrors(path)) return 'failed' // its missing side is no new or deleted story
  const keys = keysOf(r, path)
  if (keys.some((key) => !key)) return 'alone'
  if (unstable(path)) return 'unstable'
  const result = compared.get(keys.join())
  return typeof result === 'object' ? result.n || result.unseen ? 'changed' : 'same' : result ?? (madeSame(path) ? 'same' : 'waiting')
}
/** What the box of `path` shows now, or (`wide`) the one at full width. `at` is -1 when no picture is of the choice; `looking`: that one is still
 *  to be compared, and shows only if it is. */
function now(r: Review, path: string, wide = false) {
  const list: Entry[] | undefined = wide ? roundOf(filesShown(r), (p) => screensFor(r, p), (p) => isOwn(r, p))
    : (isOwn(r, path) ? [{ path, name: '' }] : screensFor(r, path))?.map((shot) => ({ owner: path, shot }))
  if (!list?.length) return
  const found = list.map((x) => foundOf(r, x.shot.path))
  const all = prefs.screenChoice === 'all' || list.length === 1
  const stays = list.findIndex((x) => x.shot.path === (wide ? full?.shot : held.get(path)))
  let at = stays
  if (at < 0) {
    const last = list.findIndex((x) => x.owner === path && x.shot.path === prefs.screens?.[path]?.shot)
    at = seek(found, last < 0 ? Math.max(0, list.findIndex((x) => x.owner === path)) : last, 1, all)
  }
  const looking = stays < 0 && !all && found[at] === 'waiting'
  const waiting = found.filter((x) => x === 'waiting').length
  const shot = looking ? undefined : list[at]?.shot
  const owner = wide && stays < 0 && shot ? list[at]!.owner : path
  const file = owner.slice(owner.lastIndexOf('/') + 1)
  const stem = file.replace(/\.\w+$/, '')
  return { list, found, all, at, looking, waiting, wide, owner, changed: found.filter((x) => !leftOut(x)).length - waiting, title: shot?.path === owner ? file : shot ? `${stem} / ${shot.name}` : stem }
}
/** The person goes to a picture. */
function goTo({ owner, shot }: Entry, wide: boolean) {
  pressed = owner
  held.set(owner, shot.path)
  if (wide) (Object.assign(full!, { owner, shot: shot.path }), wideTo(owner))
  keepScreens(owner, { shot: shot.path })
}
/** Opens full width at the picture the box shows. */
function openFull(path: string, shot?: string) {
  wideScreens(path, screensEl, (back) => {
    const { owner, opener, stop } = full!
    stop.abort()
    full = undefined
    syncScreens()
    if (back && owner !== opener) sections.get(owner)?.section.scrollIntoView({ block: 'start', behavior: 'instant' })
  })
  pressed = path
  full = { owner: path, opener: path, shot, stop: new AbortController(), lanes: 0 }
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
/** `pair` is what it reads; `since`: when it began to look for a changed picture. */
type Box = { el: HTMLElement; sig: string; pair?: string; keys?: (string | undefined)[]; path?: string; wide?: boolean; since?: number }
const boxes = new Map<string, Box>()
function keepBox(id: string, box: Box) {
  const old = boxes.get(id)?.el
  boxes.set(id, box)
  // Only the making box and its gallery replace each other, in the same draw.
  if (old && old !== box.el) letGo(old)
}
function letGo(el: HTMLElement) {
  seen.unobserve(el)
  resized.unobserve(el)
  nearby.delete(el)
  dropSlot(el)
}
let checking = 0
export function syncScreens() {
  checking ||= requestAnimationFrame(() => {
    checking = 0
    const active = new Map<string, Box>()
    drawTogether(() => {
      for (const [id, box] of boxes) {
        if (!box.el.isConnected) {
          boxes.delete(id)
          letGo(box.el)
        } else if (box.path && withinReach(box.el)) active.set(box.path, box)
      }
    })
    for (const [path, job] of jobs) if (active.get(path)?.pair !== job.pair || job.r !== review) stopReading(path)
    const showing = new Set([...active].flatMap(([path, box]) => prefs.screens?.[path]?.view !== 'swipe' ? [box.pair] : []))
    for (const pair of masks.keys()) if (!showing.has(pair)) releaseMask(pair)
    for (const pair of failedMasks) if (!showing.has(pair)) failedMasks.delete(pair)
    for (const box of active.values()) void near(box)
    compareAll()
  })
}
/** The box while there are no pictures yet. */
function makeEl(path: string) {
  const el = boxes.get(path)?.el.classList.contains('making') ? boxes.get(path)!.el : h('div', { class: 'screens making', role: 'group', 'aria-label': t('make.title') })
  keepBox(path, { el, sig: 'making' })
  drawAnew(el, <MakeScreens path={path} />)
  return el
}
/** The box of a file; `wide`: the one at full width. It is one element, drawn again in place: a press on it is not lost to a result that comes in. */
export function screensEl(path: string, wide = false): HTMLElement | undefined {
  const r = review
  const shown = r && now(r, path, wide)
  if (!shown && !wide && projectOf(path)) return makeEl(path)
  if (!shown) return
  const { list, found, at, looking, owner, title, ...rest } = shown
  const shot = looking ? undefined : list[at]?.shot.path
  if (shot) held.set(owner, shot)
  if (shot && wide) (Object.assign(full!, { owner, shot }), wideTo(owner))
  const keys = shot ? keysOf(r, shot) : []
  const pair = shot ? keys.join() : looking ? 'looking' : 'none'
  const id = wide ? 'wide.' : path
  const old = boxes.get(id)
  const since = looking ? old?.since ?? Date.now() : undefined
  const isLate = !!since && Date.now() - since >= LATE_MS
  const sig = JSON.stringify([keys, keys.map((key) => key && [pictures.get(key)?.state, !!pictures.get(key)?.img, late([pictures.get(key)])]), pair, isLate, shot && madeErrors(shot), shot && changes.get(shot), locale(), compared.get(pair), masks.get(pair), rest, title, owner, at, list.length, screenCount(found), prefs.screens?.[owner], r.github?.baseRef ?? r.repo?.base])
  if (old?.sig === sig && old.el.firstChild) return old.el
  const el = old && !old.el.classList.contains('making') ? old.el : h('div', { class: 'screens', role: 'group' })
  el.setAttribute('aria-label', [title, wide && owner, shot ? unstable(shot) ? t('make.unstable') : areasText(compared.get(pair)) : looking ? '' : t('screens.none')].filter(Boolean).join(', '))
  el.dataset.shot = shot ?? ''
  el.dataset.owner = owner
  keepBox(id, { el, sig, pair, keys, path: owner, wide, since })
  drawSlot(el, <Screens r={r} shown={shown} path={owner} shot={shot} keys={keys} isLate={isLate} />)
  seen.observe(el)
  resized.observe(el)
  return el
}

const places = new WeakMap<HTMLElement, ReactElement>()
/** The box of a file in its place in a component. React leaves the same node where it is: taken out and put back, the box would lose the scroll of a long picture and a press on it. */
export function screensIn(path: string) {
  const el = screensEl(path)
  if (el && !places.has(el)) places.set(el, <Own el={el} onRemove={syncScreens} />)
  return el && places.get(el)
}

/** The long pictures that were scrolled to their first change: from then on the scroll is the person's. */
const placed = new WeakSet<Element>()
function Screens({ r, shown, path, shot, keys, isLate }: { r: Review; shown: Shown; /** The file of the picture. */ path: string; /** None while it is looked for, and where none is of the choice. */ shot?: string; keys: (string | undefined)[]; isLate: boolean }) {
  const { list, found, all, at, looking, waiting, changed, wide, title } = shown
  // One name at full width, whatever the file: the focus stays on the arrow.
  const id = (name: string) => wide ? `screens.full.${name}:` : `screens.${name}:${path}`
  const [before, after] = (shot ? keys : ['', '']).map((key): Got | undefined => {
    if (!shot) return { state: 'reading', since: isLate ? 1 : undefined }
    if (!key) return
    const got = pictures.get(key)
    return got && (got.state !== 'shown' || got.img) ? got : { state: 'reading' }
  })
  const none = !shot && !looking
  const shaky = !!shot && unstable(shot)
  const errors = shot ? madeErrors(shot) : undefined
  const both = !!before && !!after && !shaky && !errors && !none
  const canChoose = both && [before, after].every((x) => x?.img || x?.state === 'reading')
  const view = both && prefs.screens?.[path]?.view === 'swipe' ? 'swipe' : 'side'
  const areas = compared.get(keys.join())
  const paint = masks.get(keys.join())
  const on = (side: Side) => prefs.screenHighlight?.[side] !== false
  const count = screenCount(found)
  const position = positionOf(shown)
  const about = [positionOf(shown, true) || position, count].join(' · ')
  const shaken = found.filter((x) => x === 'unstable').length
  const [W, H] = [Math.max(1, before?.img?.naturalWidth ?? 0, after?.img?.naturalWidth ?? 0), Math.max(1, before?.img?.naturalHeight ?? 0, after?.img?.naturalHeight ?? 0)]
  const put = (next: ScreensState) => {
    pressed = path
    keepScreens(path, next)
    render()
  }
  const go = (by: 1 | -1) => {
    const x = review && now(review, path, wide)
    const to = x ? seek(x.found, x.at + by, by, x.all) : -1
    if (!x || to < 0 || to === x.at) return
    stopReading(path)
    failedMasks.delete(keys.join())
    goTo(x.list[to]!, wide)
    render()
    const next = review && now(review, x.list[to]!.owner, wide)
    if (next) tell(said(next))
  }
  const choose = (to: ScreenChoice) => {
    keepScreenChoice(to)
    // Those that are not of the choice make room for one that is.
    if (to === 'changed') for (const [owner, shot] of held) if (leftOut(foundOf(r, shot))) held.delete(owner)
    if (to === 'changed' && full?.shot && leftOut(foundOf(r, full.shot))) full.shot = undefined
    pressed = path
    render()
    const next = review && now(review, full?.owner ?? path, wide)
    if (next && !next.looking) tell(said(next))
  }
  const base = r.github?.baseRef ?? r.repo?.base
  const change = shot === path ? changes.get(path)?.change : undefined
  const sideName = (side: Side) => side === 'base' ? t('screens.before') : t('screens.after')
  const size = (x?: Got) => x?.img && <span className="gh-hint">{`${x.img.naturalWidth} × ${x.img.naturalHeight}`}</span>
  const image = (x: Got, side: Side) => <Own el={Object.assign(x.img!.cloneNode() as HTMLImageElement, { decoding: 'sync', alt: `${title}, ${sideName(side)}`, style: `width: ${(x.img!.naturalWidth / W) * 100}%; height: ${(x.img!.naturalHeight / H) * 100}%` })} />
  /** What stands where a picture is not there yet, or never will be. */
  const without = (all: (Got | undefined)[]) => {
    const bad = all.find((x) => x && x.state !== 'shown' && x.state !== 'reading')
    if (bad?.state === 'never') return <p className="gh-hint">{t('screens.never')}</p>
    if (bad) return <p role="alert">{t('screens.failed')}{' '}<Btn className="btn sm" data-anchor={id('retry')} onClick={() => {
      for (const key of keys) if (key && pictures.get(key)?.state === 'failed') pictures.delete(key)
      compared.delete(keys.join())
      stopReading(path)
      put({ shot })
    }}>{t('gh.retry')}</Btn></p>
    if (all.some((x) => x?.state === 'reading')) return <p className="gh-hint">{late(all) && t('screens.reading')}</p>
  }
  const frame = { '--w': `${W}px`, '--ratio': W / H } as CSSProperties
  const first = typeof areas === 'object' ? areas.first : undefined
  const crop = view === 'side' && first != null && H > W * 2
  const moveToFirst = (el: HTMLDivElement | null) => {
    if (!el || !crop || placed.has(el)) return
    placed.add(el)
    requestAnimationFrame(() => { el.scrollTop = first * el.clientWidth / W - el.clientHeight / 4 })
  }
  const drawFrame = (x: Got, side: Side) => {
    const mask = side === 'base' ? paint?.shade : paint?.paint
    return <div className="screens-frame" data-emphasis={String(on(side))} style={frame}>
      {image(x, side)}
      {mask && <span className="screens-paint" aria-hidden="true" style={{ '--paint': `url(${mask})` } as CSSProperties} />}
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
  const most = [ofAll(wide, list.length, list.length), t('screens.comparing', { n: list.length, total: list.length })].join('\n')
  const name = <span className="screens-name"><b title={title} tabIndex={0} onPointerUp={touchTip}>{title}</b>{change && !change.same && <span className="gh-hint screens-size">{sizeChange(change)}</span>}<span className="gh-hint" title={shaky ? t('make.unstableTitle') : areasText(areas)}>{shaky ? t('make.unstable') : areasText(areas)}</span></span>
  return <>
    <div className={`screens-head screens-compare${list.length > 1 ? ' many' : ''}`}>
      {wide ? <span className="screens-about">{name}<span className="gh-hint screens-path" title={path} tabIndex={0} onPointerUp={touchTip}>{path}</span></span> : name}
      {list.length > 1 && <Radios className="segmented screens-choice" label={t('screens.choice')} values={CHOICES} chosen={() => all ? 'all' : 'changed'} choose={choose} item={(v) => ({ className: 'seg', children: <>{t(`screens.choice.${v}`)} <span className="screens-n" data-most={list.length}>{v === 'all' ? list.length : waiting ? '' : changed}</span></>, ...{ 'data-anchor': id(v) } })} />}
      {canChoose && <Radios className="segmented screens-views" label={t('screens.views')} values={VIEWS} chosen={() => view} choose={(v) => put({ view: v })} item={(v) => ({ className: 'seg', children: t(`screens.view.${v}`), ...{ 'data-anchor': id(v) } })} />}
      {list.length > 1 && <span className="screens-step">
        <Btn className="btn icon" aria-label={t('screens.previous')} aria-description={about} aria-disabled={none || undefined} title={t('screens.previous')} data-anchor={id('previous')} onClick={() => go(-1)}><Icon name="left" size={14} /></Btn>
        <span className="screens-position gh-hint" title={count} data-most={most}>{position}</span>
        <Btn className="btn icon" aria-label={t('screens.next')} aria-description={about} aria-disabled={none || undefined} title={t('screens.next')} data-anchor={id('next')} onClick={() => go(1)}><Icon name="right" size={14} /></Btn>
      </span>}
      {wide ? <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), render())}><kbd>Esc</kbd>{` ${t('gh.backToCode')}`}</Btn>
        : <Btn className="btn" aria-label={`${t('gh.wide')}, ${title}`} data-anchor={`screens.wide:${path}`} onClick={() => (openFull(path, shot), render())}>{t('gh.wide')}</Btn>}
    </div>
    {view === 'side' ? <div key={keys.join()} className={`screens-pair${none ? ' none' : (before || errors?.base) && (after || errors?.head) ? '' : ' alone'}`}>
      {one(before, 'base')}{one(after, 'head')}
      {!errors && !(before && after) && <p className="gh-hint">{t(after ? 'screens.added' : 'screens.deleted')}</p>}
      {none && <p className="screens-none gh-hint">{t('screens.none')}</p>}
    </div> : <figure key={keys.join()}>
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
    {list.length > 1 && shaken > 0 && <p className="screens-foot gh-hint" data-off={all || undefined}>{t('screens.leftOut', { n: shaken })}</p>}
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
