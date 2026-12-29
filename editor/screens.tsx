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
import { lookForStories, madeKeys, madeOf, MakeScreens, projectOf, unstable } from './make-screens'
import { diffEl, foldFile, keepScreens, openFileSection, prefs, render, review } from './main'
import { whole } from './pending'
import { Btn, drawIn, Own } from './ui'
import { whereOf } from './walk'

const VIEWS = ['side', 'swipe'] as const
const unhighlighted = new Set<string>()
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
type Compared = { areas: Area[]; first?: number; frames?: boolean }
type Painted = Compared & { paint?: Blob; ms: number }
const compared = new Map<string, Compared | 'failed'>()
const masks = new Map<string, string>()
const reading = new Map<string, Promise<void>>()
const jobs = new Map<string, { pair: string; stop: AbortController }>()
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
async function readBoth(keys: (string | undefined)[]) {
  await Promise.all(keys.map((key) => {
    if (!key) return
    const pending = reading.get(key)
    if (pending) return pending
    const was = key && pictures.get(key)
    if (was) (pictures.delete(key), pictures.set(key, was))
    else {
      const pending = read(key).finally(() => reading.delete(key))
      reading.set(key, pending)
      return pending
    }
  }))
}
async function near(path: string) {
  const r = review
  const shown = r && now(r, path)
  if (!r || !shown) return
  const keys = keysOf(r, shown.shot.path)
  const pair = keys.join()
  if (jobs.get(path)?.pair === pair) return
  stopReading(path)
  const stop = new AbortController()
  jobs.set(path, { pair, stop })
  try {
    await readBoth(keys)
    if (stop.signal.aborted) return
    weigh(shown.shot.path, keys)
    if (!unstable(shown.shot.path)) await compare(keys, true, stop.signal)
    if (stop.signal.aborted) return
    for (const shot of shown.list) {
      if (unstable(shot.path)) continue
      const other = keysOf(r, shot.path)
      if (other.some((key) => !key) || compared.has(other.join())) continue
      await readBoth(keys)
      await readBoth(other)
      if (stop.signal.aborted) return
      await compare(other, false, stop.signal)
      if (stop.signal.aborted) return
    }
  } finally {
    if (jobs.get(path)?.stop === stop) jobs.delete(path)
  }
}
async function read(key: string) {
  const { ref, path, github, made, name } = JSON.parse(key) as NonNullable<ReturnType<typeof place>> & { made?: string; name: string }
  pictures.set(key, { state: 'reading', since: Date.now() })
  setTimeout(() => { if (pictures.get(key)?.state === 'reading') drawSoon() }, LATE_MS)
  const { data, moves, never }: { data?: string; moves?: true; never?: true } = await (made ? whole('screens.picture', { key: made, name }, LONG) : whole('file.picture', { ref, path, ...(github ? { github } : {}) }, LONG)).catch(() => ({}))
  let img = data ? await decoded(data) : null
  if (img && moves && lessMotion()) { // its first frame
    const still = h('canvas', { width: String(img.naturalWidth), height: String(img.naturalHeight) })
    still.getContext('2d')!.drawImage(img, 0, 0)
    img = await decoded(still.toDataURL())
  }
  const read = data && img?.src !== data ? { data } : {}
  pictures.set(key, img ? { state: 'shown', img, ...read, ...(moves ? { moves } : {}) } : { state: data || never ? 'never' : 'failed', ...read })
  const newest = [...pictures].reverse()
  for (const i of pastRoom(newest.map(([, x]) => x), MOST_CHARS)) if (newest[i]![1].state !== 'reading') pictures.delete(newest[i]![0])
  for (const [id, { el }] of boxes) if (!el.isConnected) (seen.unobserve(el), boxes.delete(id))
  drawSoon()
}

