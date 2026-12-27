/** @jsxImportSource ../vendor/react */
// The bottom bar, with the dismiss note and the cost popover. main.ts draws it (drawBar, render) from the state as it is then.
import { Button, Input, Popover, PopoverContent, PopoverTrigger, ShortcutKeyCombo, Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../vendor/orca-ui/orca-ui.js'
import { type ReactNode, useState } from '../vendor/react/react.js'
import { createRoot, flushSync, type Root } from '../vendor/react/react-dom.js'
import { breakdown, usd } from '../src/cost'
import { modEnter, keyLabel } from '../src/cursor/geometry'
import { finishSummary, progress } from '../src/decisions'
import { type Action, keyOf, t } from '../src/i18n'
import { again, blocked, handoffBusy, nextUncheckedFile, sendLabel } from './cards'
import { boxKey, briefMessage, currentId, currentLine, draft, hub, message, mode, openMode, prefs, review, selected, setDraft, showFile, slots } from './main'
import { costOpen, costTick, ledger, toggleCost } from './walk'

let root: Root | undefined
let made = 0
/** On the page when it returns. Its elements stay from draw to draw, or an open popover and a tooltip would open anew. */
export function showBar() {
  root ??= createRoot(slots.bar)
  made++
  flushSync(() => root!.render(<Bar />))
}
export const clearBar = () => flushSync(() => root?.render(null))

export function Bar() {
  const p = review ? progress(review) : undefined
  const done = !!p && p.total > 0 && p.decided === p.total
  const left = p ? p.total - p.decided : 0
  const next = done && !blocked() ? keyLabel(t('cue.allDone')) : undefined
  const opened = currentLine?.file
  const unchecked = review && !currentId && opened && prefs.opened.includes(opened) ? finishSummary(review, new Set(prefs.opened)).unopenedFiles : []
  const nextUnchecked = review && nextUncheckedFile(review, unchecked, opened)
  const status = t('bar.status', { selected: selected.size, decided: p?.decided ?? 0, left })
  const picked = selected.size ? status.indexOf(' · ') : 0 // where what X picked ends: a narrow bar shows only that
  const sign = hub.startSign()
  const same = blocked() === 'same' && !again()
  const ready = done && !same && !again()
  return (
    <TooltipProvider><footer className="bar-wrap" data-anchor="bar">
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
          <Tip text={sign.text}><span className="starting" data-say={sign.say}><span className="spin" aria-hidden="true" /><span>{sign.text}</span></span></Tip>
        )}
        <Cost />
        {nextUnchecked && (
          <Button type="button" variant="outline-strong" size="xs" data-anchor="bar.nextUnchecked" onClick={() => {
            showFile(nextUnchecked)
            document.querySelector<HTMLElement>('[data-anchor="bar.nextUnchecked"], [data-anchor="bar.send"]')?.focus({ preventScroll: true })
          }}>{t('summary.nextUnchecked')}</Button>
        )}
        <span className={`st${picked ? ' picked' : ''}`}>{status.slice(0, picked)}<span>{status.slice(picked)}</span></span>
        <Button type="button" variant={ready ? 'default' : 'outline-strong'} size="toolbar" className={ready ? 'send primary' : 'send'} aria-keyshortcuts={modEnter()} data-anchor="bar.send" disabled={same || handoffBusy()} onClick={() => openMode({ kind: 'finish' })}>
          {sendLabel(t('finish'))}<ShortcutKeyCombo keys={[keyLabel('⌘↵')]} size="compact" onFill={ready} />
        </Button>
      </div>
    </footer></TooltipProvider>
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

/** Orca's tooltip, in place of `title`. */
export function Tip({ text, children }: { text: string | false; children: ReactNode }) {
  return (
    <Tooltip>
      {/* Not when the focus comes back from what the control opened: only Tab comes from another control. */}
      <TooltipTrigger asChild onFocus={(e) => { if (!e.relatedTarget || (e.relatedTarget as Element).closest('[role="dialog"]')) e.preventDefault() }}>{children}</TooltipTrigger>
      {/* Esc closes it and still reaches the review: Radix would mark the key as used, and a second Esc would be needed. */}
      {text && <TooltipContent className="max-w-[calc(100vw-1rem)]" onEscapeKeyDown={(e) => { e.preventDefault = () => Reflect.deleteProperty(e, 'preventDefault') }}>{text}</TooltipContent>}
    </Tooltip>
  )
}

const kTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n))
function Cost() {
  const b = breakdown(ledger, review?.agentUsage)
  const [wrap, setWrap] = useState<HTMLElement | null>(null)
  const stay = (e: Event) => e.preventDefault()
  return (
    <span className="cost-wrap" data-anchor="bar.cost" ref={setWrap}>
      <Popover open={costOpen} onOpenChange={toggleCost}>
        <Tip text={!costOpen && t('cost.estimate')}>
          <PopoverTrigger asChild>
            <Button type="button" variant="ghost-muted-disclosure" size="xs" className="cost" aria-description={t('cost.estimate')}>
              <span key={costTick} className={Date.now() - costTick < 1500 ? 'tick' : undefined}><span className="cost-label">{t('cost.label')}</span> {usd(b.total)}</span>
            </Button>
          </PopoverTrigger>
        </Tip>
        {/* Beside its button, so that Tab goes from one to the other. The focus stays, and Esc and a click elsewhere are ours, as with every popover
            here: after a click the next key is the review's. */}
        <PopoverContent className="cost-pop" aria-label={t('cost.aria')} portalContainer={wrap} side="top" align="end" sideOffset={6} collisionPadding={12} onOpenAutoFocus={stay} onCloseAutoFocus={stay} onEscapeKeyDown={stay} onInteractOutside={stay}>
          <div className="cost-head"><b>{t('cost.head', { usd: usd(b.total) })}</b>
            {/* Radix would send Tab from the last control back to the first. */}
            <Button type="button" variant="ghost-muted" size="xs" onKeyDown={(e) => { if (e.key === 'Tab') e.stopPropagation() }} onClick={toggleCost}>{t('action.close')}</Button>
          </div>
          {b.rows.length ? (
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
          ) : <p className="hint">{t('cost.none')}</p>}
          <p className="hint">{t('cost.where', { estimate: t('cost.estimate') })}</p>
        </PopoverContent>
      </Popover>
    </span>
  )
}
