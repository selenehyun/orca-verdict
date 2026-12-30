/** @jsxImportSource ../vendor/react */
import type { FeatureGuide } from '../src/guide'
import { t } from '../src/i18n'
import { passWheel } from './cursor/renderer'
import { Icon } from './icons'

export function GuideCard({ rect, title = t('order.startTitle'), text = t('order.intro'), step, next, side, feature, close }: {
  rect: Pick<DOMRect, 'left' | 'top' | 'bottom' | 'width'>; title?: string; text?: string; step?: number; side?: 'above' | 'below'; feature?: FeatureGuide; next?: () => void; close(): void
}) {
  const width = Math.min(320, innerWidth - 24)
  const left = Math.max(12, Math.min(rect.left, innerWidth - width - 12))
  const arrow = Math.max(14, Math.min(rect.left + rect.width / 2 - left, width - 14))
  const above = side ? side === 'above' : step !== undefined && innerHeight - rect.bottom < 160
  const header = step === 1 || feature === 'pending' ? document.querySelector('header.top') : null
  const below = Math.max(rect.bottom, header?.getBoundingClientRect().bottom ?? 0)
  // Header padding leaves the arrow pointing at the list. Controls on a later row would intercept it.
  const detached = !!header && Array.from(header.querySelectorAll('button')).some((button) => {
    const row = button.getBoundingClientRect()
    return row.height > 0 && row.top >= rect.bottom && row.bottom <= below
  })
  const style = { left, ...(above ? { bottom: innerHeight - rect.top + 10 } : { top: below + 10 }), width, '--guide-arrow': `${arrow}px` }
  return <aside className="feature-guide" onWheel={(e) => passWheel(e.nativeEvent, e.currentTarget)} data-above={above || undefined} data-detached={detached || undefined} data-first-step={step} data-feature={feature} style={style} aria-label={title}>
    <strong>{title}</strong>
    <p>{text}</p>
    {step !== undefined && <footer><span>{step}/3</span><button className="btn sm primary" type="button" onClick={next ?? close}>{t(next ? 'first.next' : 'action.close')}</button></footer>}
    <button type="button" className="icon-btn" aria-label={t('action.close')} aria-keyshortcuts="Escape" onClick={close}><Icon name="close" /></button>
  </aside>
}
