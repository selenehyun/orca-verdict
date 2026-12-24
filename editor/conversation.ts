// The conversation tab of the left list: the PR's general comments, review texts and threads, oldest first. A thread on the
// diff shows its first lines and is read there; one without a line is read whole here. Every entry opens whole over the diff at
// full width (wideEl), and code, one row in the narrow list, opens it at that code. Entries are kept between draws and drawn again only when their own content
// changed: the reading place, focus, selection and typed text stay.
import { commentTime, type conversationOf, type GhComment, type GhThread, type PostsFailed } from '../src/gh-model'
import { locale, t, text as textOf } from '../src/i18n'
import { btn, checkCheckout, commentEl, focusAnchor, focusKey, h, picked, placeEl, placementOf, threadEl, threadSig, writtenOn } from './github'

/** What the person opened: a comment (by id), a thread's whole code (`code:<id>`), the resolved threads. */
export const shownWhole = new Set<string>()
const RESOLVED = 'resolved'
type Draw = { busy: boolean; retry(): void; draw(): void; /** The PR's author: a comment of theirs says so. */ by?: string }
type Entry = { el: HTMLElement; sig: string }
const entries = new Map<string, Entry>()
/** The next draw makes every entry again: unsent texts and opened comments were just put back, and no entry's signature tells. */
export const redrawEntries = () => entries.clear()
let root: HTMLElement | undefined
let draw = () => {}

/** Long comments are cut (style.ts .conv-cut); the button is there only while something is cut, at the width it has now. */
const cuts = new ResizeObserver((seen) => {
  for (const { target } of seen) if (target.isConnected) target.classList.toggle('over', target.scrollHeight > target.clientHeight + 4)
})
function cut(el: HTMLElement, c: GhComment, more = true) {
  const text = el.querySelector(':scope > .md')
  if (!text) return // being edited, or hidden on GitHub: folded already
  const open = more && shownWhole.has(c.id)
  const box = h('div', { class: `conv-cut${c.bot ? ' bot' : ''}${open ? ' open' : ''}` })
  text.replaceWith(box)
  box.append(text)
  cuts.observe(box)
  if (!more) return
  const show = (on: boolean) => {
    on ? shownWhole.add(c.id) : shownWhole.delete(c.id)
    box.classList.toggle('open', on)
    button.textContent = t(on ? 'gh.fold' : 'card.more')
    button.setAttribute('aria-expanded', String(on))
  }
  const button = btn('', { class: 'link conv-more' }, () => show(!shownWhole.has(c.id)))
  show(open)
  // Tab went on to a link in the part that is cut off.
  box.addEventListener('focusin', () => box.scrollTop && (box.scrollTop = 0, show(true)))
  box.after(button)
}

const codeKey = (id: string) => `code:${id}`
/** A part with code, as one row: pressed, its entry `id` opens at full width with that part in view. `at`: the comment and which of its
 *  code blocks, or nothing for the code the thread was written on. */
function codeRow(id: string, at: string, lines: number, whose: string): HTMLElement {
  const [n, wide] = [t('gh.codeLines', { n: lines }), t('gh.wide')]
  const icon = h('span', { class: 'ic', 'aria-hidden': 'true' })
  icon.innerHTML = '<svg viewBox="0 0 16 16"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="m5 4.5-3.5 3.5L5 11.5m6-7L14.5 8 11 11.5"/></svg>'
  return btn([icon, h('span', {}, n), h('span', { class: 'spacer' }), h('span', { class: 'link' }, wide)],
    { class: 'conv-code', 'aria-label': `${whose}, ${n} ${wide}`, 'data-anchor': `convcode.${id}.${at}` }, () => {
      wideAt = { id, at, go: true }
      draw()
    })
}
/** The code blocks of a comment in the entry `id`, each as a row. */
function foldCode(said: HTMLElement, id: string, c: GhComment) {
  said.querySelectorAll('.md pre').forEach((pre, i) => {
    const lines = pre.querySelector('code')!.textContent!.replace(/\n$/, '').split('\n').length
    pre.parentElement!.replaceWith(codeRow(id, `${c.id}.${i}`, lines, c.author ?? t('gh.ghost')))
  })
}

