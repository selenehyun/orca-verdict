/** @jsxImportSource ../vendor/react */
// The dialogs of a pull request: submit the review, and merge. main.ts draws them last, over the page; what they show and send is
// github.ts's (desk, load, write).
import { type KeyboardEvent, useState } from '../vendor/react/react.js'
import { Dialog, DialogContent, PortalContainerContext } from '../vendor/orca-ui/orca-ui.js'
import { modEnter, keyLabel, modKey } from '../src/cursor/geometry'
import { coded, t, text as textOf } from '../src/i18n'
import { busy, desk, deskOf, draftOf, focusMerge, freshen, goToUnsent, host, load, mergeBlock, mergedHere, mergeHere, settling, shortSha, shownStackPreview, snapshotHead, unsentHere, write } from './github'
import { Icon } from './icons'
import { StackList } from './stack'
import { Btn, BusyBtn, type ReactNode, TextBox } from './ui'

let made = 0
/** The page behind is inert: Tab past an end, or a press beside the controls, would leave the keyboard where `onKeyDown` hears nothing. */
const inOverlay = (onKeyDown: (e: KeyboardEvent<HTMLElement>) => void, dialog: ReactNode) => (
  <div key={++made} className="overlay" tabIndex={-1} onKeyDown={onKeyDown} onKeyDownCapture={(e) => {
    if (e.key !== 'Tab') return
    const all = e.currentTarget.querySelectorAll<HTMLElement>('textarea, button:not(:disabled)')
    const first = all[0], last = all[all.length - 1]
    if (e.target !== (e.shiftKey ? first : last) && !(e.shiftKey && e.target === e.currentTarget)) return
    e.preventDefault()
    ;(e.shiftKey ? last : first)?.focus()
  }}>{dialog}</div>
)

/** One question before a merge, which cannot be taken back. */
function mergeDialog(): ReactNode {
  const on = desk
  const { method, base, head, methods } = on.merging!
  const pr = load!.pr
  const { url } = pr
  const sending = busy === 'merge'
  if (pr.state === 'MERGED' && !sending) return (on.merging = undefined), null
  const { info, error } = mergeHere() ?? {}
  // What it says is what is sent: whatever GitHub says otherwise since turns it off, and never takes its place.
  const why = sending ? '' : error ? textOf(error)
    : info && !info.methods.includes(method) ? t('gh.merge.why.method')
      : !info || info.queue || info.head !== head || info.base !== base || info.methods.join() !== methods.join() ? t('gh.merge.why.changed') : mergeBlock(info)
  const off = !!why || !!busy || settling()
  const close = () => {
    if (sending) return // it is on its way: closing would look like stopping it
    on.merging = undefined
    host.render()
    focusMerge()
  }
  const shown = snapshotHead
  const go = () => {
    if (off) return
    if (shown !== snapshotHead) return (on.notice = coded('gh.err.mergeChanged')), host.render()
    on.mergeOver = undefined
    void write(on, 'merge', { op: 'merge', method, base, methods }, undefined, () => {
      on.merging = undefined
      mergedHere(url)
      host.render()
      if (on === desk) focusMerge()
    })
  }
  const failing = info?.checks.failing ?? []
  const facts = !info ? '' : [t('gh.merge.checks', { n: info.checks.passed }), info.checks.running ? t('gh.merge.running', { n: info.checks.running }) : '', t('gh.merge.approvals', { n: info.approvals }), info.block?.why === 'conflicts' || info.block?.why === 'checking' ? '' : t('gh.merge.noConflicts')].filter(Boolean).join(' · ')
  const title = t(`gh.merge.title.${method}`, { n: pr.number })
  const was = document.activeElement?.closest('.gh-merge') ? (document.activeElement as HTMLElement).dataset.anchor : undefined
  // Cancel has the focus first: the Enter that opened this, still held down, must not merge.
  queueMicrotask(() => {
    const at = was && document.querySelector<HTMLButtonElement>(`.gh-merge [data-anchor="${was}"]`)
    ;(at || document.querySelector<HTMLElement>('.gh-merge [data-anchor="merge.cancel"]'))?.focus()
  })
  return inOverlay(
    (e) => {
      e.stopPropagation()
      if (e.key === 'Escape') close()
      else if (e.key === 'Enter' && modKey(e.nativeEvent)) {
        e.preventDefault()
        if (!e.repeat) go()
      }
    },
    <div className="gh gh-submit gh-merge" role="dialog" aria-modal="true" aria-label={title} aria-describedby="gh-merge-facts">
      <h2>{title}</h2>
      <div id="gh-merge-facts">
        <p className="gh-merge-refs"><code>{pr.headRef ?? shortSha(pr.headSha)}</code>{' → '}<code>{base}</code></p>
        {facts && <p className="gh-hint">{facts}</p>}
        {info?.older && <p className="gh-merge-warn">{t('gh.merge.older')}</p>}
        {failing.length > 0 && <p className="gh-merge-warn">{t('gh.merge.optional', { names: failing.join(', ') })}</p>}
        {!!pr.pending?.count && <p className="gh-merge-warn">{t('gh.merge.pending', { n: pr.pending.count })}</p>}
        {why && !on.notice && <p className="gh-merge-warn">{why}</p>}
      </div>
      {on.notice && (
        <p className="gh-banner err" role="alert"><span>{textOf(on.notice)}</span><Btn className="btn sm" data-anchor="merge.refresh" onClick={() => {
          on.merging = undefined
          on.notice = ''
          void freshen()
          focusMerge()
        }}>{t('gh.refresh')}</Btn></p>
      )}
      <div className="gh-row">
        <span className="spacer" />
        <Btn className="btn" data-anchor="merge.cancel" aria-disabled={sending || undefined} onClick={close}>{t('action.cancel')}</Btn>
        <Btn className="btn primary" data-anchor="merge.go" aria-keyshortcuts={modEnter()} aria-disabled={off || undefined} onClick={go}>{sending ? t('gh.sending') : t(`gh.merge.${method}`)}<kbd>{keyLabel('⌘↵')}</kbd></Btn>
      </div>
    </div>
  )
}

