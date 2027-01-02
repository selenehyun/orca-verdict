/** @jsxImportSource ../../vendor/react */
import { Fragment } from '../../vendor/react/react.js'
import type { ReactNode, RefObject } from '../../vendor/react/react.js'
import type { AnswerAgentId } from '../../src/format'
import { t } from '../../src/i18n'
import type { SelectionTrace } from '../../src/protocol'
import { AnswerAgent } from '../agent-limit'
import { openExternal } from '../github'
import { FoldArrow } from '../icons'
import { apart } from '../review-root'
import { Btn } from '../ui'

export type SelectionCardState = {
  changed: boolean
  partial: boolean
  agent?: AnswerAgentId
  notice?: string
  content: ReactNode
  diagram: boolean
  reading: boolean
  canRetry: boolean
  saved: boolean
  hasHistory: boolean
  trace?: SelectionTrace
}

export function SelectionCard({ state, told, meaning, question, details, ask, retry, place }: {
  state: SelectionCardState
  told: number
  meaning: RefObject<HTMLDivElement | null>
  question: (el: HTMLButtonElement | null) => void
  details: RefObject<HTMLDetailsElement | null>
  ask(): void
  retry(): void
  place(): void
}) {
  const { changed, partial, agent, notice, content, reading, canRetry, saved, hasHistory, trace } = state
  return <>
    <small className="ac-selection-stale" hidden={!changed}>{t('selectionMarks.changed')}</small>
    <small hidden={!partial}>{t('select.partial')}</small>
    <div hidden={!agent}>{agent && <AnswerAgent agent={agent} />}</div>
    <div role="status" aria-busy={reading} ref={meaning}><Fragment key={told}>{apart([content])}</Fragment></div>
    <p className="ac-selection-stale" hidden={!notice}>{notice && <small>{notice}</small>}</p>
    <div className="ac-selection-actions">
      <Btn className="btn primary sm" ref={question} onClick={ask}>{t('select.ask')}</Btn>
      <Btn className="btn sm" hidden={!canRetry} onClick={retry}>{t(saved ? 'select.explainAgain' : 'select.retry')}</Btn>
    </div>
    <details hidden={!hasHistory} ref={details} onToggle={place}>
      <summary><FoldArrow />{t('select.trace')}</summary>
      <div>{!trace ? t('select.reading') : <>
        {trace.commits.map((c, i) => <p key={i}>
          {`${c.sha.slice(0, 8)} · ${c.author} · ${c.date} · ${c.subject}`}
          {c.pull && <> · <Btn className="link inline" onClick={() => void openExternal(c.pull!.url)}>
            {`#${c.pull.number} ${c.pull.title}`}
          </Btn></>}
        </p>)}
        {trace.decisions.map((d, i) => <p key={i}>
          {[`L${d.line} · ${t(d.state === 'accepted' ? 'select.accepted' : 'select.dismissed')}`, d.date.slice(0, 10), d.title,
            d.reason ? t(`reason.${d.reason}`) : '', d.text].filter(Boolean).join(' · ')}
        </p>)}
        {trace.notes.map((n, i) => <p key={i}>{`L${n.line} · ${n.text}`}</p>)}
        {!trace.commits.length && !trace.decisions.length && !trace.notes.length && <p>{t('select.noHistory')}</p>}
      </>}</div>
    </details>
  </>
}
