/** @jsxImportSource ../vendor/react */
// Potential issues in new code (setting newCodeMarks, off by default): asked for once the review is on screen, and drawn over the
// code without moving it. They are no findings: nothing of them goes into the review or to GitHub.
import type { Review, ReviewFile } from '../src/format'
import { coded, locale, t } from '../src/i18n'
import { addedLine, marksOn, NEW_CODE_SETTING, newCodeInput, newCodeKey, type NewCodeMark } from '../src/new-code'
import { behaviorIdentity } from '../src/pr-digest'
import { modelLine } from '../src/diff-model'
import * as monaco from '../vendor/monaco/monaco.js'
import { h, lineHeight, type Section, sections } from './diff'
import { announce } from './github'
import { ICONS } from './icons'
import { HistoryRows } from './line-history'
import { atLine, yieldNote } from './line-note'
import { diffEl, render, review, showLine } from './main'
import { NewCodeCard, NewCodeCount, NewCodeSection, type NewCodeState } from './new-code-parts'
import { sent } from './pending'
import { drawSlot, dropSlot } from './review-root'
import { walk } from './walk'

type Found = { url: string; head: string; state: NewCodeState; marks: NewCodeMark[] }
let on = false
let found: Found | undefined
let asking: { identity: string; stop: AbortController; again?: ReturnType<typeof setTimeout> } | undefined
let input: { files: ReviewFile[]; url: string; head: string; base: string; identity: string; asks: ReturnType<typeof newCodeInput> } | undefined

/** What is known of the code on screen; a mark whose line is not there any more is not. Each file's head and code ask, so once for the same files. */
let known: { of: Found; files: ReviewFile[]; now: Found } | undefined
function shown() {
  const r = review
  if (!r || !found || r.github?.headSha !== found.head || r.github.url !== found.url) return
  if (known?.of !== found || known.files !== r.files) known = { of: found, files: r.files, now: { ...found, marks: marksOn(found.marks, addedLine(r.files)) } }
  return known.now
}
const marksIn = (path: string) => (shown()?.marks ?? []).filter((m) => m.path === path).sort((a, b) => a.line - b.line)

export function stopNewCode() {
  clearTimeout(asking?.again)
  asking?.stop.abort()
  asking = undefined
}
function forget() {
  stopNewCode()
  if (!found) return
  found = undefined
  closeCard()
  requestAnimationFrame(render) // this can be asked from a draw
}
/** After each draw of an open review: asks once for its head. `cost`: what it is booked on. */
export function seekNewCode(r: Review | undefined, cost: string | undefined) {
  const { url, headSha: head, baseSha, mergeBase } = r?.github ?? {}
  const base = mergeBase ?? baseSha // the side the diff is from: the branch moves on, this does not
  if (!on || !r || !url || !head || !base) return forget()
  if (input?.files !== r.files || input.url !== url || input.head !== head || input.base !== base) {
    const asks = newCodeInput(r.files)
    input = { files: r.files, url, head, base, asks, identity: typeof asks === 'object' ? behaviorIdentity(url, `${head} ${base}`, asks.hunks) : `${asks} ${url} ${head}` }
  }
  const { asks, identity } = input
  if (asking?.identity === identity) return
  forget()
  const me: NonNullable<typeof asking> = asking = { identity, stop: new AbortController() }
  if (!asks) return
  const { signal } = me.stop
  const show = (state: NewCodeState, marks: NewCodeMark[] = []) => {
    found = { url, head, state, marks }
    render()
  }
  const again = () => {
    stopNewCode()
    seekNewCode(review, cost)
  }
  requestAnimationFrame(() => requestAnimationFrame(async () => {
    if (signal.aborted) return
    if (asks === 'tooLarge') return show({ status: 'tooLarge' })
    const kept = await newCodeKey(identity).then((key) => orca.storage.get(key)).catch(() => null)
    if (signal.aborted) return
    if (!Array.isArray(kept)) show({ status: 'reading' })
    const answer = Array.isArray(kept) ? { marks: kept } :
      await sent('explain.newCode', { url, head, base, title: r.title, locale: locale(), cost, ...asks }, { timeoutMs: 120_000, signal }).catch(() => ({}))
    if (signal.aborted) return
    if ('marks' in answer && answer.marks) {
      show({ status: 'done' }, answer.marks as NewCodeMark[])
      const n = shown()?.marks.length
      if (n) announce(`${t('newCode.count', { n })}. ${t('newCode.caveat')}`)
      return
    }
    const { reason = coded('newCode.failed', { why: coded('newCode.noAnswer') }), retryIn } = answer as { reason?: string; retryIn?: number }
    show({ status: 'failed', reason, ...(retryIn === undefined && { retry: again }) })
    if (retryIn !== undefined) me.again = setTimeout(again, retryIn)
  }))
}