/** Its overlay is React's own element, as layers under it come and go, and one while it is open, so its focus and scroll stay. */
function StackPreview({ view }: { view: NonNullable<ReturnType<typeof shownStackPreview>> }) {
  const [el, setEl] = useState<HTMLElement | null>(null)
  return <div className="overlay gh-modal stack-overlay" ref={setEl}>{el && <PortalContainerContext value={el}>
    <Dialog open><DialogContent className="gh gh-submit gh-open stack-dialog" surface="opaque-panel" overlayClassName="gh-open-scrim" showCloseButton={false}
      aria-modal="true" aria-labelledby="stack-title" aria-describedby="stack-intro stack-effects"
      onOpenAutoFocus={(event) => event.preventDefault()}
      onEscapeKeyDown={(event) => { event.preventDefault(); view.close() }}>
      <header className="stack-dialog-head">
        <h2 id="stack-title">{t('gh.stack.preview')}</h2>
        <Btn className="icon-btn" disabled={view.sending} data-anchor="stack.close" aria-label={t('action.close')} title={t('action.close')} onClick={view.close}><Icon name="close" /></Btn>
      </header>
      <p id="stack-intro">{t('gh.stack.intro')}</p>
      <StackList base={view.base} entries={view.entries} current={view.current} exclude={view.exclude} />
      <p className="gh-hint" id="stack-effects">{t('gh.stack.effects', { branch: view.base })}</p>
      {view.note && <p role="alert" className="gh-banner err">{textOf(view.note)}</p>}
      <div className="gh-row gh-actions">
        <Btn className="btn" data-anchor="stack.cancel" aria-disabled={view.sending || undefined} onClick={view.close}>{t('action.cancel')}</Btn>
        <BusyBtn className="btn primary stack-create" data-anchor="stack.create" busy={view.sending} onClick={view.create}>{t('gh.stack.create')}</BusyBtn>
      </div>
    </DialogContent></Dialog>
  </PortalContainerContext>}</div>
}
function stackPreview(view: NonNullable<ReturnType<typeof shownStackPreview>>) {
  const focus = document.activeElement?.closest('.stack-dialog') ? (document.activeElement as HTMLElement).dataset.anchor : undefined
  queueMicrotask(() => {
    const el = document.querySelector('.stack-overlay')
    const button = focus && [...el?.querySelectorAll<HTMLElement>('button') ?? []].find((node) => node.dataset.anchor === focus && !node.hasAttribute('disabled'))
    ;(button || el?.querySelector<HTMLElement>('[data-anchor="stack.cancel"]'))?.focus({ preventScroll: true })
  })
  return <StackPreview view={view} />
}

