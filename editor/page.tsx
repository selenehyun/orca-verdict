/** @jsxImportSource ../vendor/react */
// Preview of an HTML file: the page itself, before and after, running in a frame that reaches nothing (page-guard.ts), and what it asked for
// and did not get. preview.ts draws it in the place of the file's code.
import { fileStatus, type Review, type ReviewFile, sidesOf as commitsOf } from '../src/format'
import { t } from '../src/i18n'
import type { PageFile } from '../src/protocol'
import { closeWide, wideScreens } from './conversation'
import { Radios } from './cursor/settings'
import { h } from './diff'
import { announce, LONG } from './github'
import { flash, keepRead, render } from './main'
import { type Asked, buildPage, type Page, type Take } from './page-build'
import { SANDBOX } from './page-guard'
import { frameRequest, whole } from './pending'
import { Btn, BusyBtn, drawOver } from './ui'
import { whereOf } from './walk'

const VIEWS = ['before', 'after', 'side'] as const
type View = (typeof VIEWS)[number]
type Side = 'base' | 'head'
const NAMES = { base: 'screens.before', head: 'screens.after' } as const
/** A side that shows no page: it is being made, could not be made, or went to another address. */
type Empty = 'reading' | 'failed' | 'left'
/** Rows of what a running page was refused, at most, and how many of its messages are read: it can ask, and send, without end. */
const MOST = { refused: 20, heard: 200 }
/** What a page needs is read within this, or stays out. */
const READ_MS = 60_000
/** No frame gets any of these by itself. This says so, whatever it is part of. */
const ALLOW = ['camera', 'clipboard-read', 'clipboard-write', 'display-capture', 'fullscreen', 'geolocation', 'hid', 'local-network-access', 'microphone', 'midi', 'payment', 'publickey-credentials-get', 'serial', 'storage-access', 'usb'].map((x) => `${x} 'none'`).join('; ')

/** The sides the file is on. */
const sidesWith = (file: ReviewFile): Record<Side, boolean> => {
  const status = fileStatus(file)
  return { base: status !== 'added' && status !== 'untracked', head: status !== 'deleted' }
}
/** Gives what takes a newer review in: what is still read for the old one ends at once, the page that shows stays until the new one is made, and is
 *  not started again when nothing in it changed. */
