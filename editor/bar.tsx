/** @jsxImportSource ../vendor/react */
// The bottom bar, with the dismiss note and the cost popover. main.ts draws it (drawBar, render) from the state as it is then.
import { Button, Input, Popover, PopoverContent, PopoverTrigger, ShortcutKeyCombo } from '../vendor/orca-ui/orca-ui.js'
import { useLayoutEffect, useRef, useState, type PointerEvent } from '../vendor/react/react.js'
import { breakdown, usd } from '../src/cost'
import { modEnter, keyLabel } from '../src/cursor/geometry'
import { forwardOverlayWheel } from './cursor/renderer'
import { finishSummary, progress } from '../src/decisions'
import { type Action, keyOf, t } from '../src/i18n'
import { again, blocked, handoffBusy, nextUncheckedFile, sendLabel } from './cards'
import { h } from './diff'
import { leavesRight } from './appear'
import { announce } from './github'
import { Icon } from './icons'
import { Btn } from './ui'
import { boxKey, briefMessage, currentId, currentLine, draft, drawBar, flash, hub, message, mode, openMode, prefs, review, selected, setDraft, showFile, slots } from './main'
import { costOpen, costTick, ledger, toggleCost } from './walk'
import { drawSlot } from './review-root'

let made = 0
/** On the page when it returns. Its elements stay from draw to draw, or an open popover would open anew. */
export function showBar() {
  made++
  drawSlot(slots.bar, <Bar />)
  if (notices.some(({ text }) => typeof text === 'function')) {
    tick()
    drawToasts()
  }
}
export function clearBar() {
  clearWorkspaceToasts()
  drawSlot(slots.bar, null)
}

export function Bar() {
  const p = review ? progress(review) : undefined
  const done = !!p && p.total > 0 && p.decided === p.total
  const next = done && !blocked() ? keyLabel(t('cue.allDone')) : undefined
  const opened = currentLine?.file
  const unchecked = review && !currentId && opened && prefs.opened.includes(opened) ? finishSummary(review, new Set(prefs.opened)).unopenedFiles : []
  const nextUnchecked = review && nextUncheckedFile(review, unchecked, opened)
  const sign = hub.startSign()
  const same = blocked() === 'same' && !again()
  const ready = done && !same && !again()
  const send = sendLabel(t('finish'))
  return (
    <footer className="bar-wrap" data-anchor="bar">
      {mode.kind === 'dismiss' && (
        // A new one each time (the key), so that it shows `draft`: keepTyping gives it the caret.
        <div className="compose"><Input key={made} type="text" density="compact" className="border-muted-foreground/75 bg-transparent text-[13px] md:text-[13px]" aria-label={t('dismiss.noteAria')} placeholder={t('dismiss.notePlaceholder')} data-box={boxKey()} defaultValue={draft} onInput={(e) => setDraft(e.currentTarget.value)} /></div>
      )}
      <div className="bar">
        <Keys />
        <span className={`msg-line${!message ? ' next' : briefMessage ? ' passing' : ''}`} data-anchor="bar.message" data-say={next}>
          {(typeof message === 'string' ? message : message()) || (mode.kind === 'none' && next)}
        </span>
        <span className="spacer" />
        {sign && (
          <span className="starting" title={sign.text} data-say={sign.say}><span className="spin" aria-hidden="true" /><span>{sign.text}</span></span>
        )}
        <Cost />
        {nextUnchecked && (
          <Button type="button" variant="outline-strong" size="xs" data-anchor="bar.nextUnchecked" onClick={() => {
            showFile(nextUnchecked)
            document.querySelector<HTMLElement>('[data-anchor="bar.nextUnchecked"], [data-anchor="bar.send"]')?.focus({ preventScroll: true })
          }}>{t('summary.nextUnchecked')}</Button>
        )}
        {selected.size > 0 && <span className="st picked">{t('bar.picked', { selected: selected.size })}</span>}
        <Button type="button" variant={ready ? 'default' : 'outline-strong'} size="toolbar" className={ready ? 'send primary' : 'send'} aria-label={send.ariaLabel} aria-keyshortcuts={modEnter()} data-anchor="bar.send" disabled={same || handoffBusy()} onClick={() => openMode({ kind: 'finish' })}>
          {send.text}<ShortcutKeyCombo keys={[keyLabel('⌘↵')]} size="compact" onFill={ready} />
        </Button>
      </div>
    </footer>
  )
}