/** An entry's name: who, what and when, from the words it shows. */
function named(el: HTMLElement, id: string, kind: string) {
  const who = el.querySelector('.gh-meta > b')
  const when = el.querySelector('.gh-meta time')
  if (who) who.id = `conv-who-${id}`
  if (when) when.id = `conv-when-${id}`
  el.append(h('span', { hidden: true, id: `conv-kind-${id}` }, kind))
  el.setAttribute('aria-labelledby', ['who', 'kind', 'when'].map((x) => `conv-${x}-${id}`).join(' '))
}

/** What an entry is called where its own words are not on screen. */
const nameOf = (x: GhThread | GhComment) => 'comments' in x
  ? t('gh.threadAria', { where: placeEl(x).textContent!, state: t(`gh.state.${stateOf(x)}`) })
  : `${x.author ?? t('gh.ghost')}, ${kindOf(x)}`
/** At the right of an entry's first line: the button that opens it at full width. While it is open there, a line at the end says so. */
function wideButton(el: HTMLElement, x: GhThread | GhComment): HTMLElement {
  const [open, head] = [wideAt?.id === x.id, el.querySelector('.gh-th-head')]
  const button = btn(t('gh.wide'), { class: 'link conv-wide', 'aria-label': `${t('gh.wide')}, ${nameOf(x)}`, 'aria-expanded': String(open), 'data-anchor': `convwide.${x.id}` }, () => {
    wideAt = { id: x.id, go: true }
    draw()
  })
  if (!head) el.querySelector('.gh-meta')!.append(button)
  else head.insertBefore(button, head.querySelector(':scope > :is(.gh-hint, .gh-disclosure, .spacer)')) // short badges fit before it
  if (open) el.append(h('div', { class: 'gh-hint' }, t('gh.wideHere')))
  return el
}

const kindOf = (c: GhComment) => (c.review ? t(`gh.review.${c.review}`) : t('gh.kind.comment'))
function post(c: GhComment): HTMLElement {
  const said = commentEl(c, true)
  foldCode(said, c.id, c)
  cut(said, c)
  const el = h('div', { class: 'conv-item', role: 'listitem', 'data-id': c.id }, said)
  named(el, c.id, kindOf(c))
  return wideButton(el, c)
}

const stateOf = (x: GhThread) => (x.isResolved ? 'resolved' : x.isOutdated ? 'outdated' : 'unresolved')
function thread(x: GhThread): HTMLElement {
  const p = placementOf(x)
  const el = h('div', { class: 'conv-item', role: 'listitem', 'data-id': x.id })
  const first = x.comments[0]
  const open = wideAt?.id === x.id
  if (p.kind === 'apart' && !open) {
    const code = writtenOn(x, shownWhole.has(codeKey(x.id)))
    const card = threadEl(x, { reason: p.reason, code: code && codeRow(x.id, '', code.lines, t('gh.originalHunk')) })
    for (const c of x.comments) {
      const said = card.querySelector<HTMLElement>(`[id="ghc-${CSS.escape(c.id)}"]`)
      if (!said) continue
      foldCode(said, x.id, c)
      cut(said, c)
    }
    el.append(card)
  } else if (first) {
    const said = commentEl(first, true)
    said.removeAttribute('id') // the one on the diff has it
    foldCode(said, x.id, first)
    cut(said, first, !!said.querySelector('.conv-code')) // a row below the cut can be reached
    el.append(h('div', { class: 'gh-th-head' }, placeEl(x)), said)
    if (x.comments.length > 1 && !open) el.append(h('div', { class: 'gh-hint' }, t('gh.replies', { n: x.comments.length - 1 })))
  }
  // Folded, a resolved thread without a line has no comment to be named by.
  if (el.querySelector('.gh-meta')) named(el, x.id, `${t('gh.kind.thread')}, ${t(`gh.state.${stateOf(x)}`)}`)
  else el.setAttribute('aria-label', `${first?.author ?? t('gh.ghost')}, ${t('gh.kind.thread')}, ${t('gh.state.resolved')}, ${commentTime(first?.createdAt ?? '')}`)
  return wideButton(el, x)
}

/** Puts `next` in `box`, moving no element that is there already: a moved one loses its focus and scroll. */
function fill(box: HTMLElement, next: HTMLElement[]) {
  const keep = new Set(next)
  for (const el of [...box.children]) if (!keep.has(el as HTMLElement)) el.remove()
  next.forEach((el, i) => box.children[i] !== el && box.insertBefore(el, box.children[i] ?? null))
}

