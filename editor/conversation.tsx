/** @jsxImportSource ../vendor/react */
// The conversation tab of the left list: the PR's general comments, review texts and threads, oldest first. A thread on the
// diff shows its first lines and is read there; one without a line is read whole here. Every entry opens whole over the diff at
// full width (wideEl); code, one row in the narrow list, and the source of a diagram are read there. Entries are kept between draws and drawn again only when their own content
// changed: the reading place, focus, selection and typed text stay.
import { commentTime, type conversationOf, type GhComment, type GhThread, type PostsFailed } from '../src/gh-model'
import { locale, t, text as textOf } from '../src/i18n'
import { cardLeft, checkCheckout, focusAnchor, focusKey, h, lineLabel, openResolved, picked, placementOf, threadSig, writtenOn } from './github'
import type { MergeMethod, PrStack, StackEntry } from '../src/gh-model'
import { StackList } from './stack'
import { FoldArrow, Icon } from './icons'
import { endGlide, endGrow, grewOn, grows, hasDrawing, leaves, shrinks, unfolds } from './appear'
import { moveRows, rowsMove } from './panel/panel'
import { screensEl } from './screens'
import { commentCard, threadCard, threadStart } from './thread'
import { drawAnew, drawTogether, dropSlot } from './review-root'
import { Btn, elementOf, Own, type ReactNode } from './ui'

/** What the person opened: a comment (by id), a thread's whole code (`code:<id>`), the resolved threads. */
export const shownWhole = new Set<string>()
const RESOLVED = 'resolved'
type Draw = { busy: boolean; retry(): void; draw(): void; /** The PR's author: a comment of theirs says so. */ by?: string; stackMerge?: { stack?: PrStack; entries: StackEntry[]; current: number; note: string; off: boolean; method?: MergeMethod; pick?(at: HTMLButtonElement): void; retry?(): void; merge(): void } }
type Entry = { el: HTMLElement; sig?: string }
const entries = new Map<string, Entry>()
/** The next draw makes every entry again: unsent texts and opened comments were just put back, and no entry's signature tells. */
export const redrawEntries = () => { for (const entry of entries.values()) entry.sig = undefined }

function dropEntry({ el }: Entry) {
  leaves(el)
  const old = el.querySelector('.wide-old')
  if (old) dropSlot(old)
  dropSlot(el)
  el.remove()
}
let obsolete = false
export const obsoleteEntries = () => { obsolete = true }
export function dropObsoleteEntries() {
  if (!obsolete) return
  obsolete = false
  drawTogether(() => entries.forEach(dropEntry))
  entries.clear()
}
let root: HTMLElement | undefined
let draw = () => {}

/** Long comments are cut (style.ts .conv-cut); the button is there only while something is cut, at the width it has now. */
export const measureCut = (box: Element) => box.classList.toggle('over', box.scrollHeight > box.clientHeight + 4)
const cuts = new ResizeObserver((seen) => {
  for (const { target } of seen) {
    const box = target.isConnected && target.closest('.conv-cut')
    if (box) measureCut(box)
  }
})
/** A comment in the list (`words`, its markdown), and the button for the rest of it. Opened in place: nothing is drawn for it. */
export function Cut({ c, words }: { c: GhComment; words: ReactNode }) {
  const isOpen = shownWhole.has(c.id)
  const show = (box: HTMLElement, on: boolean) => {
    const button = box.nextElementSibling!
    on ? shownWhole.add(c.id) : shownWhole.delete(c.id)
    box.classList.toggle('open', on)
    if (!on) box.classList.add('over') // at once, for the button's room: `cuts` says it a moment later
    button.textContent = t(on ? 'gh.fold' : 'card.more')
    button.setAttribute('aria-expanded', String(on))
  }
  /** The comment is uncovered, or covered, by what stands under it. */
  const press = (button: HTMLElement) => {
    const row = button.closest<HTMLElement>('.conv-item'), list = row?.closest<HTMLElement>('.plist'), on = !shownWhole.has(c.id)
    const moves = !!row && !!list && (on || !hasDrawing(row))
    if (!moves) endGlide()
    const rows = moves ? rowsMove(`.conv-item[data-id=${JSON.stringify(row.dataset.id)}] .conv-more`) : undefined
    const part = moves ? unfolds(row, '.conv-cut', '.conv-more', list) : undefined
    show(button.previousElementSibling as HTMLElement, on)
    const placed = [rows?.(), part?.()]
    for (const place of placed) place?.()
  }
  const watch = (box: HTMLElement | null) => {
    if (!box) return
    cuts.observe(box)
    const text = box.firstElementChild!
    cuts.observe(text) // a picture that arrives makes only the text taller
    // Tab went on to a link in the part that is cut off.
    const entered = () => { if (box.scrollTop) { box.scrollTop = 0; show(box, true) } }
    box.addEventListener('focusin', entered)
    return () => {
      cuts.unobserve(box)
      cuts.unobserve(text)
      box.removeEventListener('focusin', entered)
    }
  }
  return <>
    <div className={`conv-cut${c.bot ? ' bot' : ''}${isOpen ? ' open' : ''}`} ref={watch}>{words}</div>
    <Btn className="link conv-more" aria-expanded={isOpen} onClick={(e) => press(e.currentTarget)}>{t(isOpen ? 'gh.fold' : 'card.more')}</Btn>
  </>
}

