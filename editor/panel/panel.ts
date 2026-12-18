// The left panel: one list in sections (handed-over findings stay in place with a badge; `batch` levels
// last, each with an accept-all / dismiss-all line),
// one folded 판단 완료 line, and the finding-free files at the end. It only draws src/panel-model.ts and
// asks the editor (PanelHost) to focus, decide and scroll; the document is never touched here. Its width
// lives in orca.storage; "seen" is the editor's opened files.
import { DISMISS_REASONS, type Finding, type Review } from '../../src/format'
import { levelOf, type Level } from '../../src/scale'
import { reasonLabel } from '../../src/decisions'
import { t } from '../../src/i18n'
import { bulkIds, cleanFiles, groupTargets, listTitle, navOrder, panelModel, turnOf, TURN_GLYPH, type Group, type PanelModel, type SevSection } from '../../src/panel-model'
import { css } from './style'

/** What the panel needs from the editor. */
export type PanelHost = {
  review(): Review | undefined
  currentId(): string | undefined
  /** The X selection; a level's "accept all / dismiss all" sets it to that level's findings. */
  selected(): Set<string>
  setSelected(ids: Set<string>): void
  focus(id: string): void
  /** Opens a file's section; opening a finding-free file is what marks it seen. */
  showFile(path: string): void
  /** The files the person opened (seen). */
  opened(): readonly string[]
  /** The editor's own A and D, so "accept all / dismiss all" do exactly what they do on a selection. */
  accept(): void
  dismiss(): void
  mode(): string
  render(): void
  /** The GitHub threads section, when the review is linked to a PR. */
  github?(): HTMLElement | null
  /** GitHub's Viewed files, when linked: then they, not the opened files, count as seen. */
  viewed?(): string[] | undefined
  /** 지적 / 파일: which list shows. Files is the default while there is nothing to decide. */
  tab(): ListTab
  setTab(tab: ListTab): void
  /** Every changed file, in review order, for the files tab. */
  files(): FileRow[]
  /** Sets GitHub Viewed for a file (only an explicit check does); undefined when the review is not linked. */
  toggleViewed?(path: string): void
}
export type ListTab = 'findings' | 'files'
export type FileRow = { path: string; plus: number; minus: number; status?: string; threads: number; viewed?: 'VIEWED' | 'UNVIEWED' | 'DISMISSED'; seen: boolean; current: boolean }

type Child = Node | string | false | undefined | null
function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string | boolean | undefined> = {}, ...children: Child[]) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue
    if (k === 'class') el.className = String(v)
    else el.setAttribute(k, v === true ? '' : v)
  }
  for (const c of children) if (c !== false && c !== undefined && c !== null) el.append(c)
  return el
}
function btn(children: Child[], attrs: Record<string, string | boolean | undefined>, onClick: (e: MouseEvent) => void) {
  const b = h('button', { type: 'button', ...attrs }, ...children)
  b.addEventListener('click', onClick)
  return b
}
const dot = (l: Level) => h('span', { class: 'dot', style: `--sev: var(--tone-${l.tone})`, 'aria-hidden': 'true' })
const levelFor = (f: Finding) => (host?.review() ? levelOf(host.review()!, f.severity) : { id: f.severity, label: f.severity, rank: 0, tone: 'neutral' as const })
const short = (p: string) => p.split('/').pop() ?? p
const WIDTH_KEY = 'panelWidth'
const WIDTH = { min: 260, max: 640, initial: 340 }

const style = document.createElement('style')
style.textContent = css
document.head.append(style)

let host: PanelHost | undefined
const openGroups = new Set<string>()
/** Folds the person opened: decided and clean. */
const openFolds: Record<string, boolean> = { decided: false, clean: false, outside: false }

const root = h('aside', { class: 'panel', 'data-anchor': 'list' })
const head = h('div', { class: 'ph' })
const list = h('div', { class: 'plist' })
const foot = h('div', { class: 'pfoot' })
const handle = h('div', { class: 'resize', role: 'separator', 'aria-orientation': 'vertical', 'data-anchor': 'panel.resize' })
root.append(head, list, foot, handle)
/** Labels on the panel's fixed elements, set on every paint so a language switch reaches them. */
function labelFixed() {
  root.setAttribute('aria-label', t('panel.aria'))
  handle.setAttribute('aria-label', t('panel.widthAria'))
  handle.title = t('panel.widthTitle')
}