/** The worker's whole text, with changedAreas put in: it can import nothing. */
function serve(find: typeof changedAreas) {
  self.onmessage = async ({ data: [a, b, highlight] }: MessageEvent<[ImageBitmap, ImageBitmap, boolean]>) => {
    const start = performance.now()
    const width = Math.max(a.width, b.width)
    const height = Math.max(a.height, b.height)
    const rows = (image: ImageBitmap) => {
      const pen = new OffscreenCanvas(width, 258).getContext('2d', { willReadFrequently: true })!
      return (y: number, n: number) => (pen.clearRect(0, 0, width, 258), pen.drawImage(image, 0, -y), pen.getImageData(0, 0, width, n).data)
    }
    const [before, after] = [rows(a), rows(b)]
    const canvas = highlight ? new OffscreenCanvas(width, height) : undefined
    const pen = canvas?.getContext('2d')
    const pixels = pen?.createImageData(width, height)
    let first: number | undefined
    const areas = find([a.width, a.height], [b.width, b.height], (y, n) => [before(y, n), after(y, n)], (x, y) => {
      first ??= y
      if (!pixels) return
      const i = (y * width + x) * 4
      pixels.data[i] = 60
      pixels.data[i + 1] = 255
      pixels.data[i + 2] = 110
      pixels.data[i + 3] = 77
    })
    let paint: Blob | undefined
    if (pen && pixels && areas.length) {
      pen.putImageData(pixels, 0, 0)
      paint = await canvas!.convertToBlob()
    }
    a.close()
    b.close()
    ;(self as unknown as Worker).postMessage({ areas, paint, first, ms: performance.now() - start } satisfies Painted)
  }
}
async function compare(keys: (string | undefined)[], highlight: boolean, signal: AbortSignal) {
  const [a, b] = keys.map((key) => (key ? pictures.get(key) : undefined))
  const pair = keys.join()
  const known = compared.get(pair)
  const cached = masks.get(pair)
  if (cached) (masks.delete(pair), masks.set(pair, cached))
  if (!a?.img || !b?.img || signal.aborted || known === 'failed' || (known && (!known.areas.length || !highlight || cached))) return
  if (a.img.src === b.img.src) {
    compared.set(pair, { areas: [], frames: a.moves || b.moves })
    drawSoon()
    return
  }
  // `__name`: what a compiler may put around a function in it.
  const url = URL.createObjectURL(new Blob([`const __name = (f) => f; (${serve})(${changedAreas})`], { type: 'text/javascript' }))
  let worker: Worker | undefined
  let clean: (() => void) | undefined
  try {
    const both = await Promise.all([createImageBitmap(a.img), createImageBitmap(b.img)])
    if (signal.aborted) {
      both.forEach((img) => img.close())
      return
    }
    const { areas, paint, first } = await new Promise<Painted>((ok, no) => {
      worker = new Worker(url)
      worker.onmessage = (e) => ok(e.data as Painted)
      worker.onerror = no
      signal.addEventListener('abort', cancel)
      worker.postMessage([...both, highlight], both)
      function cancel() { no(signal.reason) }
      clean = () => signal.removeEventListener('abort', cancel)
    })
    if (signal.aborted) return
    if (paint) {
      if (masks.has(pair)) URL.revokeObjectURL(masks.get(pair)!)
      masks.set(pair, URL.createObjectURL(paint))
      if (masks.size > 12) {
        const oldest = masks.keys().next().value!
        URL.revokeObjectURL(masks.get(oldest)!)
        masks.delete(oldest)
      }
    }
    compared.set(pair, { areas, first, frames: a.moves || b.moves })
  } catch (e) {
    if (signal.aborted) return
    console.warn('pictures not compared', e)
    compared.set(pair, 'failed')
  } finally {
    clean?.()
    worker?.terminate()
    URL.revokeObjectURL(url)
  }
  if (compared.size > 512) compared.delete(compared.keys().next().value!)
  if (pressed && review && keysOf(review, now(review, pressed)?.shot.path ?? '').join() === pair) announce(areasText(compared.get(pair))!)
  drawSoon()
}
const areasText = (got: ReturnType<typeof compared.get>) =>
  typeof got === 'object' ? (got.areas.length ? t('screens.areas', { n: got.areas.length }) : t(got.frames ? 'screens.same.frames' : 'screens.same')) : got === 'failed' ? t('screens.uncompared') : undefined

