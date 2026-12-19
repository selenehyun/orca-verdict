// PR mode's start card (design §4, mock D): up to three files to start with, top-right of the code view,
// for someone who opened a PR and is not reviewing. Click or 1-3 reveals a file, Esc hides it; once per
// PR head (orca.storage `pr-start:<url@head>`). When it shows is src/cursor/pr-signals.ts.
import type { AnchorRef } from '../../src/cursor/cue'
import { inPopup, placeClear, type Rect } from '../../src/cursor/geometry'
import type { CursorEvent, Level } from '../../src/cursor/screen'
import { startKey, startRows, StartGate } from '../../src/cursor/pr-signals'
import type { StartRow } from '../../src/pr-prompt'
import type { Review } from '../../src/format'
import { t } from '../../src/i18n'

export type StartCardHost = {
  review(): Review | undefined
  /** The start order from the PR warm-up (`DirectorStatus.prWarm.start`); undefined while it has none. */
  order(): readonly StartRow[] | undefined
  reveal(ref: AnchorRef): void
  /** A modal (the finish summary) or another key mode (ask, comment) is up: the card steps back for good. */
  blocked(): boolean
  /** The code view's box: the card sits at its top-right. */
  view(): Rect
}
export type StartCardApi = {
  /** Every cursor event, with the level now (PR mode only: the caller checks). */
  event(e: CursorEvent, level: Level): void
  /** A file was marked viewed. */
  viewed(): void
  /** The start order came: the card shows if its moment passed without one. */
  ready(level: Level): void
  /** The review shows other code: the rows were about the one before. A card on screen goes, and is back with the new order. */
  renew(): void
  /** Removes the card and its listeners (the review closed). */
  dispose(): void
}

const MARGIN = 12
/** The sticky file head (.file-head, min-height 44px) keeps its viewed box on the right: the card sits below it. */
const HEAD_PX = 44
/** A file head's controls on the right (Viewed box, file comment): never under the card. */
const HEAD_CONTROLS = '.file-head .gh-viewed, .file-head .btn, .file-head .gh-badge'

/** Where a file's changes start, as a target for reveal. */
export function fileStart(review: Review, path: string): AnchorRef | null {
  const header = review.files.find((f) => f.path === path)?.hunks?.[0]?.header
  const m = header && /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(header)
  if (!m) return null
  // A deleted file has no new side: its old lines.
  const [side, line] = m[4] === '0' ? (['old', +m[1]] as const) : (['new', +m[3]] as const)
  return { kind: 'lines', path, side, line, endLine: line }
}