export async function drawPage(el: HTMLElement, signal: AbortSignal, r: Review, file: ReviewFile) {
  const { path: id } = file
  let has = sidesWith(file)
  const title = id.slice(id.lastIndexOf('/') + 1)
  /** `of`: the commits a page is made of. */
  const made: Partial<Record<Side, Page & { of: typeof commits } | Empty>> = {}
  /** Of each side: the last build started. A newer one ends it. */
  const last: Partial<Record<Side, AbortController>> = {}
  let view: View = has.head ? 'after' : 'before'
  let wide = false
  let heard = 0
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', title)

  /** All that belongs to the commits of `review`. A newer one gets a new one, so nothing of the old one reaches its pages. What the person presses
   *  belongs to the one its button was drawn for. */
  function fresh(review: Review) {
    const { base, head, github } = commitsOf(review)!
    const end = new AbortController(), preview = crypto.randomUUID()
    /** Ends all that is read at them. */
    const stop = AbortSignal.any([signal, end.signal])
    stopped(stop, { preview })
    return {
      review, end, stop, /** What they are for the worker. */ asks: { preview, commits: { base, head }, ...(github ? { github } : {}) },
      /** What was read, by address and side: a page that is made again asks only for what it did not get. */
      had: new Map<string, PageFile>(),
      /** The row whose button is busy. What it lets load goes only to the builds it starts. */
      letting: undefined as Asked | undefined
    }
  }
  let commits = fresh(r)
  /** Reads for a page, until `stop`; then the worker drops what still waits. `letNow`: what the person lets load in it. `keep`: gets what was read, by its
   *  key and address. */
  function reader({ had, asks }: typeof commits, stop: AbortSignal, letNow: Asked | undefined, keep: (key: string, file: PageFile, address: string) => void) {
    const page = crypto.randomUUID()
    const of = { page, ...asks }
    stopped(stop, { preview: asks.preview, page })
    const o = { ...LONG, signal: stop }
    /** How much came from the worker for this page: `room` is what is left with that. */
    let came = 0
    async function once(key: string, address: string, room: number, take: Take, ask: (room: number, take: Take) => Promise<PageFile>): Promise<PageFile> {
      const was = had.get(key)
      /** Gives its room back. */
      let back: (() => void) | undefined, large = false
      const count: Take = (size) => {
        const undo = take(size)
        large = !undo
        if (undo && !was) came += size
        return back = undo && (() => (undo(), came -= size))
      }
      const file = was ?? await ask(room + came, count).catch((): PageFile => (back?.(), { not: 'offline' }))
      if (file.data !== undefined && !back && !large) count(file.data.length)
      if (large) return { name: file.name, version: file.version, not: 'large' }
      if (!was && file.data !== undefined && !stop.aborted) keep(key, file, address)
      return file
    }
    return {
      library: (address: string, room: number, take: Take, within?: { address: string; version: string }) =>
        once(within ? `${address} ${within.address} ${within.version}` : address, address, room, take, (room, take) => whole('page.library', { ...of, address, room, ...(letNow?.address === address ? { allow: letNow.version } : {}), ...(within ? { within } : {}) }, o, take)),
      file: (side: Side, path: string, room: number, take: Take) => once(`${side} ${path}`, path, room, take, (room, take) => whole('page.file', { ...of, path, ref: of.commits[side], room }, o, take))
    }
  }
  async function build(of: typeof commits, side: Side, letNow?: Asked) {
    last[side]?.abort()
    const mine = last[side] = new AbortController(), r = of.review
    // Ends when the preview closes, the review shows another commit, a newer build starts, or the time is over.
    const time = new AbortController()
    const timer = setTimeout(() => time.abort(), READ_MS)
    const stop = AbortSignal.any([of.stop, mine.signal, time.signal])
    const got: [key: string, file: PageFile, address: string][] = []
    const read = reader(of, stop, letNow, (...x) => got.push(x))
    made[side] ??= 'reading'
    const page = await buildPage(whereOf(side, id, r).where!.path, { library: read.library, file: (...x) => read.file(side, ...x) }, stop, r.files.find((x) => x.path === id)?.content?.[side])
      .catch((e: unknown) => (console.warn('page not built', e), 'failed' as const))
    clearTimeout(timer)
    if (of.stop.aborted || mine.signal.aborted) return
    // What the page did not take is not kept.
    if (typeof page === 'object') for (const [key, file, address] of got) if (!page.asked.some((x) => x.not && x.address === address)) of.had.set(key, file)
    const was = made[side]
    // The same page runs on, so what it was refused meanwhile stays in the list.
    if (typeof page === 'object' && typeof was === 'object' && was.html === page.html) page.asked.push(...was.asked.filter(refused))
    made[side] = typeof page === 'object' ? { ...page, of } : page
    heard = 0
    draw()
  }
  const sidesOf = (v: View): Side[] => v === 'side' ? ['base', 'head'] : v === 'before' ? ['base'] : ['head']
  const again = (of: typeof commits, letNow?: Asked) => Promise.all((['base', 'head'] as const).filter((side) => made[side]).map((side) => build(of, side, letNow)))
  function show(v: View) {
    view = v
    for (const side of sidesOf(v)) if (!made[side]) void build(commits, side)
    draw()
  }
  /** The page is made again with it, by the rules and within the limits of any other file. */
  async function allow(of: typeof commits, x: Asked) {
    of.letting = x
    draw()
    await again(of, x)
    of.letting = undefined
    if (signal.aborted) return
    if (of.stop.aborted) return (draw(), late())
    // Not loaded: the row says why, and has the button again where another press can help.
    for (const page of pagesOn()) page.asked = page.asked.map((y) => y.address === x.address && y.not ? { ...x, ...y, ask: y.ask ?? (y.not === 'offline' || undefined) } : y)
    draw()
    const row = pagesOn().flatMap((page) => page.asked).find((y) => y.address === x.address)
    announce(row?.not ? t(`page.not.${row.not}`) : t('page.libraries', { list: usedBy(pagesOn()).join(', ') }))
    if (document.activeElement === document.body) el.querySelector<HTMLElement>('summary, .btn')?.focus({ preventScroll: true })
  }
  /** The review shows another commit by now, so nothing came of the press: the page of that one says what it waits for. */
  const late = () => flash(t('toast.pressAgain'), 4000)
  /** At full width it is the same element in another place, so the page runs on as it was left. */
  function widen() {
    const place = h('div')
    place.style.height = `${el.offsetHeight}px`
    wideScreens(id, () => signal.aborted ? undefined : el, () => {
      wide = false
      el.className = ''
      if (place.isConnected) place.parentElement!.moveBefore(el, place)
      place.remove()
      draw()
    })
    wide = true
    el.before(place)
    el.className = 'file-preview page-wide'
    render()
    draw()
  }
  const pagesOn = () => sidesOf(view).map((side) => made[side]).filter((x) => typeof x === 'object')
  function draw() {
    const now = () => drawOver(el, <Body />)
    if (wide) now()
    else keepRead(now)
  }

  function Body() {
    const pages = pagesOn()
    const out = [...new Map(pages.flatMap((x) => x.asked).filter((x) => x.not).map((x) => [x.address, x])).values()]
    const used = usedBy(pages)
    const sides = sidesOf(view)
    // Whose buttons these are. While one page is still of the commits before, all of them are.
    const of = pages.find((x) => x.of.stop.aborted)?.of ?? commits
    const act = (go: () => unknown) => () => void (of.stop.aborted ? late() : go())
    return <>
      <div className="screens-head">
        <span className="screens-name"><b title={title}>{title}</b>{!!used.length && <span className="gh-hint" title={t('page.libraries', { list: used.join(', ') })}>{used.join(' · ')}</span>}</span>
        {has.base && has.head && <Radios className="segmented" label={t('screens.views')} values={VIEWS} chosen={() => view} choose={show}
          item={(v) => ({ className: 'seg', children: t(v === 'side' ? 'screens.view.side' : `screens.${v}`), ...{ 'data-anchor': `page.${v}:${id}` } })} />}
        {wide ? <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), render())}><kbd>Esc</kbd>{` ${t('page.back')}`}</Btn>
          : <Btn className="btn" aria-label={`${t('gh.wide')}, ${title}`} data-anchor={`screens.wide:${id}`} onClick={widen}>{t('gh.wide')}</Btn>}
      </div>
      {!!out.length && <details className="page-out" open={out.some((x) => x.ask)}>
        <summary>{t('page.out', { n: out.length })}</summary>
        <ul>{out.map((x) => {
          const name = [x.name, x.version].filter(Boolean).join(' ')
          return <li key={x.address}>
            {name && <b>{name}</b>}
            {x.ask && <BusyBtn busy={of.letting?.address === x.address} disabled={!!of.letting} className="btn sm" aria-label={t('page.load', { name })} data-anchor={`page.load:${x.address}`} onClick={act(() => allow(of, x))}>{t('page.loadIt')}</BusyBtn>}
            <code>{x.address}</code>
            <span>{t(`page.not.${x.not!}`)}</span>
          </li>
        })}</ul>
        {out.some((x) => x.not === 'offline') && <Btn className="btn sm" onClick={act(() => again(of))}>{t('gh.retry')}</Btn>}
      </details>}
      <div className="page-frames">
        {/* A side seen once stays where the person left it while the other one shows. */}
        {(['base', 'head'] as const).filter((side) => made[side]).map((side) => {
          const page = made[side]!
          return <figure key={side} hidden={!sides.includes(side)}>
            {view === 'side' && <figcaption>{t(NAMES[side])}</figcaption>}
            {typeof page === 'object' ? <iframe key={page.html} sandbox={SANDBOX} allow={ALLOW} referrerPolicy="no-referrer" srcDoc={page.html} title={`${title}, ${t(NAMES[side])}`} data-side={side} onLoad={({ currentTarget }) => {
              if (!loaded.has(currentTarget)) return void loaded.add(currentTarget)
              made[side] = 'left' // what would show now is the browser's word that it may not
              draw()
            }} />
              : page === 'reading' ? <p className="gh-hint" role="status">{t('preview.loading')}</p>
              : <p role="alert">{t(page === 'left' ? 'page.left' : 'preview.failed')}{' '}<Btn className="link" onClick={act(() => build(of, side))}>{t('action.retry')}</Btn></p>}
          </figure>
        })}
      </div>
    </>
  }

  // What the frame says is the page's word: shown as text, and nothing else is done with it.
  addEventListener('message', ({ source, data }: MessageEvent<{ blocked?: unknown } | null>) => {
    if (typeof data?.blocked !== 'string' || heard++ >= MOST.heard) return
    const frame = [...el.querySelectorAll('iframe')].find((x) => x.contentWindow === source)
    const page = frame && made[frame.dataset.side as Side]
    if (typeof page !== 'object') return
    const address = data.blocked.slice(0, 300)
    if (page.asked.some((x) => x.address === address) || page.asked.filter(refused).length >= MOST.refused) return
    page.asked.push({ address, not: /eval$/.test(address) ? 'eval' : 'network' })
    draw()
  }, { signal })
  addEventListener('pagehide', () => commits.end.abort(), { signal })

  await build(commits, sidesOf(view)[0]!)
  return async (now: Review, file: ReviewFile) => {
    commits.end.abort()
    commits = fresh(now)
    has = sidesWith(file)
    if (!has.base || !has.head) view = has.head ? 'after' : 'before'
    for (const side of ['base', 'head'] as const) if (!has[side]) last[side]?.abort(), delete made[side]
    for (const side of sidesOf(view)) made[side] ??= 'reading'
    await again(commits)
  }
}
/** Tells the worker once `stop` ends a page, or a preview with all that is of it. */
const stopped = (stop: AbortSignal, of: { preview: string; page?: string }) => stop.addEventListener('abort', () => void frameRequest('page.stop', of).catch(() => {}), { once: true })
/** The frames whose page has come: one more is another page. */
const loaded = new WeakSet<HTMLIFrameElement>()
const refused = (x: Asked) => x.not === 'network' || x.not === 'eval'
const usedBy = (pages: Page[]) => [...new Set(pages.flatMap((x) => x.asked).filter((x) => x.name && !x.not).map((x) => `${x.name} ${x.version}`))]