const codeKey = (id: string) => `code:${id}`
/** A part with code, as one row that says how long it is: the entry's own button opens it. */
export function CodeRow({ lines }: { lines: number }) {
  return <div className="conv-code"><span className="ic" aria-hidden="true"><svg viewBox="0 0 16 16"><path fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" d="m5 4.5-3.5 3.5L5 11.5m6-7L14.5 8 11 11.5" /></svg></span>{t('gh.codeLines', { n: lines })}</div>
}

/** What an entry is called where its own words are not on screen. */
const nameOf = (x: GhThread | GhComment) => 'comments' in x
  ? t('gh.threadAria', { where: lineLabel(x), state: t(`gh.state.${stateOf(x)}`) })
  : `${x.author ?? t('gh.ghost')}, ${kindOf(x)}`
/** At the right of an entry's first line: the button that opens it at full width. While it is open there, a line at the end says so (`Item`). */
const WideButton = ({ x }: { x: GhThread | GhComment }) => (
  <Btn className="link conv-wide" aria-label={`${t('gh.wide')}, ${nameOf(x)}`} aria-expanded={wideAt?.id === x.id} data-anchor={`convwide.${x.id}`} onClick={() => {
    const row = entries.get(x.id)?.el
    wideAt = { id: x.id, go: true, grows: row && grows(x.id, wideEl, row) }
    cardLeft(x.id)
    draw()
  }}>{t('gh.wide')}</Btn>
)

const kindOf = (c: GhComment) => (c.review ? t(`gh.review.${c.review}`) : t('gh.kind.comment'))
const stateOf = (x: GhThread) => (x.isResolved ? 'resolved' : x.isOutdated ? 'outdated' : 'unresolved')
function Item({ x }: { x: GhThread | GhComment }) {
  const open = wideAt?.id === x.id
  const button = <WideButton x={x} />
  const what = (kind: string) => <><span hidden id={`conv-kind-${x.id}`}>{kind}</span>{open && <div className="gh-hint">{t('gh.wideHere')}</div>}</>
  if (!('comments' in x)) return <>{commentCard(x, true, { short: true, names: x.id, end: button })}{what(kindOf(x))}</>
  const p = placementOf(x)
  const kind = what(`${t('gh.kind.thread')}, ${t(`gh.state.${stateOf(x)}`)}`)
  if (p.kind === 'apart' && !open) {
    const code = writtenOn(x, shownWhole.has(codeKey(x.id)))
    return <>{threadCard(x, { reason: p.reason, code: code && <CodeRow lines={code.lines} />, open: button })}{!unnamed(x) && kind}</>
  }
  if (!x.comments.length) return open && <div className="gh-hint">{t('gh.wideHere')}</div>
  return <>{threadStart(x, button)}{x.comments.length > 1 && !open && <div className="gh-hint">{t('gh.replies', { n: x.comments.length - 1 })}</div>}{kind}</>
}
/** Folded, a resolved thread without a line has no comment to be named by. */
const unnamed = (x: GhThread | GhComment): x is GhThread => 'comments' in x && (!x.comments.length || (placementOf(x).kind === 'apart' && wideAt?.id !== x.id && x.isResolved && !openResolved.has(x.id)))
/** An entry is named by who, what and when, from the words it shows. */
function item(x: GhThread | GhComment): HTMLElement {
  const el = h('div', { class: 'conv-item', role: 'listitem', 'data-id': x.id, ...(unnamed(x)
    ? { 'aria-label': `${x.comments[0]?.author ?? t('gh.ghost')}, ${t('gh.kind.thread')}, ${t('gh.state.resolved')}, ${commentTime(x.comments[0]?.createdAt ?? '')}` }
    : { 'aria-labelledby': ['who', 'kind', 'when'].map((part) => `conv-${part}-${x.id}`).join(' ') }) })
  drawAnew(el, <Item x={x} />)
  return el
}

