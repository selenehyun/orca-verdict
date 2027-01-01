/** @jsxImportSource ../vendor/react */
// The finish dialog: what was decided, what is left, and the hand-off to an agent (cards.ts sends it). main.ts draws it (render).
import type { KeyboardEvent, ReactNode } from '../vendor/react/react.js'
import { finishSummary, needsDecision, orderFindings } from '../src/decisions'
import type { Review, ReviewFile } from '../src/format'
import { clause, coded, codeOf, locale, t, text as textOf } from '../src/i18n'
import { again, blocked, checkHandoff, finish, lastHandoff, lastHere, nextUncheckedFile, presses, sendLabel, sendUnknownAgain, unknownNow, unsure } from './cards'
import { FailNote } from './controls'
import { Counts } from './panel/panel'
import { FoldArrow } from './icons'
import { cancel, current, currentLine, flash, focusFinding, lineCounts, prefs, RETRY_IN_WORKSPACE, showFile } from './main'
import { focusTerminal } from './pending'
import { BusyBtn } from './ui'

let made = 0
/** New elements each time, as the zones around it: what gives the focus back (backOn) counts on that. */
export function finishDialog(r: Review) {
  const was = document.querySelector<HTMLElement>('.summary')
  return <div key={++made} className="overlay" role="dialog" aria-modal="true" aria-labelledby="sum-title">
    <Finish r={r} bottom={was?.style.getPropertyValue('--summary-bottom')} scroll={was?.querySelector('.summary-body')?.scrollTop} />
  </div>
}

function Finish({ r, bottom, scroll }: { r: Review; bottom?: string; scroll?: number }) {
  const s = finishSummary(r, new Set(prefs.opened))
  const first = s.undecided ? orderFindings(r).find((f) => !f.decision && needsDecision(f)) : undefined
  const nextFile = nextUncheckedFile(r, s.unopenedFiles, currentLine?.file ?? current()?.file)
  const jumpFile = (path: string) => { cancel(); showFile(path) }
  const off = !!blocked() && !again()
  const send = sendLabel(t('summary.handOff'))
  const counts = [['accepted', s.accepted], ['dismissed', s.dismissed], ['comments', s.comments]] as const
  return (
    <div className="summary" tabIndex={-1} ref={(el) => {
      if (!el) return
      el.style.setProperty('--summary-bottom', bottom || `${innerHeight - el.offsetTop - el.offsetHeight}px`)
      if (scroll) el.querySelector('.summary-body')!.scrollTop = scroll
    }}>
      <div className="summary-body">
        <h2 id="sum-title">{t('finish')}</h2>
        <div className="summary-counts">
          <span className="summary-dot" aria-hidden="true" />
          {[...counts.map(([kind, n]) => `${t(`summary.${kind}`)} ${n}`), ...(s.acceptedWithSuggestion ? [t('summary.suggested', { n: s.acceptedWithSuggestion })] : [])].join(' · ')}
        </div>
        {(first || nextFile) && (
          <div className="summary-remaining">
            {first && (
              <div className="summary-row">
                {`${t('summary.undecided')} ${s.undecided}`}
                <button type="button" className="btn primary" data-autofocus="" data-anchor="finish.finding" onClick={() => { cancel(); focusFinding(first.id, true, true) }}>{t('summary.undecidedJump')}</button>
              </div>
            )}
            {nextFile && (
              <div className="summary-row">
                {t('summary.unseen', { n: s.unopenedFiles.length })}
                <button type="button" className="btn" data-autofocus={!first && off ? '' : undefined} data-anchor="finish.nextFile" onClick={() => jumpFile(nextFile)}>{t('summary.nextUnchecked')}</button>
              </div>
            )}
            {nextFile && <UncheckedFiles r={r} paths={s.unopenedFiles} jump={jumpFile} />}
          </div>
        )}
        <Handoff r={r} />
      </div>
      <div className="actions">
        <button type="button" className="link" data-anchor="finish.cancel" onClick={cancel}>{t('action.cancel')}</button>
        <button type="button" className={first ? 'btn send-review' : 'btn primary send-review'} data-autofocus={first ? undefined : ''} data-anchor="finish.send" aria-label={send.ariaLabel} disabled={off} onClick={() => finish()}>{send.text}</button>
      </div>
    </div>
  )
}

