/** @jsxImportSource ../vendor/react */
// What the screen says about the potential issues in new code. new-code.tsx gives it the state and says what a press does.
import type { ReactNode } from '../vendor/react/react.js'
import { t, text as textOf } from '../src/i18n'
import type { NewCodeMark } from '../src/new-code'
import { Icon } from './icons'

/** In the title of a file. Beside a name with little room only the sign and the number show. */
export function NewCodeCount({ path, count, activate }: { path: string; count: number; activate(): void }) {
  const label = t('newCode.count', { n: count }), about = t('newCode.caveat')
  return <button /* own-control: a count in the colour of the lines it counts */ type="button" className="risk-count" title={`${label} · ${about}`} aria-label={`${label}. ${about}`} data-anchor={`risk-count:${path}`} onClick={activate}>
    <Icon name="warning" size={12} /><span>{label}</span><b aria-hidden="true">{count}</b>
  </button>
}

export type NewCodeState = { status: 'reading' | 'done' | 'tooLarge' } | { status: 'failed'; reason: string; /** Not for a usage limit: that one asks again by itself. */ retry?(): void }
/** In the list of findings, under the changed behaviors. Nothing found says nothing. */
export function NewCodeSection({ state, marks, open }: { state: NewCodeState; marks: NewCodeMark[]; open(mark: NewCodeMark): void }) {
  if (state.status === 'done' && !marks.length) return null
  return <div className="section risk-list">
    <div className="changed-behavior-head" role="heading" aria-level={2} title={t('newCode.caveat')}>{t('newCode.title')}</div>
    {state.status !== 'done' && <div className="changed-behavior-head risk-say" role="status">
      {state.status === 'reading' && <i className="spin" aria-hidden="true" />}
      <span>{state.status === 'failed' ? textOf(state.reason) : t(state.status === 'reading' ? 'newCode.running' : 'newCode.tooLarge')}</span>
      {state.status === 'failed' && state.retry && <button type="button" className="btn sm" data-anchor="risk.retry" onClick={state.retry}>{t('action.retry')}</button>}
    </div>}
    {marks.map((m) => <button key={`${m.path}:${m.line}`} type="button" className="row changed-behavior-row" title={m.claim} data-anchor={`risk-row:${m.path}:${m.line}`} onClick={() => open(m)}>
      <span className="tx">{m.claim}</span><small>{`${m.path.split('/').at(-1)}:${m.line}`}</small>
    </button>)}
    {marks.length > 0 && <div className="changed-behavior-head">{t('newCode.caveat')}</div>}
  </div>
}

/** `children`: the code the claim rests on. */
export const NewCodeCard = ({ mark: { claim, from }, children }: { mark: NewCodeMark; children: ReactNode }) => <>
  <span className="risk-name"><Icon name="warning" size={14} /> {t('newCode.one')}</span>
  <b>{claim}</b>
  <div className="risk-from"><span className="lh-meta">{t('newCode.evidence')} · <code>{from.path}{from.line ? `:${from.line}` : ''}</code></span>{children}</div>
  <p className="gh-hint">{t('newCode.caveat')}</p>
</>