/** Puts `next` in `box`, moving no element that is there already: a moved one loses its focus and scroll. The caches own disposal. */
function fill(box: HTMLElement, next: HTMLElement[]) {
  const keep = new Set(next)
  for (const el of [...box.children]) if (!keep.has(el as HTMLElement)) el.remove()
  next.forEach((el, i) => box.children[i] !== el && box.insertBefore(el, box.children[i] ?? null))
}

function entry(x: GhThread | GhComment, o: Draw, gone: Entry[]): HTMLElement {
  const isThread = 'comments' in x
  const old = entries.get(x.id)
  const apart = isThread && placementOf(x).kind === 'apart'
  // On the diff its replies and buttons are there: here only what is shown here counts.
  // The colours of its code are the theme's.
  const sig = `${document.documentElement.classList.contains('dark')}${wideAt?.id === x.id}` + (apart ? `${shownWhole.has(codeKey(x.id))}${threadSig(x)}` : JSON.stringify([isThread ? [x.comments[0], x.comments.length, x.path, x.line, x.startLine, x.diffSide, x.isResolved, x.isOutdated] : x, o.by, locale()]))
  if (old?.sig === sig && old.el.firstChild) { // empty: it threw, and is tried again
    for (const b of old.el.querySelectorAll<HTMLButtonElement>('[data-write]')) b.disabled = o.busy
    return old.el
  }
  const el = item(x)
  if (old) gone.push(old)
  entries.set(x.id, { el, sig })
  return el
}

/** The control in `box` that `was` was before a redraw. By its words only when no other has them, and never one of a proposal. */
function sameIn(box: Element | null, was: HTMLElement) {
  const all = [...(box?.querySelectorAll<HTMLElement>(':is(button:not(:disabled), a, summary):not([data-change] *)') ?? [])]
  if (was.dataset.anchor) return all.find((el) => el.dataset.anchor === was.dataset.anchor)
  const named = all.filter((el) => el.textContent === was.textContent)
  return named.length === 1 ? named[0] : undefined
}
/** A proposal's focus goes back to that proposal: `ChangeGroup` in questions.tsx and main.ts backOn see to it. */
const inProposal = (was: HTMLElement) => !!was.closest('[data-change]')
/** Where the focus goes when its entry was drawn again: the same control, else a post's or row's first one. Text boxes are main.ts keepTyping's. */
function refocus(was: HTMLElement, id: string | undefined) {
  if (was.isConnected || was.matches('textarea') || inProposal(was) || !root?.isConnected) return
  const box = root.querySelector(`[data-id="${CSS.escape(id ?? '')}"]`)
  if (box?.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)) return // a box just opened: it takes the focus itself (`TextBox`)
  // In a thread, main.ts backOn knows better: what opened the box that closed, or the thread.
  const next = sameIn(box, was) ?? (box?.querySelector('.gh-thread') ? undefined : box?.querySelector<HTMLElement>('button:not(:disabled), a, summary') ?? root.querySelector<HTMLElement>('button'))
  next?.focus({ preventScroll: true })
}