export function mountStartCard(host: StartCardHost): StartCardApi {
  const gate = new StartGate()
  // Not a dialog: it never takes focus (the person may be about to type), the keys work from anywhere.
  const el = document.createElement('aside')
  el.className = 'ac-start'
  el.hidden = true
  el.setAttribute('aria-live', 'polite')
  document.body.append(el)
  let rows: StartRow[] = []
  let turn = 0 // counts renew()
  let back = false // it was on screen when the code changed: not a second showing

  /** Top-right under the sticky head, else just under a file head below it, else the bottom-right: never over
   *  a file head's Viewed box (the next file's head can sit right under the sticky one). `stay`: where it is,
   *  unless a head scrolled under it (it does not hop while the person scrolls). */
  function place(stay = false) {
    const v = host.view()
    const w = el.offsetWidth
    const h = el.offsetHeight
    const x = v.x + v.w - w - MARGIN
    const avoid = [...document.querySelectorAll(HEAD_CONTROLS)].map((c) => c.getBoundingClientRect()).filter((r) => r.width && r.bottom > v.y && r.top < v.y + v.h).map((r) => ({ x: r.left, y: r.top, w: r.width, h: r.height }))
    const here = el.getBoundingClientRect()
    const spots = [...(stay ? [{ x, y: here.top }] : []), { x, y: v.y + HEAD_PX + MARGIN }, ...avoid.map((a) => ({ x, y: a.y + a.h + MARGIN })), { x, y: v.y + v.h - h - MARGIN }]
    const p = placeClear(spots, w, h, { ...v, y: v.y + HEAD_PX, h: v.h - HEAD_PX }, avoid)
    el.style.left = `${Math.round(p.x)}px`
    el.style.top = `${Math.round(p.y)}px`
  }

  async function show() {
    const r = host.review()
    const mine = turn
    const order = host.order()
    if (!order) return gate.wait()
    // Only files a row can jump to: a binary or rename-only file has no changed line.
    rows = r?.github ? startRows(order, r.files.filter((f) => fileStart(r, f.path)).map((f) => f.path)) : []
    if (!r?.github || !rows.length || host.blocked()) return gate.close()
    const key = startKey(r.github)
    const was = await orca.storage.get(key).catch(() => null)
    if (mine !== turn) return // other code since: renew() has it
    if (was && !back) return gate.close()
    void orca.storage.set(key, 'shown').catch(() => {})
    // A selection, a viewed file or a modal while storage answered: they started, so it stays away.
    if (!gate.shown || host.blocked()) return gate.close()
    const title = t('start.title')
    el.replaceChildren()
    const h = Object.assign(document.createElement('h3'), { textContent: title })
    const ol = document.createElement('ol')
    rows.forEach((f, i) => {
      const b = document.createElement('button')
      b.type = 'button'
      const name = Object.assign(document.createElement('b'), { textContent: f.path.split('/').pop()! })
      b.title = f.path
      b.append(Object.assign(document.createElement('kbd'), { textContent: String(i + 1) }), name)
      if (f.reason) b.append(Object.assign(document.createElement('span'), { textContent: ` — ${f.reason}` }))
      b.addEventListener('click', () => pick(i))
      const li = document.createElement('li')
      li.append(b)
      ol.append(li)
    })
    const foot = Object.assign(document.createElement('p'), { textContent: t('start.keys', { n: rows.length }) })
    el.setAttribute('aria-label', title)
    el.append(h, ol, foot)
    // Shown (still transparent) first: place() measures it.
    el.hidden = false
    place()
    // Next frame: the entrance transition starts from the hidden state.
    requestAnimationFrame(() => el.classList.add('in'))
  }

  function hide() {
    gate.close()
    takeDown()
  }
  function takeDown() {
    el.classList.remove('in')
    el.hidden = true
  }

  function pick(i: number) {
    const r = host.review()
    const ref = r && rows[i] && fileStart(r, rows[i].path)
    hide()
    if (ref) host.reveal(ref)
  }

  // Capture, before the review keys and the cursor's own Esc: while the card is up, 1-3 and Esc are its.
  const onKey = (e: KeyboardEvent) => {
    if (el.hidden || inPopup(e) || e.metaKey || e.ctrlKey || e.altKey) return
    if (host.blocked()) return hide()
    const tg = e.target as HTMLElement
    if ((tg.matches?.('textarea, input') && !tg.classList.contains('inputarea')) || tg.isContentEditable) return
    const n = Number(e.key)
    if (e.key === 'Escape') hide()
    else if (n >= 1 && n <= rows.length) pick(n - 1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  // Resize, and scrolling: file heads pass under it.
  let frame = 0
  const onResize = () => !el.hidden && (frame ||= requestAnimationFrame(() => ((frame = 0), !el.hidden && place(true))))
  window.addEventListener('keydown', onKey, true)
  window.addEventListener('resize', onResize)
  document.addEventListener('scroll', onResize, { capture: true, passive: true })

  return {
    event(e, level) {
      const d = gate.event(e, level)
      if (d === 'show') void show()
      else if (d === 'hide') hide()
    },
    viewed() {
      if (gate.viewed()) hide()
    },
    ready: (level) => void (gate.ready(level) && show()),
    renew() {
      turn++
      back ||= gate.shown
      gate.wait()
      takeDown()
    },
    dispose() {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener('resize', onResize)
      document.removeEventListener('scroll', onResize, { capture: true })
      cancelAnimationFrame(frame)
      el.remove()
    }
  }
}
