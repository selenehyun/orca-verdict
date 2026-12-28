/** @jsxImportSource ../vendor/react */
// Preview of an HTML file: the page itself, before and after, running in a frame that may request nothing (page-guard.ts), and what it asked for
// and did not get. preview.ts draws it in the place of the file's code.
import { fileStatus, type Review, type ReviewFile, sidesOf as commitsOf } from '../src/format'
import { t } from '../src/i18n'
import type { PageAllowed, PageFile } from '../src/protocol'
import { closeWide, wideScreens } from './conversation'
import { Radios } from './cursor/settings'
import { h } from './diff'
import { announce, LONG } from './github'
import { keepRead, render } from './main'
import { type Asked, buildPage, type Page, type Take } from './page-build'
import { SANDBOX } from './page-guard'
import { hostsOf, isKept, PageList, reason } from './page-list'
import { type Compiled, compiler } from './page-modules'
import { frameRequest, onFrame, whole } from './pending'
import { Btn, drawOver } from './ui'
import { whereOf } from './walk'

const VIEWS = ['before', 'after', 'side'] as const
type View = (typeof VIEWS)[number]
type Side = 'base' | 'head'
/** What the person just let load. `once`: not because its site is always allowed. `came`: what is there, or was sent on to a site that waits for them.
 *  `notKept`: a version is not stored, so it asks again. */