void orca.storage.get(WIDTH_KEY).then(
  (w) => setWidth(typeof w === 'number' ? w : WIDTH.initial),
  () => setWidth(WIDTH.initial)
)
function setWidth(px: number) {
  document.body.style.setProperty('--panel-w', `${Math.round(Math.min(WIDTH.max, Math.max(WIDTH.min, px)))}px`)
}

export function mountPanel(next: PanelHost) {
  host = next
  return { render: paint, targets }
}

/** A/D on a grouped row decide the whole group (the X selection wins when there is one). */
function targets(id: string): string[] {
  const r = host?.review()
  return r ? groupTargets(panelModel(r), id) : [id]
}

// ---- drawing ----

/** `rows`: the review whose findings the list shows (a skill chip's filter); counts and coverage stay r's. */
function paint(r: Review, rows: Review = r): HTMLElement {
  const m = panelModel(r)
  const cur = host?.currentId()
  labelFixed()
  head.replaceChildren(...header(m), tabs(r))
  const scroll = list.scrollTop
  const gh = [host?.github?.()].filter((x): x is HTMLElement => !!x)
  if (host?.tab() === 'files') list.replaceChildren(fileTree(host.files()), ...gh)
  else list.replaceChildren(...findingRows(rows === r ? m : panelModel(rows), cur), ...gh, ...cleanRows(r))
  list.scrollTop = scroll
  const cov = cleanFiles(r, seenPaths())
  const covLine = cov.total
    ? btn(
        [
          h('span', { class: cov.seen < cov.total ? 'tx unseen' : 'tx' }, t('panel.seenFiles', { seen: cov.seen, total: cov.total })),
          h('span', { class: 'covbar', 'aria-hidden': 'true' }, h('i', { style: `width: ${(100 * cov.seen) / cov.total}%` }))
        ],
        { class: 'cov', 'data-anchor': 'panel.progress', title: t('panel.cleanOpen') },
        () => {
          openFolds.clean = true
          host?.render()
          requestAnimationFrame(() => list.querySelector('[data-anchor="fold.clean"]')?.scrollIntoView({ block: 'nearest' }))
        }
      )
    : null
  foot.replaceChildren(...(covLine ? [covLine] : []))
  return root
}

function header(m: PanelModel): HTMLElement[] {
  const { open, agent, done } = m.counts
  return [h('div', { class: 'big', 'data-anchor': 'panel.count', role: 'status', 'aria-live': 'polite' }, h('b', {}, String(open)), h('span', {}, t('panel.count', { agent, done })))]
}

/** 지적 n | 파일 n: the two lists. */
function tabs(r: Review): HTMLElement {
  const cur = host!.tab()
  const tab = (id: ListTab, label: string) =>
    btn([label], { class: 'tab', role: 'tab', 'aria-selected': String(cur === id), 'data-anchor': `tab.${id}` }, () => host!.setTab(id))
  return h('div', { class: 'tabs', role: 'tablist', 'aria-label': t('tabs.aria') }, tab('findings', t('tabs.findings', { n: r.findings.length })), tab('files', t('tabs.files', { n: r.files.length })))
}

/** The files tab: like a "Files changed" list, by folder, each with its counts, threads and Viewed box. */
function fileTree(rows: FileRow[]): HTMLElement {
  const box = h('div', { class: 'section files', role: 'list', 'data-anchor': 'section.files' })
  let dir: string | undefined
  for (const f of rows) {
    const at = f.path.lastIndexOf('/')
    const d = at < 0 ? '' : f.path.slice(0, at + 1)
    if (d !== dir) {
      dir = d
      if (d) box.append(h('div', { class: 'dir' }, d))
    }
    const viewedBox = f.viewed && host?.toggleViewed
      ? (() => {
          const c = h('input', { type: 'checkbox', 'aria-label': t('files.viewedAria', { path: f.path }), title: t('files.viewedAria', { path: f.path }) }) as HTMLInputElement
          c.checked = f.viewed === 'VIEWED'
          c.addEventListener('change', () => host!.toggleViewed!(f.path))
          return h('label', { class: 'cb' }, c)
        })()
      : h('span', { class: 'g', 'aria-hidden': 'true' }, f.seen ? '✓' : '○')
    box.append(
      h(
        'div',
        { class: `frow${f.current ? ' cur' : ''}${f.viewed === 'VIEWED' || (!f.viewed && f.seen) ? ' mute' : ''}`, role: 'listitem', 'data-anchor': `file.${f.path}` },
        viewedBox,
        btn(
          [
            h('span', { class: 't', title: f.path }, short(f.path)),
            f.viewed === 'DISMISSED' ? h('span', { class: 'badge warn', title: t('gh.dismissedTitle') }, t('gh.dismissed')) : null,
            f.threads ? h('span', { class: 'badge', title: t('files.threads', { n: f.threads }) }, commentIcon(), String(f.threads)) : null,
            h('span', { class: 'sp' }),
            h('span', { class: 'plus' }, `+${f.plus}`),
            h('span', { class: 'minus' }, `−${f.minus}`)
          ],
          { class: 'fname', 'aria-current': String(f.current) },
          () => host!.showFile(f.path)
        )
      )
    )
  }
  return box
}