function UncheckedFiles({ r, paths, jump }: { r: Review; paths: string[]; jump(path: string): void }) {
  const unopened = new Set(paths)
  const folders = new Map<string, ReviewFile[]>()
  for (const file of r.files) {
    if (!unopened.has(file.path)) continue
    const folder = file.path.slice(0, Math.max(0, file.path.lastIndexOf('/'))) || '.'
    const group = folders.get(folder)
    if (group) group.push(file)
    else folders.set(folder, [file])
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDetailsElement>) => {
    const list = e.currentTarget
    if (!list.open || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    const row = (e.target as HTMLElement).closest<HTMLButtonElement>('.fname')
    if (e.key === 'Enter' && row) {
      e.preventDefault()
      row.click()
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const rows = [...list.querySelectorAll<HTMLButtonElement>('.fname')]
      const at = row ? rows.indexOf(row) : -1
      const next = rows[at + (e.key === 'ArrowDown' ? 1 : -1)]
      next?.focus({ preventScroll: true })
      next?.scrollIntoView({ block: 'nearest' })
    }
  }
  return (
    <details open={!!document.querySelector('.summary details[open]') /* the one before this draw */} onKeyDown={onKeyDown}>
      <summary data-anchor="finish.files"><FoldArrow />{t('summary.showFiles', { n: paths.length })}</summary>
      <div className="summary-files files">
        {Array.from(folders, ([folder, group]) => (
          <section key={folder}>
            <h3 className="dir" title={folder}>{folder}</h3>
            {group.map((file) => {
              const { path } = file
              return (
                <div key={path} className="frow">
                  <button type="button" className="fname" title={path} data-anchor={`finish.file:${path}`} onClick={() => jump(path)}>
                    <span className="t">{path.slice(path.lastIndexOf('/') + 1)}</span>
                    <span className="sp" />
                    <Counts of={lineCounts(file)} />
                    <span className="file-open" aria-hidden="true">↗</span>
                  </button>
                </div>
              )
            })}
          </section>
        ))}
      </div>
    </details>
  )
}

const Alert = ({ children }: { children: ReactNode }) => <div className="warn" role="alert">{children}</div>
const Retry = () => <button type="button" className="btn sm" onClick={sendUnknownAgain}>{t('action.retry')}</button>
const ShowTerminal = ({ id }: { id: string }) => <button type="button" className="btn" onClick={() => void focusTerminal(id, flash)}>{t('handoff.showTerminal')}</button>

function Handoff({ r }: { r: Review }) {
  const last = lastHere()
  // Nobody knows whether the agent got these decisions: said before any earlier hand-off's record. Send of them stays off
  // (the worker refuses them for every tab); sending them again is a choice made here.
  // A Retry that failed says why (the workspace not focused…); the file still says unknown, so Retry stays.
  const failed = last?.error && codeOf(last.error) !== 'handoff.unknown' ? last.error : undefined
  if (!unsure && unknownNow()) return <Alert><span>{textOf(coded('handoff.unknown'))}</span>{failed && <span>{` ${textOf(failed)}`}</span>} <Retry /></Alert>
  const done = last?.result || (r.status === 'submitted' && !last) ? lastHandoff(r) : undefined // asked again: how that goes
  if (done)
    return (
      <div className="handoff">
        <span data-say="">{t('handoff.where', { path: t(done.queued ? 'handoff.queued' : `handoff.path.${done.path}`), workspace: done.workspace })}</span>
        <span className="who">{`${done.agent}${done.sessionId ? ` · ${t('handoff.session', { id: done.sessionId.slice(0, 8) })}` : ''} · ${new Date(done.at).toLocaleTimeString(locale())}`}</span>
        <ShowTerminal id={done.terminalId} />
        {/* The worker wrote the file and the tab reloaded it: nothing to save. */}
        <span className="who">{t('handoff.noSave')}</span>
        {last?.unrecorded && done.at === last.result?.at && <span className="warn" data-say="">{t('handoff.unrecorded')}</span>}
      </div>
    )
  const code = codeOf(last?.error)
  // Only the focus was wrong, or nobody knows whether the agent got it: said as it is, not as a failed hand-off.
  // Another review took the file: telling the agent to read this file's decisions would not hand over the ones sent.
  if (code && (['handoff.otherReview', 'handoff.notSubmitted', 'handoff.nothingLeft', 'handoff.notKept'].includes(code) || RETRY_IN_WORKSPACE.includes(code))) return <Alert>{textOf(last!.error)}</Alert>
  // Decisions changed since: they can go, but what the agent may already have is still said.
  // (Or the tab has not merged the file's mark yet: Retry is offered here too, so 확인 never ends without a way on.)
  if (code === 'handoff.unknown') return <Alert><span>{textOf(last!.error)}</span> <Retry /></Alert>
  if (code === 'handoff.unsure' || code === 'handoff.restarted')
    return (
      <div className="warn">
        <span data-say="">{textOf(last!.error)}</span>{' '}
        <BusyBtn className="btn sm" data-anchor="handoff.check" busy={presses.busy('check')} onClick={() => void checkHandoff()}>{t('handoff.check')}</BusyBtn>
        <FailNote p={presses} of="check" retry={() => void checkHandoff()} />
      </div>
    )
  if (last?.error) return <Alert>{t('handoff.failed', { error: clause(last.error) || 'none' })}</Alert>
  // The agent waits for an answer in its terminal: the way there sits next to the wait.
  if (last?.text) return <p className="hint" data-say={textOf(last.text)}><span className="spin" aria-hidden="true" />{textOf(last.text)}{last.terminalId && <ShowTerminal id={last.terminalId} />}</p>
  return null
}
