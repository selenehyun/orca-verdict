/** @jsxImportSource ../vendor/react */
// The history of the selected lines, under them as the usages are (symbols.ts): the commits on the right, the chosen one's diff of
// these lines and its PR's review comments on them on the left. src/line-history.ts reads them. One is open at a time, in an element
// that stays over redraws, as high from the start as it will be: what arrives moves no code.
import type { Hunk, Review, ReviewFile } from '../src/format'
import { anchorLine, commentTime, type GhThread, historyLines, type LineAnchor, oldAnchor, threadOn } from '../src/gh-model'
import { t, text as textOf } from '../src/i18n'
import { selectionHead } from '../src/cursor/interact'
import type { HistoryAnswer, HistoryRow } from '../src/protocol'
import { h, newId, showInZone } from './diff'
import { HunksDiff } from './finding-card'
import { shownFile } from './forms'
import { announce, fullTime } from './github'
import { render, review, shows } from './main'
import { onFrame, whole, why } from './pending'
import { commentCard } from './thread'
import { Btn, drawOver, Own, type ReactElement } from './ui'
import { whereOf } from './walk'

/** Its key among the cards of a line. */
export const HISTORY = 'line-history'
/** Read once for as long as the history is open; a failure stays until it is asked again. */
type Read<T> = { value?: T; error?: string }
/** A commit's diff of the lines, the name its file had, and, where the diff has other lines too, which of its new ones they are. */
type Patch = { hunks: Hunk[]; path: string; on?: number[] }
type Open = {
  id: string
  path: string
  anchor: LineAnchor
  /** The lines it is of. `head`: new ones, so only this change's own commits. */
  of: ReturnType<typeof historyLines>
  source: Review
  head: string
  /** From answers that ended, in order, and where the next one goes on: a failed one is asked again. */
  placed: HistoryRow[]
  /** Known, with others between them and the placed ones that may still come. */
  loose: HistoryRow[]
  next?: number
  /** The sha of the chosen commit. */
  chosen?: string
  end?: HistoryAnswer | { error: string }
  patches: Map<string, Read<Patch>>
  threads: Map<string, Read<GhThread[]>>
  stop: AbortController
  el: HTMLElement
  /** Puts the keyboard back on the lines. */
  back(): void
}
let open: Open | undefined
/** Not on the page yet: new lines, whose box is one sentence or a list, wait for the answer. */
let waiting = false

/** The review names a place its history can be read from. */
export const hasHistory = (path: string) => !!review && !!whereOf('base', path, review).where
export const historySig = (path: string) => (placed()?.path === path ? open!.id : undefined)
/** The one on the page. Lines of another review or another head are not these: it ends. */
function placed(): Open | undefined {
  if (open && review && (!shows(open.source) || selectionHead(review) !== open.head)) open.stop.abort(), open = undefined
  return waiting ? undefined : open
}

