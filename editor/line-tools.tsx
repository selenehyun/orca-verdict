/** @jsxImportSource ../vendor/react */
import type { MouseEvent } from '../vendor/react/react.js'
import type { Finding, Review, SelectionExplanation } from '../src/format'
import { selectionChanged } from '../src/cursor/interact'
import { ariaKey, t, withKey } from '../src/i18n'
import { markTitle, pressMark, selIcon } from './diff'
import { focusFinding, lvl } from './main'

export function SelectionTools({ comment, ask, history }: { comment?: () => void; ask(): void; history?: () => void }) {
  const askName = t('select.askAgent'), historyName = t('history.title')
  return <div className="btn-group">
    {comment && <button type="button" className="btn sm icon" aria-label={t('gh.comment')} title={t('gh.commentTitle')} onClick={comment} dangerouslySetInnerHTML={{ __html: selIcon('comment') }} />}
    <button type="button" className="btn sm icon" aria-label={askName} title={withKey(askName, 'ask')} aria-keyshortcuts={ariaKey('ask')} onClick={ask} dangerouslySetInnerHTML={{ __html: selIcon('ask') }} />
    {history && <button type="button" className="btn sm icon" aria-label={historyName} title={withKey(historyName, 'lineHistory')} aria-keyshortcuts={ariaKey('lineHistory')} onClick={history} dangerouslySetInnerHTML={{ __html: selIcon('history') }} />}
  </div>
}

const keepSelection = (e: MouseEvent) => e.stopPropagation()

export function SelectionMarks({ r, marks, findings }: { r: Review; marks: SelectionExplanation[]; findings?: { f: Finding; cls: string; label: string }[] }) {
  const found = findings && [...new Set(findings.flatMap(({ f, label }) => [`${lvl(f).label}: ${f.title}`, label]))].join(' · ')
  return <>
    {findings && <button /* own-control: Monaco gutter decoration */ type="button" className={findings.map((x) => x.cls).join(' ')} title={found} aria-label={found} onMouseDown={keepSelection} onClick={() => focusFinding(findings[0]!.f.id, false)} />}
    {marks.length === 1 ? <Mark r={r} mark={marks[0]!} /> : <MarkPicker r={r} marks={marks} />}
  </>
}

function Mark({ r, mark }: { r: Review; mark: SelectionExplanation }) {
  const title = markTitle(r, mark)
  return <button /* own-control: Monaco explanation gutter dot */ type="button" className={`selection-mark-dot${selectionChanged(r, mark) ? ' changed' : ''}`}
    title={title} aria-label={`${t('selectionMarks.count', { n: 1 })} · ${title}`} data-line={mark.line} onMouseDown={keepSelection} onClick={(e) => pressMark(mark, e.currentTarget)}>
    <span className="selection-mark-point" aria-hidden="true" />
  </button>
}

function MarkPicker({ r, marks }: { r: Review; marks: SelectionExplanation[] }) {
  const title = t('selectionMarks.count', { n: marks.length })
  return <div className="selection-mark-group">
    <button /* own-control: stacked Monaco gutter dots */ type="button" className="selection-mark-dot selection-mark-stack"
      title={title} aria-label={title} aria-haspopup="dialog" aria-expanded="false" data-line={marks[0]!.line} onMouseDown={keepSelection} onClick={(e) => {
        const opener = e.currentTarget
        const picker = opener.nextElementSibling as HTMLElement
        if (picker.matches(':popover-open')) return picker.hidePopover()
        const at = opener.getBoundingClientRect()
        picker.showPopover()
        picker.style.left = `${Math.max(8, Math.min(at.right + 4, innerWidth - picker.offsetWidth - 8))}px`
        picker.style.top = `${Math.max(8, Math.min(at.top, innerHeight - picker.offsetHeight - 8))}px`
        picker.querySelector('button')?.focus()
      }}><span className="selection-mark-points" aria-hidden="true">{marks.slice(0, 3).map(x => <span key={x.id} className="selection-mark-point" />)}</span></button>
    <div className="selection-mark-picker" popover="auto" role="dialog" aria-label={title} onToggle={(e) => {
      const picker = e.currentTarget
      picker.previousElementSibling?.setAttribute('aria-expanded', String(picker.matches(':popover-open')))
    }}>
      <strong>{t('select.explanation')}</strong>
      {marks.map((x) => {
        const text = markTitle(r, x)
        return <button /* own-control: saved explanation and its code */ key={x.id} type="button" className="selection-mark-choice" title={text} data-line={x.line} onClick={(e) => {
          const picker = e.currentTarget.parentElement!
          picker.hidePopover()
          pressMark(x, picker.previousElementSibling as HTMLElement)
        }}><span>{text}</span><code>{x.code}</code></button>
      })}
    </div>
  </div>
}
