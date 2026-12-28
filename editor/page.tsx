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
import { keepRead, render } from './main'
import { type Asked, buildPage, type Page, type Take } from './page-build'
import { SANDBOX } from './page-guard'
import { hostsOf, type Kept, PageList, reason } from './page-list'
import { type Compiled, compiler } from './page-modules'
import { frameRequest, store, whole } from './pending'
import { Btn, drawOver } from './ui'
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
  const made: Partial<Record<Side, Page | Empty>> = {}
  /** Of each side: the last build started. A newer one ends it. */
  const last: Partial<Record<Side, AbortController>> = {}
  let view: View = has.head ? 'after' : 'before'
  /** What the person just let load. */
  let letting: Asked[] = []
  /** The button that was pressed for it, or for something the person takes back. */
  let busy: string | undefined
  /** The last choice could not be kept. */
  let trouble = false
  /** What they always allow in this repository, as the worker has it. */
  let kept: Kept = { sites: [], versions: [] }
  const folds = new Map<string, boolean>()
  /** The addresses of other sites the person let load for this file, of this pull request or branch. */
  const key = JSON.stringify([r.github ? [r.github.owner, r.github.repo, r.github.number] : [r.repo?.workspacePath, r.repo?.head], id])
  const sites = new Set((await sitesOf())[key])
  let wide = false
  let heard = 0
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', title)

  /** What was read at the commits that show, by address and side: a page that is made again asks only for what it did not get. */
  let had = new Map<string, PageFile>()
  /** Ends all that is read at the commits that show. `preview`: their name for the worker. */
  let commits = new AbortController(), preview = crypto.randomUUID()
  /** The modules of these commits, by their text. */
  let compiled = new Map<string, Compiled>()
  function review() {
    const { base, head, github } = commitsOf(r)!
    return { commits: { base, head }, ...(github ? { github } : {}) }
  }
  /** Asks the worker what is always allowed, after this change. */
  const allowed = async (change: { add?: string[]; remove?: string[] } = {}) => { kept = await frameRequest('page.allowed', { ...review(), ...change }) }
  /** Reads for a page, until `stop`; then the worker drops what still waits. `keep`: gets what was read, by its key and address. */
  function reader(stop: AbortSignal, keep: (key: string, file: PageFile, address: string) => void) {
    const page = crypto.randomUUID(), letNow = letting
    const of = { page, preview, ...review() }
    stop.addEventListener('abort', () => void frameRequest('page.stop', { page }).catch(() => {}), { once: true })
    const o = { ...LONG, signal: stop }
    /** How much came from the worker for this page: `room` is what is left with that. */
    let sent = 0
    async function once(key: string, address: string, room: number, take: Take, ask: (room: number, take: Take) => Promise<PageFile>): Promise<PageFile> {
      const was = had.get(key)
      let fits: boolean | undefined
      const count = (size: number) => {
        fits = take(size)
        if (fits && !was) sent += size
        return fits
      }
      const file = was ?? await ask(room + sent, count).catch((): PageFile => ({ not: 'offline' }))
      if (file.data !== undefined && fits === undefined) count(file.data.length)
      if (fits === false) return { name: file.name, version: file.version, not: 'large' }
      if (!was && file.data !== undefined && !stop.aborted) keep(key, file, address)
      return file
    }
    return {
      async library(address: string, room: number, take: Take, { within, sites: from }: { within?: { address: string; version?: string }; sites?: string[] }) {
        const lets = [...sites, ...letNow.filter((x) => !x.version).map((x) => x.address)], version = letNow.find((x) => x.address === address)?.version
        const file = await once(within ? `${address} ${within.address} ${within.version}` : address, address, room, take, (room, take) => whole('page.library', {
          ...of, address, room, ...(version ? { allow: version } : {}), ...(within ? { within } : {}),
          // The address itself waits for the person, or came with one that did. It may be sent on to any site they let.
          ...(from || lets.includes(address) ? { sites: [...new Set([...(from ?? []), ...lets.map((x) => new URL(x).host)])] } : {})
        }, o, take))
        return file
      },
      file: (side: Side, path: string, room: number, take: Take) => once(`${side} ${path}`, path, room, take, (room, take) => whole('page.file', { ...of, path, ref: of.commits[side], room }, o, take))
    }
  }
  async function build(side: Side) {
    last[side]?.abort()
    const mine = last[side] = new AbortController()
    // Ends when the preview closes, the review shows another commit, a newer build starts, or the time is over.
    const time = new AbortController()
    const timer = setTimeout(() => time.abort(), READ_MS)
    const stop = AbortSignal.any([signal, commits.signal, mine.signal, time.signal])
    const got: [key: string, file: PageFile, address: string][] = []
    const read = reader(stop, (...x) => got.push(x))
    const over = new AbortController()
    made[side] ??= 'reading'
    const page = await buildPage(whereOf(side, id, r).where!.path, { ...read, file: (...x) => read.file(side, ...x), compile: compiler(compiled, AbortSignal.any([stop, over.signal])) }, stop, r.files.find((x) => x.path === id)?.content?.[side])
      .catch((e: unknown) => (console.warn('page not built', e), 'failed' as const))
    clearTimeout(timer)
    over.abort()
    if (signal.aborted || mine.signal.aborted) return
    // What the page did not take is not kept.
    if (typeof page === 'object') for (const [key, file, address] of got) if (!page.asked.some((x) => x.not && x.address === address)) had.set(key, file)
    const was = made[side]
    // The same page runs on, so what it was refused meanwhile stays in the list.
    if (typeof page === 'object' && typeof was === 'object' && was.html === page.html) page.asked.push(...was.asked.filter(refused))
    made[side] = page
    heard = 0
    draw()
  }
  const sidesOf = (v: View): Side[] => v === 'side' ? ['base', 'head'] : v === 'before' ? ['base'] : ['head']
  const again = () => Promise.all((['base', 'head'] as const).filter((side) => made[side]).map(build))
  function show(v: View) {
    view = v
    for (const side of sidesOf(v)) if (!made[side]) void build(side)
    draw()
  }
  /** The page is made again with these, by the rules and within the limits of any other file. */
  async function load(files: Asked[], at: string, always?: true) {
    const back = leave(at)
    letting = files
    const now = commits
    try {
      if (always) await allowed({ add: [...new Set(files.flatMap(hostsOf))] })
      await again()
    } catch (e) {
      console.warn('site not allowed', e)
      trouble = true
    } finally {
      letting = []
      busy = undefined
      if (!signal.aborted) draw()
    }
    if (trouble) return back()
    if (signal.aborted || now.signal.aborted) return // the page of the new commit says what it waits for
    // Not loaded: the row says why, and has the button again where another press can help.
    const of = new Map(files.map((x) => [x.address, x]))
    for (const page of pagesOn()) page.asked = page.asked.map((y) => y.not && of.has(y.address) ? { ...of.get(y.address), ...y, ask: y.ask ?? (y.not === 'offline' || undefined) } : y)
    const left = new Map(pagesOn().flatMap((page) => page.asked).filter((y) => y.not && of.has(y.address)).map((y) => [y.address, y]))
    // What loaded, or was sent on to a site that waits for the person. A site that is always allowed needs no more.
    const come = files.filter((x) => !left.has(x.address))
    for (const x of come) if (!x.version && !kept.sites.includes(new URL(x.address).host)) sites.add(x.address)
    await Promise.all([keepSites(), allowed().catch(() => {})])
    if (signal.aborted) return
    draw()
    const [failed] = left.values()
    announce(failed ? reason(failed) : t('page.loaded', { list: [...new Set(come.map((x) => [x.name, x.version].filter(Boolean).join(' ')))].join(', ') }))
    back()
  }
  /** The page is made again without what came by these. */
  async function takeBack(names: string[], name: string, at: string) {
    const back = leave(at)
    try {
      await allowed({ remove: names })
      for (const x of sites) if (names.includes(new URL(x).host)) sites.delete(x)
      await keepSites()
      for (const [key, file] of had) if (names.includes(`${file.name}@${file.version}`) || file.name?.split(', ').some((x) => names.includes(x))) had.delete(key)
      await again()
    } catch (e) {
      console.warn('choice not taken back', e)
      trouble = true
    } finally {
      busy = undefined
      if (!signal.aborted) draw()
    }
    if (trouble) return back()
    if (signal.aborted) return
    announce(t('page.tookBack', { name }))
    back()
  }
  /** `at`: the button that was pressed, and is busy now. Gives what brings the focus back: to it, or to the one that has its place in the list by then. */
  function leave(at: string) {
    const list = at.startsWith('page.takeBack:') ? '.page-in' : '.page-out:not(.page-in)'
    const stops = () => [...el.querySelectorAll<HTMLElement>(`${list} [data-stop]`)]
    const place = stops().findIndex((x) => x.dataset.anchor === at)
    busy = at
    trouble = false
    draw()
    return () => {
      if (document.activeElement !== document.body) return
      const now = stops()
      ;(now.find((x) => x.dataset.anchor === at) ?? now[Math.min(place, now.length - 1)] ?? el.querySelector<HTMLElement>(`${list} .page-fold`) ?? el.querySelector<HTMLElement>('.page-fold, .btn'))?.focus({ preventScroll: true })
    }
  }
  const keepSites = () => keeping = keeping.then(async () => {
    const { [key]: _, ...rest } = await sitesOf()
    await store(SITES, Object.fromEntries([...Object.entries(rest).slice(-199), ...(sites.size ? [[key, [...sites].slice(-150)] as const] : [])]))
  }).catch((e: unknown) => console.warn('site not kept', e))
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
  const pagesOn = () => sidesOf(view).map((side) => made[side]).filter((x): x is Page => typeof x === 'object')
  function draw() {
    const now = () => drawOver(el, <Body />)
    if (wide) now()
    else keepRead(now)
  }

  function Body() {
    const pages = pagesOn()
    // What one of two sides did not get is in the list as that.
    const asked = [...new Map(pages.flatMap((x) => x.asked).sort((a, b) => Number(!!a.not) - Number(!!b.not)).map((x) => [x.address, x])).values()]
    const sides = sidesOf(view)
    return <>
      <div className="screens-head">
        <span className="screens-name"><b title={title}>{title}</b></span>
        {has.base && has.head && <Radios className="segmented" label={t('screens.views')} values={VIEWS} chosen={() => view} choose={show}
          item={(v) => ({ className: 'seg', children: t(v === 'side' ? 'screens.view.side' : `screens.${v}`), ...{ 'data-anchor': `page.${v}:${id}` } })} />}
        {wide ? <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), render())}><kbd>Esc</kbd>{` ${t('page.back')}`}</Btn>
          : <Btn className="btn" aria-label={`${t('gh.wide')}, ${title}`} data-anchor={`screens.wide:${id}`} onClick={widen}>{t('gh.wide')}</Btn>}
      </div>
      <PageList asked={asked} kept={kept} busy={busy} folds={folds} redraw={draw} load={(...x) => void load(...x)} takeBack={(...x) => void takeBack(...x)} again={() => void again()} />
      {trouble && <p className="page-trouble" role="alert">{t('page.failed')}</p>}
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
              : <p role="alert">{t(page === 'left' ? 'page.left' : 'preview.failed')}{' '}<Btn className="link" onClick={() => void build(side)}>{t('action.retry')}</Btn></p>}
          </figure>
        })}
      </div>
    </>
  }

  // What the frame says is the page's word: shown as text, and nothing else is done with it.
  addEventListener('message', ({ source, data }: MessageEvent<{ blocked?: unknown; stopped?: unknown; why?: unknown } | null>) => {
    const about = data?.blocked ?? data?.stopped
    if (typeof about !== 'string' || heard++ >= MOST.heard) return
    const frame = [...el.querySelectorAll('iframe')].find((x) => x.contentWindow === source)
    const page = frame && made[frame.dataset.side as Side]
    if (typeof page !== 'object') return
    const address = about.slice(0, 300), stopped = data?.blocked === undefined
    if (page.asked.some((x) => x.address === address && (x.not || !stopped)) || page.asked.filter(refused).length >= MOST.refused) return
    page.asked.push(stopped ? { address, not: 'failed', why: String(data?.why).slice(0, 300) } : { address, not: /eval$/.test(address) ? 'eval' : 'network' })
    draw()
  }, { signal })

  void allowed().then(draw, (e: unknown) => console.warn('choices not read', e))
  await build(sidesOf(view)[0]!)
  return async (now: Review, file: ReviewFile) => {
    commits.abort()
    commits = new AbortController()
    preview = crypto.randomUUID()
    compiled = new Map()
    r = now
    has = sidesWith(file)
    had = new Map()
    if (!has.base || !has.head) view = has.head ? 'after' : 'before'
    for (const side of ['base', 'head'] as const) if (!has[side]) last[side]?.abort(), delete made[side]
    for (const side of sidesOf(view)) made[side] ??= 'reading'
    await again()
  }
}
/** The frames whose page has come: one more is another page. */
const loaded = new WeakSet<HTMLIFrameElement>()
const SITES = 'pages.sites'
/** One choice is kept after the other: each reads what the last one wrote. */
let keeping = Promise.resolve()
const sitesOf = async () => (await orca.storage.get(SITES).catch(() => undefined) ?? {}) as Record<string, string[]>
/** What the page met while it ran. */
const refused = (x: Asked) => x.not === 'network' || x.not === 'eval' || x.not === 'failed'
