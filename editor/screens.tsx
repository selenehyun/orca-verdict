/** @jsxImportSource ../vendor/react */
// Before and after pictures: of a changed picture file under its own header, and of a UI file's changed snapshots behind the button in
// its header (src/screens.ts). Both sides are read when the box comes near the screen; its height is fixed, so what arrives moves nothing.
import { fileStatus, type Review, type ReviewFile } from '../src/format'
import { locale, t } from '../src/i18n'
import { type Area, changedAreas, isPicture, pastRoom, type PictureChange, pictureChange, type Screen, screensOf, sizeChange } from '../src/screens'
import { useLayoutEffect, useRef, type CSSProperties } from '../vendor/react/react.js'
import { closeWide, wideScreens } from './conversation'
import { Radios } from './cursor/settings'
import { h, sections } from './diff'
import { announce, decoded, lessMotion, LONG } from './github'
import { lookForStories, madeKeys, madeOf, MakeScreens, projectOf, unstable } from './make-screens'
import { diffEl, foldFile, keepScreens, openFileSection, prefs, render, review } from './main'
import { whole } from './pending'
import { Btn, drawIn, Own } from './ui'
import { whereOf } from './walk'

const VIEWS = ['side', 'swipe', 'changes'] as const
export type ScreensState = { open?: boolean; /** The path of the picture shown; a new head can put others before it. */ shot?: string; view?: (typeof VIEWS)[number] }
type Side = 'base' | 'head'
type Got = { img?: HTMLImageElement; /** What was read, where `img` is not just that. */ data?: string; /** Every colour of it means something; a JPEG or WebP differs a little everywhere once it is saved again. */ exact?: boolean; /** It has more frames than the first. */ moves?: true; /** When its read began. */ since?: number; state: 'reading' | 'shown' | 'failed' | 'never' }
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
const compared = new Map<string, { areas: Area[]; /** What the comparison left out. */ not?: 'frames' | 'colours' | 'both' } | 'comparing' | 'failed'>()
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

function near(path: string) {
  if (!review) return
  // By the keys of now: a read of an older head can end after those of this one.
  const both = () => {
    if (!review) return
    const keys = keysOf(review, path)
    weigh(path, keys)
    // A story that differs from itself: comparing its pictures says nothing.
    if (!unstable(path)) void compare(keys)
  }
  for (const key of keysOf(review, path)) {
    const was = key && pictures.get(key)
    if (was) (pictures.delete(key), pictures.set(key, was))
    else if (key) void read(key).then(both)
  }
  both()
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
  pictures.set(key, img ? { state: 'shown', img, ...read, ...(moves ? { moves } : {}), exact: /^data:image\/(?:png|gif)/.test(data!) } : { state: data || never ? 'never' : 'failed', ...read })
  const newest = [...pictures].reverse()
  for (const i of pastRoom(newest.map(([, x]) => x), MOST_CHARS)) if (newest[i]![1].state !== 'reading') pictures.delete(newest[i]![0])
  for (const [id, { el }] of boxes) if (!el.isConnected) (seen.unobserve(el), boxes.delete(id))
  drawSoon()
}

/** The worker's whole text, with changedAreas put in: it can import nothing. */
function serve(find: typeof changedAreas) {
  self.onmessage = ({ data: [a, b, most] }: MessageEvent<[ImageBitmap, ImageBitmap, number]>) => {
    const width = Math.max(a.width, b.width)
    const rows = (image: ImageBitmap) => {
      const pen = new OffscreenCanvas(width, 256).getContext('2d', { willReadFrequently: true })!
      return (y: number, n: number) => (pen.clearRect(0, 0, width, 256), pen.drawImage(image, 0, -y), pen.getImageData(0, 0, width, n).data)
    }
    const [before, after] = [rows(a), rows(b)]
    ;(self as unknown as Worker).postMessage(find(width, Math.max(a.height, b.height), (y, n) => [before(y, n), after(y, n)], most))
  }
}
async function compare(keys: (string | undefined)[]) {
  const [a, b] = keys.map((key) => (key ? pictures.get(key) : undefined))
  const pair = keys.join()
  if (!a?.img || !b?.img || compared.has(pair)) return
  compared.set(pair, 'comparing')
  // `__name`: what a compiler may put around a function in it.
  const url = URL.createObjectURL(new Blob([`const __name = (f) => f; (${serve})(${changedAreas})`], { type: 'text/javascript' }))
  let worker: Worker | undefined
  try {
    const both = await Promise.all([createImageBitmap(a.img), createImageBitmap(b.img)])
    const exact = !!a.exact && !!b.exact
    const areas = await new Promise<Area[]>((ok, no) => {
      worker = new Worker(url)
      worker.onmessage = (e) => ok(e.data as Area[])
      worker.onerror = no
      worker.postMessage([...both, exact ? 0 : 24], both)
    })
    compared.set(pair, { areas, not: a.moves || b.moves ? (exact ? 'frames' : 'both') : exact ? undefined : 'colours' })
  } catch (e) {
    console.warn('pictures not compared', e)
    compared.set(pair, 'failed')
  }
  worker?.terminate()
  URL.revokeObjectURL(url)
  if (pressed && review && keysOf(review, now(review, pressed)?.shot.path ?? '').join() === pair) announce(areasText(compared.get(pair))!)
  drawSoon()
}
const areasText = (got: ReturnType<typeof compared.get>) =>
  typeof got === 'object' ? (got.areas.length ? t('screens.areas', { n: got.areas.length }) : t(got.not ? `screens.same.${got.not}` : 'screens.same')) : got === 'failed' ? t('screens.uncompared') : undefined

