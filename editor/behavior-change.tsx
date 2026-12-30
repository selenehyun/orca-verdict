/** @jsxImportSource ../vendor/react */
import { t } from '../src/i18n'
import type { PrCheck } from '../src/pr-digest'

export function BehaviorChange({ before, after }: Pick<PrCheck, 'before' | 'after'>) {
  return <>
    {before && <div className="behavior-change before"><span aria-hidden="true">−</span>{' '}<b>{t('side.base')}</b>{' '}<span>{before}</span></div>}
    {after && <div className="behavior-change after"><span aria-hidden="true">+</span>{' '}<b>{t('side.head')}</b>{' '}<span>{after}</span></div>}
  </>
}
