/** @jsxImportSource ../vendor/react */
// Preview of an HTML file: the page itself, before and after, running in a frame that reaches nothing (page-guard.ts), and what it asked for
// and did not get. preview.ts draws it in the place of the file's code; a frame moved to another place in the document would start again.
import type { Review, ReviewFile } from '../src/format'
import { t } from '../src/i18n'
import type { PageFile } from '../src/protocol'
import { closeWide, wideScreens } from './conversation'
import { Radios } from './cursor/settings'
import { h } from './diff'
import { announce, LONG } from './github'
import { render } from './main'
import { type Asked, buildPage, type Page } from './page-build'
import { SANDBOX } from './page-guard'
import { whole } from './pending'
import { Btn, BusyBtn, drawOver } from './ui'
import { whereOf } from './walk'

const VIEWS = ['before', 'after', 'side'] as const
type View = (typeof VIEWS)[number]
type Side = 'base' | 'head'
const NAMES = { base: 'screens.before', head: 'screens.after' } as const
/** Rows of what a running page was refused, at most: it can ask without end. */
const MOST_REFUSED = 20

/** `old` and `next`: the file on each side, where it has one. Gives what takes a newer review in: the page that shows stays until the new one is
 *  made, and is not started again when nothing in it changed. */
export async function drawPage(el: HTMLElement, signal: AbortSignal, r: Review, { path: id }: ReviewFile, old?: string, next?: string) {
  let text = { base: old, head: next }
  const title = id.slice(id.lastIndexOf('/') + 1)
  const made: Partial<Record<Side, Page | 'reading' | 'failed'>> = {}
  /** Of each side: the last build started. An older one that ends later is dropped. */
  const last: Partial<Record<Side, object>> = {}
  let view: View = next === undefined ? 'before' : 'after'
  /** The address whose package the person just let load. */
  let letting = ''
  let wide: HTMLElement | undefined

  const library = (address: string, allow?: true): Promise<PageFile> => {
    const base = whereOf('base', 'package.json', r).where!
    return whole('page.library', { address, base: { ref: base.ref, ...(base.github ? { github: base.github } : {}) }, ...(allow ? { allow } : {}) }, LONG).catch(() => ({ not: 'offline' }))
  }
  async function build(side: Side) {
    const { path, ref, github } = whereOf(side, id, r).where!
    const mine = last[side] = {}
    made[side] ??= 'reading'
    const page = await buildPage(text[side]!, path, {
      library,
      file: (path) => whole('page.file', { path, ref, ...(github ? { github } : {}) }, LONG).catch(() => ({ not: 'offline' }))
    }).catch((e: unknown) => (console.warn('page not built', e), 'failed' as const))
    if (signal.aborted || last[side] !== mine) return
    const was = made[side]
    // The same page runs on, so what it was refused meanwhile stays in the list.
    if (typeof page === 'object' && typeof was === 'object' && was.html === page.html) page.asked.push(...was.asked.filter(refused))
    made[side] = page
    draw()
  }
  const sidesOf = (v: View): Side[] => v === 'side' ? ['base', 'head'] : v === 'before' ? ['base'] : ['head']
  const again = () => Promise.all((['base', 'head'] as const).filter((side) => made[side]).map(build))
  function show(v: View) {
    view = v
    for (const side of sidesOf(v)) if (!made[side]) void build(side)
    draw()
  }
  async function allow({ address, name }: Asked) {
    letting = address
    draw()
    await library(address, true)
    await again()
    letting = ''
    if (signal.aborted) return
    announce(t('page.libraries', { list: usedBy(pagesOn()).join(', ') || name! }))
    draw()
    const at = wide?.isConnected ? wide : el
    if (document.activeElement === document.body) at.querySelector<HTMLElement>('summary, .btn')?.focus({ preventScroll: true })
  }
  const pagesOn = () => sidesOf(view).map((side) => made[side]).filter((x): x is Page => typeof x === 'object')
  function draw() {
    drawOver(el, <Body />)
    if (wide?.isConnected) drawOver(wide, <Body full />)
  }

  function Body({ full = false }) {
    const pages = pagesOn()
    const out = [...new Map(pages.flatMap((x) => x.asked).filter((x) => x.not).map((x) => [x.address, x])).values()]
    const used = usedBy(pages)
    const sides = sidesOf(view)
    return <>
      <div className="screens-head">
        <span className="screens-name"><b title={title}>{title}</b>{!!used.length && <span className="gh-hint" title={t('page.libraries', { list: used.join(', ') })}>{used.join(' · ')}</span>}</span>
        {text.base !== undefined && text.head !== undefined && <Radios className="segmented" label={t('screens.views')} values={VIEWS} chosen={() => view} choose={show}
          item={(v) => ({ className: 'seg', children: t(v === 'side' ? 'screens.view.side' : `screens.${v}`), ...{ 'data-anchor': `page.${full ? 'full.' : ''}${v}:${id}` } })} />}
        {full ? <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), render())}><kbd>Esc</kbd>{` ${t('gh.backToCode')}`}</Btn>
          : <Btn className="btn" aria-label={`${t('gh.wide')}, ${title}`} data-anchor={`screens.wide:${id}`} onClick={() => {
            wide = h('div', { class: 'file-preview page-wide', role: 'group', 'aria-label': title })
            wideScreens(id, () => signal.aborted ? undefined : wide)
            render()
            draw()
          }}>{t('gh.wide')}</Btn>}
      </div>
      {!!out.length && <details className="page-out" open={out.some((x) => x.ask)}>
        <summary>{t('page.out', { n: out.length })}</summary>
        <ul>{out.map((x) => <li key={x.address}>
          <code>{x.address}</code>
          <span>{t(`page.not.${x.not!}`, { name: [x.name, x.version].filter(Boolean).join(' ') })}</span>
          {x.ask && <BusyBtn busy={letting === x.address} disabled={!!letting} className="btn sm" data-anchor={`page.load:${x.address}`} onClick={() => void allow(x)}>{t('page.load', { name: x.name! })}</BusyBtn>}
        </li>)}</ul>
        {out.some((x) => x.not === 'offline') && <Btn className="btn sm" onClick={() => void again()}>{t('gh.retry')}</Btn>}
      </details>}
      <div className="page-frames">
        {/* A side seen once stays where the person left it while the other one shows. */}
        {(['base', 'head'] as const).filter((side) => made[side] && (!full || sides.includes(side))).map((side) => {
          const page = made[side]
          return <figure key={side} hidden={!sides.includes(side)}>
            {view === 'side' && <figcaption>{t(NAMES[side])}</figcaption>}
            {typeof page === 'object' ? <iframe key={page.html} sandbox={SANDBOX} srcDoc={page.html} title={`${title}, ${t(NAMES[side])}`} data-side={side} />
              : page === 'failed' ? <p role="alert">{t('preview.failed')}{' '}<Btn className="link" onClick={() => void build(side)}>{t('action.retry')}</Btn></p>
              : <p className="gh-hint" role="status">{t('preview.loading')}</p>}
          </figure>
        })}
      </div>
    </>
  }

  // What the frame says is the page's word: shown as text, and nothing else is done with it.
  addEventListener('message', ({ source, data }: MessageEvent<{ blocked?: unknown } | null>) => {
    const frame = [el, wide].flatMap((x) => [...(x?.querySelectorAll('iframe') ?? [])]).find((x) => x.contentWindow === source)
    const page = frame && made[frame.dataset.side as Side]
    if (typeof page !== 'object' || typeof data?.blocked !== 'string') return
    const address = data.blocked.slice(0, 300)
    if (page.asked.some((x) => x.address === address) || page.asked.filter(refused).length >= MOST_REFUSED) return
    page.asked.push({ address, not: /eval$/.test(address) ? 'eval' : 'network' })
    draw()
  }, { signal })

  await build(sidesOf(view)[0]!)
  return async (now: Review, old?: string, next?: string) => {
    r = now
    text = { base: old, head: next }
    if (old === undefined || next === undefined) view = next === undefined ? 'before' : 'after'
    for (const side of ['base', 'head'] as const) if (text[side] === undefined) delete made[side], delete last[side]
    for (const side of sidesOf(view)) made[side] ??= 'reading'
    await again()
  }
}
const refused = (x: Asked) => x.not === 'network' || x.not === 'eval'
const usedBy = (pages: Page[]) => [...new Set(pages.flatMap((x) => x.asked).filter((x) => x.name && !x.not).map((x) => `${x.name} ${x.version}`))]