/** The picture the box of `path` shows now. */
function now(r: Review, path: string) {
  const list = isOwn(r, path) ? [{ path, name: '' }] : screensFor(r, path)
  if (!list) return
  const at = Math.max(0, list.findIndex((x) => x.path === prefs.screens?.[path]?.shot))
  const file = path.slice(path.lastIndexOf('/') + 1)
  const { name } = list[at]!
  return { list, at, shot: list[at]!, title: name ? `${file.replace(/\.\w+$/, '')} / ${name}` : file }
}

const seen = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) if (isIntersecting) (seen.unobserve(target), near((target as HTMLElement).dataset.shot!))
}, { rootMargin: '400px', scrollMargin: '400px' })
const boxes = new Map<string, { el: HTMLElement; sig: string }>()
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
  const id = `${wide ? 'wide.' : ''}${path}`
  const sig = JSON.stringify([keys, keys.map((key) => key && [pictures.get(key)?.state, late([pictures.get(key)])]), changes.get(shown.shot.path), locale(), compared.get(keys.join()), shown.list, shown.at, prefs.screens?.[path]?.view, r.github?.baseRef ?? r.repo?.base, t('screens.next')])
  const old = boxes.get(id)
  if (old?.sig === sig) return old.el
  const el = h('div', { class: 'screens', role: 'group', 'aria-label': [shown.title, unstable(shown.shot.path) ? t('make.unstable') : areasText(compared.get(keys.join()))].filter(Boolean).join(', '), 'data-shot': shown.shot.path })
  drawIn(el, <Screens r={r} path={path} {...shown} keys={keys} wide={wide} />)
  boxes.set(id, { el, sig })
  if (old) seen.unobserve(old.el)
  seen.observe(el)
  return el
}

function SwipeLabel({ label }: { label: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const text = ref.current!
    const side = text.parentElement!
    const fit = () => {
      text.style.visibility = side.clientWidth >= text.offsetWidth + 16 ? 'visible' : 'hidden'
    }
    const observer = new ResizeObserver(fit)
    observer.observe(side)
    observer.observe(text)
    fit()
    return () => observer.disconnect()
  }, [label])
  return <span className="swipe-label-side"><span className="swipe-label" ref={ref}>{label}</span></span>
}

