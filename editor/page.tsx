/** @jsxImportSource ../vendor/react */
// Preview of an HTML file: the page itself, before and after, running in a frame that reaches nothing (page-guard.ts), and what it asked for
// and did not get. preview.ts draws it in the place of the file's code.
import type { Review, ReviewFile } from '../src/format'
import { t } from '../src/i18n'
import type { PageFile } from '../src/protocol'
import { closeWide, wideScreens } from './conversation'
import { Radios } from './cursor/settings'
import { h } from './diff'
import { announce, LONG } from './github'
import { keepRead, render } from './main'
import { type Asked, buildPage, type Page, type Take } from './page-build'
import { compiler } from './page-modules'
import { SANDBOX } from './page-guard'
import { frameRequest, store, whole } from './pending'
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

/** `old` and `next`: the file on each side, where it has one. Gives what takes a newer review in: the page that shows stays until the new one is
 *  made, and is not started again when nothing in it changed. */
export async function drawPage(el: HTMLElement, signal: AbortSignal, r: Review, { path: id }: ReviewFile, old?: string, next?: string) {
  let text = { base: old, head: next }
  const title = id.slice(id.lastIndexOf('/') + 1)
  const made: Partial<Record<Side, Page | Empty>> = {}
  /** Of each side: the last build started. A newer one ends it. */
  const last: Partial<Record<Side, AbortController>> = {}
  let view: View = next === undefined ? 'before' : 'after'
  /** The address whose package the person just let load. */
  let letting = ''
  /** The addresses of other sites the person let load for this file, of this pull request or branch. */
  const key = JSON.stringify([r.github ? [r.github.owner, r.github.repo, r.github.number] : [r.repo?.workspacePath, r.repo?.head], id])
  const sites = new Set((await sitesOf())[key])
  const compile = compiler(signal)
  let wide = false
  let heard = 0
  el.setAttribute('role', 'group')
  el.setAttribute('aria-label', title)

  /** What was read at the commits that show, by address and side: a page that is made again asks only for what it did not get. */
  let had = new Map<string, PageFile>()
  /** Ends all that is read at the commits that show. */
  let commits = new AbortController()
  /** Ends when the preview closes, the review shows another commit, `also` does, or the time is over; `done`: the work is, before that. */
  function limit(...also: AbortSignal[]) {
    const time = new AbortController()
    const timer = setTimeout(() => time.abort(), READ_MS)
    return { stop: AbortSignal.any([signal, commits.signal, time.signal, ...also]), done: () => clearTimeout(timer) }
  }
  /** Reads for a page, until `stop`; then the worker drops what still waits. `keep`: gets what was read, by its key and address. */
  function reader(stop: AbortSignal, keep: (key: string, file: PageFile, address: string) => void) {
    const page = crypto.randomUUID()
    stop.addEventListener('abort', () => void frameRequest('page.stop', { page }).catch(() => {}), { once: true })
    const o = { ...LONG, signal: stop }
    async function once(key: string, address: string, take: Take | undefined, ask: (take: Take) => Promise<PageFile>): Promise<PageFile> {
      const was = had.get(key)
      if (was) return was
      let full = false
      const file = await ask((size) => !(full = !!take && !take(size))).catch((): PageFile => ({ not: full ? 'large' : 'offline' }))
      if (file.data !== undefined && !stop.aborted) keep(key, file, address)
      return file
    }
    return {
      library(address: string, take?: Take, { within, site, allow }: { within?: string; site?: true; allow?: string } = {}) {
        const { ref, github } = whereOf('base', 'package.json', r).where!
        return once(within ? `${address} ${within}` : address, address, take, (take) => whole('page.library', {
          page, address, base: { ref, ...(github ? { github } : {}) }, ...(allow ? { allow } : {}), ...(within ? { within } : {}), ...(site || sites.has(address) ? { site: true } : {})
        }, o, take))
      },
      file: (side: Side, path: string, take: Take) => {
        const { ref, github } = whereOf(side, id, r).where!
        return once(`${side} ${path}`, path, take, (take) => whole('page.file', { page, path, ref, ...(github ? { github } : {}) }, o, take))
      }
    }
  }
  async function build(side: Side) {
    last[side]?.abort()
    const mine = last[side] = new AbortController()
    const { stop, done } = limit(mine.signal)
    const got: [key: string, file: PageFile, address: string][] = []
    const read = reader(stop, (...x) => got.push(x))
    made[side] ??= 'reading'
    const page = await buildPage(text[side]!, whereOf(side, id, r).where!.path, {
      compile: (at, code, jsx) => compile(at, code, jsx, stop), library: read.library, file: (path, take) => read.file(side, path, take)
    }, stop)
      .catch((e: unknown) => (console.warn('page not built', e), 'failed' as const))
    done()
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
  async function allow({ address, version }: Asked) {
    letting = address
    draw()
    const now = commits
    const { stop, done } = limit()
    const got = await reader(stop, (key, file) => had.set(key, file)).library(address, undefined, version ? { allow: version } : { site: true })
    done()
    if (got.data !== undefined && !now.signal.aborted) {
      if (!got.version) await letSite(address)
      await again()
    }
    if (signal.aborted) return
    letting = ''
    if (now.signal.aborted) return draw() // the page of the new commit says what it waits for
    // Not loaded: the row says why, and has the button again where another press can help.
    if (got.not) for (const page of pagesOn()) page.asked = page.asked.map((x) => x.address === address ? { ...x, ...got, ask: got.ask ?? (got.not === 'offline' || undefined) } : x)
    draw()
    const row = pagesOn().flatMap((page) => page.asked).find((x) => x.address === address)
    announce(row?.not ? t(`page.not.${row.not}`) : t('page.loaded', { list: usedBy(pagesOn()).join(', ') }))
    if (document.activeElement === document.body) el.querySelector<HTMLElement>('summary, .btn')?.focus({ preventScroll: true })
  }
  /** Kept only once it has loaded. */
  async function letSite(address: string) {
    sites.add(address)
    await (keeping = keeping.then(async () => {
      const { [key]: _, ...rest } = await sitesOf()
      await store(SITES, Object.fromEntries([...Object.entries(rest).slice(-199), [key, [...sites].slice(-150)]]))
    }).catch((e: unknown) => console.warn('site not kept', e)))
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
    const out = [...new Map(pages.flatMap((x) => x.asked).filter((x) => x.not).map((x) => [x.address, x])).values()].sort((a, b) => Number(!!b.ask) - Number(!!a.ask))
    const used = usedBy(pages)
    const sides = sidesOf(view)
    return <>
      <div className="screens-head">
        <span className="screens-name"><b title={title}>{title}</b>{!!used.length && <span className="gh-hint" title={t('page.loaded', { list: used.join(', ') })}>{used.join(' · ')}</span>}</span>
        {text.base !== undefined && text.head !== undefined && <Radios className="segmented" label={t('screens.views')} values={VIEWS} chosen={() => view} choose={show}
          item={(v) => ({ className: 'seg', children: t(v === 'side' ? 'screens.view.side' : `screens.${v}`), ...{ 'data-anchor': `page.${v}:${id}` } })} />}
        {wide ? <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), render())}><kbd>Esc</kbd>{` ${t('page.back')}`}</Btn>
          : <Btn className="btn" aria-label={`${t('gh.wide')}, ${title}`} data-anchor={`screens.wide:${id}`} onClick={widen}>{t('gh.wide')}</Btn>}
      </div>
      {!!out.length && <details className="page-out" open={out.some((x) => x.ask)}>
        <summary>{t('page.out', { n: out.length })}</summary>
        <ul>{out.map((x) => {
          const of = [x.name, x.version].filter(Boolean).join(' ')
          return <li key={x.address}>
            {of && <b>{of}</b>}
            {x.ask && <BusyBtn busy={letting === x.address} disabled={!!letting} className="btn sm" aria-label={t('page.load', { name: of })} data-anchor={`page.load:${x.address}`} onClick={() => void allow(x)}>{t('page.loadIt')}</BusyBtn>}
            <code>{x.address}</code>
            <span>{t(`page.not.${x.not!}`)}</span>
          </li>
        })}</ul>
        {out.some((x) => x.not === 'offline') && <Btn className="btn sm" onClick={() => void again()}>{t('gh.retry')}</Btn>}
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
              : <p role="alert">{t(page === 'left' ? 'page.left' : 'preview.failed')}{' '}<Btn className="link" onClick={() => void build(side)}>{t('action.retry')}</Btn></p>}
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

  await build(sidesOf(view)[0]!)
  return async (now: Review, old?: string, next?: string) => {
    commits.abort()
    commits = new AbortController()
    r = now
    text = { base: old, head: next }
    had = new Map()
    if (old === undefined || next === undefined) view = next === undefined ? 'before' : 'after'
    for (const side of ['base', 'head'] as const) if (text[side] === undefined) last[side]?.abort(), delete made[side]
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
const refused = (x: Asked) => x.not === 'network' || x.not === 'eval'
const usedBy = (pages: Page[]) => [...new Set(pages.flatMap((x) => x.asked).filter((x) => x.name && !x.not).flatMap((x) => x.version ? `${x.name} ${x.version}` : x.name!.split(', ')))]