export function conversationEl(rows: ReturnType<typeof conversationOf>, failed: PostsFailed, o: Draw): HTMLElement {
  draw = o.draw
  root ??= h('div', { class: 'section conv', 'data-anchor': 'section.conversation' }, h('div', {}), h('div', { role: 'list' }), h('div', {}), h('div', { role: 'list' }))
  const [note, open, fold, done] = root.children as unknown as HTMLElement[]
  const was = document.activeElement as HTMLElement | null
  const within = !!was && root.contains(was)
  const wasIn = within ? was!.closest<HTMLElement>('[data-id]')?.dataset.id : undefined
  const showDone = shownWhole.has(RESOLVED)

  const unread = (['comments', 'reviews'] as const).filter((kind) => failed[kind])
  const told = JSON.stringify([failed, !rows.count && !rows.open.length, locale()])
  if (note!.dataset.told !== told) {
    note!.dataset.told = told
    drawAnew(note!, unread.length ? (
      <div className="gh-banner err" role="alert">
        <div>{unread.map((kind) => <p key={kind}><b>{t(`gh.unread.${kind}`)}</b>{' '}{textOf(failed[kind]!)}</p>)}</div>
        <Btn className="btn sm" data-anchor="conversation.retry" onClick={o.retry}>{t('gh.retry')}</Btn>
      </div>
    ) : !rows.count && !rows.open.length && <p className="gh-sub">{t('gh.noConversation')}</p>)
  }
  open!.setAttribute('aria-label', t('gh.conversation'))
  done!.setAttribute('aria-label', t('gh.state.resolved'))
  const shown = showDone ? rows.resolved : []
  const live = new Set([...rows.open, ...shown].map((x) => x.id))
  const gone: Entry[] = []
  for (const [id, entry] of entries) if (!live.has(id)) {
    gone.push(entry)
    entries.delete(id)
  }
  let lists: HTMLElement[][] = []
  drawTogether(() => { lists = [rows.open, shown].map((xs) => xs.map((x) => entry(x, o, gone))) })
  // Only now: a text box that leaves the page blurs and clears `focusKey`, by which the new ones know that it is being written in.
  drawTogether(() => gone.forEach(dropEntry))
  fill(open!, lists[0]!)
  fill(done!, lists[1]!)
  const label = `${t('gh.state.resolved')} ${rows.resolved.length}`
  const toggle = fold!.querySelector('button')
  if (!rows.resolved.length) drawAnew(fold!, null)
  else if (toggle?.textContent !== label || toggle.getAttribute('aria-expanded') !== String(showDone)) {
    const focused = !!toggle && toggle === was
    drawAnew(fold!, (
      <div className={`fold${showDone ? ' open' : ''}`}>
        <Btn className="fold-toggle" aria-expanded={showDone} data-anchor="conversation.resolved" onClick={() => (moveRows('[data-anchor="conversation.resolved"]'), shownWhole.has(RESOLVED) ? shownWhole.delete(RESOLVED) : shownWhole.add(RESOLVED), o.draw())}><FoldArrow /><span className="n">{label}</span></Btn>
      </div>
    ))
    if (focused) fold!.querySelector('button')!.focus({ preventScroll: true })
  }
  const old = root.querySelector<HTMLElement>('.stack-merge-box')
  if (o.stackMerge) {
    const { stack, entries, current, note, off, method, pick, merge, retry } = o.stackMerge
    const box = old ?? h('div', { class: 'stack-merge-box' })
    if (!old) root.append(box)
    const focused = document.activeElement?.closest('.stack-merge-box') === box
    const main = entries.length > 0 && <Btn className="btn primary cta" data-anchor="stack.merge" aria-disabled={off || undefined} aria-describedby={note ? 'stack-merge-note' : undefined} onClick={merge}>
      {stack?.queue ? t('gh.stack.queue', { n: entries.length }) : method ? t('gh.stack.method', { n: entries.length, method: t(`gh.merge.${method}`) }) : t('gh.stack.merge', { n: entries.length })}
    </Btn>
    drawAnew(box, <>
      {stack && <StackList base={stack.base} entries={stack.entries} current={current} mergeEntries={entries} />}
      <span className="gh-merge-line">
        {pick ? <span className="btn-group">{main}<Btn className="btn primary icon gh-merge-toggle" data-anchor="stack.mergeMethod" aria-label={t('gh.merge.choose')} aria-haspopup="menu" disabled={off} onClick={(e) => pick(e.currentTarget)}><Icon name="down" size={14} /></Btn></span> : main}
        {note && <span className="gh-merge-why" id="stack-merge-note" role="status">{note}</span>}
        {retry && <Btn className="link" onClick={retry}>{t('gh.refresh')}</Btn>}
      </span>
    </>)
    if (focused) box.querySelector('button')?.focus({ preventScroll: true })
  } else if (old) {
    dropSlot(old)
    old.remove()
  }
  markEntry(picked)
  if (within) refocus(was!, wasIn)
  return root
}