type Letting = { files: Asked[]; once: boolean; came: Set<string>; notKept?: true }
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
  /** The button that was pressed to let something load, or to take it back. */
  let busy: string | undefined
  /** What came of it. `alert`: something went wrong. */
  let told: { text: string; alert?: boolean } | undefined
  /** What they let load, as the worker has it, and the addresses for this page since it was opened, kept or not. */
  let kept: PageAllowed = { loads: [], sites: [], versions: [], repo: false }
  const loads = new Set<string>()
  const folds = new Map<string, boolean>()
  let wide = false
  let heard = 0
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', title)

  /** All that belongs to the commits that show. A newer review gets a new one, so nothing of the old one reaches its pages. */
  function fresh() {
    const end = new AbortController(), preview = crypto.randomUUID()
    /** Ends all that is read at them. */
    const stop = AbortSignal.any([signal, end.signal])
    stopped(stop, preview)
    return {
      end, stop, /** Their name for the worker. */ preview,
      /** What was read, by address and side: a page that is made again asks only for what it did not get. */
      had: new Map<string, PageFile>(),
      /** The modules of these commits, by their text. */
      compiled: new Map<string, Compiled>()
    }
  }
  let commits = fresh()
  function review() {
    const { base, head, github } = commitsOf(r)!
    return { commits: { base, head }, ...(github ? { github } : {}) }
  }
  /** What the person lets load, after this change. What came by something they take back is gone from here, and the answer says so. */
  async function choose(change: { load?: string[]; always?: string[]; takeBack?: string } = {}) {
    const { full, ...now } = await frameRequest('page.allowed', { ...review(), path: id, ...change }, { signal: commits.stop })
    return { full, gone: hold(now) }
  }
  /** Takes it as what holds. True: something is taken back. */
  function hold(now: PageAllowed) {
    const was = kept
    const gone = [...was.sites, ...was.versions].filter((x) => ![...now.sites, ...now.versions].includes(x))
    kept = now
    for (const [key, file] of commits.had) if (gone.some((x) => file.via?.includes(x) || x === `${file.name}@${file.version}`)) commits.had.delete(key)
    return gone.length > 0
  }
  /** Reads what holds. Where it can't be read nothing is always allowed: it may just have been taken back. */
  const readChoices = (now = commits) => choose().then(({ gone }) => gone, (e: unknown) => {
    if (now.stop.aborted) return false // a newer one reads it
    console.warn('choices not read', e)
    return hold({ loads: kept.loads, sites: [], versions: [], repo: false })
  })
  /** Reads for a page, until `stop`; then the worker drops what still waits. `letNow`: what the person lets load in it. `keep`: gets what was read, by its
   *  key and address. */
  function reader({ had, preview }: typeof commits, stop: AbortSignal, letNow: Letting | undefined, keep: (key: string, file: PageFile, address: string) => void) {
    const page = crypto.randomUUID()
    const of = { page, preview, ...review() }
    stopped(stop, page)
    const o = { ...LONG, signal: stop }
    /** How much came from the worker for this page: `room` is what is left with that. */
    let sent = 0
    async function once(key: string, address: string, room: number, take: Take, ask: (room: number, take: Take) => Promise<PageFile>): Promise<PageFile> {
      const was = had.get(key)
      /** Gives its room back. */
      let back: (() => void) | undefined, large = false
      const count: Take = (size) => {
        const undo = take(size)
        large = !undo
        if (undo && !was) sent += size
        return back = undo && (() => (undo(), sent -= size))
      }
      const file = was ?? await ask(room + sent, count).catch((): PageFile => (back?.(), { not: 'offline' }))
      if (file.data !== undefined && !back && !large) count(file.data.length)
      if (large) return { name: file.name, version: file.version, not: 'large' }
      if (!was && file.data !== undefined && !stop.aborted) keep(key, file, address)
      return file
    }
    return {
      async library(address: string, room: number, take: Take, { within, sites: from }: { within?: { address: string; version?: string }; sites?: string[] }) {
        const lets = [...loads, ...kept.loads, ...(letNow?.once ? letNow.files.filter((x) => !x.version).map((x) => x.address) : [])]
        const version = letNow?.files.find((x) => x.address === address)?.version
        // The address itself waited for the person, or came with one that did. It may be sent on to any site they let.
        const isLet = !!from || lets.includes(address)
        const file = await once(within ? `${address} ${within.address} ${within.version}` : address, address, room, take, (room, take) => whole('page.library', {
          ...of, address, room, ...(version ? { allow: version } : {}), ...(within ? { within } : {}),
          ...(isLet ? { sites: [...new Set([...(from ?? []), ...lets.map((x) => new URL(x).host)])] } : {})
        }, o, take))
        if (file.notKept && letNow) letNow.notKept = true
        for (const x of letNow?.files ?? []) if (address === x.address ? file.data !== undefined || file.at : file.at === x.address && file.data !== undefined) letNow!.came.add(x.address)
        return { ...file, sites: isLet && file.name && !file.version ? file.name.split(', ') : [] }
      },
      file: (side: Side, path: string, room: number, take: Take) => once(`${side} ${path}`, path, room, take, (room, take) => whole('page.file', { ...of, path, ref: of.commits[side], room }, o, take))
    }
  }
  const builds: Partial<Record<Side, Promise<void>>> = {}
  const build = (side: Side, letNow?: Letting) => builds[side] = make(side, letNow)
  async function make(side: Side, letNow?: Letting): Promise<void> {
    last[side]?.abort()
    const mine = last[side] = new AbortController(), of = commits
    // Ends when the preview closes, the review shows another commit, a newer build starts, or the time is over.
    const time = new AbortController()
    const timer = setTimeout(() => time.abort(), READ_MS)
    const stop = AbortSignal.any([of.stop, mine.signal, time.signal])
    const got: [key: string, file: PageFile, address: string][] = []
    const read = reader(of, stop, letNow, (...x) => got.push(x))
    const over = new AbortController()
    made[side] ??= 'reading'
    const page = await buildPage(whereOf(side, id, r).where!.path, { ...read, file: (...x) => read.file(side, ...x), compile: compiler(of.compiled, AbortSignal.any([stop, over.signal])) }, stop, r.github ? undefined : r.files.find((x) => x.path === id)?.content?.[side])
      .catch((e: unknown) => (console.warn('page not built', e), 'failed' as const))
    clearTimeout(timer)
    over.abort()
    if (of.stop.aborted) return
    if (mine.signal.aborted) return last[side] === mine ? undefined : builds[side]
    // What the page did not take is not kept.
    if (typeof page === 'object') for (const [key, file, address] of got) if (!page.asked.some((x) => x.not && x.address === address)) of.had.set(key, file)
    const was = made[side]
    // The same page runs on, so what it was refused meanwhile stays in the list.
    if (typeof page === 'object' && typeof was === 'object' && was.html === page.html) page.asked.push(...was.asked.filter(refused))
    made[side] = page
    heard = 0
    draw()
  }
  const sidesOf = (v: View): Side[] => v === 'side' ? ['base', 'head'] : v === 'before' ? ['base'] : ['head']
  /** Until the last of the builds that end one another is done. `letNow` goes only to the builds this starts. */
  const again = (letNow?: Letting) => Promise.all((['base', 'head'] as const).filter((side) => made[side]).map((side) => build(side, letNow)))
  function show(v: View) {
    view = v
    for (const side of sidesOf(v)) if (!made[side]) void build(side)
    draw()
  }
  /** The page is made again with these, by the rules and within the limits of any other file. */
  async function load(files: Asked[], at: string, always?: true) {
    const back = leave(at)
    const now = commits
    let notKept: 'page.failed' | 'page.full' | 'page.notKept' | undefined
    if (always) notKept = await choose({ always: [...new Set(files.flatMap(hostsOf))] }).then(({ full }) => full && 'page.full', (e: unknown) => (console.warn('site not allowed', e), 'page.failed' as const))
    if (now.stop.aborted) return back()
    if (notKept) return back({ text: t(notKept), alert: true })
    const mine: Letting = { files, once: !always, came: new Set() }
    await again(mine)
    if (now.stop.aborted) return back() // the page of the new commit says what it waits for
    // Not loaded: the row says why, and has the button again where another press can help.
    const of = new Map(files.map((x) => [x.address, x]))
    for (const page of pagesOn()) page.asked = page.asked.map((y) => y.not && of.has(y.address) ? { ...of.get(y.address), ...y, ask: y.ask ?? (y.not === 'offline' || undefined) } : y)
    const left = new Map(pagesOn().flatMap((page) => page.asked).filter((y) => y.not && of.has(y.address)).map((y) => [y.address, y]))
    const come = files.filter((x) => mine.came.has(x.address) && !left.has(x.address))
    const mayStay = always ? [] : come.filter((x) => !x.version).map((x) => x.address)
    for (const x of mayStay) loads.add(x)
    const isLost = mayStay.length > 0 && await choose({ load: mayStay }).then(({ full }) => full, (e: unknown) => (console.warn('choice not kept', e), true))
    if (now.stop.aborted) return back()
    notKept = isLost || mine.notKept ? 'page.notKept' : undefined
    const [one] = left.values()
    back({
      text: [come.length ? t('page.loaded', { list: [...new Set(come.map((x) => [x.name, x.version].filter(Boolean).join(' ')))].join(', ') }) : '',
        one ? `${t('page.out', { n: left.size })}${left.size === 1 ? `. ${reason(one)}` : ''}` : come.length ? '' : t('preview.failed'), notKept ? t(notKept) : ''].filter(Boolean).join(' · '),
      alert: !!notKept || !come.length
    })
  }
  /** The page is made again without what came by it. */
  async function takeBack(name: string, at: string) {
    const back = leave(at), now = commits
    try {
      await choose({ takeBack: name })
    } catch (e) {
      if (now.stop.aborted) return back()
      console.warn('choice not taken back', e)
      return back({ text: t('page.failed'), alert: true })
    }
    await again()
    back({ text: t('page.tookBack', { name }) })
  }
  /** `at`: the button that was pressed, and is busy now. Gives what ends that: it says what came of it, and brings the focus back to the button, or to
   *  the one that has its place in the list by then. */
  function leave(at: string) {
    const list = at.startsWith('page.takeBack:') ? '.page-in' : '.page-out:not(.page-in)'
    const stops = () => [...el.querySelectorAll<HTMLElement>(`${list} [data-stop]`)]
    const place = stops().findIndex((x) => x.dataset.anchor === at)
    busy = at
    told = undefined
    draw()
    return (now?: typeof told) => {
      busy = undefined
      if (signal.aborted) return
      told = now
      draw()
      if (now && !now.alert) announce(now.text)
      if (document.activeElement !== document.body) return
      const left = stops()
      ;(left.find((x) => x.dataset.anchor === at) ?? left[Math.min(place, left.length - 1)] ?? el.querySelector<HTMLElement>(`${list} .page-fold`) ?? el.querySelector<HTMLElement>('.page-fold, .btn'))?.focus({ preventScroll: true })
    }
  }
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
      {told && <p className="page-told" role={told.alert ? 'alert' : undefined}>{told.text}</p>}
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

  // Changed in another preview, or by now the worker knows the repository: what is no more allowed ends here too, and what is by now comes.
  const listener = onFrame('page.allowedNow', async () => {
    const now = commits, gone = await readChoices()
    if (now.stop.aborted) return
    const waits = !busy && Object.values(made).some((page) => page === 'reading' || (typeof page === 'object' && page.asked.some((x) => x.ask && isKept(kept, x))))
    if (gone || waits) await again()
    draw()
  })
  signal.addEventListener('abort', () => listener.dispose(), { once: true })

  await readChoices()
  await build(sidesOf(view)[0]!)
  return async (now: Review, file: ReviewFile) => {
    commits.end.abort()
    commits = fresh()
    told = undefined
    r = now
    has = sidesWith(file)
    if (!has.base || !has.head) view = has.head ? 'after' : 'before'
    for (const side of ['base', 'head'] as const) if (!has[side]) last[side]?.abort(), delete made[side]
    for (const side of sidesOf(view)) made[side] ??= 'reading'
    const mine = commits
    await readChoices()
    if (!mine.stop.aborted) await again()
  }
}
/** Tells the worker once `stop` ends a page, or a preview with all that is of it. */
const stopped = (stop: AbortSignal, page: string) => stop.addEventListener('abort', () => void frameRequest('page.stop', { page }).catch(() => {}), { once: true })
/** The frames whose page has come: one more is another page. */
const loaded = new WeakSet<HTMLIFrameElement>()
/** What the page met while it ran. */
const refused = (x: Asked) => x.not === 'network' || x.not === 'eval' || x.not === 'failed'