/** The picture the box of `path` shows now. */
function now(r: Review, path: string) {
  const found = isOwn(r, path) ? [{ path, name: '' }] : screensFor(r, path)
  if (!found) return
  const rank = (x: Screen) => {
    const keys = keysOf(r, x.path)
    if (keys.some((key) => !key)) return 1
    if (unstable(x.path)) return 2
    const result = compared.get(keys.join())
    return typeof result === 'object' ? result.areas.length ? 0 : 3 : 4
  }
  const list = [...found].sort((a, b) => rank(a) - rank(b))
  const ranks = list.map(rank)
  const at = Math.max(0, list.findIndex((x) => x.path === prefs.screens?.[path]?.shot))
  const file = path.slice(path.lastIndexOf('/') + 1)
  const { name } = list[at]!
  return { list, at, ranks, shot: list[at]!, title: name ? `${file.replace(/\.\w+$/, '')} / ${name}` : file }
}

const seen = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) if (isIntersecting && target.isConnected) (seen.unobserve(target), void near((target as HTMLElement).dataset.owner!))
}, { rootMargin: '400px', scrollMargin: '400px' })
const boxes = new Map<string, { el: HTMLElement; sig: string; pair?: string }>()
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
  const sig = JSON.stringify([keys, keys.map((key) => key && [pictures.get(key)?.state, late([pictures.get(key)])]), changes.get(shown.shot.path), locale(), compared.get(pair), masks.get(pair), shown.list, shown.ranks, shown.at, prefs.screens?.[path], r.github?.baseRef ?? r.repo?.base, unhighlighted.has(path)])
  const old = boxes.get(id)
  if (old?.sig === sig) return old.el
  const el = h('div', { class: 'screens', role: 'group', 'aria-label': [shown.title, unstable(shown.shot.path) ? t('make.unstable') : areasText(compared.get(pair))].filter(Boolean).join(', '), 'data-shot': shown.shot.path, 'data-owner': path })
  const scroll = old?.pair === pair ? old?.el.querySelector('.screens-crop')?.scrollTop : undefined
  drawIn(el, <Screens r={r} path={path} {...shown} keys={keys} wide={wide} scroll={scroll} />)
  boxes.set(id, { el, sig, pair })
  if (old) seen.unobserve(old.el)
  seen.observe(el)
  return el
}