/** Marks the entry open at full width, else the thread the person went to, from here or (`show`) from the code: then its entry comes into view too. */
export function markEntry(id: string | undefined, show = false) {
  if (show && !root?.isConnected) return
  // Resolved ones are folded at the end.
  if (show && id && !entries.has(id) && !shownWhole.has(RESOLVED)) (shownWhole.add(RESOLVED), draw())
  const marked = wideAt?.id ?? id
  for (const { el } of entries.values()) el.dataset.id === marked ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current')
  if (show && id) entries.get(id)?.el.scrollIntoView({ block: 'nearest' })
}

// ---- One entry at full width, over the diff: that stays as it is below, only out of reach (main.ts render) ----
export const wideEl = h('main', { class: 'wide', hidden: true, tabindex: '-1' })
function showWide(shown: boolean) {
  wideEl.hidden = !shown
  document.body.classList.toggle('wide-open', shown)
}
/** The entry shown there; `go`: pressed just now, so the next draw goes there. */
let wideAt: { id: string; go?: boolean; /** From its entry in the list. */ grows?: ReturnType<typeof grows>; /** The id is a file's path, and this draws it. */ screens?: (path: string, wide: true) => HTMLElement | undefined; /** Takes that element out again; `back`: the person closed it. */ back?: (back: boolean) => void } | undefined
export const wideId = () => wideAt?.screens ? undefined : wideAt?.id
/** The entries shown there since it opened, by id, and what the button under a thread's old code (`more`) goes by. Each is drawn again only when
 *  it changed: the places in overflowing lines and what is unfolded stay, also when another entry was shown meanwhile. */
const wides = new Map<string, Entry & { more?: string }>()

/** The pictures of a file (screens.tsx), or the page it is (page.tsx), at full width, in the same place. */
export function wideScreens(path: string, screens: NonNullable<typeof wideAt>['screens'] = screensEl, back?: (back: boolean) => void) {
  closeWide()
  wideAt = { id: path, screens, back, go: true }
}
/** They are of another file now: that is where the person comes back to. */
export function wideTo(path: string) {
  if (wideAt?.screens) wideAt.id = path
}
/** True while they are what is open there. */
export function drawWideScreens(): boolean {
  if (!wideAt?.screens) return false
  const { id, go, screens } = wideAt
  const el = screens(id, true)
  if (!el) return closeWide(), true
  wideAt.go = false
  // A page that is moved any other way starts again.
  if (el.isConnected && el.parentElement !== wideEl) wideEl.moveBefore(el, null)
  fill(wideEl, [el])
  wideEl.setAttribute('aria-label', el.getAttribute('aria-label')!)
  showWide(true)
  wideEl.dataset.now = 'wide'
  if (go) {
    wideEl.focus({ preventScroll: true })
    wideEl.scrollTop = 0
  }
  return true
}