/** `show`: leaves a list that covers the code. */
export function newCodeSection(show: (path: string, go: () => void) => void) {
  const now = shown()
  return now && <NewCodeSection state={now.state} marks={now.marks} open={(mark) => show(mark.path, () => openMark(mark))} />
}
/** Its press goes to the first mark of the file, and then to the next. */
export function newCodeCount(path: string) {
  const marks = marksIn(path)
  return marks.length > 0 && <NewCodeCount path={path} count={marks.length} activate={() => {
    const here = marksIn(path)
    openMark(here[(here.findIndex((m) => m.line === last?.line && m.path === last.path) + 1) % here.length] ?? marks[0]!)
  }} />
}

// ---- over the code ----
type Drawn = { key: string; editor: unknown; clear(): void; /** The line of the editor each is on. */ at: Map<number, NewCodeMark> }
const drawn = new Map<Section, Drawn>()
/** Draws the marks of the files that have their editor; after each draw. */
export function drawNewCode() {
  if (!found && !drawn.size) return
  for (const s of drawn.keys()) if (![...sections.values()].includes(s)) undraw(s)
  for (const [path, s] of sections) {
    const marks = s.editor && s.models ? marksIn(path) : []
    const mod = s.editor?.getModifiedEditor()
    const rows = marks.flatMap((m) => {
      const at = modelLine(s.sides, m.line) // none in a row of formatting changes
      // The dot of a finding or an explanation has the one lane there is: the sign is at the end of the line then.
      return at ? [{ m, at, full: !!mod!.getModel()!.getLineDecorations(at).some((d) => d.options.glyphMarginClassName) || !!s.marks?.some((x) => x.editor === mod && x.widget.getPosition().range.startLineNumber === at) }] : []
    })
    const key = JSON.stringify([s.split, s.key, lineHeight(), locale(), rows])
    const was = drawn.get(s)
    if (was?.key === key && was.editor === s.editor) continue
    undraw(s)
    if (!rows.length || !mod) continue
    const { sides } = s
    const lines = mod.createDecorationsCollection(rows.map(({ m, at, full }) => ({
      range: new monaco.Range(at, 1, at, mod.getModel()!.getLineMaxColumn(at)),
      options: { isWholeLine: true, className: 'risk-line', marginClassName: 'risk-line risk-edge', ...(full && { hoverMessage: { value: hoverOf(m) } }) }
    })))
    const clears = rows.map(({ m, at, full }) => {
      const label = t('newCode.line', { claim: m.claim })
      const button = (cls: string, ...content: (Node | string)[]) => {
        const el = h('button', { type: 'button', class: cls, title: `${label} · ${t('newCode.caveat')}`, 'aria-label': label, 'data-line': String(m.line) }, ...content) /* own-control: a sign in Monaco's margin and the text at the end of a code line */
        for (const type of ['mousedown', 'pointerdown'] as const) el.addEventListener(type, (e) => e.stopPropagation()) // Monaco would take it for one on the code
        el.addEventListener('click', (e) => {
          // The pointer's press on the sign of the open card closed it already.
          if (e.detail && last === m && performance.now() - closed < 200) return
          openCard(m, el)
        })
        return el
      }
      const text = button('risk-note', ...(full ? [sign()] : []), h('span', {}, m.claim))
      const box = h('div', { class: 'line-note-box', style: `--row: ${lineHeight()}px` }, text)
      const off = atLine(`risk-note-${m.line}`, mod, at, () => s.sides === sides, text, box)
      if (full) return off
      // One stop for the keyboard and a screen reader: the sign, which every width has.
      text.tabIndex = -1
      box.ariaHidden = 'true'
      const mark = button('risk-sign', sign())
      const widget: monaco.editor.IGlyphMarginWidget = {
        getId: () => `risk-sign-${m.line}`, getDomNode: () => mark,
        getPosition: () => ({ lane: monaco.editor.GlyphMarginLane.Center, zIndex: 9, range: { startLineNumber: at, startColumn: 1, endLineNumber: at, endColumn: 1 } })
      }
      mod.addGlyphMarginWidget(widget)
      return () => (off(), mod.getModel() && mod.removeGlyphMarginWidget(widget))
    })
    drawn.set(s, { key, editor: s.editor, at: new Map(rows.map(({ m, at }) => [at, m])), clear: () => (lines.clear(), clears.forEach((clear) => clear())) })
  }
  placeTicks()
  requestAnimationFrame(yieldNote)
}
/** What the card says, as Markdown: on a line without the sign, where the end may have no room for the reason either. */
const hoverOf = ({ claim, evidence, from }: NewCodeMark) => {
  const plain = (text: string) => text.replace(/\s+/g, ' ').replace(/[!-/:-@[-`{-~]/g, '\\$&')
  return [`**${plain(t('newCode.one'))}**`, plain(claim), plain(`${t('newCode.evidence')} · ${from.path}${from.line ? `:${from.line}` : ''}`),
    evidence.split('\n').map((line) => `    ${line}`).join('\n'), plain(t('newCode.caveat'))].join('\n\n')
}
function undraw(s: Section) {
  drawn.get(s)?.clear()
  drawn.delete(s)
}
const sign = () => {
  const el = h('span', { class: 'risk-icon', 'aria-hidden': 'true' })
  el.innerHTML = `<svg viewBox="0 0 24 24"><path d="${ICONS.warning}"/></svg>`
  return el
}

/** In the scrollbar of the diff. Only to see: the title and the list go there. */
const ticks = h('div', { class: 'risk-ticks', 'aria-hidden': 'true' })
let frame = 0
export function placeTicks() {
  if (!drawn.size && !ticks.childElementCount) return
  frame ||= requestAnimationFrame(() => {
    frame = 0
    const box = diffEl.getBoundingClientRect(), all = diffEl.scrollHeight
    const at = diffEl.hidden || walk || !drawn.size || all <= diffEl.clientHeight + 1 ? [] : [...drawn].flatMap(([s, { at }]) => {
      const top = s.track.getBoundingClientRect().top, mod = s.editor?.getModifiedEditor()
      return !mod?.getModel() || s.host.hidden ? [] : [...at.keys()].map((n) => (top + mod.getTopForLineNumber(n) - box.top + diffEl.scrollTop) / all)
    })
    Object.assign(ticks.style, { top: `${box.top}px`, height: `${diffEl.clientHeight}px`, left: `${box.right - 8}px` })
    ticks.replaceChildren(...at.map((part) => h('i', { style: `top: ${(part * 100).toFixed(2)}%` })))
    if (!ticks.isConnected) document.body.append(ticks)
  })
}

// ---- the card ----
let last: NewCodeMark | undefined
let card: HTMLElement | undefined
let closed = 0
function closeCard() {
  card?.hidePopover()
}
/** `by`: what was pressed; the card stands under its line. */
function openCard(mark: NewCodeMark, by?: HTMLElement) {
  const s = sections.get(mark.path), at = s && modelLine(s.sides, mark.line), mod = s?.editor?.getModifiedEditor()
  if (!s || !at || !mod) return
  closeCard()
  last = mark
  const el = card = h('div', { class: 'line-card risk-card', popover: 'auto', role: 'dialog', tabindex: '-1', 'aria-label': t('newCode.one') })
  document.body.append(el)
  const scrolled = (e: Event) => el.contains(e.target as Node) || el.hidePopover()
  addEventListener('scroll', scrolled, true)
  // The page's own Esc would take it first.
  el.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    el.hidePopover()
  })
  el.addEventListener('toggle', (e) => {
    if ((e as ToggleEvent).newState === 'open') return
    removeEventListener('scroll', scrolled, true)
    if (card === el) card = undefined
    closed = performance.now()
    dropSlot(el)
    el.remove()
  })
  const lines = mark.evidence.split('\n').map((text, i) => ({ type: 'ctx' as const, text, ...(mark.from.line && { newNo: mark.from.line + i }) }))
  drawSlot(el, <NewCodeCard mark={mark}><div className="lh-diff"><HistoryRows lines={lines} path={mark.from.path} /></div></NewCodeCard>)
  el.showPopover()
  const top = s.track.getBoundingClientRect().top + mod.getTopForLineNumber(at), end = top + lineHeight() + 4
  const left = by?.getBoundingClientRect().left ?? mod.getDomNode()!.getBoundingClientRect().left + mod.getLayoutInfo().contentLeft
  el.style.left = `${Math.max(8, Math.min(left, innerWidth - el.offsetWidth - 8))}px`
  el.style.top = `${end + el.offsetHeight <= innerHeight - 8 ? end : Math.max(8, top - el.offsetHeight - 4)}px`
  el.focus({ preventScroll: true })
}
/** From the title or the list: goes to the line, and opens the card once it stands still there. */
function openMark(mark: NewCodeMark) {
  closeCard()
  last = mark
  showLine(mark.path, 'new', mark.line)
  announce(mark.claim, 'finding')
  const until = performance.now() + 4000
  let was: number | undefined, still = 0
  const look = () => {
    if (last !== mark || card || !marksIn(mark.path).length) return
    const s = sections.get(mark.path), at = s && modelLine(s.sides, mark.line), mod = s?.editor?.getModifiedEditor()
    const top = at && mod?.getModel() && !s.host.hidden ? s.track.getBoundingClientRect().top + mod.getTopForLineNumber(at) : undefined
    const view = diffEl.getBoundingClientRect()
    still = top !== undefined && top === was && top > view.top && top < view.bottom ? still + 1 : 0
    was = top
    if (still > 6) return openCard(mark)
    if (performance.now() < until) requestAnimationFrame(look)
  }
  requestAnimationFrame(look)
}

/** Once, with the diff's own listeners. `changed`: the setting was read. */
export function wireNewCode() {
  let reads = 0
  const read = (mine = ++reads) => void orca.settings.get(NEW_CODE_SETTING).then((x) => x === true, () => false).then((x) => {
    if (x === on || mine !== reads) return // an earlier read can come later
    on = x
    if (on) render()
    else forget()
  })
  orca.settings.onDidChange(({ key }) => void (key === NEW_CODE_SETTING && read()))
  read()
}