function Screens({ r, path, list, at, ranks, title, keys, wide, scroll }: NonNullable<ReturnType<typeof now>> & { r: Review; path: string; keys: (string | undefined)[]; wide: boolean; scroll?: number }) {
  const id = (name: string) => `screens.${wide ? 'full.' : ''}${name}:${path}`
  const [before, after] = keys.map((key) => (key ? pictures.get(key) ?? { state: 'reading' as const } : undefined))
  const shaky = unstable(list[at]!.path)
  const both = !!before && !!after && !shaky
  const view = both && prefs.screens?.[path]?.view === 'swipe' ? 'swipe' : 'side'
  const areas = compared.get(keys.join())
  const paint = masks.get(keys.join())
  const highlightOff = unhighlighted.has(path)
  const highlighted = !!paint && !highlightOff
  const [W, H] = [Math.max(1, before?.img?.naturalWidth ?? 0, after?.img?.naturalWidth ?? 0), Math.max(1, before?.img?.naturalHeight ?? 0, after?.img?.naturalHeight ?? 0)]
  const put = (next: ScreensState) => {
    pressed = path
    keepScreens(path, next)
    render()
  }
  const go = (to: number) => {
    stopReading(path)
    put({ shot: list[to]!.path })
    announce([now(r, path)!.title, areasText(compared.get(keysOf(r, list[to]!.path).join()))].filter(Boolean).join(', '))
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
      put({})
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
    const tinted = side === 'head' && highlighted
    return <div className={`screens-frame${tinted ? ' screens-painted' : ''}`} style={frame}>
      {image(x, side)}
      {tinted && <span className="screens-paint" aria-hidden="true" style={{ '--paint': `url(${paint})` } as CSSProperties} />}
      {tinted && typeof areas === 'object' && areas.areas.filter((area) => Math.min(area.height, area.width) <= 8).map((area) => <i key={area.y * W + area.x} className="screens-pixel-guide" aria-hidden="true" style={{ top: `${Math.max(area.y, first ?? 0) / H * 100}%` }} />)}
    </div>
  }
  const one = (x: Got | undefined, side: Side) => x && <figure>
    <figcaption><span>{sideName(side)}{side === 'base' && base ? ` · ${base}` : ''}</span>{size(x)}</figcaption>
    <div className={`screens-shot${crop ? ' screens-crop' : ''}`} ref={moveToFirst} tabIndex={crop ? 0 : undefined} aria-label={crop ? sideName(side) : undefined} onScroll={crop ? (e) => {
      const other = e.currentTarget.closest('.screens-pair')?.querySelector<HTMLDivElement>(`figure:${side === 'base' ? 'last' : 'first'}-child .screens-crop`)
      if (other && other.scrollTop !== e.currentTarget.scrollTop) other.scrollTop = e.currentTarget.scrollTop
    } : undefined}>{without([x]) ?? drawFrame(x, side)}</div>
  </figure>
  const unstableCount = ranks.filter((rank) => rank === 2).length
  const count = !ranks.includes(4) ? [t('screens.countChanged', { n: ranks.filter((rank) => rank === 0).length }), t('screens.countSame', { n: ranks.filter((rank) => rank === 3).length }), unstableCount && t('screens.countUnstable', { n: unstableCount })].filter(Boolean).join(' · ') : undefined
  const split = splits.get(path) ?? 50
  return <>
    <div className="screens-head screens-compare">
      <span className="screens-name"><b title={title}>{title}</b>{change && !change.same && <span className="gh-hint screens-size">{sizeChange(change)}</span>}<span className="gh-hint" title={shaky ? t('make.unstableTitle') : areasText(areas)}>{shaky ? t('make.unstable') : areasText(areas)}</span></span>
      {both && <Radios className="segmented" label={t('screens.views')} values={VIEWS} chosen={() => view} choose={(v) => put({ view: v })} item={(v) => ({ className: 'seg', children: t(`screens.view.${v}`), ...{ 'data-anchor': id(v) } })} />}
      {view === 'side' && both && <Btn className="btn screens-switch" type="button" role="switch" aria-checked={!highlightOff} aria-disabled={!paint} data-anchor={id('highlight')} onClick={() => {
        if (!paint) return
        if (!unhighlighted.delete(path)) unhighlighted.add(path)
        render()
      }}>{t('screens.highlight')}<i aria-hidden="true" /></Btn>}
      {list.length > 1 && <span className="screens-step">
        <Btn className="btn icon" aria-label={t('screens.previous')} title={t('screens.previous')} data-anchor={id('previous')} onClick={() => go((at + list.length - 1) % list.length)}><Icon name="left" size={14} /></Btn>
        <span className="screens-position gh-hint" title={count}>{at + 1} / {list.length}</span>
        <Btn className="btn icon" aria-label={t('screens.next')} title={t('screens.next')} data-anchor={id('next')} onClick={() => go((at + 1) % list.length)}><Icon name="right" size={14} /></Btn>
      </span>}
      {wide ? <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), render())}><kbd>Esc</kbd>{` ${t('gh.backToCode')}`}</Btn>
        : <Btn className="btn" aria-label={`${t('gh.wide')}, ${title}`} data-anchor={`screens.wide:${path}`} onClick={() => (wideScreens(path), render())}>{t('gh.wide')}</Btn>}
    </div>
    {view === 'side' ? <div className={`screens-pair${before && after ? '' : ' alone'}`}>
      {one(before, 'base')}{one(after, 'head')}
      {!(before && after) && <p className="gh-hint">{t(after ? 'screens.added' : 'screens.deleted')}</p>}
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
