/** @jsxImportSource ../vendor/react */
// The dialogs of a pull request: submit the review, and merge. main.ts draws them last, over the page; what they show and send is
// github.ts's (desk, load, write).
import { modEnter, keyLabel, modKey } from '../src/cursor/geometry'
import { coded, t, text as textOf } from '../src/i18n'
import { busy, desk, deskOf, draftOf, focusMerge, freshen, goToUnsent, h, host, load, mergeBlock, mergedHere, mergeHere, settling, shortSha, snapshotHead, unsentHere, write } from './github'
import { Btn, BusyBtn, drawIn, type ReactElement, TextBox } from './ui'

const inOverlay = (dialog: ReactElement) => {
  const el = h('div', { class: 'overlay' })
  drawIn(el, dialog)
  return el
}

/** One question before a merge, which cannot be taken back. */
function mergeDialog(): HTMLElement | null {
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
  const el = inOverlay(
    <div className="gh gh-submit gh-merge" role="dialog" aria-modal="true" aria-label={title} aria-describedby="gh-merge-facts" onKeyDown={(e) => {
      e.stopPropagation()
      if (e.key === 'Escape') close()
      else if (e.key === 'Enter' && modKey(e.nativeEvent)) {
        e.preventDefault()
        if (!e.repeat) go()
      }
    }}>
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
  // Cancel has the focus first: the Enter that opened this, still held down, must not merge.
  queueMicrotask(() => {
    const at = was && el.querySelector<HTMLButtonElement>(`[data-anchor="${was}"]`)
    ;(at || el.querySelector<HTMLElement>('[data-anchor="merge.cancel"]'))?.focus()
  })
  return el
}

const armKey = () => (load?.pr.pending ? JSON.stringify(load.pr.pending) : '')
/** The dialog that is open, in its overlay: a new one each draw. */
export function overlay(): HTMLElement | null {
  if (desk.merging) return mergeDialog()
  if (!desk.submitOpen || !load || desk.of !== deskOf()) return null
  const on = desk
  const pending = load.pr.pending?.count ?? 0
  const unsent = unsentHere()
  const seen = () => armKey() + snapshotHead
  const shown = seen()
  const submit = () => shown !== seen() ? (on.notice = coded('gh.err.changed'), host.render()) // a read ended while the button was held
    : void write(on, 'submit', { op: 'submit', event: desk.submitEvent, body: draftOf('submit') }, 'submit', () => (on.submitOpen = false))
  const close = () => ((desk.submitOpen = false), host.render())
  const armed = desk.discardArmed === armKey()
  const el = inOverlay(
    <div className="gh gh-submit" role="dialog" aria-modal="true" aria-label={t('gh.submitTitle')} aria-describedby={unsent.length ? 'gh-submit-unsent' : undefined} onKeyDown={(e) => {
      if (e.key === 'Escape') close()
      e.stopPropagation()
    }}>
      <h2>{t('gh.submitTitle')}</h2>
      <p className="gh-hint">{pending ? t('gh.submitPending', { n: pending }) : t('gh.submitNoPending')}</p>
      {unsent.length > 0 && <div className="gh-banner warn"><span id="gh-submit-unsent">{t('gh.submitUnsent', { n: unsent.length })}</span><Btn className="btn sm" data-anchor="submit.unsent" onClick={() => goToUnsent(unsent[0]!)}>{t('gh.submitUnsentShow')}</Btn></div>}
      <TextBox box="submit" placeholder={t('gh.submitPlaceholder')} onSubmit={submit} onEscape={close} />
      <div className="gh-radios" role="radiogroup">
        {(['COMMENT', 'APPROVE', 'REQUEST_CHANGES'] as const).map((ev) => (
          <label key={ev} className="gh-radio">
            <input type="radio" name="gh-event" value={ev} data-anchor={`submit.${ev}`} defaultChecked={desk.submitEvent === ev} onChange={() => {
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
        <Btn className="btn" data-anchor="submit.cancel" onClick={close}>{t('action.cancel')}</Btn>
        <BusyBtn needs="pr" className="btn primary" disabled={!!busy} busy={settling()} onClick={submit}>{busy === 'submit' ? t('gh.sending') : t('gh.submit')}<kbd>{keyLabel('⌘↵')}</kbd></BusyBtn>
      </div>
    </div>
  )
  el.querySelector('textarea')!.dataset.anchor = 'submit.text'
  return el
}
