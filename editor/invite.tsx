/** @jsxImportSource ../vendor/react */
// The box above the files of the left list, for a repository without a REVIEW.md. How the draft stands is skills.ts's.
import type { MouseEvent, ReactNode } from '../vendor/react/react.js'
import { t } from '../src/i18n'
import { draft, inviteState, putAway, seenDraft } from './skills'

const ID = 'invite-md'
export function invite(): ReactNode {
  const s = inviteState()
  return s && (
    <div className="skills-md" role="group" aria-labelledby={ID}>
      <div className="skills-head">
        <b id={ID}>{s.title}</b>
        <Press className="icon-btn" title={t('skills.draftAway')} aria-label={t('skills.draftAway')} press={putAway}>×</Press>
      </div>
      {s.why && <p className="hint" id={`${ID}-why`}>{s.why}</p>}
      <div className="skills-foot">
        {s.failed && <span className="hint fail-note" role="alert">{s.failed}{s.again && <> <Press className="link" press={() => draft(ID)}>{t('action.retry')}</Press></>}</span>}
        {s.showTerminal && <Press className="btn sm" press={s.showTerminal}>{t('handoff.showTerminal')}</Press>}
        {s.ready && <Press className="btn sm" busy={s.ready.busy} press={() => seenDraft(s.ready!.project, true)}>{t('skills.viewDraft')}</Press>}
        {s.make && <Press className="btn sm" aria-describedby={s.why ? `${ID}-why` : undefined} busy={s.busy} press={() => draft(ID)}>{s.make}</Press>}
      </div>
    </div>
  )
}

/** As github.ts btn and busyBtn: a spinner before the label, and off, while its press waits on the host. */
function Press({ busy, press, children, ...attrs }: { className: string; title?: string; 'aria-label'?: string; 'aria-describedby'?: string; busy?: boolean; press(): void; children: ReactNode }) {
  return (
    <button type="button" {...attrs} disabled={busy} aria-busy={busy || undefined} onClick={(e: MouseEvent) => {
      e.stopPropagation()
      press()
    }}>{busy && <><span className="spin" aria-hidden="true" />{' '}</>}{children}</button>
  )
}