/** Octicons comment-16 (MIT): an SVG sized to the line box, where the 💬 emoji sat on its own baseline. */
function commentIcon() {
  const el = h('span', { class: 'ic', 'aria-hidden': 'true' })
  el.innerHTML = '<svg viewBox="0 0 16 16"><path d="M1 2.75C1 1.784 1.784 1 2.75 1h10.5c.966 0 1.75.784 1.75 1.75v7.5A1.75 1.75 0 0 1 13.25 12H9.06l-2.573 2.573A1.458 1.458 0 0 1 4 13.543V12H2.75A1.75 1.75 0 0 1 1 10.25Zm1.75-.25a.25.25 0 0 0-.25.25v7.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h4.5a.25.25 0 0 0 .25-.25v-7.5a.25.25 0 0 0-.25-.25Z"/></svg>'
  return el
}

function row(f: Finding, cur: string | undefined, opts: { group?: Group } = {}) {
  const g = opts.group && opts.group.members.length > 1 ? opts.group : undefined
  const isCur = g ? g.members.some((x) => x.id === cur) : f.id === cur
  const turn = turnOf(f)
  const files = g ? [...new Set(g.members.map((x) => short(x.file)))].join(', ') : ''
  // Handed over: a badge in place (no section of its own); answered: a badge, and the section puts it first.
  const badge = (x: Finding) => {
    const tx = turnOf(x)
    if (tx === 'agent') return h('span', { class: 'badge waiting' }, t('row.waiting'))
    if (!x.decision && x.thread.at(-1)?.from === 'agent') return h('span', { class: 'badge answered' }, t('row.answered'))
    return tx === 'verify' ? h('span', { class: 'verify' }, t('row.verify')) : null
  }
  // v4 marks: not verified, raised by other reviewers too, decided before and to decide again.
  const marks = (x: Finding) => [
    x.revisit ? h('span', { class: 'badge revisit' }, t('row.revisit')) : null,
    x.confidence === 'plausible' ? h('span', { class: 'badge unverified' }, t('conf.plausible')) : null,
    x.agreedBy?.length ? h('span', { class: 'badge agreed', title: t('agreed.title', { who: x.agreedBy.join(', ') }) }, `+${x.agreedBy.length}`) : null
  ]
  const meta = g
    ? h('span', { class: 'm' }, t('row.places', { n: g.members.length, files }), ...g.members.map(badge).filter((b, i, a) => b && a.findIndex((x) => x?.textContent === b.textContent) === i), ...marks(f))
    : h('span', { class: 'm' }, h('span', {}, `${short(f.file)}:${f.line}`), badge(f), ...marks(f))
  const el = btn(
    [
      h('span', { class: 'g', 'aria-hidden': 'true' }, TURN_GLYPH[turn]),
      h('span', { class: 't', title: f.title, 'data-anchor': isCur ? 'list.current' : undefined }, listTitle(f)),
      h('span', { class: 'x' }, g ? `×${g.members.length}` : ''),
      meta
    ],
    {
      class: `row${g ? ' dup' : ''}${f.decision ? ' mute' : ''}`,
      style: `--sev: var(--tone-${levelFor(f).tone})`,
      'aria-current': String(isCur),
      'aria-expanded': g ? String(openGroups.has(g.key)) : undefined,
      'aria-label': g ? t('row.ariaGroup', { level: levelFor(f).label, title: f.title, n: g.members.length }) : t('row.ariaOne', { level: levelFor(f).label, title: f.title, file: f.file, line: f.line }),
      'data-anchor': g ? `group.${g.lead.id}` : `row.${f.id}`
    },
    () => {
      if (g && isCur) toggleGroup(g.key)
      host!.focus(f.id)
    }
  )
  if (!g || !openGroups.has(g.key)) return [el]
  return [
    el,
    h(
      'div',
      { class: 'sub', 'data-anchor': `group.${g.lead.id}.places` },
      ...g.members.map((x) => btn([`${short(x.file)}:${x.line}`], { class: 'loc', 'aria-current': String(x.id === cur), 'data-anchor': `row.${x.id}` }, () => host!.focus(x.id)))
    )
  ]
}
function toggleGroup(key: string) {
  openGroups.has(key) ? openGroups.delete(key) : openGroups.add(key)
}