export function openHistory(path: string, anchor: LineAnchor, back: () => void) {
  const source = review
  const file = source?.files.find((f) => f.path === path)
  if (!source || !file || !hasHistory(path)) return
  open?.stop.abort()
  const of = historyLines(file, anchor.side, anchor.startLine ?? anchor.line, anchor.line)
  const el = h('div', { class: 'line-history', role: 'group', 'aria-label': t('history.title') })
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.isComposing) return
    e.preventDefault()
    e.stopPropagation()
    if (!e.repeat) closeHistory()
  })
  const o = open = { id: newId(), path, anchor, of, source, head: selectionHead(source), placed: [], loose: [], patches: new Map(), threads: new Map(), stop: new AbortController(), el, back }
  waiting = of.ref === 'head'
  const from = document.activeElement
  const slow = waiting && setTimeout(() => {
    if (open !== o) return
    document.documentElement.classList.add('symbols-busy')
    announce(t('history.reading'))
  }, 150)
  if (!waiting) show(o)
  void read(o).then(() => {
    if (slow) clearTimeout(slow), document.documentElement.classList.remove('symbols-busy')
    if (open !== o || !waiting) return
    waiting = false
    // They went on to something else, such as a comment: it keeps the keyboard and its place.
    if (document.activeElement === from) return show(o)
    draw()
    render()
    announce(noteOf(o))
  })
}
function show(o: Open) {
  draw()
  render()
  requestAnimationFrame(() => {
    if (open !== o) return
    ;(o.el.querySelector<HTMLElement>('[role="listbox"]') ?? o.el.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
    showInZone(o.el)
  })
}
export function closeHistory(): boolean {
  if (!open) return false
  const { back, stop } = open
  const seen = !waiting
  stop.abort()
  open = undefined
  waiting = false
  if (seen) render()
  back()
  return true
}

const repoOf = ({ github }: Review) => (github ? { github: { owner: github.owner, repo: github.repo } } : {})
/** The first commits, or those after the ones shown. */
async function read(o: Open) {
  const { next: skip, end: was } = o
  o.end = undefined
  if (was) {
    draw()
    // The button that asked is gone while it reads.
    o.el.querySelector<HTMLElement>('[role="listbox"]')?.focus({ preventScroll: true })
  }
  const { repo } = o.source
  // Lines no commit has yet are new, and that is all there is to say.
  if (o.of.ref === 'head' && repo && !repo.headSha && !o.source.github) return void (o.end = { rows: [] })
  const { where } = whereOf(o.of.ref, o.path, o.source)
  const since = o.of.ref === 'head' ? whereOf('base', o.path, o.source).where?.ref : undefined
  const end = await whole('history.find', { id: o.id, path: where!.path, line: o.of.line, endLine: o.of.endLine, ref: where!.ref, ...(since ? { since } : {}), ...repoOf(o.source), ...(skip ? { skip } : {}) }, { signal: o.stop.signal, timeoutMs: 90_000 })
    .catch((e: unknown) => ({ error: textOf(why(e)) }))
  if (open !== o) return
  o.end = end
  if ('rows' in end) {
    o.placed = [...o.placed, ...end.rows]
    // The chosen one stays, also when it is older than these.
    const last = end.last ?? []
    o.loose = [...o.loose.filter((r) => (skip || r.sha === o.chosen) && !last.some((x) => x.sha === r.sha)), ...last]
    o.next = end.next
  }
  draw()
}
/** Commits found so far; their PRs come with the answer. */
function receive({ id, rows }: { id: string; rows: HistoryRow[] }) {
  if (open?.id !== id || open.end) return
  open.loose = rows
  draw()
}

/** Asks once, and draws when it is there. */
function ask<T>(o: Open, into: Map<string, Read<T>>, key: string, get: () => Promise<T>) {
  if (into.has(key)) return
  const read: Read<T> = {}
  into.set(key, read)
  void get().then((value) => { read.value = value }, (e: unknown) => { read.error = textOf(why(e)) }).then(() => open === o && draw())
}
let resting: ReturnType<typeof setTimeout> | undefined
/** What the chosen commit's side still needs. Not while the arrows run through the list. */
function readChosen(o: Open, row: HistoryRow) {
  clearTimeout(resting)
  const at = repoOf(o.source)
  const options = { signal: o.stop.signal, timeoutMs: 60_000 }
  resting = setTimeout(() => {
    if (open !== o || o.chosen !== row.sha) return
    if (!row.hunks) ask(o, o.patches, row.sha, () => whole('history.patch', { ...at, path: row.path, sha: row.sha, lines: row.lines ?? [] }, options))
    const path = patchOf(o, row)?.value?.path
    if (row.pull && path) ask(o, o.threads, threadsKey(row, path), () => whole('history.threads', { ...at, path, number: row.pull!.number }, options).then((x) => x.threads))
  }, 200)
}
const patchOf = (o: Open, { sha, hunks, path }: HistoryRow): Read<Patch> | undefined => (hunks ? { value: { hunks, path } } : o.patches.get(sha))
/** The threads are on the file as the PR named it. */
const threadsKey = ({ pull }: HistoryRow, path: string) => `${pull?.number} ${path}`

const rowsOf = ({ placed, loose }: Open) => [...placed, ...loose.filter((r) => !placed.some((x) => x.sha === r.sha))]

function draw() {
  const o = open
  if (!o) return
  const rows = rowsOf(o)
  const row = rows.find((r) => r.sha === o.chosen) ?? rows[0]
  o.chosen = row?.sha
  if (row) readChosen(o, row)
  drawOver(o.el, <History o={o} row={row} />)
}
function choose(o: Open, at: number) {
  const rows = rowsOf(o)
  const row = rows[Math.max(0, Math.min(at, rows.length - 1))]
  if (!row || row.sha === o.chosen) return
  o.chosen = row.sha
  draw()
  o.el.querySelector('.lh-code')!.scrollTop = 0
  o.el.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
}

function noteOf(o: Open): string {
  const { end, of, source } = o
  const rows = rowsOf(o)
  if (!end) return t('history.reading')
  if ('error' in end) return t('history.failed', { error: end.error })
  const pr = source.github ? 'yes' : 'no'
  // One commit of its own is the diff they are looking at.
  const said = of.ref === 'head' ? t(rows.length > 1 ? 'history.own' : 'history.new', { pr }) : rows.length || end.older || end.cut || end.next !== undefined ? '' : t('history.none')
  return [said, end.cut && t('history.cut'), end.older && of.ref === 'base' && t(`history.${end.older}`)].filter(Boolean).join(' ')
}
function History({ o, row }: { o: Open; row?: HistoryRow }) {
  const { end, of } = o
  const rows = rowsOf(o)
  const listed = of.ref === 'base' || rows.length > 1
  const note = noteOf(o)
  const again = end && ('error' in end ? t('action.retry') : end.next !== undefined && t('history.more'))
  const lines = `${of.line}${of.endLine > of.line ? `–${of.endLine}` : ''}`
  o.el.classList.toggle('lh-only-note', !listed)
  return <>
    <div className="lh-head">
      <b>{t('history.title')}</b>
      <span className="where">{`${o.path.slice(o.path.lastIndexOf('/') + 1)}:${lines} · ${t(of.ref === 'base' ? 'side.base' : 'side.head')}`}</span>
      {listed && !!rows.length && <span className="lh-count">{t('history.count', { n: rows.length })}</span>}
      <span className="spacer" />
      <Btn className="icon-btn" title={t('action.close')} aria-label={t('action.close')} onClick={() => closeHistory()}>×</Btn>
    </div>
    {listed && <div className="lh-body">
      <div className="lh-code" role="region" aria-label={row?.subject ?? t('history.title')} tabIndex={0}>{row && <Commit o={o} row={row} />}</div>
      <div className="lh-list" role="listbox" tabIndex={0} data-key="history.list" aria-label={t('history.title')} aria-busy={!end} aria-activedescendant={row && `lh-${row.sha}`} onKeyDown={(e) => {
        const at = rows.findIndex((r) => r.sha === o.chosen)
        const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: rows.length - 1 }[e.key]
        if (e.metaKey || e.ctrlKey || e.altKey || (to === undefined && e.key !== 'Enter')) return
        e.preventDefault()
        if (to !== undefined) choose(o, to)
        else if (!e.repeat) o.el.querySelector<HTMLElement>('.lh-code')!.focus()
      }}>
        {rows.map((r, i) => (
          <div key={r.sha} id={`lh-${r.sha}`} className="lh-row" role="option" aria-selected={r === row} onClick={() => choose(o, i)}>
            <span className="lh-subject">{r.subject}</span>
            <span className="lh-meta">{r.author} · <time dateTime={r.date} title={fullTime(r.date)}>{commentTime(r.date)}</time>{r.pull && ` · #${r.pull.number}${r.subject.startsWith(r.pull.title) ? '' : ` ${r.pull.title}`}`}</span>
          </div>
        ))}
      </div>
    </div>}
    <div className="peek-note" hidden={!note && !again}>
      <span role="status">{note}</span>
      {again && <Btn className="btn sm" onClick={() => void read(o)}>{again}</Btn>}
    </div>
  </>
}
/** The chosen commit: what it was, its diff of these lines, and what was said of them. */
function Commit({ o, row }: { o: Open; row: HistoryRow }) {
  const { pull } = row
  const patch = patchOf(o, row)
  const { hunks, path = row.path, on } = patch?.value ?? {}
  const read = o.threads.get(threadsKey(row, path))
  const threads = hunks && read?.value?.filter((x) => threadOn(x, hunks, on))
  const others = read?.value?.filter((x) => !threads?.includes(x)).reduce((n, x) => n + x.comments.length, 0)
  const retry = (from: Map<string, unknown>, key: string) => <Btn className="link" onClick={() => { from.delete(key); draw() }}>{t('action.retry')}</Btn>
  return <>
    <div className="lh-what">
      <b>{row.subject}</b>
      <span className="lh-meta">{row.author} · <time dateTime={row.date} title={fullTime(row.date)}>{commentTime(row.date)}</time> · <code>{row.sha.slice(0, 7)}</code></span>
      {pull && <Btn className="link" title={t('history.openPr', { n: pull.number })} aria-label={`${t('history.openPr', { n: pull.number })}: ${pull.title}`} onClick={() => void orca.shell?.openExternal(pull.url).catch(() => null)}>{`#${pull.number} ${pull.title}`}</Btn>}
    </div>
    {hunks?.length ? hunks.map((hk, i) => <HunksDiff key={i} hunks={[hk]} />) : <p className="gh-hint">{patch?.error ? <>{t('history.diffFailed', { error: patch.error })} {retry(o.patches, row.sha)}</> : t(hunks ? 'history.noDiff' : 'history.diffReading')}</p>}
    {pull && !patch?.error && <section className="gh lh-said" aria-label={t('history.comments')}>
      {threads?.length ? <><h3>{t('history.comments')}</h3>{threads.map((x) => <div key={x.id} className="lh-thread">{x.comments.map((c) => commentCard(c, true, { twice: true }))}</div>)}</>
        : <p className="gh-hint">{read?.error ? <>{t('history.commentsFailed', { error: read.error })} {retry(o.threads, threadsKey(row, path))}</> : threads ? !others && t('history.noComments') : t('history.commentsReading')}</p>}
      {!!others && <p className="gh-hint">{t('history.otherComments', { n: others })}</p>}
    </section>}
  </>
}

/** Under its last line, as a comment being written there. */
export function historyZone(file: ReviewFile): { afterLine: number; oldLine?: number; own: true; node: ReactElement }[] {
  const o = placed()
  if (o?.path !== file.path) return []
  const { side, line } = o.anchor
  const afterLine = anchorLine(shownFile(file), side, line)
  const oldLine = oldAnchor(shownFile(file), side, line)
  return afterLine ? [{ afterLine, ...(oldLine ? { oldLine } : {}), own: true, node: <Own key={HISTORY} el={o.el} /> }] : []
}
/** An element put in another place loses its scroll: gives it back once it is laid out. */
export function keepHistoryScroll() {
  const at = [...(open?.el.querySelectorAll('.lh-code, .lh-list') ?? [])].map((el) => [el, el.scrollTop] as const)
  return () => { for (const [el, top] of at) el.scrollTop = top }
}
export const wireHistory = () => void onFrame('history.live', receive)
