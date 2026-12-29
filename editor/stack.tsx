/** @jsxImportSource ../vendor/react */
import type { PrStack, StackEntry } from '../src/gh-model'
import { t } from '../src/i18n'
import { Icon } from './icons'
import { Btn } from './ui'

export function StackList({ base, entries, current, open, exclude, mergeEntries }: {
  base: string; entries: StackEntry[]; current: number; open?(n: number): void; exclude?(): void; mergeEntries?: readonly StackEntry[]
}) {
  return <ol className="stack-entries" aria-label={t('gh.stack.list')}>
    {[...entries].reverse().map((entry, index) => {
      const selected = entry.number === current
      const outside = !!mergeEntries && !mergeEntries.some(({ number }) => number === entry.number)
      const state = entry.state === 'CLOSED' ? t('gh.pr.closed') : mergeEntries && entry.state === 'MERGED' ? t('gh.pr.merged') : undefined
      const status = outside ? [state, t('gh.stack.outsideMerge')].filter(Boolean).join(' · ') : state
      const reason = status ?? (entry.reason === 'draft' || entry.reason === 'closed' ? t(`gh.pr.${entry.reason}`)
        : entry.reason === 'checks' ? t('gh.stack.checks')
        : entry.reason ? t(`gh.merge.why.${entry.reason}`) : undefined)
      const words = <><Icon name="pullRequest" /><span><b title={entry.title}>{entry.title}</b><small title={entry.branch}>#{entry.number} · <code>{entry.branch}</code></small>{reason && <small className="stack-reason" title={mergeEntries ? status : undefined}>{reason}</small>}</span></>
      return <li className="stack-entry" key={entry.number} data-current={selected || undefined} data-outside-merge={outside || undefined} data-closed={mergeEntries && entry.state === 'CLOSED' || undefined}>
        {open
          ? <Btn /* own-control: uses the same layout as the read-only stack row */ className="stack-entry-body" aria-current={selected ? 'true' : undefined} onClick={() => open(entry.number)}>{words}</Btn>
          : <div className="stack-entry-body" aria-current={selected ? 'true' : undefined}>{words}</div>}
        {index === 0 && exclude && <Btn className="icon-btn stack-exclude" data-anchor="stack.exclude" aria-label={t('gh.stack.exclude', { n: entry.number })} onClick={exclude}><Icon name="close" size={14} /></Btn>}
      </li>
    })}
    <li className="stack-base"><Icon name="branch" /><code className="stack-ref" title={base}>{base}</code></li>
  </ol>
}

export function StackHeader({ stack, current, open }: { stack: PrStack; current: number; open(n: number): void }) {
  const position = stack.entries.findIndex((entry) => entry.number === current) + 1
  return <span className="stack-header">
    <code className="stack-ref"><Icon name="branch" size={14} />{stack.target}</code>
    <Btn className="btn sm" data-anchor="stack.position" aria-controls="stack-list" aria-expanded={false} title={t('gh.stack.list')} onClick={(e) => {
      const pop = document.getElementById('stack-list')
      if (!pop) return
      const at = e.currentTarget.getBoundingClientRect()
      pop.style.top = `${at.bottom + 4}px`
      pop.style.left = `${Math.max(8, Math.min(at.left, innerWidth - 360))}px`
      pop.togglePopover({ source: e.currentTarget })
      e.currentTarget.setAttribute('aria-expanded', String(pop.matches(':popover-open')))
    }}>
      {t('gh.stack.position', { position, total: stack.entries.length })}<Icon name="down" size={14} />
    </Btn>
    <div id="stack-list" className="stack-pop" popover="auto" onToggle={(e) => {
      e.currentTarget.previousElementSibling?.setAttribute('aria-expanded', String(e.currentTarget.matches(':popover-open')))
    }}>
      <StackList base={stack.base} entries={stack.entries} current={current} open={(number) => {
        document.getElementById('stack-list')?.hidePopover()
        if (number !== current) open(number)
      }} />
    </div>
  </span>
}
