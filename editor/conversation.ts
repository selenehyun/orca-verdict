// The conversation tab of the left list: the PR's general comments, review texts and threads, oldest first. A thread on the
// diff shows its first lines and is read there; one without a line is read whole here. Entries are kept between draws and
// drawn again only when their own content changed: the reading place, focus, selection and typed text stay.
import { commentTime, type conversationOf, type GhComment, type GhThread, type PostsFailed } from '../src/gh-model'
import { locale, t, text as textOf } from '../src/i18n'
import { btn, commentEl, focusKey, h, keepSnippet, picked, placeEl, placementOf, threadEl, threadSig } from './github'

/** What the person opened: a comment (by id), a thread's whole code (`code:<id>`), the resolved threads. */
export const shownWhole = new Set<string>()
const RESOLVED = 'resolved'
type Draw = { busy: boolean; retry(): void; draw(): void; /** The PR's author: a comment of theirs says so. */ by?: string }
type Entry = { el: HTMLElement; sig: string; snippet?: HTMLElement }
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

/** An entry's name: who, what and when, from the words it shows. */
function named(el: HTMLElement, id: string, kind: string) {
  const who = el.querySelector('.gh-meta > b')
  const when = el.querySelector('.gh-meta time')
  if (who) who.id = `conv-who-${id}`
  if (when) when.id = `conv-when-${id}`
  el.append(h('span', { hidden: true, id: `conv-kind-${id}` }, kind))
  el.setAttribute('aria-labelledby', ['who', 'kind', 'when'].map((x) => `conv-${x}-${id}`).join(' '))
}

function post(c: GhComment): HTMLElement {
  const said = commentEl(c, true)
  cut(said, c)
  const el = h('div', { class: 'conv-item', role: 'listitem', 'data-id': c.id }, said)
  named(el, c.id, c.review ? t(`gh.review.${c.review}`) : t('gh.kind.comment'))
  return el
}

function thread(x: GhThread, o: Draw): HTMLElement {
  const p = placementOf(x)
  const el = h('div', { class: 'conv-item', role: 'listitem', 'data-id': x.id })
  const first = x.comments[0]
  if (p.kind === 'apart') {
    const key = `code:${x.id}`
    const whole = shownWhole.has(key)
    const card = threadEl(x, { reason: p.reason, whole, toggle: () => (whole ? shownWhole.delete(key) : shownWhole.add(key), o.draw()) })
    for (const c of x.comments) {
      const said = card.querySelector<HTMLElement>(`[id="ghc-${CSS.escape(c.id)}"]`)
      if (said) cut(said, c)
    }
    el.append(card)
  } else if (first) {
    const said = commentEl(first, true)
    said.removeAttribute('id') // the one on the diff has it
    cut(said, first, false)
    el.append(h('div', { class: 'gh-th-head' }, placeEl(x)), said)
    if (x.comments.length > 1) el.append(h('div', { class: 'gh-hint' }, t('gh.replies', { n: x.comments.length - 1 })))
  }
  // Folded, a resolved thread without a line has no comment to be named by.
  if (el.querySelector('.gh-meta')) named(el, x.id, `${t('gh.kind.thread')}, ${t(`gh.state.${x.isResolved ? 'resolved' : x.isOutdated ? 'outdated' : 'unresolved'}`)}`)
  else el.setAttribute('aria-label', `${first?.author ?? t('gh.ghost')}, ${t('gh.kind.thread')}, ${t('gh.state.resolved')}, ${commentTime(first?.createdAt ?? '')}`)
  return el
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
  const whole = shownWhole.has(`code:${x.id}`)
  const snippet = apart ? keepSnippet(x, whole) : undefined
  // On the diff its replies and buttons are there: here only what is shown here counts.
  const sig = apart ? `${whole}${threadSig(x)}` : JSON.stringify([isThread ? [x.comments[0], x.comments.length, x.path, x.line, x.startLine, x.diffSide, x.isResolved, x.isOutdated] : x, o.by, locale()])
  if (old?.sig === sig && old.snippet === snippet) {
    for (const b of old.el.querySelectorAll<HTMLButtonElement>('[data-write]')) b.disabled = o.busy
    return old.el
  }
  const el = isThread ? thread(x, o) : post(x)
  entries.set(x.id, { el, sig, snippet })
  return el
}

/** Where the focus goes when its entry was drawn again: the same control, else a post's or row's first one. Text boxes are main.ts keepTyping's. */
function refocus(was: HTMLElement, id: string | undefined) {
  if (was.isConnected || was.matches('textarea') || !root?.isConnected) return
  const box = root.querySelector(`[data-id="${CSS.escape(id ?? '')}"]`)
  if (box?.querySelector(`[data-key="${CSS.escape(focusKey)}"]`)) return // a box just opened: it takes the focus itself (textBox)
  const all = [...(box?.querySelectorAll<HTMLElement>('button:not(:disabled), a, summary') ?? [])]
  const same = all.find((el) => was.dataset.anchor ? el.dataset.anchor === was.dataset.anchor : el.textContent === was.textContent)
  // In a thread, main.ts backOn knows better: what opened the box that closed, or the thread.
  const next = same ?? (box?.querySelector('.gh-thread') ? undefined : all[0] ?? root.querySelector<HTMLElement>('button'))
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

/** Marks the thread the person went to, from here or (`show`) from the code: then its entry comes into view too. */
export function markEntry(id: string | undefined, show = false) {
  if (show && !root?.isConnected) return
  // Resolved ones are folded at the end.
  if (show && id && !entries.has(id) && !shownWhole.has(RESOLVED)) (shownWhole.add(RESOLVED), draw())
  for (const { el } of entries.values()) el.dataset.id === id ? el.setAttribute('aria-current', 'true') : el.removeAttribute('aria-current')
  if (show && id) entries.get(id)?.el.scrollIntoView({ block: 'nearest' })
}