function Keys() {
  const keys = (...a: Action[]) => a.map(keyOf).filter(Boolean).join('/')
  const shown = ([
    [keys('nextFinding', 'previousFinding'), 'keys.finding'], [keys('nextFile', 'previousFile'), 'keys.file'], [keys('select'), 'keys.select'], ['Enter', 'keys.expand'],
    [keys('explain'), 'keys.explain'], [keys('comment'), 'keys.comment'], [keys('undo'), 'keys.undo']
  ] as const).filter(([key]) => key)
  return <span className="keys" data-slot="keys" data-anchor="bar.keys">{shown.flatMap(([key, label], i) => [i ? ' · ' : '', <ShortcutKeyCombo key={label} keys={[key]} size="compact" />, ` ${t(label)}`])}</span>
}

const kTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n))
function Cost() {
  const b = breakdown(ledger, review?.agentUsage)
  const [wrap, setWrap] = useState<HTMLElement | null>(null)
  const stay = (e: Event) => e.preventDefault()
  const total = usd(b.total)
  if (total === usd(0)) return null
  return (
    <span className="cost-wrap" data-anchor="bar.cost" ref={setWrap}>
      <Popover open={costOpen} onOpenChange={toggleCost}>
        <PopoverTrigger asChild>
          <Button type="button" variant="ghost-muted-disclosure" size="xs" className="cost" title={t('cost.estimate')}>
            <span key={costTick} className={Date.now() - costTick < 1500 ? 'tick' : undefined}><span className="cost-label">{t('cost.label')}</span> {total}</span>
          </Button>
        </PopoverTrigger>
        {/* Beside its button, so that Tab goes from one to the other. The focus stays, and Esc and a click elsewhere are ours, as with every popover
            here: after a click the next key is the review's. */}
        <PopoverContent className="cost-pop" aria-label={t('cost.aria')} portalContainer={wrap} side="top" align="end" sideOffset={6} collisionPadding={12} onOpenAutoFocus={stay} onCloseAutoFocus={stay} onEscapeKeyDown={stay} onInteractOutside={stay}>
          <div className="cost-head"><b>{t('cost.head', { usd: total })}</b>
            {/* Radix would send Tab from the last control back to the first. */}
            <Button type="button" variant="ghost-muted" size="xs" onKeyDown={(e) => { if (e.key === 'Tab') e.stopPropagation() }} onClick={toggleCost}>{t('action.close')}</Button>
          </div>
          <table>
            <thead><tr><th />{(['model', 'calls', 'tokens', 'cache', 'time', 'cost'] as const).map((c) => <th key={c}>{t(`cost.col.${c}`)}</th>)}</tr></thead>
            <tbody>
              {b.rows.map((r, i) => (
                <tr key={i}>
                  <td>{r.label}{r.warm ? <div className="warm">{t('cost.warm', { n: r.warm, usd: usd(r.warmUsd) })}</div> : null}</td>
                  <td className="model">{r.model ?? '—'}</td>
                  <td>{r.calls ? String(r.calls) : '—'}</td>
                  <td>{r.tokens ? kTokens(r.tokens) : '—'}</td>
                  <td>{r.tokens ? `${Math.round(r.cacheShare * 100)}%` : '—'}</td>
                  <td>{r.ms ? t('cost.seconds', { s: (r.ms / 1000).toFixed(1) }) : '—'}</td>
                  <td className="usd">{usd(r.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">{t('cost.where', { estimate: t('cost.estimate') })}</p>
        </PopoverContent>
      </Popover>
    </span>
  )
}

export const workspaceToastSlot = h('div', { class: 'workspace-toast-slot' })
let last: { file: string; expires: number } | undefined
type ToastUndo = { available: () => boolean; run: () => void }
type Notice = { id: number; text: string | (() => string); left: number; undo?: ToastUndo; finding?: string; sticky?: boolean; said?: boolean }
let notices: Notice[] = []
let serial = 0
let started: number | undefined
let timer: ReturnType<typeof setTimeout> | undefined

export function clearWorkspaceToasts() {
  notices = []
  drawn = [] // none of them leaves at the side
  drawToasts()
  for (const picture of workspaceToastSlot.querySelectorAll(':scope > [inert]')) for (const a of picture.getAnimations()) a.cancel()
}

export function closeWorkspaceToast() {
  if (notices.every((notice) => notice.sticky)) return false
  notices = notices.filter((notice) => notice.sticky)
  drawToasts()
  return true
}

export function dismissToast(id: number) {
  if (!notices.some((notice) => notice.id === id)) return
  tick()
  notices = notices.filter((notice) => notice.id !== id)
  drawToasts()
}

function elapsedToastTime() {
  const elapsed = started === undefined ? 0 : performance.now() - started
  started = undefined
  return elapsed
}

function toastPaused() {
  return document.hidden || workspaceToastSlot.matches(':hover, :focus-within')
}

function tick() {
  const elapsed = elapsedToastTime()
  for (const notice of notices) notice.left -= elapsed
  notices = notices.filter((notice) => notice.left > 0)
}

function updateToastTimer() {
  const count = notices.length
  tick()
  if (count !== notices.length) drawToasts()
  else scheduleToasts()
}

const recheckToastTimer = () => queueMicrotask(updateToastTimer)
document.addEventListener('visibilitychange', updateToastTimer)

function scheduleToasts() {
  clearTimeout(timer)
  const front = notices[0]
  if (!front || document.hidden) return
  if (front.sticky && !front.said) {
    front.said = true
    announce(toastText(front.text), `toast-${front.id}`)
  }
  const next = Math.min(...notices.map(({ left }) => left))
  if (!Number.isFinite(next) || toastPaused()) return
  started = performance.now()
  timer = setTimeout(updateToastTimer, Math.ceil(next))
}

const toastText = (text: Notice['text']) => typeof text === 'string' ? text : text()

function ToastStack({ shown }: { shown: Notice[] }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => forwardOverlayWheel(ref.current), [])
  // Measure the natural content, never the box whose height is in flight.
  useLayoutEffect(() => {
    const stack = ref.current!
    const cards = Array.from(stack.children) as HTMLElement[]
    const measure = () => {
      let offset = 0
      for (const card of cards) {
        const height = card.firstElementChild!.getBoundingClientRect().height + 2
        if (!offset) stack.style.setProperty('--front-height', `${height}px`)
        card.style.setProperty('--toast-height', `${height}px`)
        card.style.setProperty('--toast-offset', `${offset}px`)
        offset += height + 8
      }
      stack.style.setProperty('--stack-height', `${offset - 8}px`)
    }
    measure()
    const resize = new ResizeObserver(measure)
    for (const card of cards) resize.observe(card.firstElementChild!)
    return () => resize.disconnect()
  }, [shown])
  const stay = (e: PointerEvent) => e.preventDefault()
  return <div ref={ref} className="workspace-toast-stack"
    onMouseEnter={recheckToastTimer} onMouseLeave={recheckToastTimer} onFocus={recheckToastTimer} onBlur={recheckToastTimer}>
    {shown.map(({ id, text, undo, finding }, i) => {
      const action = undo?.available() ? undo : undefined
      return <div key={id} className="workspace-toast" data-front={i === 0}>
        <div className="workspace-toast-content">
          <Icon name="info" />
          <div className="workspace-toast-copy">
            {finding && <div className="workspace-toast-title" title={finding}>{finding}</div>}
            {toastText(text)}{action && keyOf('undo') ? t('toast.undoHint') : ''}
          </div>
          <Btn className="icon-btn" aria-label={t('action.close')} onPointerDown={stay} onClick={() => dismissToast(id)}><Icon name="close" size={14} /></Btn>
          {action && <div className="workspace-toast-action"><Button type="button" size="toolbar" onPointerDown={stay} onClick={action.run}>{t('keys.undo')}</Button></div>}
        </div>
      </div>
    })}
  </div>
}

let drawn: number[] = []
function drawToasts() {
  // One that was seen whole leaves at the side. One that was behind another only goes.
  const open = workspaceToastSlot.matches(':hover, :focus-within')
  const cards = workspaceToastSlot.querySelectorAll<HTMLElement>('.workspace-toast')
  const leave = drawn.flatMap((id, i) => (!i || open) && !notices.some((n) => n.id === id) ? [leavesRight(cards[i]!, workspaceToastSlot)] : [])
  drawn = notices.slice(0, 3).map(({ id }) => id)
  drawSlot(workspaceToastSlot, notices.length ? <ToastStack shown={notices.slice(0, 3)} /> : null)
  for (const go of leave) go()
  scheduleToasts()
}

export function toast(text: Notice['text'], undo?: ToastUndo, { workspace = false, finding, sticky = false }: { workspace?: boolean; finding?: string; sticky?: boolean } = {}) {
  if (message && !workspace && !sticky) {
    flash('', 0, false)
    drawBar()
  }
  tick()
  notices = notices.filter((notice) => notice.undo || notice.text !== text) // said again: one notice, not a pile
  const id = ++serial
  notices[sticky ? 'push' : 'unshift']({ id, text, left: sticky ? Infinity : undo ? 10_000 : 4000, undo, finding, sticky })
  drawToasts()
  if (!sticky) {
    const result = toastText(text) + (undo?.available() && keyOf('undo') ? t('toast.undoHint') : '')
    announce(finding ? `${finding} — ${result}` : result, workspace ? 'workspace' : `toast-${id}`)
  }
  return id
}

export function showWorkspaceToast(note: { file: string; workspace: string; expires: number }) {
  // A push and a bind can carry the same notice, including after dismissal.
  if (last?.file === note.file && last.expires === note.expires) return
  last = note
  toast(t('gh.openedElsewhere', { workspace: note.workspace }), undefined, { workspace: true })
}