function entry(x: GhThread | GhComment, o: Draw): HTMLElement {
  const isThread = 'comments' in x
  const old = entries.get(x.id)
  const apart = isThread && placementOf(x).kind === 'apart'
  // On the diff its replies and buttons are there: here only what is shown here counts.
  // The colours of its code are the theme's.
  const sig = `${document.documentElement.classList.contains('dark')}${wideAt?.id === x.id}` + (apart ? `${shownWhole.has(codeKey(x.id))}${threadSig(x)}` : JSON.stringify([isThread ? [x.comments[0], x.comments.length, x.path, x.line, x.startLine, x.diffSide, x.isResolved, x.isOutdated] : x, o.by, locale()]))
  if (old?.sig === sig) {
    for (const b of old.el.querySelectorAll<HTMLButtonElement>('[data-write]')) b.disabled = o.busy
    return old.el
  }
  const el = isThread ? thread(x) : post(x)
  entries.set(x.id, { el, sig })
  return el
}

/** The control in `box` that `was` was before a redraw. */
const sameIn = (box: Element | null, was: HTMLElement) => [...(box?.querySelectorAll<HTMLElement>('button:not(:disabled), a, summary') ?? [])]
  .find((el) => was.dataset.anchor ? el.dataset.anchor === was.dataset.anchor : el.textContent === was.textContent)
/** Where the focus goes when its entry was drawn again: the same control, else a post's or row's first one. Text boxes are main.ts keepTyping's. */
function refocus(was: HTMLElement, id: string | undefined) {
  if (was.isConnected || was.matches('textarea') || !root?.isConnected) return
  const box = root.querySelector(`[data-id="${CSS.escape(id ?? '')}"]`)
  if (box?.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)) return // a box just opened: it takes the focus itself (textBox)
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

  const unread = (['comments', 'reviews'] as const).flatMap((kind) => failed[kind] ? [h('p', {}, h('b', {}, t(`gh.unread.${kind}`)), ' ', textOf(failed[kind]!))] : [])
  const told = JSON.stringify([failed, !rows.count && !rows.open.length, locale()])
  if (note!.dataset.told !== told) {
    note!.dataset.told = told
    note!.replaceChildren(...(unread.length ? [h('div', { class: 'gh-banner err', role: 'alert' }, h('div', {}, ...unread), btn(t('gh.retry'), { class: 'btn sm', 'data-anchor': 'conversation.retry' }, o.retry))] : !rows.count && !rows.open.length ? [h('p', { class: 'gh-sub' }, t('gh.noConversation'))] : []))
  }
  open!.setAttribute('aria-label', t('gh.conversation'))
  done!.setAttribute('aria-label', t('gh.state.resolved'))
  const shown = showDone ? rows.resolved : []
  const live = new Set([...rows.open, ...shown].map((x) => x.id))
  for (const id of entries.keys()) if (!live.has(id)) entries.delete(id)
  fill(open!, rows.open.map((x) => entry(x, o)))
  const label = `${t('gh.state.resolved')} ${rows.resolved.length}`
  const toggle = fold!.querySelector('button')
  if (!rows.resolved.length) fold!.replaceChildren()
  else if (toggle?.textContent !== label || toggle.getAttribute('aria-expanded') !== String(showDone)) {
    const focused = !!toggle && toggle === was
    const next = btn(h('span', { class: 'n' }, label), { class: 'fold-toggle', 'aria-expanded': String(showDone), 'data-anchor': 'conversation.resolved' }, () => (shownWhole.has(RESOLVED) ? shownWhole.delete(RESOLVED) : shownWhole.add(RESOLVED), o.draw()))
    fold!.replaceChildren(h('div', { class: `fold${showDone ? ' open' : ''}` }, next))
    if (focused) next.focus({ preventScroll: true })
  }
  fill(done!, shown.map((x) => entry(x, o)))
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
/** The entry shown there and the code row (`at`) that opened it, if not its button; `go`: pressed just now, so the next draw goes there. */
let wideAt: { id: string; at?: string; go?: boolean } | undefined
export const wideId = () => wideAt?.id
/** What is shown, each part drawn again only when it changed: the places in long lines stay. */
const parts = new Map<string, Entry>()

