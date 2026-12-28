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
import { flash, keepRead, render } from './main'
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
const SIDES = ['base', 'head'] as const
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
  /** `of`: the commits a page is made of. */
  const made: Partial<Record<Side, Page & { of: typeof commits; needs: Set<string> } | Empty>> = {}
  /** Of each side: the last build started. A newer one ends it. */
  const last: Partial<Record<Side, { end: AbortController; pending?: { of: Of; letNow?: Letting } }>> = {}
  let view: View = has.head ? 'after' : 'before'
  /** The addresses the person let load for this page since it was opened, kept or not. */
  const loads = new Set<string>()
  const folds = new Map<string, boolean>()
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
      /** The modules of these commits, by their text. */
      compiled: new Map<string, Compiled>(),
      /** What the person lets load, as the worker has it, and whether it could be read. */
      kept: { loads: [], sites: [], versions: [] } as PageAllowed, isRead: false,
      revoking: new Set<Promise<boolean>>(),
      /** The button that was pressed to let something load, or to take it back. */
      busy: undefined as string | undefined,
      /** What came of it. `alert`: something went wrong. */
      told: undefined as { text: string; alert?: boolean } | undefined
    }
  }
  type Of = ReturnType<typeof fresh>
  let commits = fresh(r)
  /** What the person lets load, after this change. Gives what `hold` does, and `full`. */
  async function choose(of: Of, change: { load?: string[]; always?: string[]; takeBack?: string } = {}, takenBack = change.takeBack) {
    const { full, ...now } = await frameRequest('page.allowed', { ...of.asks, path: id, ...change }, { signal: of.stop })
    of.isRead = true
    return { full, gone: hold(of, now, takenBack) }
  }
  /** Takes it as what holds. A page that used a removed permission stops before its replacement is read. */
  function hold(of: Of, now: PageAllowed, takenBack?: string) {
    if (of.stop.aborted) return false
    const gone = new Set([...of.kept.sites, ...of.kept.versions, ...(takenBack ? [takenBack] : [])])
    for (const name of [...now.sites, ...now.versions]) gone.delete(name)
    of.kept = now
    if (!gone.size) return false
    for (const [key, file] of of.had) if (file.needs?.some((name) => gone.has(name))) of.had.delete(key)
    const remove = SIDES.filter((side) => {
      const page = made[side]
      return typeof page === 'object' && [...page.needs].some((name) => gone.has(name))
    })
    if (remove.length) {
      const at = document.activeElement
      const focus = at instanceof HTMLIFrameElement && el.contains(at) && remove.includes(at.dataset.side as Side)
      for (const side of remove) made[side] = 'reading'
      draw()
      if (focus) el.querySelector<HTMLElement>('.screens-head button.btn')?.focus({ preventScroll: true })
    }
    // The worker ends all reads for this repository, including a pending plain Load of another site.
    const rebuild = SIDES.filter((side) => remove.includes(side) || last[side]?.pending?.of === of)
    for (const side of rebuild) {
      const pending = last[side]?.pending
      const choice = pending?.of === of ? pending.letNow : undefined
      if (choice) choice.files = choice.files.filter(({ name, version }) => !version || !gone.has(`${name}@${version}`))
      void build(of, side, choice)
    }
    return !!rebuild.length
  }
  /** Reads what holds. Where it can't be read nothing is always allowed: it may just have been taken back. */
  const readChoices = (of: Of, takenBack?: string) => choose(of, {}, takenBack).then(({ gone }) => gone, (e: unknown) => {
    if (of.stop.aborted) return false // a newer one reads it
    console.warn('choices not read', e)
    of.isRead = false
    return hold(of, { loads: of.kept.loads, sites: [], versions: [] }, takenBack)
  })
  /** Reads for a page, until `stop`; then the worker drops what still waits. `letNow`: what the person lets load in it. `keep`: gets what was read, by its
   *  key and address. */
  function reader(at: Of, stop: AbortSignal, letNow: Letting | undefined, keep: (key: string, file: PageFile, address: string) => void) {
    const page = crypto.randomUUID()
    const { had, asks } = at, of = { page, ...asks }
    stopped(stop, { preview: asks.preview, page })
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
      if (file.data !== undefined && !stop.aborted) keep(key, file, address)
      return file
    }
    return {
      async library(address: string, room: number, take: Take, { within, sites: from }: { within?: { address: string; version?: string }; sites?: string[] }) {
        const lets = [...loads, ...at.kept.loads, ...(letNow?.once ? letNow.files.filter((x) => !x.version).map((x) => x.address) : [])]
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
  const build = (of: Of, side: Side, letNow?: Letting) => builds[side] = make(of, side, letNow)
  async function make(of: Of, side: Side, letNow?: Letting): Promise<void> {
    last[side]?.end.abort()
    const mine: NonNullable<typeof last[Side]> = { end: new AbortController(), pending: { of, letNow } }
    last[side] = mine
    const r = of.review
    // Ends when the preview closes, the review shows another commit, a newer build starts, or the time is over.
    const time = new AbortController()
    const timer = setTimeout(() => time.abort(), READ_MS)
    const stop = AbortSignal.any([of.stop, mine.end.signal, time.signal])
    const got: [key: string, file: PageFile, address: string][] = []
    const choice = letNow && { ...letNow, came: new Set<string>() }
    const read = reader(of, stop, choice, (...x) => got.push(x))
    const over = new AbortController()
    made[side] ??= 'reading'
    const page = await buildPage(whereOf(side, id, r).where!.path, { ...read, file: (...x) => read.file(side, ...x), compile: compiler(of.compiled, AbortSignal.any([stop, over.signal])) }, stop, r.github ? undefined : r.files.find((x) => x.path === id)?.content?.[side])
      .catch((e: unknown) => (console.warn('page not built', e), 'failed' as const))
    clearTimeout(timer)
    over.abort()
    // A reply handed off before the stop can arrive during the permission read. Only the replacement may publish.
    while (of.revoking.size && !of.stop.aborted && !mine.end.signal.aborted) await Promise.all(of.revoking)
    mine.pending = undefined
    if (of.stop.aborted) return
    if (mine.end.signal.aborted) return last[side] === mine ? undefined : builds[side]
    // What the page did not take is not kept.
    const needs = new Set<string>()
    if (typeof page === 'object') {
      for (const [key, file, address] of got) if (!page.asked.some((x) => x.not && x.address === address)) {
        of.had.set(key, file)
        for (const name of file.needs ?? []) needs.add(name)
      }
      if (choice && letNow) {
        for (const address of choice.came) letNow.came.add(address)
        letNow.notKept ||= choice.notKept
      }
    }
    const was = made[side]
    // The same page runs on, so what it was refused meanwhile stays in the list.
    if (typeof page === 'object' && typeof was === 'object' && was.html === page.html) page.asked.push(...was.asked.filter(refused))
    made[side] = typeof page === 'object' ? { ...page, of, needs } : page
    heard = 0
    draw()
  }
  const sidesOf = (v: View): Side[] => v === 'side' ? ['base', 'head'] : v === 'before' ? ['base'] : ['head']
  /** Until the last of the builds that end one another is done. `letNow` goes only to the builds this starts. */
  const again = (of: Of, letNow?: Letting) => Promise.all(SIDES.filter((side) => made[side]).map((side) => build(of, side, letNow)))
  function show(v: View) {
    view = v
    for (const side of sidesOf(v)) if (!made[side]) void build(commits, side)
    draw()
  }
  /** The page is made again with these, by the rules and within the limits of any other file. */
  async function load(of: Of, files: Asked[], at: string, always?: true) {
    const back = leave(of, at), list = of.kept.repo, hosts = always ? [...new Set(files.flatMap(hostsOf))] : []
    let notKept: 'page.failed' | 'page.full' | 'page.notKept' | undefined
    if (always) notKept = await choose(of, { always: hosts }).then(({ full }) => full && 'page.full', (e: unknown) => (console.warn('site not allowed', e), 'page.failed' as const))
    if (notKept && !of.stop.aborted) return back({ text: t(notKept), alert: true })
    const mine: Letting = { files, once: !always, came: new Set() }
    if (!of.stop.aborted) await again(of, mine)
    if (of.stop.aborted) {
      if (always) return cut(back, !notKept || (({ repo, sites }) => !!list && repo === list && hosts.every((x) => sites.includes(x))), undefined, { text: t('page.savedAlways', { name: hosts.join(', ') }) })
      return cut(back, (kept) => files.every((x) => kept.loads.includes(x.address) || (!!list && kept.repo === list && isKept(kept, x))))
    }
    // Not loaded: the row says why, and has the button again where another press can help.
    const by = new Map(files.map((x) => [x.address, x]))
    for (const page of pagesOn()) page.asked = page.asked.map((y) => y.not && by.has(y.address) ? { ...by.get(y.address), ...y, ask: y.ask ?? (y.not === 'offline' || undefined) } : y)
    const left = new Map(pagesOn().flatMap((page) => page.asked).filter((y) => y.not && by.has(y.address)).map((y) => [y.address, y]))
    const come = files.filter((x) => mine.came.has(x.address) && !left.has(x.address))
    const mayStay = always ? [] : come.filter((x) => !x.version).map((x) => x.address)
    for (const x of mayStay) loads.add(x)
    const isLost = mayStay.length > 0 && await choose(of, { load: mayStay }).then(({ full }) => full, (e: unknown) => (console.warn('choice not kept', e), true))
    // The page of the new commit has them, as they are let since this one was opened.
    if (of.stop.aborted) return cut(back, ({ loads }) => mayStay.every((x) => loads.includes(x)), { text: t('page.notKept'), alert: true })
    notKept = isLost || mine.notKept ? 'page.notKept' : undefined
    const [one] = left.values()
    back({
      text: [come.length ? t('page.loaded', { list: [...new Set(come.map((x) => [x.name, x.version].filter(Boolean).join(' ')))].join(', ') }) : '',
        one ? `${t('page.out', { n: left.size })}${left.size === 1 ? `. ${reason(one)}` : ''}` : come.length ? '' : t('preview.failed'), notKept ? t(notKept) : ''].filter(Boolean).join(' · '),
      alert: !!notKept || !come.length
    })
  }
  /** The page is made again without what came by it. */
  async function takeBack(of: Of, name: string, at: string) {
    const back = leave(of, at), list = of.kept.repo, done = { text: t('page.tookBack', { name }) }
    let isStored = false
    try {
      await choose(of, { takeBack: name })
      isStored = true
    } catch (e) {
      console.warn('choice not taken back', e)
      if (!of.stop.aborted) return back({ text: t('page.failed'), alert: true })
    }
    if (!of.stop.aborted) await Promise.all(Object.values(builds))
    if (of.stop.aborted) return cut(back, isStored || (({ repo, sites, versions }) => !!list && repo === list && ![...sites, ...versions].includes(name)), undefined, done)
    back(done)
  }
  /** A new commit came during a choice. `isDone`: the answer came that it is stored. Without an answer it may be too, so what holds for the new one says
   *  whether it counts: only in the list the choice was made in, as the new one may go by another. */
  async function cut(back: () => void, isDone: true | ((now: PageAllowed) => boolean), not?: Of['told'], done?: Of['told']) {
    back()
    let of: Of
    do await ((of = commits), ready)
    while (of !== commits)
    if (signal.aborted) return
    const now = isDone === true || (of.isRead && isDone(of.kept)) ? done : not ?? late()
    if (!now) return
    of.told = now
    draw()
    if (!now.alert) announce(now.text)
  }
  /** `at`: the button that was pressed, and is busy now. Gives what ends that: it says what came of it, and brings the focus back to the button, or to
   *  the one that has its place in the list by then. */
  function leave(of: Of, at: string) {
    const list = at.startsWith('page.takeBack:') ? '.page-in' : '.page-out:not(.page-in)'
    const stops = () => [...el.querySelectorAll<HTMLElement>(`${list} [data-stop]`)]
    const place = stops().findIndex((x) => x.dataset.anchor === at)
    of.busy = at
    of.told = undefined
    draw()
    return (now?: Of['told']) => {
      of.busy = undefined
      if (signal.aborted) return
      of.told = now
      draw()
      if (of.stop.aborted) return // a newer view: `cut` speaks there
      if (now && !now.alert) announce(now.text)
      if (document.activeElement !== document.body) return
      const left = stops()
      ;(left.find((x) => x.dataset.anchor === at) ?? left[Math.min(place, left.length - 1)] ?? el.querySelector<HTMLElement>(`${list} .page-fold`) ?? el.querySelector<HTMLElement>('.page-fold, .btn'))?.focus({ preventScroll: true })
    }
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
    // What one of two sides did not get is in the list as that.
    const asked = [...new Map(pages.flatMap((x) => x.asked).sort((a, b) => Number(!!a.not) - Number(!!b.not)).map((x) => [x.address, x])).values()]
    const sides = sidesOf(view)
    // Whose buttons these are. While one page is still of the commits before, all of them are.
    const of = pages.find((x) => x.of.stop.aborted)?.of ?? commits
    const act = (go: () => unknown) => () => void (of.stop.aborted ? late() : go())
    return <>
      <div className="screens-head">
        <span className="screens-name"><b title={title}>{title}</b></span>
        {has.base && has.head && <Radios className="segmented" label={t('screens.views')} values={VIEWS} chosen={() => view} choose={show}
          item={(v) => ({ className: 'seg', children: t(v === 'side' ? 'screens.view.side' : `screens.${v}`), ...{ 'data-anchor': `page.${v}:${id}` } })} />}
        {wide ? <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), render())}><kbd>Esc</kbd>{` ${t('page.back')}`}</Btn>
          : <Btn className="btn" aria-label={`${t('gh.wide')}, ${title}`} data-anchor={`screens.wide:${id}`} onClick={widen}>{t('gh.wide')}</Btn>}
      </div>
      <PageList asked={asked} kept={of.kept} busy={of.busy} folds={folds} redraw={draw} load={(...x) => act(() => load(of, ...x))()} takeBack={(...x) => act(() => takeBack(of, ...x))()} again={act(() => again(of))} />
      {commits.told && <p className="page-told" role={commits.told.alert ? 'alert' : undefined}>{commits.told.text}</p>}
      <div className="page-frames">
        {/* A side seen once stays where the person left it while the other one shows. */}
        {SIDES.filter((side) => made[side]).map((side) => {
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
  const listener = onFrame('page.allowedNow', async ({ takenBack }) => {
    const of = commits, read = readChoices(of, takenBack)
    if (takenBack) of.revoking.add(read)
    const gone = await read
    of.revoking.delete(read)
    if (of.stop.aborted) return
    if (!gone && !of.busy) for (const side of SIDES) {
      const page = made[side]
      if (page === 'reading' || (typeof page === 'object' && page.asked.some((x) => x.ask && isKept(of.kept, x)))) void build(of, side)
    }
    draw()
  })
  signal.addEventListener('abort', () => listener.dispose(), { once: true })
  addEventListener('pagehide', () => commits.end.abort(), { signal })

  /** The first read of what the person lets load at the newest commits. */
  let ready = readChoices(commits)
  await ready
  await build(commits, sidesOf(view)[0]!)
  return async (now: Review, file: ReviewFile) => {
    commits.end.abort()
    const of = commits = fresh(now)
    has = sidesWith(file)
    if (!has.base || !has.head) view = has.head ? 'after' : 'before'
    for (const side of SIDES) if (!has[side]) last[side]?.end.abort(), delete made[side]
    for (const side of sidesOf(view)) made[side] ??= 'reading'
    await (ready = readChoices(of))
    if (!of.stop.aborted) await again(of)
  }
}
/** Tells the worker once `stop` ends a page, or a preview with all that is of it. */
const stopped = (stop: AbortSignal, of: { preview: string; page?: string }) => stop.addEventListener('abort', () => void frameRequest('page.stop', of).catch(() => {}), { once: true })
/** The frames whose page has come: one more is another page. */
const loaded = new WeakSet<HTMLIFrameElement>()
/** What the page met while it ran. */
const refused = (x: Asked) => x.not === 'network' || x.not === 'eval' || x.not === 'failed'
