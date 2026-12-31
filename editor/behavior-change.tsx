/** @jsxImportSource ../vendor/react */
import type { ReactNode } from '../vendor/react/react.js'
import { t } from '../src/i18n'
import type { PrCheck } from '../src/pr-digest'

export function BehaviorChange({ before, after }: Pick<PrCheck, 'before' | 'after'>) {
  return <>
    {before && <div className="behavior-change before"><span aria-hidden="true">−</span>{' '}<b>{t('side.base')}</b>{' '}<span>{before}</span></div>}
    {after && <div className="behavior-change after"><span aria-hidden="true">+</span>{' '}<b>{t('side.head')}</b>{' '}<span>{after}</span></div>}
  </>
}

export type Bars = { old?: { aside: boolean }; now?: { aside: boolean } }
const bar = (x?: { aside: boolean }) => x ? ` ranged${x.aside ? ' aside' : ''}` : ''

/** The same two as lines of the diff. `line`: the old line they are about, where they do not stand under it. `old`, `now`: their code has a bar, which goes on beside them; `aside`: beside a comment's. `children`: at the end of the last one. */
export function BehaviorSides({ before, after, old, now, line, children }: Pick<PrCheck, 'before' | 'after'> & Bars & { line?: number; children?: ReactNode }) {
  const at = line ? `L${line} · ` : ''
  return <>
    {before && <div className={`behavior-side before${bar(old)}`}><i aria-hidden="true">−</i><span><b>{at}{t('side.base')}</b>{' '}{before}</span>{!after && children}</div>}
    {after && <div className={`behavior-side after${bar(now)}`}><i aria-hidden="true">+</i><span><b>{before ? '' : at}{t('side.head')}</b>{' '}{after}</span>{children}</div>}
  </>
}