function Screens({ r, path, list, at, title, keys, wide }: NonNullable<ReturnType<typeof now>> & { r: Review; path: string; keys: (string | undefined)[]; wide: boolean }) {
  const id = (name: string) => `screens.${wide ? 'full.' : ''}${name}:${path}`
  const [before, after] = keys.map((key) => (key ? pictures.get(key) ?? { state: 'reading' as const } : undefined))
  const shaky = unstable(list[at]!.path)
  const both = !!before && !!after && !shaky
  const view = both ? prefs.screens?.[path]?.view ?? 'side' : 'side'
  const areas = compared.get(keys.join())
  const [W, H] = [Math.max(1, before?.img?.naturalWidth ?? 0, after?.img?.naturalWidth ?? 0), Math.max(1, before?.img?.naturalHeight ?? 0, after?.img?.naturalHeight ?? 0)]
  const put = (next: ScreensState) => {
    pressed = path
    keepScreens(path, next)
    render()
  }
  const go = (to: number) => {
    put({ shot: list[to]!.path })
    announce(`${now(r, path)!.title}, ${to + 1} / ${list.length}`)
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
  const one = (x: Got | undefined, side: Side) => x && <figure>
    <figcaption>{sideName(side)}{side === 'base' && base ? ` · ${base}` : ''}{' '}{size(x)}</figcaption>
    <div className="screens-shot">{without([x]) ?? <div className="screens-frame" style={frame}>{image(x, side)}</div>}</div>
  </figure>
  const split = splits.get(path) ?? 50
  return <>
    <div className="screens-head">
      <span className="screens-name"><b title={title}>{title}</b>{change && !change.same && <span className="gh-hint screens-size">{sizeChange(change)}</span>}<span className="gh-hint" title={shaky ? t('make.unstableTitle') : areasText(areas)}>{[list.length > 1 && `${at + 1} / ${list.length}`, shaky ? t('make.unstable') : areasText(areas)].filter(Boolean).join(' · ')}</span></span>
      {both && <Radios className="segmented" label={t('screens.views')} values={VIEWS} chosen={() => view} choose={(v) => put({ view: v })} item={(v) => ({ className: 'seg', children: t(`screens.view.${v}`), ...{ 'data-anchor': id(v) } })} />}
      {list.length > 1 && <span className="screens-step">
        <Btn className="btn" aria-label={t('screens.previous')} title={t('screens.previous')} data-anchor={id('previous')} onClick={() => go((at + list.length - 1) % list.length)}>‹</Btn>
        <Btn className="btn" aria-label={t('screens.next')} title={t('screens.next')} data-anchor={id('next')} onClick={() => go((at + 1) % list.length)}>›</Btn>
      </span>}
      {wide ? <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), render())}><kbd>Esc</kbd>{` ${t('gh.backToCode')}`}</Btn>
        : <Btn className="btn" aria-label={`${t('gh.wide')}, ${title}`} data-anchor={`screens.wide:${path}`} onClick={() => (wideScreens(path), render())}>{t('gh.wide')}</Btn>}
    </div>
    {view === 'side' ? <div className={`screens-pair${before && after ? '' : ' alone'}`}>
      {one(before, 'base')}{one(after, 'head')}
      {!(before && after) && <p className="gh-hint">{t(after ? 'screens.added' : 'screens.deleted')}</p>}
    </div> : <figure>
      <figcaption>{view === 'swipe' && <span>{sideName('base')} {size(before)}</span>}<span>{sideName('head')} {size(after)}</span></figcaption>
      <div className="screens-shot">{without([before, after]) ?? (view === 'swipe'
        ? <div className="screens-frame swipe" style={{ ...frame, '--split': `${split}%` } as CSSProperties}>
          <div>{image(before!, 'base')}</div><div>{image(after!, 'head')}</div>
          <span className="swipe-grip" aria-hidden="true">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="currentColor"><path d="M6.3 3.3a.75.75 0 0 1 0 1.1L2.7 8l3.6 3.6a.75.75 0 1 1-1.1 1.1L1.1 8.5a.75.75 0 0 1 0-1l4.1-4.2a.75.75 0 0 1 1.1 0Zm3.4 0a.75.75 0 0 1 1.1 0l4.1 4.2a.75.75 0 0 1 0 1l-4.1 4.2a.75.75 0 1 1-1.1-1.1L13.3 8 9.7 4.4a.75.75 0 0 1 0-1.1Z" /></svg>
          </span>
          <span className="swipe-labels" aria-hidden="true">
            <SwipeLabel label={sideName('base')} /><SwipeLabel label={sideName('head')} />
          </span>
          <input type="range" aria-label={t('screens.split')} data-anchor={id('split')} defaultValue={split} onInput={(e) => {
            const to = e.currentTarget.valueAsNumber
            splits.set(path, to)
            e.currentTarget.parentElement!.style.setProperty('--split', `${to}%`)
          }} />
        </div>
        : <div className="screens-frame" style={frame}>
          {image(after!, 'head')}
          {typeof areas === 'object' && areas.areas.map((a, i) => <i key={i} className="screens-area" style={{ left: `${(a.x / W) * 100}%`, top: `${(a.y / H) * 100}%`, width: `${(a.width / W) * 100}%`, height: `${(a.height / H) * 100}%` }} />)}
        </div>)}</div>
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