/** The code is in front again. The focus goes back to its entry's button (gone: the tab; list folded: the header's) if it was in here, or with `back`: the person closed it. */
export function closeWide(back = false) {
  if (!wideAt) return
  const button = document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(`convwide.${wideAt.id}`)}"]`)
  const inside = back || wideEl.contains(document.activeElement)
  const { id, screens, back: takeOut } = wideAt
  const leave = back && !screens ? shrinks(id, wideEl, entries.get(id)?.el, root?.closest<HTMLElement>('.plist')) : endGrow()
  wideAt = undefined
  takeOut?.(back)
  leave?.() // first, as to hide what has the focus lays the page out: once for both
  showWide(false)
  delete wideEl.dataset.now
  drawTogether(() => wides.forEach(dropEntry))
  wides.clear()
  wideEl.replaceChildren()
  markEntry(picked)
  if (!inside) return
  if (screens) focusAnchor(`screens.wide:${id}`, `screens:${id}`, `file-name.${id}`) // after the draw, which gives the code back; a folded file has only its name
  else if (document.body.classList.contains('list-collapsed')) focusAnchor('header.list') // the button is hidden
  else if (button?.checkVisibility()) button.focus({ preventScroll: true })
  else focusAnchor('tab.conversation') // after the draw, which makes the tab again
}

export function drawWide(rows: ReturnType<typeof conversationOf>, busy: boolean, by?: string) {
  grewOn()
  if (!wideAt) return
  const { id, go } = wideAt
  const x = [...rows.open, ...rows.resolved].find((y) => y.id === id)
  if (!x) return closeWide()
  wideAt.go = false
  const start = wideAt.grows
  wideAt.grows = undefined
  const isThread = 'comments' in x
  const placed = isThread && placementOf(x)
  const key = codeKey(id)
  const whole = shownWhole.has(key)
  const code = placed && placed.kind === 'apart' ? writtenOn(x, whole) : undefined
  const close = <Btn className="btn" aria-keyshortcuts="Escape" data-anchor="wide.close" onClick={() => (closeWide(true), draw())}><kbd>Esc</kbd>{` ${t('gh.backToCode')}`}</Btn>
  const was = document.activeElement as HTMLElement | null
  const within = !!was && wideEl.contains(was)
  const sig = JSON.stringify([isThread ? threadSig(x) : x, by, locale()])
  let kept = wides.get(id)
  if (kept?.sig !== sig || !kept.el.firstChild) { // empty: it threw, and is tried again
    if (isThread && x.isResolved) void checkCheckout() // as when it is unfolded: whether it can be written in
    // A thread as on the diff or in the list, with all its boxes and buttons. A comment has its id in the list.
    try {
      const el = elementOf(isThread
        ? threadCard(x, { reason: placed && placed.kind === 'apart' ? placed.reason : undefined, code: <div className="wide-old" />, close })
        : commentCard(x, true, { twice: true, wide: true, end: close }))
      if (kept) dropEntry(kept)
      wides.set(id, kept = { el, sig })
    } catch (e) {
      reportError(e) // Called outside React: what was here stays, the rest of the page is still drawn, and this is tried again.
    }
  }
  fill(wideEl, kept ? [kept.el] : [])
  for (const b of wideEl.querySelectorAll<HTMLButtonElement>('[data-write]')) b.disabled = busy
  // Its code is kept beside it: a new comment does not draw that again.
  const old = kept?.el.querySelector<HTMLElement>('.wide-old')
  if (kept && old) {
    const sig = JSON.stringify([whole, code?.more, locale()])
    if (kept.more !== sig) {
      drawAnew(old, code?.more && <Btn className="link" aria-expanded={whole} data-anchor="wide.more" onClick={() => (whole ? shownWhole.delete(key) : shownWhole.add(key), draw())}>{t(whole ? 'gh.lessCode' : 'gh.moreCode')}</Btn>)
      kept.more = sig
    }
    // Before the button, and moved only when it is another.
    const [first, now] = [old.firstElementChild, code?.el()]
    if (first !== (now ?? null)) {
      if (first && !first.matches('button')) first.remove()
      if (now) old.prepend(now)
    }
  }
  wideEl.setAttribute('aria-label', nameOf(x))
  showWide(true)
  wideEl.dataset.now = 'wide'
  if (go) {
    const place = start?.()
    markEntry(picked)
    wideEl.focus({ preventScroll: true })
    wideEl.scrollTop = 0
    place?.()
  } else if (within && !was!.isConnected && !was!.matches('textarea') && !inProposal(was!) && !wideEl.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)) {
    (sameIn(wideEl, was!) ?? wideEl).focus({ preventScroll: true })
  }
}