const armKey = () => (load?.pr.pending ? JSON.stringify(load.pr.pending) : '')
/** The dialog that is open, in its overlay: a new one each draw, but for the stack preview. */
export function overlay(): ReactNode {
  const stack = !desk.merging && shownStackPreview()
  if (stack) return stackPreview(stack)
  if (desk.merging) return mergeDialog()
  if (!desk.submitOpen || !load || desk.of !== deskOf()) return null
  const on = desk
  const sending = busy === 'submit'
  const pending = load.pr.pending?.count ?? 0
  const unsent = unsentHere()
  const seen = () => armKey() + snapshotHead
  const shown = seen()
  const submit = () => {
    if (busy) return
    if (shown !== seen()) return (on.notice = coded('gh.err.changed'), host.render()) // a read ended while the button was held
    void write(on, 'submit', { op: 'submit', event: on.submitEvent, body: draftOf('submit') }, 'submit', () => (on.submitOpen = false))
    if (busy === 'submit') host.render()
  }
  const close = () => { if (busy !== 'submit') (on.submitOpen = false), host.render() }
  const armed = desk.discardArmed === armKey()
  return inOverlay(
    (e) => {
      if (e.key === 'Escape') close()
      e.stopPropagation()
    },
    <div className="gh gh-submit" role="dialog" aria-modal="true" aria-label={t('gh.submitTitle')} aria-describedby={unsent.length ? 'gh-submit-unsent' : undefined}>
      <h2>{t('gh.submitTitle')}</h2>
      <p className="gh-hint">{pending ? t('gh.submitPending', { n: pending }) : t('gh.submitNoPending')}</p>
      {unsent.length > 0 && <div className="gh-banner warn"><span id="gh-submit-unsent">{t('gh.submitUnsent', { n: unsent.length })}</span><Btn className="btn sm" data-anchor="submit.unsent" aria-disabled={sending || undefined} onClick={() => { if (busy !== 'submit') goToUnsent(unsent[0]!) }}>{t('gh.submitUnsentShow')}</Btn></div>}
      <TextBox box="submit" anchor="submit.text" readOnly={sending} placeholder={t('gh.submitPlaceholder')} onSubmit={submit} onEscape={close} />
      <div className="gh-radios" role="radiogroup" onKeyDown={(e) => { if (busy === 'submit' && e.key.startsWith('Arrow')) e.preventDefault() }}>
        {(['COMMENT', 'APPROVE', 'REQUEST_CHANGES'] as const).map((ev) => (
          <label key={ev} className="gh-radio">
            <input type="radio" name="gh-event" value={ev} data-anchor={`submit.${ev}`} defaultChecked={on.submitEvent === ev} aria-disabled={sending || undefined} onClick={(e) => {
              if (busy === 'submit') e.preventDefault()
            }} onChange={() => {
              if (busy === 'submit') return
              on.submitEvent = ev
              on.submitRevision++
            }} />
            <span><b>{t(`gh.event.${ev}`)}</b><small>{t(`gh.eventDesc.${ev}`)}</small></span>
          </label>
        ))}
      </div>
      {desk.notice && <p className="gh-banner err" role="alert">{textOf(desk.notice)}</p>}
      <div className="gh-row">
        {load.pr.pending && (
          <Btn needs="pr" className={`btn${armed ? ' danger' : ''}`} data-anchor="submit.discard" disabled={!!busy || settling()} onClick={() => {
            const key = armKey()
            if (!key || desk.discardArmed !== key) return (desk.discardArmed = key), host.render()
            desk.discardArmed = ''
            void write(on, 'discard', { op: 'discard' }, undefined, () => (on.submitOpen = false))
          }}>{armed ? t('gh.discardConfirm', { n: pending }) : t('gh.discard')}</Btn>
        )}
        <span className="spacer" />
        <Btn className="btn" data-anchor="submit.cancel" aria-disabled={sending || undefined} onClick={close}>{t('action.cancel')}</Btn>
        <BusyBtn needs="pr" className="btn primary" data-anchor="submit.go" disabled={!!busy && !sending} aria-disabled={sending || undefined} busy={settling() && !sending} onClick={submit}>{sending ? t('gh.sending') : t('gh.submit')}<kbd>{keyLabel('⌘↵')}</kbd></BusyBtn>
      </div>
    </div>
  )
}