function sevHead(s: SevSection) {
  return h(
    'div',
    { class: 'sec', 'data-anchor': `section.${s.sev}` },
    dot(s.level),
    h('span', { class: 'name', style: `color: var(--tone-${s.level.tone})` }, s.level.label),
    h('span', { class: 'cnt' }, String(s.open)),
    h('span', { class: 'sp' }),
    s.decided ? h('span', {}, t('sec.done', { n: s.decided })) : null
  )
}
const doneLine = (s: SevSection) => h('div', { class: 'done-line', 'data-anchor': `section.${s.sev}` }, t('sec.allDone', { level: s.level.label, n: s.total }))

/** A fold is open when the person opened it, or while it holds the current finding (A lands there). */
function isOpen(key: string): boolean {
  const f = host?.review()?.findings.find((x) => x.id === host?.currentId())
  if (openFolds[key] || !f) return !!openFolds[key]
  return key === 'decided' && !!f.decision
}
/** A batch level's one line: what accepting or dismissing all of it does, with the count, before any click.
 *  Dismiss opens the card's usual reason choice for all of them; U undoes either at once. */
function bulkLine(s: SevSection) {
  const ids = bulkIds(s)
  if (ids.length < 2) return null
  const pick = () => {
    host!.focus(ids[0])
    host!.setSelected(new Set(ids))
  }
  return h(
    'div',
    { class: 'bulk', 'data-anchor': `bulk.${s.sev}` },
    h('span', { class: 'd' }, s.level.tone === 'info' ? t('bulk.descInfo') : t('bulk.desc')),
    btn([t('bulk.accept', { n: ids.length })], { class: 'btn sm', 'data-anchor': 'btn.bulkAccept' }, () => (pick(), host!.accept())),
    btn([t('bulk.dismiss', { n: ids.length })], { class: 'btn sm', 'data-anchor': 'btn.bulkDismiss' }, () => (pick(), host!.dismiss()))
  )
}
function fold(key: string, label: string, n: number, desc: string, extra?: HTMLElement, cls = '', anchor?: string) {
  const open = isOpen(key)
  const wrap = h('div', { class: `fold${open ? ' open' : ''}${cls}`, 'data-anchor': anchor ?? `fold.${key}` })
  wrap.append(
    btn([h('span', { class: 'n' }, `${label} ${n}`), h('span', { class: 'd' }, desc)], { class: 'fold-toggle', 'aria-expanded': String(open) }, () => {
      openFolds[key] = !open
      host?.render()
    }),
    ...(extra ? [extra] : [])
  )
  return wrap
}

function findingRows(m: PanelModel, cur: string | undefined): HTMLElement[] {
  const out: HTMLElement[] = []
  const first = h('div', { class: 'section', 'data-anchor': 'section.first' })
  m.first.forEach((s) => {
    if (!s.total) return
    if (!s.open) return first.append(doneLine(s))
    first.append(sevHead(s))
    for (const g of s.groups) first.append(...row(g.lead, cur, { group: g }))
  })
  out.push(first)
  // `batch` levels: the same rows, after the others, each headed by its accept-all / dismiss-all line.
  const later = h('div', { class: 'section', 'data-anchor': 'section.batch' })
  for (const s of m.batch) {
    if (!s.total) continue
    if (!s.open) {
      later.append(doneLine(s))
      continue
    }
    const bulk = bulkLine(s)
    later.append(sevHead(s))
    if (bulk) later.append(bulk)
    for (const g of s.groups) later.append(...row(g.lead, cur, { group: g }))
  }
  if (later.childElementCount) out.push(later)
  // Seen outside the change: listed for the record, never decided.
  if (m.outside.length) {
    const sec = h('div', { class: 'section', 'data-anchor': 'section.outside' }, fold('outside', t('section.outside'), m.outside.length, t('outside.desc')))
    if (isOpen('outside'))
      for (const f of m.outside)
        sec.append(h('div', { class: 'row compact outside', title: f.message, 'data-anchor': `row.${f.id}` }, h('span', { class: 'g', 'aria-hidden': 'true' }, '·'), h('span', { class: 't' }, listTitle(f)), h('span', { class: 'm' }, `${short(f.file)}:${f.line}`)))
    out.push(sec)
  }
  if (!m.decided.length) return out
  const drafts = m.decided.filter((f) => !f.decision?.submitted).length
  const decided = h('div', { class: 'section', 'data-anchor': 'section.decided' }, fold('decided', t('fold.decided'), m.decided.length, drafts ? t('fold.drafts', { n: drafts }) : ''))
  if (isOpen('decided')) for (const f of m.decided) decided.append(...row(f, cur))
  out.push(decided)
  return out
}