/** The code is in front again. The focus goes back to what opened it (a row that is not there now: its entry's button; gone: the tab; list folded: ≡) if it was in here, or with `back`: the person closed it. */
export function closeWide(back = false) {
  if (!wideAt) return
  const { id, at } = wideAt
  const row = [`convcode.${id}.${at}`, `convwide.${id}`].map((x) => document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(x)}"]`)).find((el) => el?.checkVisibility())
  const inside = back || wideEl.contains(document.activeElement)
  wideAt = undefined
  wideEl.hidden = true
  delete wideEl.dataset.now
  wideEl.replaceChildren()
  parts.clear()
  markEntry(picked)
  if (!inside) return
  if (document.body.classList.contains('list-collapsed')) focusAnchor('header.list') // the row is hidden
  else if (row) row.focus({ preventScroll: true })
  else focusAnchor('tab.conversation') // after the draw, which makes the tab again
}

export function drawWide(rows: ReturnType<typeof conversationOf>, busy: boolean, by?: string) {
  if (!wideAt) return
  const { id, at, go } = wideAt
  const x = [...rows.open, ...rows.resolved].find((y) => y.id === id)
  if (!x) return closeWide()
  wideAt.go = false
  const part = (key: string, of: unknown, make: () => HTMLElement) => {
    const sig = JSON.stringify([of, by, locale()])
    if (parts.get(key)?.sig !== sig) parts.set(key, { el: make(), sig })
    return parts.get(key)!.el
  }
  const isThread = 'comments' in x
  const placed = isThread && placementOf(x)
  const key = codeKey(id)
  const whole = shownWhole.has(key)
  const code = placed && placed.kind === 'apart' ? writtenOn(x, whole) : undefined
  const close = () => btn([h('kbd', {}, 'Esc'), ` ${t('gh.backToCode')}`], { class: 'btn', 'aria-keyshortcuts': 'Escape', 'data-anchor': 'wide.close' }, () => (closeWide(true), draw()))
  const was = document.activeElement as HTMLElement | null
  const within = !!was && wideEl.contains(was)
  // A thread as on the diff or in the list, with all its boxes and buttons. Its code is kept beside it: a new comment does not draw that again.
  const card = isThread ? part(`thread:${id}`, threadSig(x), () => {
    if (x.isResolved) void checkCheckout() // as when it is unfolded: whether it can be written in
    return threadEl(x, { reason: placed && placed.kind === 'apart' ? placed.reason : undefined, code: h('div', { class: 'wide-old' }), wide: close() })
  }) : undefined
  for (const b of card?.querySelectorAll<HTMLButtonElement>('[data-write]') ?? []) b.disabled = busy
  if (card) fill(card.querySelector('.wide-old')!, [
    ...(code ? [code.el()] : []),
    ...(code?.more ? [part(`more:${id}`, whole, () => btn(t(whole ? 'gh.lessCode' : 'gh.moreCode'), { class: 'link', 'aria-expanded': String(whole), 'data-anchor': 'wide.more' }, () => (whole ? shownWhole.delete(key) : shownWhole.add(key), draw())))] : [])
  ])
  fill(wideEl, card ? [card] : [part(`said:${id}`, x, () => {
    const said = commentEl(x as GhComment, true)
    said.removeAttribute('id') // the one in the list has it
    const meta = said.querySelector('.gh-meta')!
    meta.classList.add('wide-head')
    meta.append(close())
    return said
  })])
  wideEl.setAttribute('aria-label', nameOf(x))
  wideEl.hidden = false
  wideEl.dataset.now = 'wide'
  if (go) {
    markEntry(picked)
    wideEl.focus({ preventScroll: true })
    wideEl.scrollTop = 0
    const [, comment, nth] = /^(.*)\.(\d+)$/s.exec(at ?? '') ?? []
    const block = comment === undefined ? undefined : (card?.querySelector(`[id="ghc-${CSS.escape(comment)}"]`) ?? wideEl).querySelectorAll('.md pre')[Number(nth)]
    for (let d = block?.closest('details'); d; d = d.parentElement!.closest('details')) d.open = true // as in the list, where its row was pressed
    if (block && block.getBoundingClientRect().top > wideEl.getBoundingClientRect().bottom - 60) block.scrollIntoView({ block: 'start' })
  } else if (within && !was!.isConnected && !was!.matches('textarea') && !wideEl.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)) {
    (sameIn(wideEl, was!) ?? wideEl).focus({ preventScroll: true })
  }
}
