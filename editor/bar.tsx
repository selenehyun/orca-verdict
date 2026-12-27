/** @jsxImportSource ../vendor/react */
// The bottom bar, with the dismiss note and the cost popover. main.ts draws it (drawBar, render) from the state as it is then.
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
/** On the page when it returns. With new elements each time (the key), as the zones around it: what takes the focus from a drawn-away
 *  button and gives it back (leftFocus, backOn, keepTyping) and what saves it in between count on that. */
export function showBar() {
  root ??= createRoot(slots.bar)
  flushSync(() => root!.render(<Bar key={++made} />))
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
  return (
    <footer className="bar-wrap" data-anchor="bar">
      {mode.kind === 'dismiss' && (
        <div className="compose"><input type="text" aria-label={t('dismiss.noteAria')} placeholder={t('dismiss.notePlaceholder')} data-box={boxKey()} defaultValue={draft} onInput={(e) => setDraft(e.currentTarget.value)} /></div>
      )}
      <div className="bar">
        <Keys />
        <span className={`msg-line${!message ? ' next' : briefMessage ? ' passing' : ''}`} data-anchor="bar.message" data-say={next}>
          {(typeof message === 'string' ? message : message()) || (mode.kind === 'none' && next)}
        </span>
        <span className="spacer" />
        {/* Each redraw's spinner goes on from where the last one was. */}
        {sign && <span className="starting" title={sign.text} data-say={sign.say}><span className="spin" aria-hidden="true" style={{ animationDelay: `-${performance.now() % 1000}ms` }} /><span>{sign.text}</span></span>}
        <Cost />
        {nextUnchecked && (
          <button type="button" className="btn sm" data-anchor="bar.nextUnchecked" onClick={() => {
            showFile(nextUnchecked)
            document.querySelector<HTMLElement>('[data-anchor="bar.nextUnchecked"], [data-anchor="bar.send"]')?.focus({ preventScroll: true })
          }}>{t('summary.nextUnchecked')}</button>
        )}
        <span className={`st${picked ? ' picked' : ''}`}>{status.slice(0, picked)}<span>{status.slice(picked)}</span></span>
        <button type="button" className={`btn send${done && !same && !again() ? ' primary' : ''}`} aria-keyshortcuts={modEnter()} data-anchor="bar.send" disabled={same || handoffBusy()} onClick={() => openMode({ kind: 'finish' })}>
          {sendLabel(t('finish'))}<kbd>{keyLabel('⌘↵')}</kbd>
        </button>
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
  return <span className="keys" data-anchor="bar.keys">{shown.flatMap(([key, label], i) => [i ? ' · ' : '', <kbd key={label}>{key}</kbd>, ` ${t(label)}`])}</span>
}

const kTokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(n))
function Cost() {
  const b = breakdown(ledger, review?.agentUsage)
  return (
    <span className="cost-wrap" data-anchor="bar.cost">
      <button type="button" className={`cost${Date.now() - costTick < 1500 ? ' tick' : ''}`} title={t('cost.estimate')} aria-expanded={costOpen} aria-haspopup="dialog" onClick={toggleCost}>
        <span className="cost-label">{t('cost.label')}</span> {usd(b.total)}
      </button>
      {costOpen && (
        <div className="cost-pop" role="dialog" tabIndex={-1} aria-label={t('cost.aria')}>
          <div className="cost-head"><b>{t('cost.head', { usd: usd(b.total) })}</b><button type="button" className="link" onClick={toggleCost}>{t('action.close')}</button></div>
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
        </div>
      )}
    </span>
  )
}