/** Files without findings, last: one plain row each, folded by default; opening one marks it seen. */
function cleanRows(r: Review): HTMLElement[] {
  const cov = cleanFiles(r, seenPaths())
  if (!cov.total) return []
  const sec = h('div', { class: 'section', 'data-anchor': 'section.clean' }, fold('clean', t('fold.clean'), cov.total, cov.seen < cov.total ? t('clean.unseen', { n: cov.total - cov.seen }) : t('clean.allSeen')))
  if (isOpen('clean'))
    for (const f of cov.files)
      sec.append(
        btn([h('span', { class: 'g', 'aria-hidden': 'true' }, f.seen ? '✓' : '○'), h('span', { class: 't', title: f.path }, short(f.path)), h('span', { class: 'x' }, f.seen ? t('clean.seen') : '')], { class: `row compact clean${f.seen ? ' mute' : ''}`, 'aria-label': t('clean.aria', { path: f.path, seen: f.seen ? 'yes' : 'no' }), 'data-anchor': `file.${f.path}` }, () => host!.showFile(f.path))
      )
  return [sec]
}

// ---- resize: the handle on the border; width saved per person ----
handle.addEventListener('pointerdown', (e) => {
  e.preventDefault()
  handle.setPointerCapture(e.pointerId)
  const startX = e.clientX
  const startW = root.getBoundingClientRect().width
  document.body.classList.add('list-sized') // a width dragged here wins over the narrow-editor cap
  let frame = 0
  const move = (ev: PointerEvent) => {
    setWidth(startW + ev.clientX - startX)
    cancelAnimationFrame(frame)
    frame = requestAnimationFrame(() => host?.render())
  }
  const up = () => {
    handle.removeEventListener('pointermove', move)
    handle.removeEventListener('pointerup', up)
    void orca.storage.set(WIDTH_KEY, root.getBoundingClientRect().width).catch((err: unknown) => console.warn('panel width not saved', err))
    host?.render()
  }
  handle.addEventListener('pointermove', move)
  handle.addEventListener('pointerup', up)
})
handle.addEventListener('dblclick', () => {
  document.body.classList.remove('list-sized')
  setWidth(WIDTH.initial)
  void orca.storage.set(WIDTH_KEY, WIDTH.initial).catch(() => {})
  host?.render()
})

// ---- keys: registered before the editor's own listener, so these win; the rest pass through ----
document.addEventListener(
  'keydown',
  (e) => {
    const r = host?.review()
    if (!host || !r || e.defaultPrevented || e.altKey) return
    const t = e.target as HTMLElement
    if (t.matches('textarea, input') && !t.classList.contains('inputarea')) return
    const mod = e.metaKey || e.ctrlKey
    const idle = host.mode() === 'none'
    if (mod) return
    else if (!idle) return
    else if ((e.key === 'j' || e.key === 'k') && host.tab() === 'files') return
    else if (e.key === 'j' || e.key === 'k') {
      const order = navOrder(panelModel(r))
      if (!order.length) return
      const cur = host.currentId()
      const lead = order.findIndex((id) => id === cur || targets(id).includes(cur ?? ''))
      host.focus(order[(lead + (e.key === 'j' ? 1 : -1) + order.length) % order.length])
    } else if (e.key === 'Enter' && !t.closest('button, a, summary')) {
      const cur = host.currentId()
      const g = cur && panelModel(r).first.concat(panelModel(r).batch).flatMap((s) => s.groups).find((x) => x.members.length > 1 && x.members.some((f) => f.id === cur))
      if (!g) return
      toggleGroup(g.key)
      host.render()
    } else if (e.key === 'Escape' && t.closest('.card')) t.blur()
    else if (e.key === 'Tab' && !e.shiftKey && !t.closest('.card')) {
      const card = document.getElementById(`card-${host.currentId()}`)
      if (!card) return
      card.focus()
    } else return
    e.preventDefault()
    e.stopPropagation()
  },
  true
)

/** Seen files: GitHub's Viewed when the review is linked to a PR (only an explicit check sets it), else the opened ones. */
const seenPaths = () => host?.viewed?.() ?? host?.opened() ?? []
